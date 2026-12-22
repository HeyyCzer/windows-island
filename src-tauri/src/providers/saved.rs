//! Small JSON files in the app data folder holding what the user typed or
//! started (reminders, tasks, a running timer). Written to a temporary file
//! first, so a crash never leaves half a file. A damaged one is kept aside, and
//! one that can't be read right now is left alone, never overwritten.

use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use serde::Serialize;
use serde::de::DeserializeOwned;
use tauri::{AppHandle, Manager};

use super::now_ms;

pub fn path(app: &AppHandle, name: &str) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join(name)
}

/// What the file holds; the default when there's none, or when it was damaged
/// and is now kept aside. An error means it may still hold something (another
/// program has it open, say): it must not be written over.
fn read<T: DeserializeOwned + Default>(path: &Path) -> Result<T, String> {
    let bytes = match std::fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(T::default()),
        Err(e) => return Err(format!("can't read {}: {e}", path.display())),
    };
    let error = match serde_json::from_slice(&bytes) {
        Ok(value) => return Ok(value),
        Err(e) => e,
    };
    let aside = free_backup(path);
    std::fs::rename(path, &aside)
        .map_err(|e| format!("{} is damaged ({error}), not moved: {e}", path.display()))?;
    log::warn!(
        "{} is damaged ({error}), kept as {}",
        path.display(),
        aside.display()
    );
    Ok(T::default())
}

/// For what can be started again (a countdown): tries for a second, then goes
/// on with the default. It blocks, so not for the thread providers start on.
pub fn load_or_default<T: DeserializeOwned + Default>(path: &Path) -> T {
    const TRIES: u32 = 5;
    for attempt in 1..=TRIES {
        match read(path) {
            Ok(value) => return value,
            Err(e) if attempt == TRIES => log::warn!("{e}"),
            Err(_) => std::thread::sleep(Duration::from_millis(250)),
        }
    }
    T::default()
}

/// `<file>.bak`, or a numbered one: an earlier backup isn't replaced either.
fn free_backup(path: &Path) -> PathBuf {
    let name = |suffix: String| {
        let mut name = path.as_os_str().to_owned();
        name.push(suffix);
        PathBuf::from(name)
    };
    let mut backup = name(".bak".into());
    let mut n = 2;
    while backup.exists() {
        backup = name(format!(".{n}.bak"));
        n += 1;
    }
    backup
}

pub fn save(path: &Path, value: &impl Serialize) -> Result<(), String> {
    write(path, value).inspect_err(|e| log::warn!("{e}"))
}

fn write(path: &Path, value: &impl Serialize) -> Result<(), String> {
    let write = || -> std::io::Result<()> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        let mut file = std::fs::File::create(&tmp)?;
        file.write_all(&serde_json::to_vec_pretty(value)?)?;
        // On the disk before it takes the old file's place.
        file.sync_all()?;
        drop(file);
        std::fs::rename(&tmp, path)
    };
    write().map_err(|e| format!("can't save {}: {e}", path.display()))
}

/// Unique within a list: the time it was made plus a counter for the same ms.
pub fn new_id() -> String {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let n = NEXT.fetch_add(1, Ordering::Relaxed);
    format!("{:x}-{n:x}", now_ms())
}

/// Text the user typed: trimmed, 1 to 200 characters.
pub fn clean_text(text: &str) -> Result<String, String> {
    let text = text.trim();
    match text.chars().count() {
        0 => Err("the text is empty".into()),
        1..=200 => Ok(text.to_string()),
        _ => Err("the text is longer than 200 characters".into()),
    }
}

/// How a list and its file compare.
#[derive(Clone, Copy, PartialEq)]
enum Sync {
    /// Not read yet: the file may hold items this list doesn't know.
    Unread,
    Saved,
    /// The list has changes the file doesn't.
    Unsaved,
}

struct Items<T> {
    items: Vec<T>,
    sync: Sync,
}

/// A list kept in one of these files. While the file can't be read, changes
/// are refused, so it's never replaced by a list that misses its items.
pub struct List<T> {
    path: PathBuf,
    inner: Mutex<Items<T>>,
}

