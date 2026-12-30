import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import schema from "./plugin.schema.json";

const root = mkdtempSync(join(tmpdir(), "island-plugin-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** Runs `island-plugin validate` on a plugin asking for `permission`. */
function validate(permission: string) {
	mkdirSync(join(root, "locales"), { recursive: true });
	writeFileSync(join(root, "locales/en.json"), JSON.stringify({ name: "Test" }));
	writeFileSync(join(root, "panel.html"), "<p>Test</p>");
	writeFileSync(
		join(root, "plugin.json"),
		JSON.stringify({
			id: "test-plugin",
			version: "1.0.0",
			sdk: "1.2",
			name: "name",
			modules: [{ id: "main", title: "name", panel: "panel.html" }],
			permissions: [permission],
		}),
	);
	const run = Bun.spawnSync(["node", join(import.meta.dir, "cli.mjs"), "validate", root]);
	return { ok: run.exitCode === 0, output: run.stdout.toString() + run.stderr.toString() };
}

/** The `pipe:` permissions the app accepts, read from its source so the SDK can't fall behind. */
function appPipes() {
	const source = readFileSync(join(import.meta.dir, "../../src-tauri/src/plugins/permissions.rs"), "utf8");
	const list = source.match(/const PIPES: [^=]+= &\[(.*?)\];/s)?.[1] ?? "";
	return [...list.matchAll(/"([^"]+)"/g)].map(([, name]) => `pipe:${name}`);
}

describe("pipe permissions", () => {
	test("accepts the pipes the app lets plugins open", () => {
		const pipes = appPipes();
		expect(pipes).toContain("pipe:discord-ipc");
		for (const permission of pipes) expect(validate(permission)).toMatchObject({ ok: true });
	});

	test("lists the same pipes in the schema", () => {
		const listed = schema.properties.permissions.items.anyOf.flatMap((rule) => rule.enum ?? []);
		expect(listed.filter((permission) => permission.startsWith("pipe:"))).toEqual(appPipes());
	});

	test("refuses any other pipe", () => {
		for (const permission of ["pipe:", "pipe:discord-ipc-0", "pipe:anything"]) {
			const { ok, output } = validate(permission);
			expect(ok).toBe(false);
			expect(output).toContain(`unknown permission '${permission}'`);
		}
	});
});
