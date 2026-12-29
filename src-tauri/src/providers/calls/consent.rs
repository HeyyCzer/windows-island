//! When an app started using the microphone, from the log Windows keeps for
//! its privacy indicator (Settings → Privacy & security → Microphone → Recent
//! activity): one key per app, with `LastUsedTimeStart` and
//! `LastUsedTimeStop` as FILETIMEs, the stop being 0 while it is in use.
//!
//! The log can't tell on its own who is recording: an app that quits or
//! updates mid-call never gets its stop written, and stays "in use" there.

use std::path::Path;

use windows::Win32::Foundation::CloseHandle;
use windows::Win32::Storage::Packaging::Appx::GetPackageFamilyName;
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_QWORD, RegGetValueW};
use windows::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
use windows::core::{HSTRING, PWSTR};

const ROOT: &str =
    r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
/// 1601-01-01 (FILETIME's epoch) → 1970-01-01, in ms.
const EPOCH_GAP_MS: u64 = 11_644_473_600_000;

/// Unix ms the app (process `pid`, running `exe`) started its current use
/// of the microphone, if Windows logged it as still going on.
pub fn in_use_since(pid: u32, exe: &Path) -> Option<u64> {
    let key = match package_family(pid) {
        Some(family) => format!(r"{ROOT}\{family}"),
        None => format!(r"{ROOT}\NonPackaged\{}", key_name(exe)),
    };
    let start = qword(&key, "LastUsedTimeStart")?;
    let stop = qword(&key, "LastUsedTimeStop")?;
    (stop == 0 && start > 0).then(|| filetime_ms(start))
}

/// Desktop apps are logged under their exe path with `#` for `\`.
fn key_name(exe: &Path) -> String {
    exe.to_string_lossy().replace('\\', "#")
}

fn filetime_ms(filetime: u64) -> u64 {
    (filetime / 10_000).saturating_sub(EPOCH_GAP_MS)
}

fn qword(key: &str, value: &str) -> Option<u64> {
    let mut data = 0u64;
    let mut size = size_of::<u64>() as u32;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from(key),
            &HSTRING::from(value),
            RRF_RT_REG_QWORD,
            None,
            Some(&raw mut data as *mut _),
            Some(&mut size),
        )
    }
    .ok()
    .ok()?;
    Some(data)
}

/// Store apps (and the WebView2 processes they start) run as a package, and
/// are logged under its family name.
fn package_family(pid: u32) -> Option<String> {
    unsafe {
        let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 256];
        let mut len = buf.len() as u32;
        let found = GetPackageFamilyName(process, &mut len, Some(PWSTR(buf.as_mut_ptr())));
        let _ = CloseHandle(process);
        found.ok().ok()?;
        // `len` counts the terminating null.
        Some(String::from_utf16_lossy(
            &buf[..(len as usize).saturating_sub(1)],
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_apps_are_keyed_by_path() {
        let exe = Path::new(r"C:\Users\me\AppData\Local\Discord\app-1.0.9259\Discord.exe");
        assert_eq!(
            key_name(exe),
            "C:#Users#me#AppData#Local#Discord#app-1.0.9259#Discord.exe"
        );
    }

    #[test]
    fn filetimes_become_unix_ms() {
        // 2026-10-08 12:00:00 UTC
        assert_eq!(filetime_ms(134_359_344_000_000_000), 1_791_460_800_000);
        assert_eq!(filetime_ms(0), 0);
    }
}
