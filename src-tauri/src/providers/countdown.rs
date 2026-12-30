//! A countdown that can be paused, extended and restarted: the engine behind
//! the timer and the focus sessions. Pure logic; the caller passes the current
//! time (Unix ms) and calls [`Countdown::tick`] when the deadline arrives.

use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const MIN_MS: u64 = 1_000;
pub const MAX_MS: u64 = 24 * 60 * 60 * 1_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    #[default]
    Idle,
    Running,
    Paused,
    /// Reached zero, waiting for the user to answer.
    Done,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Countdown {
    pub status: Status,
    /// Full length, including time added on the way. Kept when idle, so the
    /// last countdown can be restarted.
    pub total_ms: u64,
    /// Only while running.
    pub ends_at: Option<u64>,
    /// Only while paused.
    pub remaining_ms: Option<u64>,
}

impl Countdown {
    pub fn start(&mut self, ms: u64, now: u64) -> Result<(), String> {
        let ms = check(ms)?;
        *self = Self {
            status: Status::Running,
            total_ms: ms,
            ends_at: Some(now + ms),
            remaining_ms: None,
        };
        Ok(())
    }

    /// Nothing happens unless it's running (a click can arrive just after zero).
    pub fn pause(&mut self, now: u64) {
        if let Some(ends_at) = self.ends_at.take() {
            self.status = Status::Paused;
            self.remaining_ms = Some(ends_at.saturating_sub(now));
        }
    }

    /// Nothing happens unless it's paused.
    pub fn resume(&mut self, now: u64) {
        if let Some(remaining) = self.remaining_ms.take() {
            self.status = Status::Running;
            self.ends_at = Some(now + remaining);
        }
    }

    /// More time. Once done, that's a new countdown of just the added time.
    pub fn add(&mut self, ms: u64, now: u64) -> Result<(), String> {
        let ms = check(ms)?;
        match self.status {
            Status::Idle => return Err("no countdown to add time to".into()),
            Status::Done => return self.start(ms, now),
            Status::Running | Status::Paused => {}
        }
        self.total_ms = check(self.total_ms + ms)?;
        self.ends_at = self.ends_at.map(|at| at + ms);
        self.remaining_ms = self.remaining_ms.map(|left| left + ms);
        Ok(())
    }

    pub fn stop(&mut self) {
        *self = Self {
            total_ms: self.total_ms,
            ..Self::default()
        };
    }

    /// The same length again, from the top.
    pub fn restart(&mut self, now: u64) -> Result<(), String> {
        self.start(self.total_ms, now)
    }

    /// Answers a finished countdown; one still going is left alone.
    pub fn dismiss(&mut self) {
        if self.status == Status::Done {
            self.stop();
        }
    }

    /// Catches up with the time; `true` when it just ended and should ring.
    /// With its module off nothing stays done, or the alert would come up when
    /// it's turned on again.
    pub fn catch_up(&mut self, now: u64, module_on: bool) -> bool {
        let ended = self.tick(now);
        if !module_on {
            self.dismiss();
        }
        ended && module_on
    }

    /// The PC's clock was moved by `ms`: the deadline goes with it, so the time
    /// left stays the same.
    pub fn shift(&mut self, ms: i64) {
        self.ends_at = self.ends_at.map(|at| at.saturating_add_signed(ms));
    }

    /// Moves to done once the deadline passed; `true` when that just happened.
    pub fn tick(&mut self, now: u64) -> bool {
        let Some(ends_at) = self.ends_at else {
            return false;
        };
        if ends_at > now {
            // The clock was set back while the app was closed: never more left than the full length.
            self.ends_at = Some(ends_at.min(now + self.total_ms));
            return false;
        }
        self.status = Status::Done;
        self.ends_at = None;
        true
    }

    /// A saved countdown brought back, or idle if it makes no sense.
    pub fn restored(self) -> Self {
        let fits = |ms: u64| ms <= MAX_MS;
        let valid = fits(self.total_ms)
            && match self.status {
                Status::Running => self.ends_at.is_some() && self.remaining_ms.is_none(),
                Status::Paused => self.ends_at.is_none() && self.remaining_ms.is_some_and(fits),
                Status::Idle | Status::Done => {
                    self.ends_at.is_none() && self.remaining_ms.is_none()
                }
            };
        if valid { self } else { Self::default() }
    }
}

fn check(ms: u64) -> Result<u64, String> {
    if (MIN_MS..=MAX_MS).contains(&ms) {
        Ok(ms)
    } else {
        Err("a countdown goes from 1 second to 24 hours".into())
    }
}

