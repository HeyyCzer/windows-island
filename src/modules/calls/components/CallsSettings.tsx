import { XIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button, IconButton, LinkButton } from "../../../components/ui/button";
import { Block, Desc, Divider, List, ListItem, Row } from "../../../components/ui/card";
import { Input } from "../../../components/ui/form";
import { command, providerAction, useProvider } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { setSetting, useSetting } from "../../../core/settings";
import { ignoredApps } from "../settings";
import { CALLS_PROVIDER, type CallsState, type DiscordState } from "../types";

const PORTAL_URL = "https://discord.com/developers/applications";
const ERRORS = [
	"noClient",
	"noDiscord",
	"denied",
	"invalidClient",
	"invalid",
	"unauthorized",
	"network",
	"http",
	"timeout",
];

type T = ReturnType<typeof useT>;

const errorText = (t: T, code: string) =>
	ERRORS.includes(code) ? t(`calls.discord.error.${code}` as Parameters<T>[0]) : code;

function statusText(t: T, discord: DiscordState | undefined, connecting: boolean) {
	if (!discord?.hasClient) return t("calls.discord.desc");
	if (connecting) return t("calls.discord.waiting");
	if (discord.connected) return t("calls.discord.connected");
	if (discord.authorized) return t("calls.discord.offline");
	return t(discord.error === "unauthorized" ? "calls.discord.revoked" : "calls.discord.ready");
}

/** Discord sync, and the apps hidden from the panel. */
export function CallsSettings() {
	return (
		<>
			<DiscordSync />
			<Divider />
			<IgnoredApps />
		</>
	);
}

function DiscordSync() {
	const t = useT();
	const discord = useProvider<CallsState>(CALLS_PROVIDER)?.discord;
	const [busy, setBusy] = useState<"connect" | "other" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [clientId, setClientId] = useState("");
	const [clientSecret, setClientSecret] = useState("");

	const run = async (action: string, payload?: unknown, kind: "connect" | "other" = "other") => {
		setBusy(kind);
		setError(null);
		try {
			await providerAction(CALLS_PROVIDER, action, payload);
			return true;
		} catch (e) {
			setError(errorText(t, String(e)));
			return false;
		} finally {
			setBusy(null);
		}
	};

	const save = async (e: FormEvent) => {
		e.preventDefault();
		if (await run("discordSetClient", { id: clientId, secret: clientSecret })) {
			setClientId("");
			setClientSecret("");
		}
	};

	const shownError = error ?? (discord?.error && discord.error !== "unauthorized" ? errorText(t, discord.error) : null);

	return (
		<Block>
			<Row label={t("calls.discord.title")} desc={statusText(t, discord, busy === "connect")}>
				{discord?.hasClient &&
					(discord.authorized ? (
						<Button variant="danger" disabled={!!busy} onClick={() => run("discordReset")}>
							{t("calls.discord.disconnect")}
						</Button>
					) : (
						<Button variant="primary" disabled={!!busy} onClick={() => run("discordConnect", undefined, "connect")}>
							{t("calls.discord.connect")}
						</Button>
					))}
			</Row>

			{discord && !discord.hasClient && (
				<>
					<Desc>
						{t("calls.discord.how")}{" "}
						<LinkButton onClick={() => command("open_external", { url: PORTAL_URL })}>
							{t("calls.discord.open")}
						</LinkButton>
					</Desc>
					<form className="flex gap-2" onSubmit={save}>
						<Input
							className="flex-1"
							value={clientId}
							placeholder={t("calls.discord.clientId")}
							spellCheck={false}
							onChange={(e) => setClientId(e.target.value)}
						/>
						<Input
							className="flex-1"
							type="password"
							value={clientSecret}
							placeholder={t("calls.discord.clientSecret")}
							autoComplete="off"
							spellCheck={false}
							onChange={(e) => setClientSecret(e.target.value)}
						/>
						<Button type="submit" variant="primary" disabled={!!busy || !clientId.trim() || !clientSecret.trim()}>
							{t("calls.discord.save")}
						</Button>
					</form>
				</>
			)}
			{discord?.hasClient && !discord.authorized && (
				<Desc>
					<LinkButton disabled={!!busy} onClick={() => run("discordReset")}>
						{t("calls.discord.remove")}
					</LinkButton>
				</Desc>
			)}
			{shownError && <Desc tone="error">{shownError}</Desc>}
		</Block>
	);
}

/** Apps hidden from the panel, to bring back. */
function IgnoredApps() {
	const t = useT();
	const ignored = useSetting(ignoredApps);
	return (
		<Block>
			<Row label={t("calls.ignored.title")} desc={t("calls.ignored.desc")} />
			{ignored.length > 0 && (
				<List>
					{ignored.map((app) => (
						<ListItem key={app} name={app}>
							<IconButton
								size="sm"
								tone="danger"
								title={t("calls.ignored.remove")}
								onClick={() =>
									setSetting(
										ignoredApps,
										ignored.filter((a) => a !== app),
									)
								}
							>
								<XIcon size={12} />
							</IconButton>
						</ListItem>
					))}
				</List>
			)}
		</Block>
	);
}
