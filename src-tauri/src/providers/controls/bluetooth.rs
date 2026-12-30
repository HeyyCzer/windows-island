//! Bluetooth: the paired devices, connecting the audio ones, and pairing new
//! ones.
//!
//! Windows only lets a program connect audio devices (headphones, speakers):
//! their audio driver takes a "reconnect" request. Mice, controllers and the
//! like connect on their own when switched on, as in Windows' settings.

use std::collections::HashMap;
use std::sync::mpsc::Receiver;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use windows::Devices::Enumeration::{
    DeviceInformation, DeviceInformationCustomPairing, DeviceInformationKind,
    DeviceInformationUpdate, DevicePairingKinds, DevicePairingRequestedEventArgs,
    DevicePairingResultStatus, DeviceWatcher,
};
use windows::Foundation::TypedEventHandler;
use windows::Win32::Foundation::PROPERTYKEY;
use windows::Win32::Media::Audio::{
    DEVICE_STATE, DEVICE_STATE_ACTIVE, DEVICE_STATE_UNPLUGGED, IDeviceTopology, IMMDevice,
    IMMDeviceEnumerator, MMDeviceEnumerator, eAll,
};
use windows::Win32::Media::KernelStreaming::{
    IKsControl, KSIDENTIFIER, KSIDENTIFIER_0, KSIDENTIFIER_0_0, KSPROPSETID_BtAudio,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, CLSCTX_INPROC_SERVER, CoCreateInstance, CoTaskMemFree, STGM_READ,
};
use windows::Win32::System::Variant::VT_CLSID;
use windows::core::{GUID, HSTRING, Result};
use windows_collections::IIterable;

use super::radio;
use crate::providers::activities::bluetooth::{read_battery, value};

const CLASSIC: &str = "{e0cbf06c-cd8b-4647-bb8a-263b43f0f974}";
const LOW_ENERGY: &str = "{bb7bb05e-5972-42b5-94fc-76eaa7084d49}";
const IS_PAIRED: &str = "System.Devices.Aep.IsPaired";
const IS_CONNECTED: &str = "System.Devices.Aep.IsConnected";
const CONTAINER_ID: &str = "System.Devices.Aep.ContainerId";
const ADDRESS: &str = "System.Devices.Aep.DeviceAddress";
const MAJOR_CLASS: &str = "System.Devices.Aep.Bluetooth.Cod.Major";
const PKEY_CONTAINER_ID: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0x8c7ed206_3f8a_4827_b3ab_ae9e1faefc6c),
    pid: 2,
};
/// `KSPROPERTY_BTAUDIO` and `KSPROPERTY_TYPE_GET`, from ksmedia.h and ks.h.
const ONESHOT_RECONNECT: u32 = 0;
const ONESHOT_DISCONNECT: u32 = 1;
const TYPE_GET: u32 = 1;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(12);
const CONNECT_POLL: Duration = Duration::from_millis(500);
const BATTERY_EVERY: Duration = Duration::from_secs(60);
const SEARCH_FOR: Duration = Duration::from_secs(45);
/// How long the user has to compare the PINs.
const PIN_TIMEOUT: Duration = Duration::from_secs(40);

#[derive(Debug, Clone, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BluetoothState {
    pub available: bool,
    pub on: bool,
    /// Paired; the connected ones first.
    pub devices: Vec<Device>,
    pub searching: bool,
    /// Ready to pair, while searching.
    pub found: Vec<Found>,
    pub pairing: Option<Pairing>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Audio,
    Phone,
    Computer,
    /// Mice, keyboards, controllers.
    Input,
    Other,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub kind: Kind,
    pub connected: bool,
    /// Percent, when connected and it tells.
    pub battery: Option<u8>,
    #[serde(skip)]
    container: Option<GUID>,
    #[serde(skip)]
    address: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Found {
    pub id: String,
    pub name: String,
}

/// The PIN of the pairing in progress.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Pairing {
    pub id: String,
    pub pin: String,
    /// The user has to say it matches the device's; otherwise they type it there.
    pub confirm: bool,
}

