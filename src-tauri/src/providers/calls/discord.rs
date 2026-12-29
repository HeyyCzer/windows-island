//! Discord's own mute and deafen, through the RPC the desktop app serves on a
//! local named pipe (`\\.\pipe\discord-ipc-N`): followed live, changed from
//! the island, plus the voice channel you're in.
//!
//! Discord only opens RPC to approved apps and to the testers of an app (its
//! owner included), so the user brings an app of their own from the Developer
//! Portal (Client ID + secret) and authorizes it once inside Discord. Its
//! tokens stay in the Credential Manager.

use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::os::windows::io::AsRawHandle;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use windows::Win32::Foundation::HANDLE;
use windows::Win32::System::Pipes::PeekNamedPipe;

use crate::providers::{credentials, now_ms};

const CLIENT_TARGET: &str = "dynamic-island:discord-client";
const TOKEN_TARGET: &str = "dynamic-island:discord-token";
const TOKEN_URL: &str = "https://discord.com/api/oauth2/token";
/// The redirect the user registers in the app's OAuth2 settings.
const REDIRECT: &str = "http://localhost";
const SCOPES: [&str; 3] = ["rpc", "rpc.voice.read", "rpc.voice.write"];
/// How long Discord's "Authorize" window may stay open.
pub const AUTHORIZE_TIMEOUT: Duration = Duration::from_secs(300);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
/// How often a closed Discord is looked for again.
const RETRY: Duration = Duration::from_secs(5);
/// Refresh the access token when it has less than this left (it lasts a week).
const REFRESH_BEFORE_MS: u64 = 24 * 3_600_000;

const OP_HANDSHAKE: u32 = 0;
const OP_FRAME: u32 = 1;
const OP_CLOSE: u32 = 2;
const OP_PING: u32 = 3;
const OP_PONG: u32 = 4;

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DiscordState {
    /// An app (Client ID + secret) is saved.
    pub has_client: bool,
    /// Authorized in Discord (its token is kept).
    pub authorized: bool,
    /// Talking to the Discord app right now.
    pub connected: bool,
    pub mute: bool,
    pub deaf: bool,
    /// The voice channel you're in.
    pub channel: Option<String>,
    /// Why the connection failed (`unauthorized`: the authorization was revoked).
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Client {
    pub id: String,
    pub secret: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Token {
    access: String,
    refresh: String,
    /// Unix ms.
    expires_at: u64,
}

pub enum Command {
    Authorize(Sender<Result<(), String>>),
    SetMute(bool),
    SetDeaf(bool),
    /// Forget the app and its tokens.
    Reset,
}

pub fn client() -> Option<Client> {
    credentials::read(CLIENT_TARGET).and_then(|s| serde_json::from_str(&s).ok())
}

pub fn save_client(id: &str, secret: &str) -> Result<(), String> {
    let (id, secret) = (id.trim(), secret.trim());
    // Snowflakes: 17 to 20 digits.
    if !(15..=21).contains(&id.len())
        || !id.bytes().all(|b| b.is_ascii_digit())
        || secret.is_empty()
    {
        return Err("invalid".into());
    }
    let client = Client {
        id: id.to_string(),
        secret: secret.to_string(),
    };
    // A token belongs to the app that issued it.
    credentials::delete(TOKEN_TARGET)?;
    credentials::write(
        CLIENT_TARGET,
        &serde_json::to_string(&client).map_err(|e| e.to_string())?,
    )
}

fn token() -> Option<Token> {
    credentials::read(TOKEN_TARGET).and_then(|s| serde_json::from_str(&s).ok())
}

fn save_token(token: &Token) -> Result<(), String> {
    credentials::write(
        TOKEN_TARGET,
        &serde_json::to_string(token).map_err(|e| e.to_string())?,
    )
}

/// What is saved, for the state before any connection.
pub fn initial_state() -> DiscordState {
    DiscordState {
        has_client: client().is_some(),
        authorized: token().is_some(),
        ..Default::default()
    }
}

/// The token endpoint: trades a code or a refresh token for fresh tokens.
fn exchange(client: &Client, grant: &[(&str, &str)]) -> Result<Token, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(15)))
        .build()
        .into();
    let mut form = vec![
        ("client_id", client.id.as_str()),
        ("client_secret", client.secret.as_str()),
    ];
    form.extend_from_slice(grant);
    let mut res = agent
        .post(TOKEN_URL)
        .send_form(form)
        .map_err(|_| "network".to_string())?;
    let status = res.status().as_u16();
    let v: Value = serde_json::from_str(&res.body_mut().read_to_string().unwrap_or_default())
        .unwrap_or(Value::Null);
    match status {
        200..=299 => Ok(Token {
            access: v["access_token"].as_str().ok_or("http")?.to_string(),
            refresh: v["refresh_token"].as_str().unwrap_or_default().to_string(),
            expires_at: now_ms() + v["expires_in"].as_u64().unwrap_or(604_800) * 1000,
        }),
        401 => Err("invalidClient".into()),
        _ if v["error"] == "invalid_grant" => {
            let description = v["error_description"].as_str().unwrap_or_default();
            Err(if description.contains("redirect_uri") {
                "redirect"
            } else {
                "unauthorized"
            }
            .into())
        }
        // Shown as is in the settings: says what Discord didn't like.
        _ => Err(v["error_description"]
            .as_str()
            .or(v["error"].as_str())
            .map(|reason| format!("Discord: {reason}"))
            .unwrap_or_else(|| format!("Discord: HTTP {status}"))),
    }
}

