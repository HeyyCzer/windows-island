import {
	BluetoothIcon,
	Gamepad2Icon,
	HeadphonesIcon,
	LaptopIcon,
	MouseIcon,
	PlusIcon,
	SmartphoneIcon,
} from "lucide-react";
import { useEffect } from "react";
import { Button, TextButton } from "../../../components/ui/button";
import { SectionLabel } from "../../../components/ui/text";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { useIsland } from "../../../core/island";
import { act, busy, failure } from "../store";
import { type BluetoothDevice, type BluetoothState, CONTROLS_PROVIDER } from "../types";
import { ErrorLine, Item, Notice, PageFrame, Spinner, useErrorText } from "./Page";

const ICONS = {
	audio: HeadphonesIcon,
	phone: SmartphoneIcon,
	computer: LaptopIcon,
	input: MouseIcon,
	other: BluetoothIcon,
};

/** Bluetooth puts game controllers in the same class as mice and keyboards. */
const isGamepad = (name: string) => /controller|gamepad|joy-?con|joystick/i.test(name);

const search = (on: boolean) => providerAction(CONTROLS_PROVIDER, "bluetoothSearch", { on });

export function BluetoothPage({ bluetooth }: { bluetooth: BluetoothState | null | undefined }) {
	const t = useT();
	const searching = !!bluetooth?.searching;
	return (
		<PageFrame
			title={t("controls.bluetooth.title")}
			radio={bluetooth}
			action="bluetoothRadio"
			extra={
				bluetooth?.on && (
					<TextButton className="flex items-center gap-1.5" onClick={() => search(!searching)}>
						{searching ? <Spinner /> : <PlusIcon size={13} />}
						{t(searching ? "controls.bluetooth.stop" : "controls.bluetooth.add")}
					</TextButton>
				)
			}
		>
			<Devices bluetooth={bluetooth} />
		</PageFrame>
	);
}

function Devices({ bluetooth }: { bluetooth: BluetoothState | null | undefined }) {
	const t = useT();
	const errorText = useErrorText();
	const failed = failure.use();
	if (!bluetooth) return <Notice text={t("controls.reading")} />;
	if (!bluetooth.available) return <Notice text={t("controls.bluetooth.noAdapterLong")} />;
	if (!bluetooth.on) return <Notice text={t("controls.bluetooth.isOff")} />;
	const { devices, found, searching, pairing } = bluetooth;
	return (
		<>
			{pairing && <PinQuestion pairing={pairing} name={found.find((f) => f.id === pairing.id)?.name} />}
			{searching && (
				<>
					<SectionLabel className="px-2.5 pt-1">{t("controls.bluetooth.nearby")}</SectionLabel>
					{found.length === 0 && (
						<span className="flex-none px-2.5 py-1 text-[12px] text-text-dim">{t("controls.bluetooth.searching")}</span>
					)}
					{found.map((device) => (
						<FoundRow key={device.id} {...device} />
					))}
					{failed && !devices.some((d) => d.id === failed.id) && !found.some((f) => f.id === failed.id) && (
						<ErrorLine>{errorText(failed.code)}</ErrorLine>
					)}
					<SectionLabel className="px-2.5 pt-1.5">{t("controls.bluetooth.paired")}</SectionLabel>
				</>
			)}
			{devices.map((device) => (
				<DeviceRow key={device.id} device={device} />
			))}
			{!devices.length && !searching && (
				<Notice
					text={t("controls.bluetooth.none")}
					action={t("controls.bluetooth.add")}
					onAction={() => search(true)}
				/>
			)}
		</>
	);
}

function DeviceRow({ device }: { device: BluetoothDevice }) {
	const t = useT();
	const working = busy.use();
	const failed = failure.use();
	const errorText = useErrorText();
	const connecting = working === device.id;
	// Windows lets apps connect audio devices only.
	const canConnect = device.kind === "audio";

	let detail = t(canConnect ? "controls.bluetooth.notConnected" : "controls.bluetooth.connectsAlone");
	if (connecting) detail = t(device.connected ? "controls.disconnecting" : "controls.connecting");
	else if (device.connected) detail = t("controls.connected");

	const Icon = device.kind === "input" && isGamepad(device.name) ? Gamepad2Icon : ICONS[device.kind];
	return (
		<>
			<Item
				icon={<Icon size={17} />}
				name={device.name}
				detail={detail}
				active={device.connected}
				disabled={!!working}
				title={canConnect ? t(device.connected ? "controls.disconnect" : "controls.connect") : detail}
				onClick={
					canConnect ? () => act(device.id, "bluetoothConnect", { id: device.id, on: !device.connected }) : undefined
				}
			>
				{connecting && <Spinner />}
				{device.battery != null && (
					<span className="flex-none text-[11.5px] text-text-faint tabular-nums">{device.battery}%</span>
				)}
			</Item>
			{failed?.id === device.id && <ErrorLine>{errorText(failed.code)}</ErrorLine>}
		</>
	);
}

function FoundRow({ id, name }: { id: string; name: string }) {
	const t = useT();
	const working = busy.use();
	const failed = failure.use();
	const errorText = useErrorText();
	return (
		<>
			<Item
				icon={<BluetoothIcon size={17} />}
				name={name}
				detail={working === id ? t("controls.bluetooth.pairing") : undefined}
				disabled={!!working}
				title={t("controls.bluetooth.pair")}
				onClick={() => act(id, "bluetoothPair", { id })}
			>
				{working === id ? <Spinner /> : <PlusIcon size={14} className="flex-none text-text-faint" />}
			</Item>
			{failed?.id === id && <ErrorLine>{errorText(failed.code)}</ErrorLine>}
		</>
	);
}

function PinQuestion({ pairing, name }: { pairing: NonNullable<BluetoothState["pairing"]>; name?: string }) {
	const t = useT();
	const { keepOpen } = useIsland();
	// The PIN has to stay in sight while the user looks at the other device.
	useEffect(() => {
		keepOpen(true, "bluetooth-pin");
		return () => keepOpen(false, "bluetooth-pin");
	}, [keepOpen]);
	const answer = (on: boolean) => providerAction(CONTROLS_PROVIDER, "bluetoothPin", { on });
	return (
		<div className="flex flex-none items-center gap-3 rounded-xl bg-white/8 px-3 py-2">
			<span className="text-[20px] font-[650] tracking-[0.08em] tabular-nums">{pairing.pin}</span>
			<span className="min-w-0 flex-1 text-[12px]/[1.35] text-text-dim">
				{t(pairing.confirm ? "controls.bluetooth.pinMatch" : "controls.bluetooth.pinType", { name: name ?? "" })}
			</span>
			{pairing.confirm && (
				<>
					<Button onClick={() => answer(false)}>{t("controls.bluetooth.pinNo")}</Button>
					<Button variant="primary" onClick={() => answer(true)}>
						{t("controls.bluetooth.pinYes")}
					</Button>
				</>
			)}
		</div>
	);
}
