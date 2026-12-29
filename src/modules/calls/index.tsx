/**
 * Calls — which app is using the microphone (Discord, Teams, WhatsApp, Zoom,
 * Meet in a browser…), for how long, and a switch to mute that microphone.
 * Backend: `src-tauri/src/providers/calls/`.
 */
import { MicIcon, MicOffIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { CallCompactLeft, CallCompactRight } from "./components/CallCompact";
import { CallsPanel } from "./components/CallsPanel";
import { CallsSettings } from "./components/CallsSettings";
import { callSettings } from "./settings";
import { CALL_GREEN, CALLS_PROVIDER, type CallsState, isMuted, MUTED_RED } from "./types";

const ROW = 58;
const MAX_ROWS = 3;
/** The "last call" line under the microphone. */
const LAST = 26;

export const callsModule: IslandModule = {
	id: "calls",
	title: "calls.title",
	settingsIcon: <MicIcon size={14} />,
	settings: Object.values(callSettings),
	SettingsSection: CallsSettings,
	useView(): ModuleView {
		const state = useProvider<CallsState>(CALLS_PROVIDER);
		const peekOnStart = useSetting(callSettings.peekOnStart);
		const calls = state?.calls ?? [];
		const call = calls[0];
		const muted = !!call && isMuted(call, state?.discord);
		const Mic = muted ? MicOffIcon : MicIcon;

		return {
			active: !!call,
			// Over music, the clock and a working agent; under a finished or
			// waiting agent, a fresh copy and the system alerts (volume…).
			priority: 65,
			hidden: !call,
			accent: CALL_GREEN,
			icon: <Mic size={14} color={call ? (muted ? MUTED_RED : CALL_GREEN) : undefined} />,
			compact: call && {
				left: <CallCompactLeft call={call} more={calls.length - 1} />,
				right: <CallCompactRight call={call} muted={muted} />,
				width: 300,
			},
			expanded: <CallsPanel state={state} />,
			expandedSize: {
				width: 560,
				height: 40 + (calls.length ? Math.min(calls.length, MAX_ROWS) * ROW : ROW + (state?.last ? LAST : 0)),
			},
			activityKey: peekOnStart && call ? `${call.id}:${call.startedAt}` : undefined,
		};
	},
};
