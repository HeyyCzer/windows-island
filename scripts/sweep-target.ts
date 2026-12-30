/**
 * Runs before `tauri dev` (`beforeDevCommand`), or by hand as `bun run sweep`:
 * keeps `src-tauri/target` from growing forever. Cargo never deletes from it,
 * and every version bump, dependency update or new rustc leaves another full
 * copy behind.
 *
 * Only removes what Cargo builds again; the installers in `release/bundle` stay.
 */
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

/** An incremental build unused for this long belongs to a setup that has changed since. */
const INCREMENTAL_MAX_AGE = 3 * 24 * 60 * 60 * 1000;
/** Above this, everything goes and the next build starts from scratch. */
const MAX_SIZE = Number(process.env.TARGET_MAX_GB || 10) * 1024 ** 3;

const target = process.argv[2] ?? join(import.meta.dir, "../src-tauri/target");

/** Never throws: files may be in use, or go away while a build is running. */
function attempt<T>(run: () => T, fallback: T): T {
	try {
		return run();
	} catch {
		return fallback;
	}
}

const list = (dir: string) => attempt(() => readdirSync(dir, { withFileTypes: true }), []);
const subdirs = (dir: string) =>
	list(dir)
		.filter((e) => e.isDirectory())
		.map((e) => join(dir, e.name));
const modified = (path: string) => attempt(() => statSync(path).mtimeMs, 0);
const remove = (path: string) => attempt(() => rmSync(path, { recursive: true, force: true }), undefined);

function size(dir: string): number {
	let total = 0;
	for (const e of list(dir)) {
		const path = join(dir, e.name);
		total += e.isDirectory() ? size(path) : attempt(() => statSync(path).size, 0);
	}
	return total;
}

/** `target/debug`, `target/release` and the same below a `target/<triple>`. */
const profiles = () =>
	subdirs(target)
		.flatMap((dir) => [dir, ...subdirs(dir)])
		.filter((dir) => existsSync(join(dir, ".fingerprint")));

if (existsSync(target)) {
	const before = size(target);
	for (const profile of profiles()) {
		for (const dir of subdirs(join(profile, "incremental"))) {
			const used = Math.max(modified(dir), ...list(dir).map((e) => modified(join(dir, e.name))));
			if (Date.now() - used > INCREMENTAL_MAX_AGE) remove(dir);
		}
	}
	let after = size(target);
	if (after > MAX_SIZE) {
		for (const profile of profiles()) {
			// `.fingerprint` first: without it Cargo rebuilds over whatever is left.
			for (const dir of [".fingerprint", "incremental", "deps", "build"]) remove(join(profile, dir));
		}
		after = size(target);
	}
	if (after < before) {
		const gb = (bytes: number) => `${(bytes / 1024 ** 3).toFixed(1)} GB`;
		console.log(`Swept src-tauri/target: ${gb(before)} -> ${gb(after)}`);
	}
}
