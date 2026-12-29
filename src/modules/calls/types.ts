/** Mirrors `CallsState` in `src-tauri/src/providers/calls/mod.rs`. */
export interface Mic {
	id: string;
	/** "Microphone (Realtek Audio)" */
	name: string;
	muted: boolean;
}

export interface Call {
	/** Lowercase exe name (`discord`): also what ignoring the app saves. */
	id: string;
	app: string;
	/** PNG data URL. */
	icon: string | null;
	/** Unix ms. */
	startedAt: number;
	/** The microphone it records from. */
	mic: Mic | null;
}

export interface LastCall {
	app: string;
	icon: string | null;
	startedAt: number;
	endedAt: number;
}

export interface CallsState {
	/** Longest first. */
	calls: Call[];
	/** The default microphone. */
	mic: Mic | null;
	/** The latest call that ended since the island started. */
	last: LastCall | null;
	discord: DiscordState;
}

/** Discord sync (`src-tauri/src/providers/calls/discord.rs`). */
export interface DiscordState {
	/** The user's Discord app (Client ID + secret) is saved. */
	hasClient: boolean;
	/** Authorized in Discord. */
	authorized: boolean;
	/** Talking to the Discord app right now. */
	connected: boolean;
	mute: boolean;
	deaf: boolean;
	/** The voice channel you're in. */
	channel: string | null;
	/** Why the connection failed (`unauthorized`: the authorization was revoked). */
	error: string | null;
}

export const CALLS_PROVIDER = "calls";
export const CALL_GREEN = "#30D158";
export const MUTED_RED = "#FF453A";

/** A Discord call follows Discord's own mute and deafen once sync is connected. */
export function discordSynced(call: Call, discord: DiscordState | undefined): discord is DiscordState {
	return call.id === "discord" && !!discord?.connected;
}

/** Muted as the others on the call hear it. */
export function isMuted(call: Call, discord: DiscordState | undefined): boolean {
	return discordSynced(call, discord) ? discord.mute || discord.deaf : !!call.mic?.muted;
}

/** `0:42`, `12:05`, `1:02:13`. */
export function formatDuration(ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const ss = String(s % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
