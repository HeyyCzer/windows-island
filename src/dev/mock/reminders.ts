import type { Reminder, RemindersState } from "../../modules/reminders/reminders";
import { defineMock, provider } from "./kit";

const MINUTE = 60_000;
/** Same limit as the backend, in characters. */
const MAX_TEXT = 200;
let nextId = 1;

const reminder = (text: string, at: number): Reminder => ({
	id: `reminder-${nextId++}`,
	text,
	at,
	due: false,
	createdAt: Date.now(),
});

const state = provider<RemindersState>("reminders", { items: [] });

/** Sorts them and marks the ones whose time passed, as the backend does. */
const save = (items: Reminder[]) =>
	state.set({
		items: items.map((r) => (r.at <= Date.now() ? { ...r, due: true } : r)).sort((a, b) => a.at - b.at),
	});

const checkText = (text: string) => {
	const trimmed = text.trim();
	if (!trimmed || [...trimmed].length > MAX_TEXT) throw new Error("invalid text");
	return trimmed;
};

const change = (id: string, patch: Partial<Reminder>) => {
	const { items } = state.get();
	if (!items.some((r) => r.id === id)) throw new Error("no such reminder");
	save(items.map((r) => (r.id === id ? { ...r, ...patch } : r)));
};
/** A new time that hasn't come yet clears `due`. */
const moveTo = (at: number) => ({ at, ...(at > Date.now() ? { due: false } : {}) });
const remove = (payload: unknown) => {
	const { id } = payload as { id: string };
	save(state.get().items.filter((r) => r.id !== id));
};

export const reminders = defineMock({
	label: "Reminders",
	start: () => {
		const now = Date.now();
		save([
			reminder("Call the dentist", now + 25 * MINUTE),
			reminder("Take the cake out of the oven", now + 95 * MINUTE),
			reminder("Send the monthly report to the whole team before the meeting starts", now + 26 * 60 * MINUTE),
		]);
		window.setInterval(() => {
			const { items } = state.get();
			if (items.some((r) => !r.due && r.at <= Date.now())) save(items);
		}, 1000);
	},
	controls: [
		{
			kind: "button",
			label: "One due now",
			run: () => save([...state.get().items, reminder("Stand up and stretch", Date.now())]),
		},
		{
			kind: "button",
			label: "One in 10 s",
			run: () => save([...state.get().items, reminder("Check the laundry", Date.now() + 10_000)]),
		},
		{ kind: "button", label: "Clear", run: () => save([]) },
	],
	actions: {
		reminders: {
			add: (payload) => {
				const { text, at } = payload as { text: string; at: number };
				save([...state.get().items, reminder(checkText(text), at)]);
			},
			update: (payload) => {
				const { id, text, at } = payload as { id: string; text?: string; at?: number };
				change(id, {
					...(text === undefined ? {} : { text: checkText(text) }),
					...(at === undefined ? {} : moveTo(at)),
				});
			},
			remove,
			done: remove,
			snooze: (payload) => {
				const { id, minutes } = payload as { id: string; minutes: number };
				change(id, moveTo(Date.now() + minutes * MINUTE));
			},
			chime: () => {},
		},
	},
});
