//! Display brightness. Monitors take it over DDC/CI (the commands their own
//! buttons use, sent through the video cable); a laptop's panel takes it
//! through WMI.
//!
//! A DDC command takes some 50 ms, so while a slider is dragged only the
//! latest level of each display is sent.

use std::collections::BTreeMap;
use std::sync::mpsc::Receiver;
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::Win32::Devices::Display::{
    DestroyPhysicalMonitors, GetMonitorBrightness, GetNumberOfPhysicalMonitorsFromHMONITOR,
    GetPhysicalMonitorsFromHMONITOR, PHYSICAL_MONITOR, SetMonitorBrightness,
};
use windows::Win32::Foundation::{LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW,
};
use windows::Win32::System::Com::{
    CLSCTX_INPROC_SERVER, CoCreateInstance, CoSetProxyBlanket, EOAC_NONE, RPC_C_AUTHN_LEVEL_CALL,
    RPC_C_IMP_LEVEL_IMPERSONATE,
};
use windows::Win32::System::Variant::VARIANT;
use windows::Win32::System::Wmi::{
    IWbemClassObject, IWbemLocator, IWbemServices, WBEM_FLAG_FORWARD_ONLY,
    WBEM_FLAG_RETURN_IMMEDIATELY, WBEM_INFINITE, WbemLocator,
};
use windows::core::{BOOL, BSTR, PCWSTR, Result, w};

/// Monitors miss a DDC command now and then.
const TRIES: u32 = 3;
const RETRY_AFTER: Duration = Duration::from_millis(60);
/// For a moment after a change, monitors still tell the level they had before.
const SETTLE: Duration = Duration::from_secs(5);
const PANEL_ID: &str = "panel";
const RPC_C_AUTHN_WINNT: u32 = 10;
const RPC_C_AUTHZ_NONE: u32 = 0;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Display {
    pub id: String,
    /// The monitor's model, when it tells.
    pub name: Option<String>,
    /// A laptop's own screen.
    pub built_in: bool,
    /// Percent.
    pub level: u32,
}

pub enum Command {
    Read,
    Set {
        id: String,
        level: u32,
    },
    /// The panel closed: let go of the monitors.
    Release,
}

/// A monitor that answers over DDC/CI.
struct Monitor {
    physical: PHYSICAL_MONITOR,
    min: u32,
    max: u32,
}

impl Drop for Monitor {
    fn drop(&mut self) {
        unsafe {
            let _ = DestroyPhysicalMonitors(&[self.physical]);
        }
    }
}

pub fn run(commands: Receiver<Command>, publish: impl Fn(Vec<Display>)) {
    super::init_com();
    let mut monitors: BTreeMap<String, Monitor> = BTreeMap::new();
    let mut displays: Vec<Display> = Vec::new();
    let mut sent = Sent::new();
    while let Ok(first) = commands.recv() {
        let mut levels: BTreeMap<String, u32> = BTreeMap::new();
        let mut next = Some(first);
        while let Some(command) = next {
            match command {
                Command::Read => {
                    monitors.clear();
                    displays = read(&mut monitors);
                    settle(&mut displays, &mut sent);
                    publish(displays.clone());
                }
                Command::Set { id, level } => {
                    levels.insert(id, level);
                }
                Command::Release => {
                    // The last level of a drag still has to arrive.
                    apply(&mut levels, &monitors, &mut displays, &mut sent);
                    monitors.clear();
                }
            }
            next = commands.try_recv().ok();
        }
        if !levels.is_empty() {
            apply(&mut levels, &monitors, &mut displays, &mut sent);
            publish(displays.clone());
        }
    }
}

fn apply(
    levels: &mut BTreeMap<String, u32>,
    monitors: &BTreeMap<String, Monitor>,
    displays: &mut [Display],
    sent: &mut Sent,
) {
    for (id, level) in std::mem::take(levels) {
        let done = if id == PANEL_ID {
            set_panel(level)
                .inspect_err(|e| log::warn!("controls: panel brightness: {e}"))
                .is_ok()
        } else {
            monitors.get(&id).is_some_and(|m| {
                let raw = to_raw(level, m.min, m.max);
                retry(|| unsafe { SetMonitorBrightness(handle(&m.physical), raw) != 0 })
            })
        };
        if done && let Some(display) = displays.iter_mut().find(|d| d.id == id) {
            display.level = level;
            sent.insert(id, (level, Instant::now()));
        }
    }
}

/// The last level each display took, and when.
type Sent = BTreeMap<String, (u32, Instant)>;

