import { SunIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { useSetting } from "../../../core/settings";
import { controlsSettings } from "../settings";
import { CONTROLS_PROVIDER, type Display, displayNames } from "../types";

const KEY_STEP = 5;
/** A monitor takes a moment to obey: meanwhile the slider shows what was asked. */
const HOLD_MS = 1500;

const setLevel = (id: string, level: number) => providerAction(CONTROLS_PROVIDER, "brightness", { id, level });

/** One slider per display, or a single one for all of them. */
export function Brightness({ displays }: { displays: Display[] | null | undefined }) {
	const t = useT();
	const linked = useSetting(controlsSettings.linkDisplays);
	if (!displays?.length) {
		return (
			<div className="flex h-8.5 items-center gap-2.5 px-2 text-[12.5px] text-text-faint">
				<SunIcon size={16} className="flex-none" />
				{t(displays ? "controls.brightness.none" : "controls.reading")}
			</div>
		);
	}
	const names = displayNames(displays, t("controls.brightness.builtIn"), t("controls.brightness.monitor"));
	const rows =
		linked && displays.length > 1
			? [
					{
						id: "all",
						name: t("controls.brightness.all"),
						level: Math.round(displays.reduce((sum, d) => sum + d.level, 0) / displays.length),
						ids: displays.map((d) => d.id),
					},
				]
			: displays.map((d, i) => ({ id: d.id, name: names[i], level: d.level, ids: [d.id] }));
	return (
		<div className="flex min-h-0 flex-col overflow-y-auto [scrollbar-width:none]" data-scroll>
			{rows.map((row) => (
				<Slider
					key={row.id}
					name={row.name}
					level={row.level}
					onChange={(level) => {
						for (const id of row.ids) setLevel(id, level);
					}}
				/>
			))}
		</div>
	);
}

function Slider({ name, level, onChange }: { name: string; level: number; onChange: (level: number) => void }) {
	const t = useT();
	const { keepOpen } = useIsland();
	const [local, setLocal] = useState<number | null>(null);
	const shown = local ?? level;
	const timer = useRef<number | undefined>(undefined);
	useEffect(() => () => window.clearTimeout(timer.current), []);

	// The pointer may wander off the island mid-drag; gone mid-drag, it must let go.
	const dragging = useRef(false);
	const hold = useCallback(
		(on: boolean) => {
			dragging.current = on;
			keepOpen(on, "brightness");
		},
		[keepOpen],
	);
	useEffect(() => () => void (dragging.current && hold(false)), [hold]);

	const change = (next: number) => {
		next = Math.round(Math.min(100, Math.max(0, next)));
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setLocal(null), HOLD_MS);
		if (next === shown) return;
		setLocal(next);
		onChange(next);
	};
	const slide = (e: React.PointerEvent<HTMLDivElement>) => {
		const r = e.currentTarget.getBoundingClientRect();
		change(((e.clientX - r.left) / r.width) * 100);
	};

	return (
		<div className="flex h-8.5 flex-none items-center gap-2.5 px-2" onClick={(e) => e.stopPropagation()}>
			<SunIcon size={16} className="flex-none text-text-dim" />
			<span className="w-32 flex-none truncate text-[12.5px] text-text-dim" title={name}>
				{name}
			</span>
			<div
				className="group/track flex h-full min-w-0 flex-1 cursor-pointer touch-none items-center outline-none"
				data-no-drag
				role="slider"
				tabIndex={0}
				aria-label={t("controls.brightness.of", { name })}
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={shown}
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					hold(true);
					slide(e);
				}}
				onPointerMove={(e) => {
					if (e.currentTarget.hasPointerCapture(e.pointerId)) slide(e);
				}}
				onLostPointerCapture={() => hold(false)}
				onKeyDown={(e) => {
					const step = { ArrowRight: KEY_STEP, ArrowUp: KEY_STEP, ArrowLeft: -KEY_STEP, ArrowDown: -KEY_STEP }[e.key];
					if (step === undefined) return;
					e.preventDefault();
					change(shown + step);
				}}
			>
				<div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-white/16 transition-[height] duration-200 ease-[ease] group-hover/track:h-2 group-focus-visible/track:h-2 pixel:pixel-groove pixel:h-2">
					<div
						className="absolute inset-0 origin-left rounded-[inherit] bg-white transition-transform duration-120 ease-out"
						style={{ transform: `scaleX(${shown / 100})` }}
					/>
				</div>
			</div>
			<span className="w-9 flex-none text-right text-[12px] text-text-dim tabular-nums">{shown}%</span>
		</div>
	);
}
