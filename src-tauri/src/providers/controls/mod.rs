//! Quick controls: Bluetooth (paired devices, pairing new ones), the
//! brightness of every display and a laptop's battery.
//!
//! Nothing runs while the panel is closed: the UI says which page is on
//! screen (`watch`) and only then are devices read.

mod bluetooth;
mod brightness;
mod radio;

use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::Manager;
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx};

use self::bluetooth::BluetoothState;
use self::brightness::Display;
use super::Provider;
use super::activities::battery::{self, Battery};
use crate::hub::Hub;
use crate::settings::{self, Settings};

pub const ID: &str = "controls";
const BLUETOOTH_KEY: &str = "controls.bluetooth";
const BRIGHTNESS_KEY: &str = "controls.brightness";
const BATTERY_KEY: &str = "controls.battery";
/// Devices are read again this often while the panel is open.
const POLL: Duration = Duration::from_millis(2500);
/// While searching for new Bluetooth devices, so they show up as found.
const SEARCH_POLL: Duration = Duration::from_millis(800);

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct ControlsState {
    /// `None` until first read.
    bluetooth: Option<BluetoothState>,
    displays: Option<Vec<Display>>,
    /// `None` on a desktop, too.
    battery: Option<Battery>,
}

/// The part of the panel on screen.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Page {
    Home,
    Bluetooth,
}

impl Page {
    fn parse(value: &Value) -> Option<Self> {
        match value.as_str()? {
            "home" => Some(Self::Home),
            "bluetooth" => Some(Self::Bluetooth),
            _ => None,
        }
    }
}

struct Ctx {
    hub: Arc<Hub>,
    state: Mutex<ControlsState>,
    page: Mutex<Option<Page>>,
    /// Reads everything again now.
    wake: Sender<()>,
    displays: Sender<brightness::Command>,
    search: Mutex<Option<bluetooth::Search>>,
    pairing: Mutex<Option<bluetooth::Pairing>>,
    /// Answers the PIN question of the pairing in progress.
    pin_answer: Mutex<Option<Sender<bool>>>,
}

impl Ctx {
    fn on(&self, key: &str) -> bool {
        self.hub
            .app()
            .state::<Settings>()
            .get(key)
            .and_then(|v| v.as_bool())
            .unwrap_or(true)
    }

    fn update(&self, change: impl FnOnce(&mut ControlsState)) {
        let state = {
            let mut state = self.state.lock().unwrap();
            change(&mut state);
            state.clone()
        };
        self.hub.publish(ID, &state);
    }

    fn refresh(&self) {
        let _ = self.wake.send(());
    }

    fn set_pairing(&self, pairing: Option<bluetooth::Pairing>) {
        *self.pairing.lock().unwrap() = pairing.clone();
        self.update(|s| {
            if let Some(bluetooth) = &mut s.bluetooth {
                bluetooth.pairing = pairing;
            }
        });
    }
}

fn run(ctx: Arc<Ctx>, wake: Receiver<()>) {
    init_com();
    let mut batteries = bluetooth::Batteries::default();
    loop {
        let page = *ctx.page.lock().unwrap();
        let Some(page) = page else {
            ctx.search.lock().unwrap().take();
            if wake.recv().is_err() {
                return;
            }
            continue;
        };

        if ctx.on(BATTERY_KEY) {
            let battery = battery::read();
            ctx.update(|s| s.battery = battery);
        }

        let mut searching = false;
        if ctx.on(BLUETOOTH_KEY) {
            let found = {
                let mut search = ctx.search.lock().unwrap();
                if page != Page::Bluetooth || search.as_ref().is_some_and(|s| s.is_over()) {
                    search.take();
                }
                searching = search.is_some();
                search.as_ref().map(|s| s.found()).unwrap_or_default()
            };
            let mut bluetooth = bluetooth::read(&mut batteries);
            bluetooth.searching = searching;
            bluetooth.found = found;
            bluetooth.pairing = ctx.pairing.lock().unwrap().clone();
            ctx.update(|s| s.bluetooth = Some(bluetooth));
        } else {
            // Turned off in the settings while looking for devices.
            ctx.search.lock().unwrap().take();
        }

        let _ = wake.recv_timeout(if searching { SEARCH_POLL } else { POLL });
        // Several requests at once are one read.
        while wake.try_recv().is_ok() {}
    }
}