fn redeem(client: &Client, code: &str) -> Result<Token, String> {
    let grant = [("grant_type", "authorization_code"), ("code", code)];
    match exchange(client, &[grant[0], grant[1], ("redirect_uri", REDIRECT)]) {
        // An app without that redirect registered.
        Err(e) if e == "redirect" => exchange(client, &grant),
        other => other,
    }
}

/// A token with time left, refreshed (and saved) when it's about to expire.
fn fresh(client: &Client, token: Token, force: bool) -> Result<Token, String> {
    if !force && token.expires_at > now_ms() + REFRESH_BEFORE_MS {
        return Ok(token);
    }
    let mut renewed = exchange(
        client,
        &[
            ("grant_type", "refresh_token"),
            ("refresh_token", &token.refresh),
        ],
    )?;
    if renewed.refresh.is_empty() {
        renewed.refresh = token.refresh;
    }
    save_token(&renewed)?;
    Ok(renewed)
}

/// The IPC pipe to the Discord app: 8-byte frames (opcode, length) + JSON.
struct Pipe {
    file: File,
    nonce: u64,
}

impl Pipe {
    fn open(client_id: &str) -> Result<Self, String> {
        let file = (0..10)
            .find_map(|n| {
                OpenOptions::new()
                    .read(true)
                    .write(true)
                    .open(format!(r"\\.\pipe\discord-ipc-{n}"))
                    .ok()
            })
            .ok_or("noDiscord")?;
        let mut pipe = Pipe { file, nonce: 0 };
        pipe.send(OP_HANDSHAKE, &json!({ "v": 1, "client_id": client_id }))?;
        // READY, or a CLOSE saying why not.
        match pipe.recv(Instant::now() + REQUEST_TIMEOUT)? {
            Some((OP_FRAME, v)) if v["evt"] == "READY" => Ok(pipe),
            Some((OP_CLOSE, v)) => Err(close_reason(&v)),
            _ => Err("timeout".into()),
        }
    }

    fn send(&mut self, op: u32, payload: &Value) -> Result<(), String> {
        let body = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
        let mut frame = Vec::with_capacity(8 + body.len());
        frame.extend_from_slice(&op.to_le_bytes());
        frame.extend_from_slice(&(body.len() as u32).to_le_bytes());
        frame.extend_from_slice(&body);
        self.file
            .write_all(&frame)
            .and_then(|_| self.file.flush())
            .map_err(|_| "closed".to_string())
    }

    /// The next frame, or `None` when nothing arrives before `deadline`.
    /// Answers pings on the way.
    fn recv(&mut self, deadline: Instant) -> Result<Option<(u32, Value)>, String> {
        loop {
            // Peek first: a blocking read would also hold up writes on this handle.
            if self.available()? >= 8 {
                let mut header = [0u8; 8];
                self.file.read_exact(&mut header).map_err(|_| "closed")?;
                let op = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
                let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
                let mut body = vec![0u8; len];
                self.file.read_exact(&mut body).map_err(|_| "closed")?;
                let value = serde_json::from_slice(&body).unwrap_or(Value::Null);
                match op {
                    OP_PING => self.send(OP_PONG, &value)?,
                    OP_CLOSE => return Err(close_reason(&value)),
                    _ => return Ok(Some((op, value))),
                }
                continue;
            }
            if Instant::now() >= deadline {
                return Ok(None);
            }
            std::thread::sleep(Duration::from_millis(25));
        }
    }

    fn available(&self) -> Result<u32, String> {
        let mut available = 0u32;
        unsafe {
            PeekNamedPipe(
                HANDLE(self.file.as_raw_handle()),
                None,
                0,
                None,
                Some(&mut available),
                None,
            )
        }
        .map_err(|_| "closed".to_string())?;
        Ok(available)
    }
}