impl<T: Clone + PartialEq + Serialize + DeserializeOwned> List<T> {
    /// Tries the file once. If that fails, every later change tries again; see
    /// [`List::in_sync`].
    pub fn load(path: PathBuf) -> Self {
        let mut inner = Items {
            items: Vec::new(),
            sync: Sync::Unread,
        };
        match read(&path) {
            Ok(items) => {
                inner.items = items;
                inner.sync = Sync::Saved;
            }
            Err(e) => log::warn!("{e}; trying again"),
        }
        Self {
            path,
            inner: Mutex::new(inner),
        }
    }

    /// Reads the list while nothing else can change it.
    pub fn with<R>(&self, read: impl FnOnce(&[T]) -> R) -> R {
        read(&self.inner.lock().unwrap().items)
    }

    /// False while the file still has to be read or written: call
    /// [`List::keep`] again in a while.
    pub fn in_sync(&self) -> bool {
        self.inner.lock().unwrap().sync == Sync::Saved
    }

    /// Changes the list, saves it, then shows it with `publish` (still locked,
    /// so states go out in order). If `change` or saving fails, nothing changes.
    pub fn edit<R>(
        &self,
        change: impl FnOnce(&mut Vec<T>) -> Result<R, String>,
        publish: impl Fn(&[T]),
    ) -> Result<R, String> {
        self.apply(change, publish, true)
    }

    /// The same for what has to show even if it can't be saved: what time
    /// brings, and the answer to it. The next call saves it.
    pub fn keep<R>(
        &self,
        change: impl FnOnce(&mut Vec<T>) -> Result<R, String>,
        publish: impl Fn(&[T]),
    ) -> Result<R, String> {
        self.apply(change, publish, false)
    }

    fn apply<R>(
        &self,
        change: impl FnOnce(&mut Vec<T>) -> Result<R, String>,
        publish: impl Fn(&[T]),
        must_save: bool,
    ) -> Result<R, String> {
        let mut inner = self.inner.lock().unwrap();
        if inner.sync == Sync::Unread {
            inner.items = read(&self.path)?;
            inner.sync = Sync::Saved;
            publish(&inner.items);
        }
        let mut next = inner.items.clone();
        let result = change(&mut next)?;
        let changed = next != inner.items;
        if !changed && inner.sync == Sync::Saved {
            return Ok(result);
        }
        match write(&self.path, &next) {
            Ok(()) => inner.sync = Sync::Saved,
            Err(e) => {
                // Once, not on every new attempt.
                if inner.sync == Sync::Saved {
                    log::warn!("{e}");
                }
                if must_save && changed {
                    return Err(e);
                }
                inner.sync = Sync::Unsaved;
            }
        }
        if changed {
            inner.items = next;
            publish(&inner.items);
        }
        Ok(result)
    }
}

#[cfg(test)]
pub mod tests {
    use std::cell::RefCell;
    use std::os::windows::fs::OpenOptionsExt;

    use super::*;

    /// A fresh folder for one test, removed at the end.
    pub struct TempDir(pub PathBuf);

