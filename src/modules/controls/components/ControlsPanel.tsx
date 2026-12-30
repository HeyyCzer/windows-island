import { BluetoothIcon, BluetoothOffIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { useSetting } from "../../../core/settings";
import { controlsSettings } from "../settings";
import { act, busy, controlsPage, type Page } from "../store";
import { CONTROLS_BLUE, CONTROLS_PROVIDER, type ControlsState } from "../types";
import { BatteryRow } from "./BatteryRow";
import { BluetoothPage } from "./BluetoothPage";
import { Brightness } from "./Brightness";

/** The Bluetooth tile, which opens its own page, over the brightness sliders and the battery. */
export function ControlsPanel({ state, page }: { state: ControlsState | undefined; page: Page }) {
	// The backend only reads devices and displays while someone is looking.
	useEffect(() => {
		providerAction(CONTROLS_PROVIDER, "watch", page);
	}, [page]);
	useEffect(
		() => () => {
			providerAction(CONTROLS_PROVIDER, "watch", null);
			controlsPage.set("home");
		},
		[],
	);

	if (page === "bluetooth") return <BluetoothPage bluetooth={state?.bluetooth} />;
	return <Home state={state} />;
}

function Home({ state }: { state: ControlsState | undefined }) {
	const t = useT();
	const showBluetooth = useSetting(controlsSettings.bluetooth);
	const showBrightness = useSetting(controlsSettings.brightness);
	const showBattery = useSetting(controlsSettings.battery);
	const { bluetooth, displays, battery } = state ?? {};

	const connected = bluetooth?.devices.filter((d) => d.connected) ?? [];

	const status = (radio: { available: boolean; on: boolean } | null | undefined, none: string, detail: string) => {
		if (!radio) return t("controls.reading");
		if (!radio.available) return none;
		return radio.on ? detail : t("controls.off");
	};

	return (
		<div className="flex h-full flex-col justify-center gap-2.5">
			{showBluetooth && (
				<div className="flex flex-none gap-2.5">
					{showBluetooth && (
						<Tile
							page="bluetooth"
							title={t("controls.bluetooth.title")}
							detail={status(
								bluetooth,
								t("controls.bluetooth.noAdapter"),
								connected.map((d) => d.name).join(", ") || t("controls.bluetooth.notConnected"),
							)}
							radio={bluetooth}
							action="bluetoothRadio"
							icon={bluetooth?.on ? <BluetoothIcon size={18} /> : <BluetoothOffIcon size={18} />}
						/>
					)}
				</div>
			)}
			{(showBrightness || (showBattery && battery)) && (
				<div className="flex min-h-0 flex-col">
					{showBrightness && <Brightness displays={displays} />}
					{showBattery && battery && <BatteryRow battery={battery} />}
				</div>
			)}
		</div>
	);
}

/** The round button switches the radio; the rest of the tile opens its page. */
function Tile({
	page,
	title,
	detail,
	radio,
	action,
	icon,
}: {
	page: Page;
	title: string;
	detail: string;
	radio: { available: boolean; on: boolean } | null | undefined;
	action: "bluetoothRadio";
	icon: ReactNode;
}) {
	const t = useT();
	const working = busy.use();
	const on = !!radio?.on;
	return (
		<div className="flex h-15 min-w-0 flex-1 items-center gap-2.5 rounded-[18px] bg-white/6 px-2.5 pixel:pixel-raised">
			<button
				type="button"
				aria-pressed={on}
				disabled={!radio?.available || !!working}
				className={cn(
					"grid size-10 flex-none place-items-center rounded-full bg-white/12 transition-colors duration-200 enabled:hover:bg-white/20 disabled:opacity-60",
					on && "text-white enabled:hover:brightness-115",
				)}
				style={{ background: on ? CONTROLS_BLUE : undefined }}
				title={t(on ? "controls.turnOff" : "controls.turnOn", { name: title })}
				onClick={(e) => {
					e.stopPropagation();
					act(action, action, { on: !on });
				}}
			>
				{icon}
			</button>
			<button
				type="button"
				className="group flex h-full min-w-0 flex-1 items-center gap-1 text-left"
				title={detail}
				onClick={(e) => {
					e.stopPropagation();
					controlsPage.set(page);
				}}
			>
				<span className="flex min-w-0 flex-1 flex-col gap-0.5">
					<span className="truncate text-[14px] font-[650]">{title}</span>
					<span className="truncate text-[12px] text-text-dim">{detail}</span>
				</span>
				<ChevronRightIcon size={16} className="flex-none text-text-faint group-hover:text-text" />
			</button>
		</div>
	);
}
