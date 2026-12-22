//! A simple to-do list, persisted in the app data folder as `tasks.json`.
//! Kept in the order tasks were added; the frontend sorts and groups them.

use std::sync::{Arc, OnceLock};
use std::time::Duration;

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::{Provider, now_ms, saved};
use crate::hub::Hub;

pub const ID: &str = "tasks";
/// Between attempts to read a list that another program has open.
const RETRY: Duration = Duration::from_secs(2);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum Priority {
    #[default]
    None,
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Task {
    id: String,
    title: String,
    /// Local date, `YYYY-MM-DD`.
    due: Option<String>,
    priority: Priority,
    done: bool,
    created_at: u64,
    done_at: Option<u64>,
}

struct Ctx {
    hub: Arc<Hub>,
    list: saved::List<Task>,
}

impl Ctx {
    fn publish(&self, items: &[Task]) {
        self.hub.publish(ID, json!({ "items": items }));
    }
}

fn apply(items: &mut Vec<Task>, action: &str, payload: &Value, now: u64) -> Result<(), String> {
    match action {
        "add" => {
            items.push(Task {
                id: saved::new_id(),
                title: title(&payload["title"])?,
                due: due(&payload["due"])?,
                priority: match &payload["priority"] {
                    Value::Null => Priority::None,
                    v => priority(v)?,
                },
                done: false,
                created_at: now,
                done_at: None,
            });
            return Ok(());
        }
        "clearDone" => {
            items.retain(|t| !t.done);
            return Ok(());
        }
        _ => {}
    }

    let id = payload["id"].as_str().ok_or("missing 'id'")?;
    let index = items
        .iter()
        .position(|t| t.id == id)
        .ok_or("no such task")?;
    let task = &mut items[index];
    match action {
        "update" => {
            if !payload["title"].is_null() {
                task.title = title(&payload["title"])?;
            }
            // `null` clears the date; left out, it stays.
            if let Some(date) = payload.get("due") {
                task.due = due(date)?;
            }
            if !payload["priority"].is_null() {
                task.priority = priority(&payload["priority"])?;
            }
        }
        "toggle" => {
            task.done = !task.done;
            task.done_at = task.done.then_some(now);
        }
        "remove" => {
            items.remove(index);
        }
        _ => return Err(format!("{ID}: unknown action '{action}'")),
    }
    Ok(())
}

fn title(value: &Value) -> Result<String, String> {
    saved::clean_text(value.as_str().ok_or("missing 'title'")?)
}

fn due(value: &Value) -> Result<Option<String>, String> {
    if value.is_null() {
        return Ok(None);
    }
    value
        .as_str()
        // Written back the same: chrono alone also takes "2026-1-5".
        .filter(|s| {
            NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .is_ok_and(|d| d.format("%Y-%m-%d").to_string() == *s)
        })
        .map(|s| Some(s.to_string()))
        .ok_or_else(|| "'due' must be a date like 2026-01-31".into())
}

fn priority(value: &Value) -> Result<Priority, String> {
    Priority::deserialize(value).map_err(|_| "unknown priority".into())
}

#[derive(Default)]
pub struct TasksProvider {
    ctx: OnceLock<Ctx>,
}

impl Provider for TasksProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let list = saved::List::load(saved::path(hub.app(), "tasks.json"));
        let ctx = self.ctx.get_or_init(|| Ctx { hub, list });
        if ctx.list.in_sync() {
            ctx.list.with(|items| ctx.publish(items));
            return;
        }
        // Another program has the file open: show the list once it lets go.
        std::thread::spawn(move || {
            while let Some(ctx) = self.ctx.get()
                && ctx
                    .list
                    .keep(|_| Ok(()), |items| ctx.publish(items))
                    .is_err()
            {
                std::thread::sleep(RETRY);
            }
        });
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self.ctx.get().ok_or("tasks not started")?;
        ctx.list.edit(
            |items| apply(items, action, &payload, now_ms()),
            |items| ctx.publish(items),
        )?;
        Ok(Value::Null)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_700_000_000_000;

    fn act(items: &mut Vec<Task>, action: &str, payload: Value) -> Result<(), String> {
        apply(items, action, &payload, NOW)
    }

    #[test]
    fn matches_the_frontend_shape() {
        let mut items = Vec::new();
        let payload = json!({ "title": " Pay rent ", "due": "2026-12-31", "priority": "high" });
        act(&mut items, "add", payload).unwrap();
        act(&mut items, "add", json!({ "title": "x" })).unwrap();
        assert_eq!(
            serde_json::to_value(&items).unwrap(),
            json!([
                {
                    "id": items[0].id, "title": "Pay rent", "due": "2026-12-31",
                    "priority": "high", "done": false, "createdAt": NOW, "doneAt": null,
                },
                {
                    "id": items[1].id, "title": "x", "due": null,
                    "priority": "none", "done": false, "createdAt": NOW, "doneAt": null,
                },
            ])
        );
    }

    #[test]
    fn refuses_bad_input() {
        let mut items = Vec::new();
        for payload in [
            json!({}),
            json!({ "title": " " }),
            json!({ "title": "x".repeat(201) }),
            json!({ "title": "x", "due": "2026-02-30" }),
            json!({ "title": "x", "due": "2026-1-5" }),
            json!({ "title": "x", "due": "31/12/2026" }),
            json!({ "title": "x", "due": "" }),
            json!({ "title": "x", "due": 20261231 }),
            json!({ "title": "x", "priority": "urgent" }),
        ] {
            assert!(
                act(&mut items, "add", payload.clone()).is_err(),
                "{payload}"
            );
        }
        assert!(items.is_empty());
        act(
            &mut items,
            "add",
            json!({ "title": "x", "due": "2028-02-29" }),
        )
        .unwrap();
    }

    #[test]
    fn updates_only_what_is_given() {
        let mut items = Vec::new();
        let payload = json!({ "title": "x", "due": "2026-12-31", "priority": "low" });
        act(&mut items, "add", payload).unwrap();
        let id = items[0].id.clone();
        act(&mut items, "update", json!({ "id": id, "title": "y" })).unwrap();
        assert_eq!(items[0].title, "y");
        assert_eq!(items[0].due.as_deref(), Some("2026-12-31"));
        assert_eq!(items[0].priority, Priority::Low);
        let payload = json!({ "id": id, "due": null, "priority": "medium" });
        act(&mut items, "update", payload).unwrap();
        assert_eq!(
            (&items[0].due, items[0].priority),
            (&None, Priority::Medium)
        );
        assert!(act(&mut items, "update", json!({ "id": id, "due": "soon" })).is_err());
        assert!(act(&mut items, "update", json!({ "id": "?", "title": "z" })).is_err());
    }

    #[test]
    fn toggles_clears_and_removes() {
        let mut items = Vec::new();
        for title in ["a", "b", "c"] {
            act(&mut items, "add", json!({ "title": title })).unwrap();
        }
        let ids: Vec<String> = items.iter().map(|t| t.id.clone()).collect();
        act(&mut items, "toggle", json!({ "id": ids[0] })).unwrap();
        assert_eq!((items[0].done, items[0].done_at), (true, Some(NOW)));
        act(&mut items, "toggle", json!({ "id": ids[0] })).unwrap();
        assert_eq!((items[0].done, items[0].done_at), (false, None));
        act(&mut items, "toggle", json!({ "id": ids[1] })).unwrap();
        act(&mut items, "clearDone", Value::Null).unwrap();
        assert_eq!(items.len(), 2);
        act(&mut items, "remove", json!({ "id": ids[2] })).unwrap();
        assert_eq!(items[0].title, "a");
        assert!(act(&mut items, "nope", json!({ "id": ids[0] })).is_err());
    }
}