fn init_com() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

#[derive(Default)]
pub struct ControlsProvider {
    ctx: Mutex<Option<Arc<Ctx>>>,
}

impl Provider for ControlsProvider {
    fn id(&self) -> &'static str {
        ID
    }

    fn start(self: Arc<Self>, hub: Arc<Hub>) {
        let (wake, woken) = mpsc::channel();
        let (displays, display_commands) = mpsc::channel();
        let ctx = Arc::new(Ctx {
            hub,
            state: Mutex::default(),
            page: Mutex::default(),
            wake,
            displays,
            search: Mutex::default(),
            pairing: Mutex::default(),
            pin_answer: Mutex::default(),
        });
        *self.ctx.lock().unwrap() = Some(ctx.clone());
        // Known before the panel first opens, so it opens at its final height.
        ctx.update(|s| s.battery = battery::read());

        let publisher = ctx.clone();
        std::thread::spawn(move || {
            brightness::run(display_commands, move |displays| {
                publisher.update(|s| s.displays = Some(displays));
            });
        });
        std::thread::spawn(move || run(ctx, woken));
    }

    fn action(&self, action: &str, payload: Value) -> Result<Value, String> {
        let ctx = self
            .ctx
            .lock()
            .unwrap()
            .clone()
            .ok_or("controls not started")?;
        init_com();
        let id = || payload["id"].as_str().ok_or("controls: no id");
        let on = || payload["on"].as_bool().ok_or("controls: no state");
        let result = match action {
            // The page on screen, `null` once the panel is gone.
            "watch" => {
                let page = Page::parse(&payload);
                let before = std::mem::replace(&mut *ctx.page.lock().unwrap(), page);
                if page.is_none() {
                    let _ = ctx.displays.send(brightness::Command::Release);
                } else if before.is_none() && ctx.on(BRIGHTNESS_KEY) {
                    let _ = ctx.displays.send(brightness::Command::Read);
                }
                Ok(())
            }
            // `{ id, level }`, in percent.
            "brightness" => {
                let level = payload["level"].as_u64().ok_or("controls: no level")?;
                ctx.displays
                    .send(brightness::Command::Set {
                        id: id()?.to_string(),
                        level: level.min(100) as u32,
                    })
                    .map_err(|e| e.to_string())
            }
            "bluetoothRadio" => radio::set(on()?),
            // `{ id, on }`: connects or disconnects a paired device.
            "bluetoothConnect" => bluetooth::connect(id()?, on()?),
            "bluetoothSearch" => {
                let search = if on()? {
                    Some(bluetooth::Search::start().map_err(|e| e.to_string())?)
                } else {
                    None
                };
                *ctx.search.lock().unwrap() = search;
                Ok(())
            }
            "bluetoothPair" => pair(&ctx, id()?),
            // `{ on }`: whether the PIN on both screens is the same.
            "bluetoothPin" => {
                if let Some(answer) = ctx.pin_answer.lock().unwrap().take() {
                    let _ = answer.send(on()?);
                }
                Ok(())
            }
            "openSettings" => {
                settings::open_url("ms-settings:bluetooth");
                Ok(())
            }
            _ => return Err(format!("{ID}: unknown action '{action}'")),
        };
        ctx.refresh();
        result.map(|()| Value::Null)
    }
}

fn pair(ctx: &Arc<Ctx>, id: &str) -> Result<(), String> {
    let device = ctx
        .search
        .lock()
        .unwrap()
        .as_ref()
        .and_then(|s| s.device(id))
        .ok_or("gone")?;
    let asking = ctx.clone();
    let result = bluetooth::pair(&device, move |pairing| {
        let (answer, answered) = mpsc::channel();
        *asking.pin_answer.lock().unwrap() = Some(answer);
        asking.set_pairing(Some(pairing));
        answered
    });
    ctx.pin_answer.lock().unwrap().take();
    ctx.set_pairing(None);
    result
}
