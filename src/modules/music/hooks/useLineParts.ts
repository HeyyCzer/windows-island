import { type RefObject, useLayoutEffect, useState } from "react";
import { splitLine } from "../lyrics";

/** Layout width in px, with decimals and without the island's animations (transforms). */
const widthOf = (el: HTMLElement) => Number.parseFloat(getComputedStyle(el).width) || 0;

/** Absorbs the rounding of a line that fits exactly (px). */
const TOLERANCE = 0.05;

/**
 * `text` split into parts that fit the width of `sizer`, an element holding
 * the whole text on a single line. Just the text itself when it fits,
 * or when not `enabled`.
 */
export function useLineParts(text: string, sizer: RefObject<HTMLElement | null>, enabled: boolean): string[] {
	const [split, setSplit] = useState({ text, parts: [text] });

	useLayoutEffect(() => {
		const el = sizer.current;
		if (!el || !enabled) return;
		const update = () => {
			// Measured in the page, not in a canvas: it needs the exact font and its features.
			const probe = el.cloneNode() as HTMLElement;
			probe.style.cssText = "position:absolute;width:max-content";
			el.after(probe);
			const parts = splitLine(text, widthOf(el) + TOLERANCE, (s) => {
				probe.textContent = s;
				return widthOf(probe);
			});
			probe.remove();
			setSplit({ text, parts });
		};
		update();
		const ro = new ResizeObserver(update);
		ro.observe(el);
		return () => ro.disconnect();
	}, [text, sizer, enabled]);

	return enabled && split.text === text ? split.parts : [text];
}
