import { BatteryChargingIcon, BatteryFullIcon, BatteryLowIcon, BatteryMediumIcon } from "lucide-react";
import { useT } from "../../../core/i18n";
import { type Battery, batteryColor } from "../types";

/** A laptop's battery, in line with the brightness sliders above it. */
export function BatteryRow({ battery }: { battery: Battery }) {
	const t = useT();
	const { percent, onAc, charging, minutesLeft } = battery;
	const color = batteryColor(battery);

	let detail = "";
	if (charging) detail = t("controls.battery.charging");
	else if (onAc) detail = t("controls.battery.pluggedIn");
	else if (minutesLeft != null) {
		const h = Math.floor(minutesLeft / 60);
		const m = minutesLeft % 60;
		detail = h ? t("controls.battery.hoursLeft", { h, m }) : t("controls.battery.minutesLeft", { m });
	}

	const Icon = onAc
		? BatteryChargingIcon
		: percent <= 20
			? BatteryLowIcon
			: percent <= 70
				? BatteryMediumIcon
				: BatteryFullIcon;
	return (
		<div className="flex h-8.5 flex-none items-center gap-2.5 px-2">
			<Icon size={16} className="flex-none" color={color} />
			<span className="w-32 flex-none truncate text-[12.5px] text-text-dim">{t("controls.battery.title")}</span>
			<div
				className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/16 pixel:pixel-groove pixel:h-2"
				aria-hidden
			>
				<div
					className="absolute inset-0 origin-left rounded-[inherit] transition-transform duration-300 ease-out"
					style={{ transform: `scaleX(${percent / 100})`, background: color }}
				/>
			</div>
			{detail && <span className="flex-none text-[12px] text-text-dim tabular-nums">{detail}</span>}
			<span className="w-9 flex-none text-right text-[12px] text-text-dim tabular-nums">{percent}%</span>
		</div>
	);
}