fn close_reason(v: &Value) -> String {
    match v["code"].as_u64() {
        Some(4000) => "invalidClient".into(),
        _ => format!("rpc: {}", v["message"].as_str().unwrap_or("closed")),
    }
}

/// An authenticated connection that follows the voice settings.
struct Link {
    pipe: Pipe,
    state: Arc<Mutex<DiscordState>>,
    changed: Arc<dyn Fn() + Send + Sync>,
    /// The voice channel changed: look up its name.
    channel_dirty: bool,
}

impl Link {
    /// Sends a command and waits for its answer, handling events that arrive meanwhile.
    fn request(
        &mut self,
        cmd: &str,
        args: Value,
        evt: Option<&str>,
        timeout: Duration,
    ) -> Result<Value, String> {
        self.pipe.nonce += 1;
        let nonce = self.pipe.nonce.to_string();
        let mut message = json!({ "cmd": cmd, "args": args, "nonce": nonce });
        if let Some(evt) = evt {
            message["evt"] = json!(evt);
        }
        self.pipe.send(OP_FRAME, &message)?;
        let deadline = Instant::now() + timeout;
        loop {
            let Some((_, v)) = self.pipe.recv(deadline)? else {
                return Err("timeout".into());
            };
            if v["nonce"] != nonce.as_str() {
                self.event(&v);
                continue;
            }
            if v["evt"] == "ERROR" {
                let code = v["data"]["code"].as_u64().unwrap_or(0);
                let message = v["data"]["message"].as_str().unwrap_or_default();
                log::warn!("discord: {cmd} failed: {code} {message}");
                return Err(match code {
                    4009 => "unauthorized".into(),
                    5000 if message.contains("cancel") || message.contains("denied") => {
                        "denied".into()
                    }
                    _ => format!("rpc: {message}"),
                });
            }
            return Ok(v["data"].clone());
        }
    }

    fn event(&mut self, v: &Value) {
        if v["cmd"] != "DISPATCH" {
            return;
        }
        match v["evt"].as_str() {
            Some("VOICE_SETTINGS_UPDATE") => self.voice(&v["data"]),
            Some("VOICE_CHANNEL_SELECT") => {
                if v["data"]["channel_id"].is_null() {
                    self.update(|s| s.channel = None);
                } else {
                    self.channel_dirty = true;
                }
            }
            _ => {}
        }
    }

    fn voice(&mut self, settings: &Value) {
        let (mute, deaf) = (settings["mute"].as_bool(), settings["deaf"].as_bool());
        self.update(|s| {
            s.mute = mute.unwrap_or(s.mute);
            s.deaf = deaf.unwrap_or(s.deaf);
        });
    }

    fn update(&self, f: impl FnOnce(&mut DiscordState)) {
        let changed = {
            let mut state = self.state.lock().unwrap();
            let before = state.clone();
            f(&mut state);
            *state != before
        };
        if changed {
            (self.changed)();
        }
    }

    /// Follows mute, deafen and the voice channel from now on.
    fn follow(&mut self) -> Result<(), String> {
        self.request(
            "SUBSCRIBE",
            json!({}),
            Some("VOICE_SETTINGS_UPDATE"),
            REQUEST_TIMEOUT,
        )?;
        self.request(
            "SUBSCRIBE",
            json!({}),
            Some("VOICE_CHANNEL_SELECT"),
            REQUEST_TIMEOUT,
        )?;
        let settings = self.request("GET_VOICE_SETTINGS", json!({}), None, REQUEST_TIMEOUT)?;
        self.voice(&settings);
        self.channel()?;
        self.update(|s| {
            s.connected = true;
            s.error = None;
        });
        Ok(())
    }

    fn channel(&mut self) -> Result<(), String> {
        self.channel_dirty = false;
        let channel = self.request(
            "GET_SELECTED_VOICE_CHANNEL",
            json!({}),
            None,
            REQUEST_TIMEOUT,
        )?;
        let name = channel["name"]
            .as_str()
            .filter(|n| !n.is_empty())
            .map(str::to_string);
        self.update(|s| s.channel = name);
        Ok(())
    }

    fn set(&mut self, field: &str, on: bool) -> Result<(), String> {
        let settings = self.request(
            "SET_VOICE_SETTINGS",
            json!({ field: on }),
            None,
            REQUEST_TIMEOUT,
        )?;
        self.voice(&settings);
        Ok(())
    }

    /// Handles whatever Discord sent since the last call.
    fn pump(&mut self) -> Result<(), String> {
        while let Some((_, v)) = self.pipe.recv(Instant::now())? {
            self.event(&v);
        }
        if self.channel_dirty {
            self.channel()?;
        }
        Ok(())
    }
}