/// Puts the levels just sent over what the displays still tell.
fn settle(displays: &mut [Display], sent: &mut Sent) {
    sent.retain(|_, (_, at)| at.elapsed() < SETTLE);
    for display in displays {
        if let Some((level, _)) = sent.get(&display.id) {
            display.level = *level;
        }
    }
}

fn read(monitors: &mut BTreeMap<String, Monitor>) -> Vec<Display> {
    let mut out = Vec::new();
    match read_panel() {
        Ok(Some(level)) => out.push(Display {
            id: PANEL_ID.into(),
            name: None,
            built_in: true,
            level,
        }),
        Ok(None) => {}
        // "Not supported" on every desktop.
        Err(e) => log::debug!("controls: no panel brightness: {e}"),
    }
    for (gdi, physical) in physical_monitors() {
        let (mut min, mut current, mut max) = (0, 0, 0);
        let answered = retry(|| unsafe {
            GetMonitorBrightness(handle(&physical), &mut min, &mut current, &mut max) != 0
        });
        // Owned from here on, so it's let go of even when it doesn't answer.
        let monitor = Monitor { physical, min, max };
        if !answered || max <= min {
            continue;
        }
        let mut id = gdi.clone();
        while monitors.contains_key(&id) {
            id.push('+');
        }
        out.push(Display {
            id: id.clone(),
            name: crate::display::friendly_name(&gdi),
            built_in: false,
            level: to_percent(current, min, max),
        });
        monitors.insert(id, monitor);
    }
    out
}

/// `PHYSICAL_MONITOR` is packed: its handle has to be copied out.
fn handle(physical: &PHYSICAL_MONITOR) -> windows::Win32::Foundation::HANDLE {
    physical.hPhysicalMonitor
}

fn retry(mut command: impl FnMut() -> bool) -> bool {
    for attempt in 0..TRIES {
        if attempt > 0 {
            std::thread::sleep(RETRY_AFTER);
        }
        if command() {
            return true;
        }
    }
    false
}

fn to_percent(raw: u32, min: u32, max: u32) -> u32 {
    let range = f64::from(max.saturating_sub(min).max(1));
    (f64::from(raw.clamp(min, max) - min) * 100.0 / range).round() as u32
}

fn to_raw(percent: u32, min: u32, max: u32) -> u32 {
    let range = f64::from(max.saturating_sub(min));
    min + (f64::from(percent.min(100)) * range / 100.0).round() as u32
}

/// Every monitor with the name of its display (`\\.\DISPLAY1`).
fn physical_monitors() -> Vec<(String, PHYSICAL_MONITOR)> {
    unsafe extern "system" fn collect(
        monitor: HMONITOR,
        _: HDC,
        _: *mut RECT,
        list: LPARAM,
    ) -> BOOL {
        unsafe { (*(list.0 as *mut Vec<HMONITOR>)).push(monitor) };
        true.into()
    }

    let mut handles: Vec<HMONITOR> = Vec::new();
    let mut out = Vec::new();
    unsafe {
        let list = LPARAM(&raw mut handles as isize);
        let _ = EnumDisplayMonitors(None, None, Some(collect), list);
        for monitor in handles {
            let mut info = MONITORINFOEXW::default();
            info.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
            if !GetMonitorInfoW(monitor, (&raw mut info).cast::<MONITORINFO>()).as_bool() {
                continue;
            }
            let gdi = crate::display::from_wide(&info.szDevice);
            let mut count = 0;
            if GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, &mut count).is_err() || count == 0 {
                continue;
            }
            let mut physical = vec![PHYSICAL_MONITOR::default(); count as usize];
            if GetPhysicalMonitorsFromHMONITOR(monitor, &mut physical).is_ok() {
                out.extend(physical.into_iter().map(|p| (gdi.clone(), p)));
            }
        }
    }
    out
}

fn wmi() -> Result<IWbemServices> {
    unsafe {
        let locator: IWbemLocator = CoCreateInstance(&WbemLocator, None, CLSCTX_INPROC_SERVER)?;
        let none = BSTR::new();
        let services = locator.ConnectServer(
            &BSTR::from("root\\WMI"),
            &none,
            &none,
            &none,
            0,
            &none,
            None,
        )?;
        CoSetProxyBlanket(
            &services,
            RPC_C_AUTHN_WINNT,
            RPC_C_AUTHZ_NONE,
            None,
            RPC_C_AUTHN_LEVEL_CALL,
            RPC_C_IMP_LEVEL_IMPERSONATE,
            None,
            EOAC_NONE,
        )?;
        Ok(services)
    }
}

