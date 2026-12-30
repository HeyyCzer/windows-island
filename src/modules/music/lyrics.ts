/** Synced (LRC) lyrics: parsing and finding the line being sung. */

export interface LyricLine {
	/** When the line starts, from the start of the track (ms). */
	ms: number;
	text: string;
}

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Every timed line of an LRC text, in order. A line with several stamps
 * (a repeated chorus) appears once per stamp; tags like `[ar:…]` and empty
 * lines (instrumental breaks) are kept out, except that an empty line ends
 * the line before it.
 */
export function parseLrc(lrc: string): LyricLine[] {
	const lines: LyricLine[] = [];
	for (const raw of lrc.split(/\r?\n/)) {
		const stamps = [...raw.matchAll(STAMP)];
		if (!stamps.length) continue;
		const text = raw.replace(STAMP, "").trim();
		for (const [, m, s, frac = "0"] of stamps) {
			const ms = (Number(m) * 60 + Number(s)) * 1000 + Number(frac.padEnd(3, "0").slice(0, 3));
			lines.push({ ms, text });
		}
	}
	lines.sort((a, b) => a.ms - b.ms);
	return lines;
}

/** Index of the line being sung at `ms`, or -1 before the first one. */
export function lineAt(lines: LyricLine[], ms: number): number {
	let lo = 0;
	let hi = lines.length - 1;
	let found = -1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		if (lines[mid].ms <= ms) {
			found = mid;
			lo = mid + 1;
		} else hi = mid - 1;
	}
	return found;
}

/** Slowest a line is expected to be sung (ms per letter); a longer gap after it is a pause. */
const MS_PER_LETTER = 110;
/** One of these characters is a whole syllable, so it takes as long as a few letters. */
const SYLLABLE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;

/** How long a text takes to sing, counted in letters. */
const letters = (text: string) => text.length + 2 * (text.match(SYLLABLE)?.length ?? 0);

/**
 * A line cut into the fewest parts that fit in `room`, all about as long, so
 * no word is left alone at the end. `measure` gives the width of a text.
 */
export function splitLine(text: string, room: number, measure: (text: string) => number): string[] {
	if (room <= 0 || measure(text) <= room) return [text];
	const pieces = text.split(/\s+/).flatMap((word) => {
		const [first, ...rest] = measure(word) > room ? segments(word) : [word];
		return [{ text: first, gap: " " }, ...rest.map((s) => ({ text: s, gap: "" }))];
	});
	const pack = (limit: number) => {
		const parts: string[] = [];
		for (const { text: piece, gap } of pieces) {
			const longer = parts.length ? parts[parts.length - 1] + gap + piece : "";
			if (longer && measure(longer) <= limit) parts[parts.length - 1] = longer;
			else parts.push(piece);
		}
		return parts;
	};
	// The narrowest limit that needs no extra part is the one that evens them out.
	const count = pack(room).length;
	let lo = 0;
	let hi = room;
	for (let i = 0; i < 8; i++) {
		const mid = (lo + hi) / 2;
		if (pack(mid).length <= count) hi = mid;
		else lo = mid;
	}
	return pack(hi);
}

/** The words of a text written without spaces (Chinese, Japanese), punctuation kept with the word before it. */
function segments(text: string): string[] {
	const out: string[] = [];
	for (const { segment, isWordLike } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
		if (isWordLike || !out.length) out.push(segment);
		else out[out.length - 1] += segment;
	}
	return out;
}

/**
 * Which part of a split line is being sung, `elapsed` ms into it. LRC only
 * times whole lines, so each part gets a share of the time until the next line
 * (`duration`) by its length, leaving out a pause at the end.
 */
export function partAt(parts: string[], elapsed: number, duration: number): number {
	const total = letters(parts.join(""));
	const msPerLetter = Math.min(duration / total, MS_PER_LETTER);
	let end = 0;
	for (let i = 0; i < parts.length - 1; i++) {
		end += letters(parts[i]) * msPerLetter;
		if (elapsed < end) return i;
	}
	return parts.length - 1;
}