    impl TempDir {
        pub fn new() -> Self {
            let name = format!("island-saved-{}-{}", std::process::id(), new_id());
            let dir = std::env::temp_dir().join(name);
            std::fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn push(list: &List<u32>, n: u32) -> Result<(), String> {
        list.edit(
            |l| {
                l.push(n);
                Ok(())
            },
            |_| {},
        )
    }

    #[test]
    fn keeps_a_list_across_restarts() {
        let dir = TempDir::new();
        // The folder may not exist yet either.
        let path = dir.0.join("new").join("list.json");
        let list = List::<u32>::load(path.clone());
        assert!(list.with(<[u32]>::is_empty));
        push(&list, 1).unwrap();
        push(&list, 2).unwrap();
        assert_eq!(
            List::<u32>::load(path.clone()).with(<[u32]>::to_vec),
            [1, 2]
        );
        assert_eq!(
            std::fs::read_dir(path.parent().unwrap()).unwrap().count(),
            1,
            "no temporary file left behind"
        );
    }

    #[test]
    fn damaged_files_are_kept_aside() {
        let dir = TempDir::new();
        let path = dir.0.join("list.json");
        for (text, backup) in [("[1, 2", "list.json.bak"), ("{}", "list.json.2.bak")] {
            std::fs::write(&path, text).unwrap();
            let list = List::<u32>::load(path.clone());
            assert!(list.with(<[u32]>::is_empty));
            push(&list, 3).unwrap();
            assert_eq!(std::fs::read_to_string(dir.0.join(backup)).unwrap(), text);
        }
        assert_eq!(List::<u32>::load(path).with(<[u32]>::to_vec), [3]);
    }

    #[test]
    fn failed_changes_leave_the_list_alone() {
        let dir = TempDir::new();
        let path = dir.0.join("list.json");
        let list = List::<u32>::load(path.clone());
        let refused = list.edit(
            |l| {
                l.push(1);
                Err::<(), _>("no".to_string())
            },
            |_| panic!("nothing to publish"),
        );
        assert!(refused.is_err());
        // A folder in the file's place: it can't be saved.
        std::fs::create_dir(&path).unwrap();
        assert!(push(&list, 1).is_err());
        assert!(list.with(<[u32]>::is_empty));
        assert!(list.in_sync());
        // What time brings shows anyway, and is saved once that works again.
        let shown = RefCell::new(Vec::new());
        let show = |l: &[u32]| *shown.borrow_mut() = l.to_vec();
        list.keep(
            |l| {
                l.push(7);
                Ok(())
            },
            show,
        )
        .unwrap();
        assert_eq!(*shown.borrow(), [7]);
        assert!(!list.in_sync());
        assert!(push(&list, 8).is_err());
        assert_eq!(list.with(<[u32]>::to_vec), [7]);
        std::fs::remove_dir(&path).unwrap();
        list.keep(|_| Ok(()), |_| panic!("nothing new to show"))
            .unwrap();
        assert!(list.in_sync());
        assert_eq!(List::<u32>::load(path).with(<[u32]>::to_vec), [7]);
    }

    #[test]
    fn a_file_in_use_is_neither_moved_nor_replaced() {
        let dir = TempDir::new();
        let path = dir.0.join("list.json");
        std::fs::write(&path, "[1, 2]").unwrap();
        // As a backup or an antivirus may hold it.
        let lock = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(0)
            .open(&path)
            .unwrap();
        let list = List::<u32>::load(path.clone());
        assert!(!list.in_sync());
        assert!(push(&list, 3).is_err());
        assert!(list.keep(|_| Ok(()), |_| panic!("not read yet")).is_err());
        drop(lock);
        assert_eq!(std::fs::read_dir(&dir.0).unwrap().count(), 1);
        // Shown as soon as it can be read, even if nothing else changes.
        let shown = RefCell::new(Vec::new());
        list.keep(|_| Ok(()), |l| *shown.borrow_mut() = l.to_vec())
            .unwrap();
        assert_eq!(*shown.borrow(), [1, 2]);
        push(&list, 3).unwrap();
        assert_eq!(List::<u32>::load(path).with(<[u32]>::to_vec), [1, 2, 3]);
    }

    #[test]
    fn a_damaged_file_that_cannot_be_moved_is_not_replaced() {
        let dir = TempDir::new();
        let path = dir.0.join("list.json");
        std::fs::write(&path, "[1, 2").unwrap();
        // Others may read it, but not move or write it.
        let lock = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&path)
            .unwrap();
        let list = List::<u32>::load(path.clone());
        assert!(push(&list, 3).is_err());
        drop(lock);
        push(&list, 3).unwrap();
        let backup = std::fs::read_to_string(dir.0.join("list.json.bak"));
        assert_eq!(backup.unwrap(), "[1, 2");
    }

    #[test]
    fn cleans_text() {
        assert_eq!(clean_text("  call mom \n").as_deref(), Ok("call mom"));
        assert!(clean_text(" \t ").is_err());
        assert!(clean_text(&"é".repeat(200)).is_ok());
        assert!(clean_text(&"é".repeat(201)).is_err());
    }

    #[test]
    fn ids_are_unique() {
        assert_ne!(new_id(), new_id());
    }
}