/// The first result of a WMI query.
fn first(services: &IWbemServices, query: &str) -> Result<Option<IWbemClassObject>> {
    unsafe {
        let results = services.ExecQuery(
            &BSTR::from("WQL"),
            &BSTR::from(query),
            WBEM_FLAG_FORWARD_ONLY | WBEM_FLAG_RETURN_IMMEDIATELY,
            None,
        )?;
        let mut objects = [None];
        let mut returned = 0;
        results
            .Next(WBEM_INFINITE, &mut objects, &mut returned)
            .ok()?;
        Ok(objects[0].take())
    }
}

fn property(object: &IWbemClassObject, name: PCWSTR) -> Result<VARIANT> {
    let mut value = VARIANT::default();
    unsafe { object.Get(name, 0, &mut value, None, None)? };
    Ok(value)
}

fn read_panel() -> Result<Option<u32>> {
    let services = wmi()?;
    let query = "SELECT CurrentBrightness FROM WmiMonitorBrightness WHERE Active = TRUE";
    let Some(panel) = first(&services, query)? else {
        return Ok(None);
    };
    let level = u32::try_from(&property(&panel, w!("CurrentBrightness"))?)?;
    Ok(Some(level.min(100)))
}

/// The arguments of `WmiSetBrightness`.
fn set_arguments(services: &IWbemServices, level: u32) -> Result<IWbemClassObject> {
    unsafe {
        let mut class = None;
        services.GetObject(
            &BSTR::from("WmiMonitorBrightnessMethods"),
            Default::default(),
            None,
            Some(&mut class),
            None,
        )?;
        let class = class.ok_or_else(windows::core::Error::empty)?;
        let mut signature = None;
        class.GetMethod(
            w!("WmiSetBrightness"),
            0,
            &mut signature,
            std::ptr::null_mut(),
        )?;
        let arguments = signature
            .ok_or_else(windows::core::Error::empty)?
            .SpawnInstance(0)?;
        arguments.Put(w!("Timeout"), 0, &VARIANT::from(0i32), 0)?;
        arguments.Put(w!("Brightness"), 0, &VARIANT::from(level.min(100) as u8), 0)?;
        Ok(arguments)
    }
}

fn set_panel(level: u32) -> Result<()> {
    let services = wmi()?;
    let query = "SELECT * FROM WmiMonitorBrightnessMethods WHERE Active = TRUE";
    let panel = first(&services, query)?.ok_or_else(windows::core::Error::empty)?;
    let path = BSTR::try_from(&property(&panel, w!("__PATH"))?)?;
    let arguments = set_arguments(&services, level)?;
    unsafe {
        services.ExecMethod(
            &path,
            &BSTR::from("WmiSetBrightness"),
            Default::default(),
            None,
            &arguments,
            None,
            None,
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_level_just_sent_wins_over_a_late_reading() {
        let display = |id: &str| Display {
            id: id.into(),
            name: None,
            built_in: false,
            level: 52,
        };
        let mut displays = [display("a"), display("b")];
        let old = Instant::now().checked_sub(SETTLE).unwrap();
        let mut sent = Sent::from([
            ("a".to_string(), (47, Instant::now())),
            ("b".to_string(), (47, old)),
        ]);
        settle(&mut displays, &mut sent);
        assert_eq!(displays.map(|d| d.level), [47, 52]);
        assert_eq!(sent.len(), 1);
    }

    #[test]
    fn percent_follows_the_monitors_own_range() {
        assert_eq!(to_percent(55, 0, 100), 55);
        assert_eq!(to_percent(0, 0, 100), 0);
        assert_eq!(to_percent(20, 20, 220), 0);
        assert_eq!(to_percent(120, 20, 220), 50);
        // A monitor that reports a value outside its own range.
        assert_eq!(to_percent(250, 0, 200), 100);
    }

    #[test]
    fn raw_levels_stay_in_range() {
        assert_eq!(to_raw(0, 20, 220), 20);
        assert_eq!(to_raw(50, 20, 220), 120);
        assert_eq!(to_raw(100, 20, 220), 220);
        assert_eq!(to_raw(180, 0, 100), 100);
        for percent in 0..=100 {
            assert_eq!(to_percent(to_raw(percent, 0, 255), 0, 255), percent);
        }
    }

    /// Reads this machine's displays: `cargo test --lib -- --ignored displays --nocapture`.
    #[test]
    #[ignore = "needs a real display"]
    fn displays_of_this_machine() {
        super::super::init_com();
        let mut monitors = BTreeMap::new();
        println!("{:#?}", read(&mut monitors));
        println!("panel: {:?}", read_panel());
        // Only builds the call: nothing changes.
        println!(
            "panel arguments: {:?}",
            wmi().and_then(|s| set_arguments(&s, 50)).map(|_| "ok")
        );
    }
}
