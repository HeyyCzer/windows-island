//! Focus sessions and the breaks between them, on the same countdown as the
//! timer. During a session, Windows notifications can be held back: they go
//! to the history without an alert, and are counted for the end of the session
//! (see [`hold_back`], asked by `notifications`).

use std::path::PathBuf;
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::alarm::{self, Clock};
use super::countdown::{Countdown, MAX_MS, Status, payload_ms};
use super::{Provider, now_ms, saved};
use crate::hub::Hub;

pub const ID: &str = "focus";
const HOLD_KEY: &str = "focus.holdNotifications";
const MINUTE: u64 = 60_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum Phase {
    #[default]
    Focus,
    Break,
}

/// What `focus.json` keeps.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Session {
    #[serde(flatten)]
    countdown: Countdown,
    phase: Phase,
    /// Notifications held back; kept after the end, for its alert.
    held: u32,
}

#[derive(Serialize)]
struct State {
    #[serde(flatten)]
    session: Session,
    holding: bool,
}

impl Session {
    fn begin(&mut self, phase: Phase, ms: u64, now: u64) -> Result<(), String> {
        self.countdown.start(ms, now)?;
        self.phase = phase;
        if phase == Phase::Focus {
            self.held = 0;
        }
        Ok(())
    }

    fn add(&mut self, ms: u64, now: u64) -> Result<(), String> {
        if self.countdown.status == Status::Done {
            return self.begin(self.phase, ms, now);
        }
        self.countdown.add(ms, now)
    }

    /// The shortcut: pause and resume, or a new session when there's none.
    fn toggle(&mut self, focus_ms: u64, now: u64) -> Result<(), String> {
        match self.countdown.status {
            Status::Idle | Status::Done => return self.begin(Phase::Focus, focus_ms, now),
            Status::Running => self.countdown.pause(now),
            Status::Paused => self.countdown.resume(now),
        }
        Ok(())
    }

    /// `allowed`: the module and the hold setting are on.
    fn holding(&self, allowed: bool) -> bool {
        allowed && self.phase == Phase::Focus && self.countdown.status == Status::Running
    }

    /// Counts `count` notifications if they are held back.
    fn hold(&mut self, count: u32, allowed: bool) -> bool {
        let holding = self.holding(allowed);
        if holding {
            self.held += count;
        }
        holding
    }
}

struct Ctx {
    hub: Arc<Hub>,
    file: PathBuf,
    session: Mutex<Session>,
    clock: Mutex<Clock>,
    /// Wakes the thread waiting for the end.
    tx: Sender<()>,
}

static CTX: OnceLock<Arc<Ctx>> = OnceLock::new();

impl Ctx {
    fn may_hold(&self) -> bool {
        let app = self.hub.app();
        alarm::module_on(app, ID) && alarm::is_on(app, HOLD_KEY)
    }

    fn publish(&self, session: Session) {
        let holding = session.holding(self.may_hold());
        self.hub.publish(ID, State { session, holding });
    }

    /// Applies `f` after catching up with the clock, then saves and publishes.
    fn change<R>(
        &self,
        f: impl FnOnce(&mut Session, u64) -> Result<R, String>,
    ) -> Result<R, String> {
        let app = self.hub.app();
        let mut session = self.session.lock().unwrap();
        let before = *session;
        let (now, moved) = self.clock.lock().unwrap().look();
        session.countdown.shift(moved);
        if session.countdown.catch_up(now, alarm::module_on(app, ID)) {
            alarm::ring(app, ID);
        }
        let result = f(&mut session, now);
        if *session != before {
            // Only a restart would miss it; the session itself goes on.
            let _ = saved::save(&self.file, &*session);
        }
        // Even if nothing changed: `holding` also depends on the settings.
        self.publish(*session);
        result
    }

    fn minutes(&self, key: &str, default: u64) -> u64 {
        alarm::number(self.hub.app(), key, default, 1, MAX_MS / MINUTE) * MINUTE
    }

    fn focus_ms(&self) -> u64 {
        self.minutes("focus.minutes", 25)
    }

    fn action(&self, action: &str, payload: &Value) -> Result<(), String> {
        let ms = payload_ms(payload)?;
        self.change(|s, now| {
            match action {
                "start" => {
                    let ms = ms.unwrap_or_else(|| self.focus_ms());
                    s.begin(Phase::Focus, ms, now)?;
                }
                "startBreak" => {
                    let ms = ms.unwrap_or_else(|| self.minutes("focus.breakMinutes", 5));
                    s.begin(Phase::Break, ms, now)?;
                }
                "pause" => s.countdown.pause(now),
                "resume" => s.countdown.resume(now),
                "add" => s.add(ms.ok_or("missing 'ms'")?, now)?,
                "stop" => s.countdown.stop(),
                "dismiss" => s.countdown.dismiss(),
                "toggle" => s.toggle(self.focus_ms(), now)?,
                _ => return Err(format!("{ID}: unknown action '{action}'")),
            }
            Ok(())
        })?;
        let _ = self.tx.send(());
        Ok(())
    }
}

