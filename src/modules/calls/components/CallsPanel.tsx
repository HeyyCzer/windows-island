import { EyeOffIcon, HeadphoneOffIcon, HeadphonesIcon, MicIcon, MicOffIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "../../../components/Glyph";
import { IconButton } from "../../../components/ui/button";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { setSetting, useSetting } from "../../../core/settings";
import { formatAgo, useNow } from "../../ai-agents/common/format";
import { ignoredApps } from "../settings";
import {
	CALL_GREEN,
	CALLS_PROVIDER,
	type Call,
	type CallsState,
	type DiscordState,
	discordSynced,
	formatDuration,
	isMuted,
	type Mic,
	MUTED_RED,
} from "../types";
import { CallTimer } from "./CallTimer";

const row = "group flex items-center gap-3 rounded-[14px] px-2 py-1.5";
const detail = "flex min-w-0 items-baseline gap-2 text-[12.5px] text-text-dim";

/** The calls going on, each with its mute switch; without one, the default microphone and the last call. */
export function CallsPanel({ state }: { state: CallsState | undefined }) {
	const calls = state?.calls ?? [];
	return (
		<div className="flex h-full flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]" data-scroll>
			{calls.length ? (
				calls.map((call) => <CallRow key={call.id} call={call} discord={state?.discord} />)
			) : (
				<NoCall state={state} />
			)}
		</div>
	);
}

function CallRow({ call, discord }: { call: Call; discord: DiscordState | undefined }) {
	const t = useT();
	const ignored = useSetting(ignoredApps);
	const synced = discordSynced(call, discord);
	const muted = isMuted(call, discord);
	let status = call.mic && (call.mic.muted ? t("calls.muted") : call.mic.name);
	if (synced) {
		if (discord.deaf) status = t("calls.deafened");
		else status = discord.mute ? t("calls.muted") : (discord.channel ?? call.mic?.name ?? null);
	}
	return (
		<div className={cn(row, "hover:bg-white/5")}>
			<button
				type="button"
				className="flex min-w-0 flex-1 items-center gap-3 text-left"
				title={t("calls.open", { app: call.app })}
				onClick={(e) => {
					e.stopPropagation();
					providerAction(CALLS_PROVIDER, "open", call.id);
				}}
			>
				<Badge icon="mic" image={call.icon} color={CALL_GREEN} size={44} radius={11} />
				<span className="flex min-w-0 flex-1 flex-col gap-0.75">
					<span className="truncate text-[15px] font-[650]">{call.app}</span>
					<span className={detail}>
						<span className="flex-none font-semibold tabular-nums" style={{ color: CALL_GREEN }}>
							<CallTimer startedAt={call.startedAt} />
						</span>
						{status && (
							<span className="min-w-0 truncate" style={{ color: muted ? MUTED_RED : undefined }}>
								{status}
							</span>
						)}
					</span>
				</span>
			</button>
			<IconButton
				tone="faint"
				className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
				title={t("calls.ignore", { app: call.app })}
				onClick={(e) => {
					e.stopPropagation();
					setSetting(ignoredApps, [...ignored, call.id]);
				}}
			>
				<EyeOffIcon size={13} />
			</IconButton>
			{synced ? (
				<>
					<SwitchButton
						on={discord.deaf}
						title={t(discord.deaf ? "calls.undeafen" : "calls.deafen")}
						onClick={() => providerAction(CALLS_PROVIDER, "discordDeaf", { deaf: !discord.deaf })}
					>
						{discord.deaf ? <HeadphoneOffIcon size={17} /> : <HeadphonesIcon size={17} />}
					</SwitchButton>
					<SwitchButton
						on={discord.mute}
						title={t(discord.mute ? "calls.unmute" : "calls.mute")}
						onClick={() => providerAction(CALLS_PROVIDER, "discordMute", { mute: !discord.mute })}
					>
						{discord.mute ? <MicOffIcon size={17} /> : <MicIcon size={17} />}
					</SwitchButton>
				</>
			) : (
				call.mic && <MuteButton mic={call.mic} hint={call.id === "discord" ? t("calls.discordHint") : undefined} />
			)}
		</div>
	);
}

function SwitchButton({
	on,
	title,
	onClick,
	children,
}: {
	on: boolean;
	title: string;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<button
			type="button"
			aria-pressed={on}
			className={cn(
				"grid size-10 flex-none place-items-center rounded-full bg-white/12 transition-colors duration-200 hover:bg-white/20",
				on && "bg-[#ff453a] text-white hover:bg-[#ff6259]",
			)}
			title={title}
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
		>
			{children}
		</button>
	);
}

/** Mutes the microphone itself, so for every app recording from it. */
function MuteButton({ mic, hint }: { mic: Mic; hint?: string }) {
	const t = useT();
	const label = t(mic.muted ? "calls.unmute" : "calls.mute");
	return (
		<SwitchButton
			on={mic.muted}
			title={hint ? `${label}\n${hint}` : label}
			onClick={() => providerAction(CALLS_PROVIDER, "mute", { mic: mic.id, muted: !mic.muted })}
		>
			{mic.muted ? <MicOffIcon size={17} /> : <MicIcon size={17} />}
		</SwitchButton>
	);
}

function NoCall({ state }: { state: CallsState | undefined }) {
	const t = useT();
	const now = useNow(30_000);
	const mic = state?.mic;
	const last = state?.last;
	return (
		<>
			<div className={row}>
				<Badge icon="mic" color={mic?.muted ? MUTED_RED : "#ffffff"} size={44} radius={11} />
				<div className="flex min-w-0 flex-1 flex-col gap-0.75">
					<span className="truncate text-[15px] font-[650]">{t("calls.none")}</span>
					{mic && (
						<span className={detail}>
							<span className="min-w-0 truncate" style={{ color: mic.muted ? MUTED_RED : undefined }}>
								{mic.muted ? `${mic.name} · ${t("calls.muted")}` : mic.name}
							</span>
						</span>
					)}
				</div>
				{mic && <MuteButton mic={mic} />}
			</div>
			{last && (
				<div className="flex items-center gap-2 px-2.5 py-0.5 text-[12px] text-text-faint">
					<Badge icon="mic" image={last.icon} color={CALL_GREEN} size={18} radius={5} glyphSize={9} />
					<span>
						{t("calls.last", {
							app: last.app,
							duration: formatDuration(last.endedAt - last.startedAt),
							ago: formatAgo(t, last.endedAt, now),
						})}
					</span>
				</div>
			)}
		</>
	);
}
