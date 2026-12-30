//! What the timer, focus and reminders share: waiting for a moment to come,
//! and ringing when it does. The backend rings, not the island, so it's heard
//! with the island hidden or a game in fullscreen.

use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Listener, Manager};

use super::now_ms;
use crate::settings::{self, Settings};

/// Longest nap towards a deadline: waking up now and then notices that the PC
/// slept or that the clock changed.
const MAX_NAP_MS: u64 = 5_000;

/// Smaller differences are the clock's usual fine-tuning.
const MOVED_MS: u64 = 2_000;

/// Notices when the PC's clock is changed (by hand, or synced from way off), so
/// a countdown doesn't end early or start over.
pub struct Clock {
    wall: u64,
    ticks: u64,
}

impl Clock {
    pub fn new() -> Self {
        Self {
            wall: now_ms(),
            ticks: ticks(),
        }
    }

    /// The time (Unix ms), and by how much the clock was moved since the last
    /// look: 0 when it only ran, also through sleep.
    pub fn look(&mut self) -> (u64, i64) {
        let now = now_ms();
        (now, self.moved(now, ticks()))
    }

    fn moved(&mut self, wall: u64, ticks: u64) -> i64 {
        let expected = self.wall + ticks.saturating_sub(self.ticks);
        *self = Self { wall, ticks };
        if wall.abs_diff(expected) < MOVED_MS {
            return 0;
        }
        wall as i64 - expected as i64
    }
}

/// Ms since Windows started, sleep included; changing the clock doesn't move it.
fn ticks() -> u64 {
    unsafe { windows::Win32::System::SystemInformation::GetTickCount64() }
}

/// Sleeps until `deadline` (Unix ms), a nap at most, or until something is
/// sent; without a deadline, only the latter. `false` once nobody can send.
pub fn wait(rx: &Receiver<()>, deadline: Option<u64>) -> bool {
    let Some(at) = deadline else {
        return rx.recv().is_ok();
    };
    let nap = at.saturating_sub(now_ms()).min(MAX_NAP_MS);
    rx.recv_timeout(Duration::from_millis(nap)) != Err(RecvTimeoutError::Disconnected)
}

/// Wakes `tx`'s receiver on every settings change.
pub fn wake_on_settings(app: &AppHandle, tx: &Sender<()>) {
    let tx = tx.clone();
    app.listen(settings::CHANGED_EVENT, move |_| {
        let _ = tx.send(());
    });
}

/// A switch that's on unless the user turned it off.
pub fn is_on(app: &AppHandle, key: &str) -> bool {
    app.state::<Settings>()
        .get(key)
        .and_then(|v| v.as_bool())
        .unwrap_or(true)
}

pub fn module_on(app: &AppHandle, module: &str) -> bool {
    is_on(app, &format!("module.{module}.enabled"))
}

/// A whole number from the settings, kept within `min`–`max`.
pub fn number(app: &AppHandle, key: &str, default: u64, min: u64, max: u64) -> u64 {
    app.state::<Settings>()
        .get(key)
        .and_then(|v| v.as_f64())
        .map_or(default, |v| v.round() as u64)
        .clamp(min, max)
}

/// The module's sound, if the module and its sound setting are on.
pub fn ring(app: &AppHandle, module: &str) {
    if module_on(app, module) && is_on(app, &format!("{module}.sound")) {
        chime(app, module, &Value::Null);
    }
}

/// The same sound as a preview: `{ volume? }` from the settings' slider, else
/// the saved volume.
pub fn chime(app: &AppHandle, module: &str, payload: &Value) {
    let volume = payload["volume"].as_f64().map_or_else(
        || crate::sound::volume(app, &format!("{module}.soundVolume")),
        crate::sound::percent,
    );
    crate::sound::system("Notification.Reminder", volume);
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;
    use std::time::Instant;

    use super::*;

    #[test]
    fn tells_a_moved_clock_from_passing_time() {
        const HOUR: u64 = 3_600_000;
        let mut clock = Clock {
            wall: 100 * HOUR,
            ticks: 5,
        };
        // Hours asleep, then a fine-tuning of half a second.
        assert_eq!(clock.moved(108 * HOUR, 8 * HOUR + 5), 0);
        assert_eq!(clock.moved(108 * HOUR + 1_500, 8 * HOUR + 1_005), 0);
        // Set back an hour, 5 s later; told only once.
        let back = clock.moved(107 * HOUR + 6_500, 8 * HOUR + 6_005);
        assert_eq!(back, -(HOUR as i64));
        assert_eq!(clock.moved(107 * HOUR + 7_500, 8 * HOUR + 7_005), 0);
        let forward = clock.moved(109 * HOUR + 7_500, 8 * HOUR + 7_005);
        assert_eq!(forward, 2 * HOUR as i64);
    }

    #[test]
    fn waits_for_the_deadline_or_a_wake() {
        let (tx, rx) = mpsc::channel();
        let started = Instant::now();
        assert!(wait(&rx, Some(now_ms() + 30)));
        assert!(started.elapsed() < Duration::from_millis(MAX_NAP_MS));
        // Already past, or woken: right away.
        assert!(wait(&rx, Some(1)));
        tx.send(()).unwrap();
        assert!(wait(&rx, None));
        drop(tx);
        assert!(!wait(&rx, None));
        assert!(!wait(&rx, Some(now_ms() + 60_000)));
    }
}