/// Major class of a Bluetooth "Class of Device".
fn kind(major: Option<u16>) -> Kind {
    match major {
        Some(1) => Kind::Computer,
        Some(2) => Kind::Phone,
        Some(4) => Kind::Audio,
        Some(5) => Kind::Input,
        _ => Kind::Other,
    }
}

/// A device with both kinds of Bluetooth is paired twice under one address:
/// keep the classic entry, listed first, which knows what the device is.
fn merge(devices: Vec<Device>) -> Vec<Device> {
    let mut out: Vec<Device> = Vec::new();
    for device in devices {
        let same = out
            .iter_mut()
            .find(|d| d.address.is_some() && d.address == device.address);
        match same {
            Some(known) => known.connected |= device.connected,
            None => out.push(device),
        }
    }
    out.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    out
}

fn properties() -> IIterable<HSTRING> {
    IIterable::<HSTRING>::from(
        [IS_PAIRED, IS_CONNECTED, CONTAINER_ID, ADDRESS, MAJOR_CLASS]
            .map(HSTRING::from)
            .to_vec(),
    )
}

/// The query Windows itself uses (`BluetoothLEDevice::GetDeviceSelectorFromPairingState`).
/// Paired devices are known without looking around; new ones take an inquiry,
/// some 30 s of scanning the air.
fn query(protocol: &str, paired: bool) -> String {
    let (yes, no) = if paired {
        ("True", "False")
    } else {
        ("False", "True")
    };
    let boolean = "System.StructuredQueryType.Boolean";
    format!(
        "(System.Devices.Aep.ProtocolId:=\"{protocol}\" AND (System.Devices.Aep.IsPaired:={boolean}#{yes} OR System.Devices.Aep.Bluetooth.IssueInquiry:={boolean}#{no}))"
    )
}

fn paired() -> Result<Vec<Device>> {
    let mut out = Vec::new();
    for protocol in [CLASSIC, LOW_ENERGY] {
        let aqs = HSTRING::from(query(protocol, true));
        let found = DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(
            &aqs,
            &properties(),
            DeviceInformationKind::AssociationEndpoint,
        )?
        .join()?;
        for i in 0..found.Size()? {
            let info = found.GetAt(i)?;
            let props = info.Properties()?;
            let name = info.Name()?.to_string_lossy();
            // The query also lets through devices it merely remembers.
            let is_paired = value(&props, IS_PAIRED)
                .and_then(|v| v.GetBoolean().ok())
                .unwrap_or(false);
            if name.is_empty() || !is_paired {
                continue;
            }
            out.push(Device {
                id: info.Id()?.to_string_lossy(),
                name,
                kind: kind(value(&props, MAJOR_CLASS).and_then(|v| v.GetUInt16().ok())),
                connected: value(&props, IS_CONNECTED)
                    .and_then(|v| v.GetBoolean().ok())
                    .unwrap_or(false),
                battery: None,
                container: value(&props, CONTAINER_ID).and_then(|v| v.GetGuid().ok()),
                address: value(&props, ADDRESS)
                    .and_then(|v| v.GetString().ok())
                    .map(|a| a.to_string_lossy()),
            });
        }
    }
    Ok(merge(out))
}

/// Battery levels by device, read again now and then: each takes a while.
#[derive(Default)]
pub struct Batteries(HashMap<String, (Instant, Option<u8>)>);

impl Batteries {
    fn level(&mut self, device: &Device) -> Option<u8> {
        if !device.connected {
            self.0.remove(&device.id);
            return None;
        }
        match self.0.get(&device.id) {
            Some((read_at, level)) if read_at.elapsed() < BATTERY_EVERY => *level,
            _ => {
                let level = read_battery(device.container);
                self.0.insert(device.id.clone(), (Instant::now(), level));
                level
            }
        }
    }
}

pub fn read(batteries: &mut Batteries) -> BluetoothState {
    let Some(on) = radio::is_on() else {
        return BluetoothState::default();
    };
    let mut devices = paired().unwrap_or_else(|e| {
        log::debug!("controls: bluetooth: {e}");
        Vec::new()
    });
    for device in &mut devices {
        device.battery = batteries.level(device);
    }
    BluetoothState {
        available: true,
        on,
        devices,
        ..Default::default()
    }
}

