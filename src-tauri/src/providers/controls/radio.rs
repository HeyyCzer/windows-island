//! The Bluetooth switch of Windows' own quick settings.

use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};
use windows::core::Result;

fn find() -> Result<Option<Radio>> {
    let radios = Radio::GetRadiosAsync()?.join()?;
    for i in 0..radios.Size()? {
        let radio = radios.GetAt(i)?;
        if radio.Kind()? == RadioKind::Bluetooth {
            return Ok(Some(radio));
        }
    }
    Ok(None)
}

/// Whether the radio is on; `None` without one.
pub fn is_on() -> Option<bool> {
    let radio = find().ok()??;
    Some(radio.State().ok()? == RadioState::On)
}

pub fn set(on: bool) -> std::result::Result<(), String> {
    let change = || -> Result<Option<RadioAccessStatus>> {
        let access = Radio::RequestAccessAsync()?.join()?;
        if access != RadioAccessStatus::Allowed {
            return Ok(Some(access));
        }
        let Some(radio) = find()? else {
            return Ok(None);
        };
        let state = if on { RadioState::On } else { RadioState::Off };
        Ok(Some(radio.SetStateAsync(state)?.join()?))
    };
    match change() {
        Ok(Some(RadioAccessStatus::Allowed)) => Ok(()),
        Ok(Some(_)) => Err("denied".into()),
        Ok(None) => Err("noAdapter".into()),
        Err(e) => {
            log::warn!("controls: radio: {e}");
            Err("failed".into())
        }
    }
}
