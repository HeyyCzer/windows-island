//! Calls: which apps are recording from a microphone right now (Discord,
//! Teams, WhatsApp, Zoom, Meet in a browser…), for how long, and a mute
//! switch for the microphone they use.
//!
//! Who is recording comes from the live audio sessions of every microphone
//! (`capture.rs`). Windows' log of microphone use (`consent.rs`) is only read
//! for calls already going on when the island starts watching, to know when
//! they began. With Discord sync set up (`discord.rs`), a Discord call uses
//! Discord's own mute and deafen instead of the microphone's.

mod capture;
mod consent;
mod discord;

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::Manager;

use self::capture::{Audio, Mic};
use self::discord::DiscordState;
use super::{Provider, music, now_ms, process};
use crate::hub::Hub;
use crate::settings::Settings;

pub const ID: &str = "calls";
const ENABLED_KEY: &str = "module.calls.enabled";
const IGNORED_KEY: &str = "calls.ignored";
const TICK: Duration = Duration::from_millis(500);
/// Microphones are listed again about every 2 s (one plugged in, enabled…).
const MICS_EVERY: u32 = 4;
/// Recording this long (ms) makes a call; a quick voice search doesn't.
const START_AFTER: u64 = 2_000;
/// A call outlasts gaps this long (ms): switching microphones, reconnecting.
const END_AFTER: u64 = 4_000;
/// Apps that keep a microphone open all the time (voice effects, mixers,
/// streaming), so never a call. Lowercase exe names; `*` ends a prefix.
const ALWAYS_ON: &[&str] = &[
    "nvidia broadcast",
    "nvcontainer",
    "obs64",
    "obs32",
    "streamlabs desktop",
    "voicemeeter*",
    "wavelink",
    "krisp",
    "voiceaccess",
];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct MicState {
    id: String,
    name: String,
    muted: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct Call {
    /// Lowercase exe name (`discord`): also what ignoring the app saves.
    id: String,
    app: String,
    /// PNG data URL.
    icon: Option<String>,
    /// Unix ms.
    started_at: u64,
    /// The microphone it records from.
    mic: Option<MicState>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct LastCall {
    app: String,
    icon: Option<String>,
    started_at: u64,
    ended_at: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct CallsState {
    /// Longest first.
    calls: Vec<Call>,
    /// The default microphone, muted from the panel when there is no call.
    mic: Option<MicState>,
    /// The latest call that ended since the island started.
    last: Option<LastCall>,
    discord: DiscordState,
}

/// An app seen recording, with when it started and was last seen (Unix ms).
#[derive(Debug, Clone)]
struct Track<T> {
    info: T,
    started_at: u64,
    last_seen: u64,
}

impl<T> Track<T> {
    fn is_call(&self, now: u64) -> bool {
        now.saturating_sub(self.started_at) >= START_AFTER
    }
}

/// Turns scans of who is recording into calls: an app is on a call once it
/// has recorded for `START_AFTER`, and hangs up `END_AFTER` after it was
/// last seen recording.
struct Tracker<T> {
    tracks: BTreeMap<String, Track<T>>,
}

impl<T> Default for Tracker<T> {
    fn default() -> Self {
        Self {
            tracks: BTreeMap::new(),
        }
    }
}

impl<T> Tracker<T> {
    /// Feeds one scan (app key → what it is). `since` tells when a newly seen
    /// app started recording, if that's known. Returns the calls that ended.
    fn update(
        &mut self,
        found: Vec<(String, T)>,
        now: u64,
        since: impl Fn(&T) -> Option<u64>,
    ) -> Vec<(String, Track<T>)> {
        for (key, info) in found {
            match self.tracks.get_mut(&key) {
                Some(track) => {
                    track.info = info;
                    track.last_seen = now;
                }
                None => {
                    let started_at = since(&info).filter(|&s| s <= now).unwrap_or(now);
                    self.tracks.insert(
                        key,
                        Track {
                            info,
                            started_at,
                            last_seen: now,
                        },
                    );
                }
            }
        }
        let gone: Vec<String> = self
            .tracks
            .iter()
            .filter(|(_, t)| now.saturating_sub(t.last_seen) > END_AFTER)
            .map(|(key, _)| key.clone())
            .collect();
        gone.into_iter()
            .filter_map(|key| self.tracks.remove(&key).map(|t| (key, t)))
            .filter(|(_, t)| t.is_call(t.last_seen))
            .collect()
    }

    /// Drops apps at once, without a hang-up (just ignored).
    fn forget(&mut self, gone: impl Fn(&str) -> bool) {
        self.tracks.retain(|key, _| !gone(key));
    }

    /// Calls going on, longest first.
    fn calls(&self, now: u64) -> Vec<(&str, &Track<T>)> {
        let mut calls: Vec<_> = self
            .tracks
            .iter()
            .filter(|(_, t)| t.is_call(now))
            .map(|(key, t)| (key.as_str(), t))
            .collect();
        calls.sort_by_key(|(_, t)| t.started_at);
        calls
    }
}

fn is_ignored(key: &str, ignored: &[String]) -> bool {
    ignored.iter().any(|app| app == key)
        || ALWAYS_ON.iter().any(|app| match app.strip_suffix('*') {
            Some(prefix) => key.starts_with(prefix),
            None => key == *app,
        })
}

/// What a scan saw an app recording with.
#[derive(Debug, Clone)]
struct Recording {
    pid: u32,
    exe: PathBuf,
    mic: String,
}

enum Command {
    Mute {
        mic: String,
        muted: bool,
    },
    /// Publish now (Discord's state changed).
    Refresh,
}

fn run(hub: Arc<Hub>, commands: Receiver<Command>, discord: Arc<Mutex<DiscordState>>) {
    let Some(audio) = Audio::open() else {
        log::warn!("calls: no audio device enumerator");
        return;
    };
    let own = std::process::id();
    let mut mics: Vec<Mic> = Vec::new();
    // Recording process → the app it works for, until the next microphone listing.
    let mut owners: HashMap<u32, Option<(u32, PathBuf)>> = HashMap::new();
    let mut tracker: Tracker<Recording> = Tracker::default();
    let mut last: Option<LastCall> = None;
    let mut watching = false;
    let mut tick = 0u32;
    loop {
        // A command cuts the wait short, so the mute switch reacts at once.
        match commands.recv_timeout(TICK) {
            Ok(Command::Mute { mic, muted }) => {
                if let Err(e) = audio.set_mute(&mic, muted) {
                    log::warn!("calls: mute failed: {e}");
                }
            }
            Ok(Command::Refresh) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }

        let settings = hub.app().state::<Settings>();
        if !settings
            .get(ENABLED_KEY)
            .and_then(|v| v.as_bool())
            .unwrap_or(true)
        {
            if watching {
                watching = false;
                mics.clear();
                owners.clear();
                tracker = Tracker::default();
            }
            hub.publish(
                ID,
                CallsState {
                    discord: discord.lock().unwrap().clone(),
                    ..Default::default()
                },
            );
            continue;
        }
        // Calls going on when the watch starts may have begun long before.
        let starting = !watching;
        watching = true;
        if mics.is_empty() || tick.is_multiple_of(MICS_EVERY) {
            mics = audio.mics();
            owners.clear();
        }
        tick = tick.wrapping_add(1);

        let ignored: Vec<String> = settings
            .get(IGNORED_KEY)
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|v| v.as_str().map(str::to_lowercase))
            .collect();
        let mut found: Vec<(String, Recording)> = Vec::new();
        for mic in &mics {
            for pid in mic.recording() {
                if pid == own {
                    continue;
                }
                let Some((pid, exe)) = owners
                    .entry(pid)
                    .or_insert_with(|| process::owner(pid))
                    .clone()
                else {
                    continue;
                };
                let key = process::exe_stem(&exe);
                if key.is_empty()
                    || is_ignored(&key, &ignored)
                    || found.iter().any(|(k, _)| *k == key)
                {
                    continue;
                }
                found.push((
                    key,
                    Recording {
                        pid,
                        exe,
                        mic: mic.id.clone(),
                    },
                ));
            }
        }

        let now = now_ms();
        tracker.forget(|key| is_ignored(key, &ignored));
        let since = |r: &Recording| {
            if starting {
                consent::in_use_since(r.pid, &r.exe)
            } else {
                None
            }
        };
        for (_, ended) in tracker.update(found, now, since) {
            last = Some(LastCall {
                app: process::app_name(&ended.info.exe),
                icon: process::app_icon(&ended.info.exe),
                started_at: ended.started_at,
                ended_at: ended.last_seen,
            });
        }

        let mic_state = |id: &str| {
            mics.iter().find(|m| m.id == id).map(|m| MicState {
                id: m.id.clone(),
                name: m.name.clone(),
                muted: m.muted(),
            })
        };
        let state = CallsState {
            calls: tracker
                .calls(now)
                .into_iter()
                .map(|(key, t)| Call {
                    id: key.to_string(),
                    app: process::app_name(&t.info.exe),
                    icon: process::app_icon(&t.info.exe),
                    started_at: t.started_at,
                    mic: mic_state(&t.info.mic),
                })
                .collect(),
            mic: audio.default_mic().and_then(|id| mic_state(&id)),
            last: last.clone(),
            discord: discord.lock().unwrap().clone(),
        };
        hub.publish(ID, &state);
    }
}

#[derive(Default)]
pub struct CallsProvider {
    commands: Mutex<Option<Sender<Command>>>,
    discord: Arc<Mutex<DiscordState>>,
    discord_commands: Mutex<Option<Sender<discord::Command>>>,
}

impl CallsProvider {
    fn send(&self, command: Command) -> Result<(), String> {
        let commands = self.commands.lock().unwrap();
        commands
            .as_ref()
            .ok_or("calls not started")?
            .send(command)
            .map_err(|e| e.to_string())
    }

    fn send_discord(&self, command: discord::Command) -> Result<(), String> {
        let commands = self.discord_commands.lock().unwrap();
        commands
            .as_ref()
            .ok_or("calls not started")?
            .send(command)
            .map_err(|e| e.to_string())
    }

    /// Blocks until the user answers the "Authorize" window Discord shows.
    fn connect_discord(&self) -> Result<Value, String> {
        let (reply, answer) = mpsc::channel();
        self.send_discord(discord::Command::Authorize(reply))?;
        answer
            .recv_timeout(discord::AUTHORIZE_TIMEOUT + Duration::from_secs(30))
            .map_err(|_| "timeout".to_string())??;
        Ok(Value::Null)
    }
}

impl Provider for CallsProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let (tx, rx) = mpsc::channel();
        *self.commands.lock().unwrap() = Some(tx.clone());
        *self.discord.lock().unwrap() = discord::initial_state();
        hub.publish(
            ID,
            CallsState {
                discord: self.discord.lock().unwrap().clone(),
                ..Default::default()
            },
        );

        let (discord_tx, discord_rx) = mpsc::channel();
        *self.discord_commands.lock().unwrap() = Some(discord_tx);
        let changed: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
            let _ = tx.send(Command::Refresh);
        });
        let state = self.discord.clone();
        std::thread::spawn(move || discord::run(state, discord_rx, changed));

        let state = self.discord.clone();
        std::thread::spawn(move || run(hub, rx, state));
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        match action {
            // `{ mic, muted }`: mutes or unmutes that microphone for every app.
            "mute" => {
                let mic = payload["mic"]
                    .as_str()
                    .ok_or("calls: no microphone")?
                    .to_string();
                let muted = payload["muted"].as_bool().unwrap_or(true);
                self.send(Command::Mute { mic, muted })?;
            }
            // Discord sync: `{ id, secret }` of the user's own Discord app.
            "discordSetClient" => {
                discord::save_client(
                    payload["id"].as_str().unwrap_or_default(),
                    payload["secret"].as_str().unwrap_or_default(),
                )?;
                *self.discord.lock().unwrap() = discord::initial_state();
                self.send(Command::Refresh)?;
            }
            "discordConnect" => return self.connect_discord(),
            "discordReset" => self.send_discord(discord::Command::Reset)?,
            "discordMute" => self.send_discord(discord::Command::SetMute(
                payload["mute"].as_bool().unwrap_or(true),
            ))?,
            "discordDeaf" => self.send_discord(discord::Command::SetDeaf(
                payload["deaf"].as_bool().unwrap_or(true),
            ))?,
            // Brings the app on the call (its id, the exe name) to the front.
            "open" => {
                if let Some(id) = payload.as_str().filter(|id| !id.is_empty()) {
                    music::focus::focus(id, "");
                }
            }
            _ => return Err(format!("{ID}: unknown action '{action}'")),
        }
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scan(tracker: &mut Tracker<()>, apps: &[&str], now: u64) -> Vec<String> {
        let found = apps.iter().map(|a| (a.to_string(), ())).collect();
        tracker
            .update(found, now, |_| None)
            .into_iter()
            .map(|(key, _)| key)
            .collect()
    }

    fn live(tracker: &Tracker<()>, now: u64) -> Vec<&str> {
        tracker.calls(now).into_iter().map(|(key, _)| key).collect()
    }

    #[test]
    fn a_call_starts_after_recording_for_a_while() {
        let mut t = Tracker::default();
        scan(&mut t, &["discord"], 0);
        assert!(live(&t, 0).is_empty());
        scan(&mut t, &["discord"], 1_500);
        assert!(live(&t, 1_500).is_empty());
        scan(&mut t, &["discord"], 2_000);
        assert_eq!(live(&t, 2_000), ["discord"]);
    }

    #[test]
    fn short_gaps_keep_the_call() {
        let mut t = Tracker::default();
        for now in (0..=10_000).step_by(500) {
            scan(&mut t, &["discord"], now);
        }
        // Switching microphones: three seconds without a session.
        assert!(scan(&mut t, &[], 13_000).is_empty());
        scan(&mut t, &["discord"], 13_500);
        assert_eq!(t.calls(13_500)[0].1.started_at, 0);
    }

    #[test]
    fn hanging_up_ends_the_call() {
        let mut t = Tracker::default();
        scan(&mut t, &["discord"], 0);
        scan(&mut t, &["discord"], 60_000);
        assert!(scan(&mut t, &[], 63_000).is_empty());
        assert_eq!(scan(&mut t, &[], 64_500), ["discord"]);
        assert!(live(&t, 64_500).is_empty());
    }

    #[test]
    fn a_quick_recording_is_not_a_call() {
        let mut t = Tracker::default();
        scan(&mut t, &["searchapp"], 0);
        scan(&mut t, &["searchapp"], 1_000);
        // Gone before it counted: it ends without having been a call.
        assert!(scan(&mut t, &[], 6_000).is_empty());
    }

    #[test]
    fn a_known_start_counts_at_once() {
        let mut t: Tracker<()> = Tracker::default();
        t.update(vec![("teams".into(), ())], 100_000, |_| Some(40_000));
        assert_eq!(live(&t, 100_000), ["teams"]);
        assert_eq!(t.calls(100_000)[0].1.started_at, 40_000);
        // A start in the future (clock change) is not believed.
        let mut t: Tracker<()> = Tracker::default();
        t.update(vec![("zoom".into(), ())], 100_000, |_| Some(200_000));
        assert_eq!(t.tracks["zoom"].started_at, 100_000);
    }

    #[test]
    fn longest_call_first() {
        let mut t = Tracker::default();
        scan(&mut t, &["zoom"], 0);
        scan(&mut t, &["zoom", "discord"], 1_000);
        scan(&mut t, &["zoom", "discord"], 5_000);
        assert_eq!(live(&t, 5_000), ["zoom", "discord"]);
    }

    #[test]
    fn ignoring_an_app_drops_its_call_at_once() {
        let mut t = Tracker::default();
        scan(&mut t, &["powershell", "discord"], 0);
        scan(&mut t, &["powershell", "discord"], 3_000);
        t.forget(|key| key == "powershell");
        assert_eq!(live(&t, 3_000), ["discord"]);
        // And it never shows up as a call that ended.
        assert!(scan(&mut t, &["discord"], 8_000).is_empty());
    }

    #[test]
    fn always_on_apps_are_never_calls() {
        let none: Vec<String> = Vec::new();
        assert!(is_ignored("nvidia broadcast", &none));
        assert!(is_ignored("voicemeeter8x64", &none));
        assert!(!is_ignored("discord", &none));
        assert!(is_ignored("discord", &["discord".to_string()]));
    }
}
