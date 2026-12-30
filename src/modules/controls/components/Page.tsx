import { ChevronLeftIcon, ExternalLinkIcon, LoaderCircleIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton, TextButton } from "../../../components/ui/button";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import type { MessageKey } from "../../../core/i18n";
import { useT } from "../../../core/i18n";
import { Toggle } from "../../../settings/components/Toggle";
import { act, busy, controlsPage, failure } from "../store";
import { CONTROLS_PROVIDER } from "../types";

const ERRORS = ["unsupported", "timeout", "gone", "denied", "noAdapter", "unreachable", "notReady", "cancelled"];

/** The backend's error code in words. */
export function useErrorText() {
	const t = useT();
	return (code: string) =>
		t((ERRORS.includes(code) ? `controls.error.${code}` : "controls.error.failed") as MessageKey);
}

export const openWindowsSettings = () => providerAction(CONTROLS_PROVIDER, "openSettings");

/** A list under its header: back, title, the way to Windows' settings, the radio's switch. */
export function PageFrame({
	title,
	radio,
	action,
	extra,
	children,
}: {
	title: string;
	radio: { available: boolean; on: boolean } | null | undefined;
	action: "bluetoothRadio";
	extra?: ReactNode;
	children: ReactNode;
}) {
	const t = useT();
	const working = busy.use();
	const failed = failure.use();
	const errorText = useErrorText();
	return (
		<div className="flex h-full flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
			<div className="flex h-7 flex-none items-center gap-1.5">
				<IconButton
					title={t("controls.back")}
					onClick={() => {
						failure.set(null);
						controlsPage.set("home");
					}}
				>
					<ChevronLeftIcon size={17} />
				</IconButton>
				<span className="min-w-0 flex-1 truncate text-[14px] font-[650]">{title}</span>
				{extra}
				<IconButton title={t("controls.openSettings")} onClick={() => openWindowsSettings()}>
					<ExternalLinkIcon size={14} />
				</IconButton>
				{radio?.available && (
					<Toggle checked={radio.on} disabled={!!working} onChange={(on) => act(action, action, { on })} />
				)}
			</div>
			{failed?.id === action && <ErrorLine>{errorText(failed.code)}</ErrorLine>}
			<div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto [scrollbar-width:none]" data-scroll>
				{children}
			</div>
		</div>
	);
}

export function ErrorLine({ children }: { children: ReactNode }) {
	return (
		<span role="alert" className="flex-none px-2.5 text-[12px] text-danger">
			{children}
		</span>
	);
}

export const Spinner = () => <LoaderCircleIcon size={15} className="flex-none animate-spin text-text-dim" />;

/** A message in the middle of a page, with an optional way out of it. */
export function Notice({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
	return (
		<div className="m-auto flex max-w-100 flex-col items-center gap-2 text-center text-[12.5px]/[1.45] text-text-dim">
			{text}
			{action && <TextButton onClick={onAction}>{action}</TextButton>}
		</div>
	);
}

/** One device; a click on it does its main action. */
export function Item({
	icon,
	name,
	detail,
	active,
	disabled,
	onClick,
	title,
	children,
}: {
	icon: ReactNode;
	name: string;
	detail?: ReactNode;
	/** Connected. */
	active?: boolean;
	disabled?: boolean;
	onClick?: () => void;
	title?: string;
	children?: ReactNode;
}) {
	return (
		<button
			type="button"
			className={cn(
				"flex min-h-10 w-full flex-none items-center gap-3 rounded-xl px-2.5 py-1 text-left enabled:hover:bg-white/6 disabled:cursor-default",
				active && "bg-white/6",
			)}
			title={title}
			disabled={disabled || !onClick}
			onClick={onClick}
		>
			<span className={cn("grid flex-none", active ? "text-[#0a84ff]" : "text-text-dim")}>{icon}</span>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate text-[13.5px] font-[600]">{name}</span>
				{detail && <span className="truncate text-[11.5px] text-text-dim">{detail}</span>}
			</span>
			{children}
		</button>
	);
}