/// Connects or disconnects a paired audio device, and waits until it has.
pub fn connect(id: &str, on: bool) -> std::result::Result<(), String> {
    let failed = |e: windows::core::Error| {
        log::warn!("controls: bluetooth connect: {e}");
        "failed".to_string()
    };
    let device = paired()
        .map_err(failed)?
        .into_iter()
        .find(|d| d.id == id)
        .ok_or("gone")?;
    let container = device.container.ok_or("unsupported")?;
    let request = if on {
        ONESHOT_RECONNECT
    } else {
        ONESHOT_DISCONNECT
    };
    if request_audio(container, request).map_err(failed)? == 0 {
        return Err("unsupported".into());
    }
    let deadline = Instant::now() + CONNECT_TIMEOUT;
    while Instant::now() < deadline {
        std::thread::sleep(CONNECT_POLL);
        let now = paired().map_err(failed)?;
        if now.iter().any(|d| d.id == id && d.connected == on) {
            return Ok(());
        }
    }
    Err("unreachable".into())
}

/// The audio endpoints (output, hands-free, microphone) of a device.
fn audio_endpoints(container: GUID) -> Result<Vec<IMMDevice>> {
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        // Those of a disconnected device are "unplugged".
        let states = DEVICE_STATE(DEVICE_STATE_ACTIVE.0 | DEVICE_STATE_UNPLUGGED.0);
        let endpoints = devices.EnumAudioEndpoints(eAll, states)?;
        let mut out = Vec::new();
        for i in 0..endpoints.GetCount()? {
            let endpoint = endpoints.Item(i)?;
            if container_of(&endpoint) == Some(container) {
                out.push(endpoint);
            }
        }
        Ok(out)
    }
}

fn container_of(endpoint: &IMMDevice) -> Option<GUID> {
    unsafe {
        let store = endpoint.OpenPropertyStore(STGM_READ).ok()?;
        let value = store.GetValue(&PKEY_CONTAINER_ID).ok()?;
        let inner = &value.Anonymous.Anonymous;
        (inner.vt == VT_CLSID)
            .then(|| inner.Anonymous.puuid.as_ref().copied())
            .flatten()
    }
}

/// Sends a request to the device's Bluetooth audio driver; returns how many
/// of its endpoints took it.
fn request_audio(container: GUID, request: u32) -> Result<usize> {
    let mut taken = 0;
    for endpoint in audio_endpoints(container)? {
        match request_endpoint(&endpoint, request) {
            Ok(()) => taken += 1,
            Err(e) => log::debug!("controls: bluetooth endpoint: {e}"),
        }
    }
    Ok(taken)
}

fn request_endpoint(endpoint: &IMMDevice, request: u32) -> Result<()> {
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let topology: IDeviceTopology = endpoint.Activate(CLSCTX_INPROC_SERVER, None)?;
        // What the endpoint is plugged into: the driver's own filter.
        let filter = topology.GetConnector(0)?.GetDeviceIdConnectedTo()?;
        let driver = devices.GetDevice(filter);
        CoTaskMemFree(Some(filter.0.cast()));
        let control: IKsControl = driver?.Activate(CLSCTX_INPROC_SERVER, None)?;
        let property = KSIDENTIFIER {
            Anonymous: KSIDENTIFIER_0 {
                Anonymous: KSIDENTIFIER_0_0 {
                    Set: KSPROPSETID_BtAudio,
                    Id: request,
                    Flags: TYPE_GET,
                },
            },
        };
        let mut returned = 0;
        control.KsProperty(
            &property,
            size_of::<KSIDENTIFIER>() as u32,
            std::ptr::null_mut(),
            0,
            &mut returned,
        )
    }
}

/// Looks for devices in pairing mode until dropped.
pub struct Search {
    watcher: DeviceWatcher,
    devices: Arc<Mutex<Vec<DeviceInformation>>>,
    started: Instant,
}

impl Drop for Search {
    fn drop(&mut self) {
        let _ = self.watcher.Stop();
    }
}

