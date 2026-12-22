//! A single countdown timer. It lives here rather than in the island so it
//! keeps going, and rings, with the island hidden; `timer.json` carries it
//! across an app restart.

use std::path::PathBuf;
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, OnceLock};

use serde_json::Value;

use super::alarm::{self, Clock};
use super::countdown::{Countdown, payload_ms};
use super::{Provider, now_ms, saved};
use crate::hub::Hub;

pub const ID: &str = "timer";

struct Ctx {
    hub: Arc<Hub>,
    file: PathBuf,
    state: Mutex<Countdown>,
    clock: Mutex<Clock>,
    /// Wakes the thread waiting for the end.
    tx: Sender<()>,
}

impl Ctx {
    /// Applies `f` after catching up with the clock, then saves and publishes.
    /// Returns when it ends next.
    fn change(
        &self,
        f: impl FnOnce(&mut Countdown, u64) -> Result<(), String>,
    ) -> Result<Option<u64>, String> {
        let app = self.hub.app();
        let mut state = self.state.lock().unwrap();
        let before = *state;
        let (now, moved) = self.clock.lock().unwrap().look();
        state.shift(moved);
        if state.catch_up(now, alarm::module_on(app, ID)) {
            alarm::ring(app, ID);
        }
        let result = f(&mut state, now);
        if *state != before {
            // Only a restart would miss it; the timer itself goes on.
            let _ = saved::save(&self.file, &*state);
            self.hub.publish(ID, *state);
        }
        result.map(|()| state.ends_at)
    }
}

#[derive(Default)]
pub struct TimerProvider {
    ctx: OnceLock<Arc<Ctx>>,
}

impl Provider for TimerProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        std::thread::spawn(move || {
            let file = saved::path(hub.app(), "timer.json");
            let mut state = saved::load_or_default::<Countdown>(&file).restored();
            // Ended while the app was closed: shown as done, too late to ring.
            state.tick(now_ms());
            hub.publish(ID, state);
            let (tx, rx) = mpsc::channel();
            // Turning the module off clears a finished countdown.
            alarm::wake_on_settings(hub.app(), &tx);
            let ctx = Arc::new(Ctx {
                hub,
                file,
                state: Mutex::new(state),
                clock: Mutex::new(Clock::new()),
                tx,
            });
            let _ = self.ctx.set(ctx.clone());
            loop {
                let ends_at = ctx.change(|_, _| Ok(())).unwrap_or_default();
                if !alarm::wait(&rx, ends_at) {
                    return;
                }
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self.ctx.get().ok_or("timer not started")?;
        if action == "chime" {
            alarm::chime(ctx.hub.app(), ID, &payload);
            return Ok(Value::Null);
        }
        let ms = || payload_ms(&payload)?.ok_or_else(|| "missing 'ms'".to_string());
        ctx.change(|timer, now| {
            match action {
                "start" => timer.start(ms()?, now)?,
                "pause" => timer.pause(now),
                "resume" => timer.resume(now),
                "add" => timer.add(ms()?, now)?,
                "stop" => timer.stop(),
                "restart" => timer.restart(now)?,
                "dismiss" => timer.dismiss(),
                _ => return Err(format!("{ID}: unknown action '{action}'")),
            }
            Ok(())
        })?;
        let _ = ctx.tx.send(());
        Ok(Value::Null)
    }
}
