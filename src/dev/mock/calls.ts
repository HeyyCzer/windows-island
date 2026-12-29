import type { CallsState } from "../../modules/calls/types";
import { defineMock, provider, svgArt } from "./kit";

const icon = svgArt(
	"<rect width='120' height='120' rx='28' fill='#5865F2'/><circle cx='45' cy='64' r='10' fill='#fff'/><circle cx='75' cy='64' r='10' fill='#fff'/>",
);
const mic = { id: "{0.0.1.00000000}.{mock}", name: "Microphone (Realtek Audio)", muted: false };

const state = provider<CallsState>("calls", {
	calls: [],
	mic,
	last: { app: "WhatsApp", icon: null, startedAt: Date.now() - 3 * 3_600_000, endedAt: Date.now() - 2.5 * 3_600_000 },
	discord: {
		hasClient: true,
		authorized: true,
		connected: true,
		mute: false,
		deaf: false,
		channel: "geral",
		error: null,
	},
});

const discord = (patch: Partial<CallsState["discord"]>) =>
	state.set((s) => ({ ...s, discord: { ...s.discord, ...patch } }));

export const calls = defineMock({
	label: "Calls",
	start: state.publish,
	controls: [
		{
			kind: "toggle",
			label: "On a Discord call",
			value: () => state.get().calls.length > 0,
			set: (on) =>
				state.set((s) => ({
					...s,
					calls: on ? [{ id: "discord", app: "Discord", icon, startedAt: Date.now() - 12 * 60_000, mic }] : [],
				})),
		},
	],
	actions: {
		calls: {
			discordMute: (p) => discord({ mute: (p as { mute: boolean }).mute }),
			discordDeaf: (p) => discord({ deaf: (p as { deaf: boolean }).deaf }),
			mute: (p) => state.set((s) => ({ ...s, mic: s.mic && { ...s.mic, muted: (p as { muted: boolean }).muted } })),
		},
	},
});