/// `count` notifications arrived: `true` (and counted) if a focus session holds
/// them back, so no alert should show.
pub fn hold_back(count: u32) -> bool {
    let Some(ctx) = CTX.get() else {
        return false;
    };
    let held = ctx.change(|s, _| Ok(s.hold(count, ctx.may_hold())));
    held.unwrap_or(false)
}

/// The `focus-toggle` shortcut. Off the calling (UI) thread: it writes a file.
pub fn toggle_from_shortcut() {
    std::thread::spawn(|| {
        if let Some(ctx) = CTX.get()
            && alarm::module_on(ctx.hub.app(), ID)
            && let Err(e) = ctx.action("toggle", &Value::Null)
        {
            log::warn!("focus: {e}");
        }
    });
}

pub struct FocusProvider;

impl Provider for FocusProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        std::thread::spawn(move || {
            let file = saved::path(hub.app(), "focus.json");
            let mut session = saved::load_or_default::<Session>(&file);
            session.countdown = session.countdown.restored();
            // Ended while the app was closed: shown as done, too late to ring.
            session.countdown.tick(now_ms());
            let (tx, rx) = mpsc::channel();
            alarm::wake_on_settings(hub.app(), &tx);
            let ctx = Arc::new(Ctx {
                hub,
                file,
                session: Mutex::new(session),
                clock: Mutex::new(Clock::new()),
                tx,
            });
            ctx.publish(session);
            let _ = CTX.set(ctx.clone());
            loop {
                let ends_at = ctx.change(|s, _| Ok(s.countdown.ends_at));
                if !alarm::wait(&rx, ends_at.unwrap_or_default()) {
                    return;
                }
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = CTX.get().ok_or("focus not started")?;
        if action == "chime" {
            alarm::chime(ctx.hub.app(), ID, &payload);
        } else {
            ctx.action(action, &payload)?;
        }
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const NOW: u64 = 1_700_000_000_000;
    const FOCUS: u64 = 25 * MINUTE;

    fn session() -> Session {
        let mut s = Session::default();
        s.begin(Phase::Focus, FOCUS, NOW).unwrap();
        s
    }

    #[test]
    fn matches_the_frontend_shape() {
        let state = State {
            session: session(),
            holding: true,
        };
        assert_eq!(
            serde_json::to_value(state).unwrap(),
            json!({
                "status": "running", "totalMs": FOCUS, "endsAt": NOW + FOCUS, "remainingMs": null,
                "phase": "focus", "held": 0, "holding": true,
            })
        );
    }

    #[test]
    fn survives_a_restart() {
        let mut s = session();
        s.held = 2;
        let text = serde_json::to_string(&s).unwrap();
        assert_eq!(serde_json::from_str::<Session>(&text).unwrap(), s);
    }

    #[test]
    fn holds_only_while_a_focus_session_runs() {
        let mut s = session();
        assert!(s.holding(true));
        assert!(!s.holding(false));
        s.countdown.pause(NOW);
        assert!(!s.holding(true));
        s.countdown.resume(NOW);
        s.countdown.tick(NOW + FOCUS);
        assert!(!s.holding(true));
        s.begin(Phase::Break, 5 * MINUTE, NOW).unwrap();
        assert!(!s.holding(true));
    }

    #[test]
    fn counts_held_per_session() {
        let mut s = session();
        assert!(s.hold(1, true) && s.hold(2, true));
        assert!(!s.hold(5, false));
        s.countdown.tick(NOW + FOCUS);
        assert_eq!(s.held, 3, "the end alert shows it");
        assert!(s.begin(Phase::Focus, 0, NOW).is_err());
        assert_eq!(s.held, 3);
        s.add(5 * MINUTE, NOW + FOCUS).unwrap();
        assert_eq!((s.held, s.phase), (0, Phase::Focus));
        s.add(MINUTE, NOW + FOCUS).unwrap();
        assert_eq!(s.countdown.total_ms, 6 * MINUTE);
    }

    #[test]
    fn more_break_stays_a_break() {
        let mut s = session();
        s.begin(Phase::Break, 5 * MINUTE, NOW).unwrap();
        s.countdown.tick(NOW + 5 * MINUTE);
        s.add(MINUTE, NOW + 5 * MINUTE).unwrap();
        assert_eq!(s.phase, Phase::Break);
    }

    #[test]
    fn toggles() {
        let mut s = Session::default();
        s.toggle(FOCUS, NOW).unwrap();
        assert_eq!(s.countdown.status, Status::Running);
        s.toggle(FOCUS, NOW).unwrap();
        assert_eq!(s.countdown.status, Status::Paused);
        s.toggle(FOCUS, NOW).unwrap();
        assert_eq!(s.countdown.status, Status::Running);
        // From a finished break: back to focus.
        s.begin(Phase::Break, MINUTE, NOW).unwrap();
        s.countdown.tick(NOW + MINUTE);
        s.toggle(FOCUS, NOW + MINUTE).unwrap();
        assert_eq!(s.phase, Phase::Focus);
        assert_eq!(s.countdown.total_ms, FOCUS);
    }
}