fn is(device: &DeviceInformation, id: &HSTRING) -> bool {
    device.Id().is_ok_and(|i| i == *id)
}

impl Search {
    pub fn start() -> Result<Self> {
        let aqs = HSTRING::from(format!(
            "{} OR {}",
            query(CLASSIC, false),
            query(LOW_ENERGY, false)
        ));
        let watcher = DeviceInformation::CreateWatcherWithKindAqsFilterAndAdditionalProperties(
            &aqs,
            &properties(),
            DeviceInformationKind::AssociationEndpoint,
        )?;
        let devices: Arc<Mutex<Vec<DeviceInformation>>> = Arc::default();

        let list = devices.clone();
        watcher.Added(&TypedEventHandler::<DeviceWatcher, DeviceInformation>::new(
            move |_, device| {
                if let Some(device) = device.as_ref() {
                    list.lock().unwrap().push(device.clone());
                }
                Ok(())
            },
        ))?;
        // Many low energy devices only tell their name a moment later.
        let list = devices.clone();
        watcher.Updated(
            &TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, update| {
                if let Some(update) = update.as_ref() {
                    let id = update.Id()?;
                    if let Some(device) = list.lock().unwrap().iter().find(|d| is(d, &id)) {
                        device.Update(update)?;
                    }
                }
                Ok(())
            }),
        )?;
        let list = devices.clone();
        watcher.Removed(
            &TypedEventHandler::<DeviceWatcher, DeviceInformationUpdate>::new(move |_, update| {
                if let Some(update) = update.as_ref() {
                    let id = update.Id()?;
                    list.lock().unwrap().retain(|d| !is(d, &id));
                }
                Ok(())
            }),
        )?;
        watcher.Start()?;
        Ok(Self {
            watcher,
            devices,
            started: Instant::now(),
        })
    }

    pub fn is_over(&self) -> bool {
        self.started.elapsed() >= SEARCH_FOR
    }

    /// What turned up so far, leaving out what can't be named or paired.
    pub fn found(&self) -> Vec<Found> {
        let devices = self.devices.lock().unwrap().clone();
        let mut out: Vec<Found> = Vec::new();
        for device in devices {
            let (Ok(id), Ok(name)) = (device.Id(), device.Name()) else {
                continue;
            };
            let can_pair = device.Pairing().and_then(|p| p.CanPair()).unwrap_or(false);
            let name = name.to_string_lossy();
            // Both kinds of Bluetooth of one device: the first is enough.
            if !can_pair || name.trim().is_empty() || out.iter().any(|f| f.name == name) {
                continue;
            }
            out.push(Found {
                id: id.to_string_lossy(),
                name,
            });
        }
        out
    }

    pub fn device(&self, id: &str) -> Option<DeviceInformation> {
        let id = HSTRING::from(id);
        let devices = self.devices.lock().unwrap();
        devices.iter().find(|d| is(d, &id)).cloned()
    }
}

/// Pairs a device found by a search. `ask` shows its PIN and returns where
/// the user's answer arrives.
pub fn pair(
    device: &DeviceInformation,
    ask: impl Fn(Pairing) -> Receiver<bool> + Send + Sync + 'static,
) -> std::result::Result<(), String> {
    let run = || -> Result<DevicePairingResultStatus> {
        let id = device.Id()?.to_string_lossy();
        let pairing = device.Pairing()?.Custom()?;
        pairing.PairingRequested(&TypedEventHandler::<
            DeviceInformationCustomPairing,
            DevicePairingRequestedEventArgs,
        >::new(move |_, request| {
            let Some(request) = request.as_ref() else {
                return Ok(());
            };
            let pin = |confirm: bool| -> Result<Pairing> {
                Ok(Pairing {
                    id: id.clone(),
                    pin: request.Pin()?.to_string_lossy(),
                    confirm,
                })
            };
            match request.PairingKind()? {
                // The user just picked it from the list: that's the consent.
                DevicePairingKinds::ConfirmOnly => request.Accept(),
                DevicePairingKinds::DisplayPin => {
                    ask(pin(false)?);
                    request.Accept()
                }
                DevicePairingKinds::ConfirmPinMatch => {
                    let deferral = request.GetDeferral()?;
                    if ask(pin(true)?).recv_timeout(PIN_TIMEOUT).unwrap_or(false) {
                        request.Accept()?;
                    }
                    deferral.Complete()
                }
                _ => Ok(()),
            }
        }))?;
        let kinds = DevicePairingKinds::ConfirmOnly
            | DevicePairingKinds::DisplayPin
            | DevicePairingKinds::ConfirmPinMatch;
        pairing.PairAsync(kinds)?.join()?.Status()
    };
    match run() {
        Ok(status) => outcome(status),
        Err(e) => {
            log::warn!("controls: bluetooth pairing: {e}");
            Err("failed".into())
        }
    }
}

