import { timerSound, timerSoundVolume } from "../settings";
import { TIMER_PROVIDER } from "../types";
import { SoundRow } from "./SoundRow";

export function TimerSettings() {
	return <SoundRow provider={TIMER_PROVIDER} sound={timerSound} volume={timerSoundVolume} />;
}
