//! Reminders: a text and a moment. Once the moment passes (also while the PC
//! was off or asleep) a reminder is due, and stays so until the user answers
//! it. Persisted in the app data folder as `reminders.json`.

use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{Provider, alarm, now_ms, saved};
use crate::hub::Hub;

pub const ID: &str = "reminders";
const MINUTE: u64 = 60_000;
/// Between attempts to read or save the file.
const RETRY_MS: u64 = 2_000;
/// Longest snooze: a week.
const MAX_SNOOZE: u64 = 7 * 24 * 60;
/// End of the year 9999, past which dates stop making sense.
const MAX_AT: f64 = 253_402_300_799_999.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Reminder {
    id: String,
    text: String,
    /// Unix ms.
    at: u64,
    due: bool,
    created_at: u64,
}

struct Ctx {
    hub: Arc<Hub>,
    list: saved::List<Reminder>,
    /// Wakes the thread waiting for the next one.
    tx: Sender<()>,
}

impl Ctx {
    fn publish(&self, items: &[Reminder]) {
        self.hub.publish(ID, json!({ "items": items }));
    }

    /// Marks and rings what became due since the last look.
    fn catch_up(&self) {
        let rings = self.list.keep(
            |items| Ok(settle(items, now_ms())),
            |items| self.publish(items),
        );
        // An error: the file can't be read yet, so there's nothing to ring for.
        if rings.unwrap_or(false) {
            alarm::ring(self.hub.app(), ID);
        }
    }

    /// When to look again: the next reminder, or soon if the file still has to
    /// be read or saved.
    fn wake_at(&self) -> Option<u64> {
        let retry = (!self.list.in_sync()).then(|| now_ms() + RETRY_MS);
        self.list.with(next_at).into_iter().chain(retry).min()
    }

    /// Applies an action, then rings if that (or the clock) made something due.
    fn change(&self, action: &str, payload: &Value, default_snooze: u64) -> Result<(), String> {
        let now = now_ms();
        let change = |items: &mut Vec<Reminder>| {
            apply(items, action, payload, default_snooze, now)?;
            Ok(settle(items, now))
        };
        let publish = |items: &[Reminder]| self.publish(items);
        let rings = if answers(action) {
            self.list.keep(change, publish)?
        } else {
            self.list.edit(change, publish)?
        };
        if rings {
            alarm::ring(self.hub.app(), ID);
        }
        Ok(())
    }
}

/// Takes a reminder out of the way: it has to work even when the disk is full,
/// or the alert would stay up for good.
fn answers(action: &str) -> bool {
    matches!(action, "done" | "snooze" | "remove")
}

/// Marks what is due by `now` and sorts by time; `true` if something became due.
fn settle(items: &mut [Reminder], now: u64) -> bool {
    let mut rings = false;
    for r in items.iter_mut().filter(|r| !r.due && r.at <= now) {
        r.due = true;
        rings = true;
    }
    items.sort_by_key(|r| (r.at, r.created_at));
    rings
}

/// When the next one becomes due.
fn next_at(items: &[Reminder]) -> Option<u64> {
    items.iter().filter(|r| !r.due).map(|r| r.at).min()
}

fn apply(
    items: &mut Vec<Reminder>,
    action: &str,
    payload: &Value,
    default_snooze: u64,
    now: u64,
) -> Result<(), String> {
    if action == "add" {
        items.push(Reminder {
            id: saved::new_id(),
            text: text(&payload["text"])?,
            at: moment(&payload["at"])?,
            due: false,
            created_at: now,
        });
        return Ok(());
    }

    let id = payload["id"].as_str().ok_or("missing 'id'")?;
    let index = items
        .iter()
        .position(|r| r.id == id)
        .ok_or("no such reminder")?;
    let reminder = &mut items[index];
    match action {
        "update" => {
            if !payload["text"].is_null() {
                reminder.text = text(&payload["text"])?;
            }
            if !payload["at"].is_null() {
                reminder.at = moment(&payload["at"])?;
                reminder.due &= reminder.at <= now;
            }
        }
        "remove" | "done" => {
            items.remove(index);
        }
        "snooze" => {
            let minutes = match &payload["minutes"] {
                Value::Null => default_snooze,
                v => v.as_f64().ok_or("'minutes' must be a number")?.round() as u64,
            };
            if !(1..=MAX_SNOOZE).contains(&minutes) {
                return Err("snooze from 1 minute to a week".into());
            }
            reminder.at = now + minutes * MINUTE;
            reminder.due = false;
        }
        _ => return Err(format!("{ID}: unknown action '{action}'")),
    }
    Ok(())
}

fn text(value: &Value) -> Result<String, String> {
    saved::clean_text(value.as_str().ok_or("missing 'text'")?)
}

fn moment(value: &Value) -> Result<u64, String> {
    value
        .as_f64()
        .filter(|at| (1.0..=MAX_AT).contains(at))
        .map(|at| at as u64)
        .ok_or_else(|| "'at' must be a date in Unix ms".into())
}