fn outcome(status: DevicePairingResultStatus) -> std::result::Result<(), String> {
    match status {
        DevicePairingResultStatus::Paired | DevicePairingResultStatus::AlreadyPaired => Ok(()),
        DevicePairingResultStatus::NotReadyToPair
        | DevicePairingResultStatus::ConnectionRejected
        | DevicePairingResultStatus::AuthenticationTimeout => Err("notReady".into()),
        DevicePairingResultStatus::PairingCanceled
        | DevicePairingResultStatus::RejectedByHandler => Err("cancelled".into()),
        status => {
            log::warn!("controls: bluetooth pairing: status {}", status.0);
            Err("failed".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn device(name: &str, address: &str, connected: bool) -> Device {
        Device {
            id: format!("{name}#{address}"),
            name: name.into(),
            kind: Kind::Audio,
            connected,
            battery: None,
            container: None,
            address: Some(address.into()),
        }
    }

    #[test]
    fn dual_devices_are_listed_once() {
        let list = merge(vec![
            device("Speaker", "01", false),
            device("buds", "02", false),
            Device {
                kind: Kind::Other,
                ..device("LE-buds", "02", true)
            },
        ]);
        let names: Vec<_> = list.iter().map(|d| d.name.as_str()).collect();
        assert_eq!(names, ["buds", "Speaker"]);
        assert!(list[0].connected);
        assert_eq!(list[0].kind, Kind::Audio);
    }

    #[test]
    fn devices_without_an_address_stay_apart() {
        let nameless = |name: &str| Device {
            address: None,
            ..device(name, "", false)
        };
        assert_eq!(merge(vec![nameless("a"), nameless("b")]).len(), 2);
    }

    #[test]
    fn kinds() {
        assert_eq!(kind(Some(4)), Kind::Audio);
        assert_eq!(kind(Some(5)), Kind::Input);
        assert_eq!(kind(None), Kind::Other);
    }

    #[test]
    fn pairing_outcomes() {
        assert_eq!(outcome(DevicePairingResultStatus::Paired), Ok(()));
        assert_eq!(
            outcome(DevicePairingResultStatus::RejectedByHandler),
            Err("cancelled".into())
        );
        assert_eq!(
            outcome(DevicePairingResultStatus::AuthenticationTimeout),
            Err("notReady".into())
        );
    }

    /// Reads only, connects nothing:
    /// `cargo test --lib -- --ignored bluetooth_of_this_machine --nocapture`
    #[test]
    #[ignore = "reads this machine's Bluetooth"]
    fn bluetooth_of_this_machine() {
        super::super::init_com();
        let started = Instant::now();
        let state = read(&mut Batteries::default());
        // Read every few seconds while the panel is open.
        println!("read in {:?}", started.elapsed());
        for device in &state.devices {
            let endpoints = device.container.map(|c| audio_endpoints(c).unwrap().len());
            println!(
                "{} {:?} connected={} audio endpoints={endpoints:?}",
                device.name, device.kind, device.connected
            );
        }
        let search = Search::start().unwrap();
        std::thread::sleep(Duration::from_secs(12));
        let seen = search.devices.lock().unwrap().len();
        println!("seen {seen} devices, to pair: {:?}", search.found());
        assert!(started.elapsed() < Duration::from_secs(20));
    }
}