struct Worker {
    state: Arc<Mutex<DiscordState>>,
    changed: Arc<dyn Fn() + Send + Sync>,
    link: Option<Link>,
}

impl Worker {
    fn update(&self, f: impl FnOnce(&mut DiscordState)) {
        let changed = {
            let mut state = self.state.lock().unwrap();
            let before = state.clone();
            f(&mut state);
            *state != before
        };
        if changed {
            (self.changed)();
        }
    }

    fn link(&self, pipe: Pipe) -> Link {
        Link {
            pipe,
            state: self.state.clone(),
            changed: self.changed.clone(),
            channel_dirty: false,
        }
    }

    /// Asks the user, inside Discord, to let the app control voice settings.
    fn authorize(&mut self) -> Result<(), String> {
        self.drop_link();
        let client = client().ok_or("noClient")?;
        let mut link = self.link(Pipe::open(&client.id)?);
        let answer = link.request(
            "AUTHORIZE",
            json!({ "client_id": client.id, "scopes": SCOPES }),
            None,
            AUTHORIZE_TIMEOUT,
        )?;
        let code = answer["code"].as_str().ok_or("http")?;
        let token = redeem(&client, code)?;
        save_token(&token)?;
        self.update(|s| {
            s.authorized = true;
            s.error = None;
        });
        link.request(
            "AUTHENTICATE",
            json!({ "access_token": token.access }),
            None,
            REQUEST_TIMEOUT,
        )?;
        link.follow()?;
        self.link = Some(link);
        Ok(())
    }

    /// Opens a connection with the saved authorization.
    fn connect(&mut self) -> Result<(), String> {
        let (Some(client), Some(token)) = (client(), token()) else {
            return Err("noClient".into());
        };
        let mut link = self.link(Pipe::open(&client.id)?);
        let token = fresh(&client, token, false)?;
        let authenticated = match link.request(
            "AUTHENTICATE",
            json!({ "access_token": token.access }),
            None,
            REQUEST_TIMEOUT,
        ) {
            // Revoked or expired early: one refresh, then give up.
            Err(e) if e == "unauthorized" => {
                let token = fresh(&client, token, true)?;
                link.request(
                    "AUTHENTICATE",
                    json!({ "access_token": token.access }),
                    None,
                    REQUEST_TIMEOUT,
                )
            }
            other => other,
        };
        authenticated?;
        link.follow()?;
        self.link = Some(link);
        Ok(())
    }

    fn drop_link(&mut self) {
        if self.link.take().is_some() {
            self.update(|s| {
                s.connected = false;
                s.channel = None;
            });
        }
    }

    fn failed(&mut self, error: String) {
        self.drop_link();
        if error == "unauthorized" {
            let _ = credentials::delete(TOKEN_TARGET);
            self.update(|s| s.authorized = false);
        }
        // A closed Discord isn't an error worth showing.
        let shown = (!matches!(error.as_str(), "noDiscord" | "closed")).then_some(error);
        self.update(|s| s.error = shown);
    }
}

pub fn run(
    state: Arc<Mutex<DiscordState>>,
    commands: Receiver<Command>,
    changed: Arc<dyn Fn() + Send + Sync>,
) {
    let mut w = Worker {
        state,
        changed,
        link: None,
    };
    let mut next_try = Instant::now();
    loop {
        let wait = if w.link.is_some() {
            Duration::from_millis(100)
        } else {
            Duration::from_millis(500)
        };
        match commands.recv_timeout(wait) {
            Ok(Command::Authorize(reply)) => {
                let result = w.authorize();
                if let Err(e) = &result {
                    w.failed(e.clone());
                }
                let _ = reply.send(result);
            }
            Ok(Command::SetMute(on)) => {
                if let Some(Err(e)) = w.link.as_mut().map(|l| l.set("mute", on)) {
                    w.failed(e);
                }
            }
            Ok(Command::SetDeaf(on)) => {
                if let Some(Err(e)) = w.link.as_mut().map(|l| l.set("deaf", on)) {
                    w.failed(e);
                }
            }
            Ok(Command::Reset) => {
                w.drop_link();
                let _ = credentials::delete(TOKEN_TARGET);
                let _ = credentials::delete(CLIENT_TARGET);
                w.update(|s| *s = DiscordState::default());
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }

        if let Some(link) = w.link.as_mut() {
            if let Err(e) = link.pump() {
                w.failed(e);
                next_try = Instant::now() + RETRY;
            }
        } else if w.state.lock().unwrap().authorized && Instant::now() >= next_try {
            if let Err(e) = w.connect() {
                w.failed(e);
            }
            next_try = Instant::now() + RETRY;
        }
    }
}