#[derive(Default)]
pub struct RemindersProvider {
    ctx: OnceLock<Arc<Ctx>>,
}

impl Provider for RemindersProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let list = saved::List::load(saved::path(hub.app(), "reminders.json"));
        let (tx, rx) = mpsc::channel();
        let ctx = Arc::new(Ctx { hub, list, tx });
        if ctx.list.in_sync() {
            ctx.list.with(|items| ctx.publish(items));
        }
        let _ = self.ctx.set(ctx.clone());
        std::thread::spawn(move || {
            loop {
                ctx.catch_up();
                if !alarm::wait(&rx, ctx.wake_at()) {
                    return;
                }
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self.ctx.get().ok_or("reminders not started")?;
        let app = ctx.hub.app();
        if action == "chime" {
            alarm::chime(app, ID, &payload);
            return Ok(Value::Null);
        }
        let snooze = alarm::number(app, "reminders.snoozeMinutes", 10, 1, MAX_SNOOZE);
        ctx.change(action, &payload, snooze)?;
        let _ = ctx.tx.send(());
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_700_000_000_000;

    fn act(items: &mut Vec<Reminder>, action: &str, payload: Value) -> Result<(), String> {
        apply(items, action, &payload, 10, NOW)
    }

    fn list(times: &[u64]) -> Vec<Reminder> {
        let mut items = Vec::new();
        for at in times {
            act(&mut items, "add", json!({ "text": "x", "at": at })).unwrap();
        }
        items
    }

    #[test]
    fn matches_the_frontend_shape() {
        let items = list(&[NOW + 5]);
        assert_eq!(
            serde_json::to_value(&items[0]).unwrap(),
            json!({ "id": items[0].id, "text": "x", "at": NOW + 5, "due": false, "createdAt": NOW })
        );
    }

    #[test]
    fn becomes_due_once_and_stays() {
        let mut items = list(&[NOW + 20, NOW + 10]);
        assert!(!settle(&mut items, NOW));
        assert_eq!(items[0].at, NOW + 10, "sorted by time");
        assert_eq!(next_at(&items), Some(NOW + 10));
        assert!(settle(&mut items, NOW + 10));
        assert!(items[0].due && !items[1].due);
        assert!(!settle(&mut items, NOW + 11), "rings only once");
        assert_eq!(next_at(&items), Some(NOW + 20));
        // Both missed while the PC was off, then the clock went back.
        assert!(settle(&mut items, NOW + 1_000_000));
        assert!(!settle(&mut items, NOW));
        assert!(items.iter().all(|r| r.due));
        assert_eq!(next_at(&items), None);
    }

    #[test]
    fn snoozes_from_now() {
        let mut items = list(&[NOW - 500 * MINUTE]);
        settle(&mut items, NOW);
        let id = items[0].id.clone();
        act(&mut items, "snooze", json!({ "id": id, "minutes": 5 })).unwrap();
        assert_eq!((items[0].at, items[0].due), (NOW + 5 * MINUTE, false));
        act(&mut items, "snooze", json!({ "id": id })).unwrap();
        assert_eq!(items[0].at, NOW + 10 * MINUTE);
        for minutes in [json!(0), json!(-3), json!(MAX_SNOOZE + 1), json!("5")] {
            let payload = json!({ "id": id, "minutes": minutes });
            assert!(act(&mut items, "snooze", payload).is_err());
        }
    }

    #[test]
    fn updates() {
        let mut items = list(&[NOW]);
        settle(&mut items, NOW);
        let id = items[0].id.clone();
        act(&mut items, "update", json!({ "id": id, "text": " y " })).unwrap();
        assert_eq!((items[0].text.as_str(), items[0].due), ("y", true));
        act(&mut items, "update", json!({ "id": id, "at": NOW - 1 })).unwrap();
        assert!(items[0].due, "still in the past");
        act(&mut items, "update", json!({ "id": id, "at": NOW + 1 })).unwrap();
        assert!(!items[0].due);
    }

    #[test]
    fn done_and_remove_take_it_off() {
        for action in ["done", "remove"] {
            let mut items = list(&[NOW, NOW + 1]);
            let id = items[0].id.clone();
            act(&mut items, action, json!({ "id": id })).unwrap();
            assert_eq!(items.len(), 1);
            assert!(act(&mut items, action, json!({ "id": id })).is_err());
        }
    }

    #[test]
    fn refuses_bad_input() {
        let mut items = Vec::new();
        for payload in [
            json!({ "text": "  ", "at": NOW }),
            json!({ "at": NOW }),
            json!({ "text": "x" }),
            json!({ "text": "x", "at": "tomorrow" }),
            json!({ "text": "x", "at": -1 }),
            json!({ "text": "x", "at": 1e300 }),
        ] {
            assert!(
                act(&mut items, "add", payload.clone()).is_err(),
                "{payload}"
            );
        }
        assert!(act(&mut items, "nope", json!({ "id": "a" })).is_err());
        assert!(items.is_empty());
    }
}