/// `ms` from an action's payload; `None` when it wasn't given.
pub fn payload_ms(payload: &Value) -> Result<Option<u64>, String> {
    match &payload["ms"] {
        Value::Null => Ok(None),
        // JS numbers may carry a fraction; negatives end up at 0, out of range.
        ms => Ok(Some(
            ms.as_f64().ok_or("'ms' must be a number")?.round() as u64
        )),
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    const NOW: u64 = 1_700_000_000_000;
    const MIN: u64 = 60_000;

    fn running(ms: u64) -> Countdown {
        let mut c = Countdown::default();
        c.start(ms, NOW).unwrap();
        c
    }

    #[test]
    fn matches_the_frontend_shape() {
        assert_eq!(
            serde_json::to_value(running(MIN)).unwrap(),
            json!({ "status": "running", "totalMs": MIN, "endsAt": NOW + MIN, "remainingMs": null })
        );
    }

    #[test]
    fn runs_to_done_once() {
        let mut c = running(MIN);
        assert!(!c.tick(NOW + MIN - 1));
        assert_eq!(c.status, Status::Running);
        assert!(c.tick(NOW + MIN));
        assert_eq!((c.status, c.ends_at), (Status::Done, None));
        assert!(!c.tick(NOW + 2 * MIN), "rings only once");
        c.dismiss();
        assert_eq!((c.status, c.total_ms), (Status::Idle, MIN));
    }

    #[test]
    fn pauses_and_resumes_with_the_time_left() {
        let mut c = running(MIN);
        c.pause(NOW + 20_000);
        assert_eq!(c.status, Status::Paused);
        assert_eq!((c.ends_at, c.remaining_ms), (None, Some(40_000)));
        assert!(!c.tick(NOW + 10 * MIN), "paused time doesn't count");
        c.pause(NOW + 30_000);
        assert_eq!(c.remaining_ms, Some(40_000));
        c.resume(NOW + 10 * MIN);
        assert_eq!(c.ends_at, Some(NOW + 10 * MIN + 40_000));
        assert_eq!(c.remaining_ms, None);
        c.resume(NOW + 11 * MIN);
        assert_eq!(c.ends_at, Some(NOW + 10 * MIN + 40_000));
    }

    #[test]
    fn pause_resume_and_dismiss_ignore_other_states() {
        let mut c = Countdown::default();
        c.pause(NOW);
        c.resume(NOW);
        assert_eq!(c, Countdown::default());
        let mut c = running(MIN);
        c.dismiss();
        assert_eq!(c.status, Status::Running);
    }

    #[test]
    fn adds_time() {
        let mut c = running(MIN);
        c.add(5 * MIN, NOW).unwrap();
        assert_eq!((c.total_ms, c.ends_at), (6 * MIN, Some(NOW + 6 * MIN)));
        c.pause(NOW + MIN);
        c.add(MIN, NOW + MIN).unwrap();
        assert_eq!((c.total_ms, c.remaining_ms), (7 * MIN, Some(6 * MIN)));

        let mut c = running(MIN);
        c.tick(NOW + MIN);
        c.add(5 * MIN, NOW + 2 * MIN).unwrap();
        assert_eq!((c.total_ms, c.ends_at), (5 * MIN, Some(NOW + 7 * MIN)));

        assert!(Countdown::default().add(MIN, NOW).is_err());
    }

    #[test]
    fn stops_and_restarts() {
        let mut c = running(MIN);
        c.stop();
        assert_eq!((c.status, c.ends_at), (Status::Idle, None));
        c.restart(NOW + MIN).unwrap();
        assert_eq!((c.total_ms, c.ends_at), (MIN, Some(NOW + 2 * MIN)));
        assert!(Countdown::default().restart(NOW).is_err());
    }

    #[test]
    fn keeps_within_the_limits() {
        let mut c = Countdown::default();
        for ms in [0, MIN_MS - 1, MAX_MS + 1, u64::MAX] {
            assert!(c.start(ms, NOW).is_err(), "{ms}");
            assert_eq!(c, Countdown::default());
        }
        c.start(MIN_MS, NOW).unwrap();
        c.start(MAX_MS, NOW).unwrap();
        let before = c;
        assert!(c.add(MIN, NOW).is_err());
        assert_eq!(c, before, "a refused change leaves it as it was");
    }

    #[test]
    fn a_clock_set_back_does_not_stretch_it() {
        let mut c = running(MIN);
        assert!(!c.tick(NOW - 60 * MIN));
        assert_eq!(c.ends_at, Some(NOW - 59 * MIN));
    }

    #[test]
    fn a_moved_clock_keeps_the_time_left() {
        for by in [-10 * MIN as i64, 60 * MIN as i64] {
            let mut c = running(25 * MIN);
            let now = (NOW + 20 * MIN).saturating_add_signed(by);
            c.shift(by);
            assert!(!c.tick(now));
            assert_eq!(c.ends_at, Some(now + 5 * MIN));
        }
        let mut c = running(MIN);
        c.pause(NOW);
        let before = c;
        c.shift(MIN as i64);
        assert_eq!(c, before);
    }

    #[test]
    fn nothing_stays_done_with_the_module_off() {
        let mut c = running(MIN);
        assert!(!c.catch_up(NOW + 1, false));
        assert_eq!(c.status, Status::Running, "it goes on meanwhile");
        assert!(!c.catch_up(NOW + MIN, false), "and ends in silence");
        assert_eq!(c.status, Status::Idle);

        // Already done when the module is turned off.
        let mut c = running(MIN);
        assert!(c.catch_up(NOW + MIN, true));
        assert!(!c.catch_up(NOW + MIN, true));
        assert_eq!(c.status, Status::Done);
        c.catch_up(NOW + MIN, false);
        assert_eq!(c.status, Status::Idle);
    }

    #[test]
    fn restores_only_what_makes_sense() {
        let c = running(MIN);
        assert_eq!(c.restored(), c);
        let broken = Countdown { ends_at: None, ..c };
        assert_eq!(broken.restored(), Countdown::default());
        let endless = Countdown {
            total_ms: u64::MAX,
            ..c
        };
        assert_eq!(endless.restored(), Countdown::default());
    }

    #[test]
    fn reads_lengths_from_payloads() {
        assert_eq!(payload_ms(&json!({ "ms": 1500.4 })), Ok(Some(1500)));
        assert_eq!(payload_ms(&json!({ "ms": -5 })), Ok(Some(0)));
        assert_eq!(payload_ms(&json!({})), Ok(None));
        assert_eq!(payload_ms(&Value::Null), Ok(None));
        assert!(payload_ms(&json!({ "ms": "60" })).is_err());
    }
}
