import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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

describe("pipe permissions", () => {
	test("accepts the pipes the app lets plugins open", () => {
		expect(validate("pipe:discord-ipc")).toMatchObject({ ok: true });
	});

	test("refuses any other pipe", () => {
		for (const permission of ["pipe:", "pipe:discord-ipc-0", "pipe:anything"]) {
			const { ok, output } = validate(permission);
			expect(ok).toBe(false);
			expect(output).toContain(`unknown permission '${permission}'`);
		}
	});
});
