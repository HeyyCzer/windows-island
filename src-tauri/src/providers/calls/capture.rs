//! The recording side of Windows audio: the microphones, which processes are
//! recording from each one right now (WASAPI audio sessions) and their mute.

use windows::Win32::Foundation::{PROPERTYKEY, S_OK};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    AudioSessionStateActive, DEVICE_STATE_ACTIVE, IAudioSessionControl2, IAudioSessionManager2,
    IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, eCapture, eConsole,
};
use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PropVariantToStringAlloc};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, STGM_READ,
};
use windows::core::{GUID, HSTRING, Interface, Result};

/// `PKEY_Device_FriendlyName` ("Microphone (Realtek Audio)").
const FRIENDLY_NAME: PROPERTYKEY = PROPERTYKEY {
    fmtid: GUID::from_u128(0xa45c254e_df1c_4efd_8020_67d146a850e0),
    pid: 14,
};

pub struct Audio {
    enumerator: IMMDeviceEnumerator,
}

pub struct Mic {
    pub id: String,
    pub name: String,
    volume: IAudioEndpointVolume,
    sessions: IAudioSessionManager2,
}

impl Audio {
    /// Joins the multithreaded apartment: keep using it from this thread.
    pub fn open() -> Option<Self> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .ok()
                .map(|enumerator| Self { enumerator })
        }
    }

    /// Every microphone that is plugged in and enabled.
    pub fn mics(&self) -> Vec<Mic> {
        let Ok(devices) = (unsafe {
            self.enumerator
                .EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)
        }) else {
            return Vec::new();
        };
        let count = unsafe { devices.GetCount() }.unwrap_or(0);
        (0..count)
            .filter_map(|i| unsafe { devices.Item(i) }.ok())
            .filter_map(|device| Mic::open(&device).ok())
            .collect()
    }

    /// The microphone apps record from unless told otherwise.
    pub fn default_mic(&self) -> Option<String> {
        let device = unsafe { self.enumerator.GetDefaultAudioEndpoint(eCapture, eConsole) }.ok()?;
        device_id(&device).ok()
    }

    pub fn set_mute(&self, id: &str, muted: bool) -> Result<()> {
        unsafe {
            let device = self.enumerator.GetDevice(&HSTRING::from(id))?;
            device
                .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)?
                .SetMute(muted, std::ptr::null())
        }
    }
}

impl Mic {
    fn open(device: &IMMDevice) -> Result<Self> {
        unsafe {
            Ok(Self {
                id: device_id(device)?,
                name: friendly_name(device).unwrap_or_default(),
                volume: device.Activate(CLSCTX_ALL, None)?,
                sessions: device.Activate(CLSCTX_ALL, None)?,
            })
        }
    }

    pub fn muted(&self) -> bool {
        unsafe { self.volume.GetMute() }.is_ok_and(|m| m.as_bool())
    }

    /// Processes recording from this microphone right now (sessions whose
    /// stream is running, not just open).
    pub fn recording(&self) -> Vec<u32> {
        let mut pids = Vec::new();
        let Ok(sessions) = (unsafe { self.sessions.GetSessionEnumerator() }) else {
            return pids;
        };
        let count = unsafe { sessions.GetCount() }.unwrap_or(0);
        for i in 0..count {
            let Ok(session) =
                (unsafe { sessions.GetSession(i) }).and_then(|s| s.cast::<IAudioSessionControl2>())
            else {
                continue;
            };
            unsafe {
                if session.IsSystemSoundsSession() == S_OK
                    || !session
                        .GetState()
                        .is_ok_and(|state| state == AudioSessionStateActive)
                {
                    continue;
                }
                if let Ok(pid) = session.GetProcessId()
                    && pid != 0
                {
                    pids.push(pid);
                }
            }
        }
        pids
    }
}

fn device_id(device: &IMMDevice) -> Result<String> {
    unsafe {
        let raw = device.GetId()?;
        let id = raw.to_string().unwrap_or_default();
        CoTaskMemFree(Some(raw.0 as _));
        Ok(id)
    }
}

fn friendly_name(device: &IMMDevice) -> Result<String> {
    unsafe {
        let store = device.OpenPropertyStore(STGM_READ)?;
        let mut value = store.GetValue(&FRIENDLY_NAME)?;
        let text = PropVariantToStringAlloc(&value);
        let _ = PropVariantClear(&mut value);
        let text = text?;
        let name = text.to_string().unwrap_or_default();
        CoTaskMemFree(Some(text.0 as _));
        Ok(name)
    }
}
