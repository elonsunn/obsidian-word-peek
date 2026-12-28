import { inNote, selectedText, wordAtCaret, wordAtPoint } from "./dom";
import type { LookupPopup } from "./popup";
import type { Settings } from "./settings";

const MAX_AUTO_SELECTION = 80;
const MODIFIER_KEYS = ["Control", "Alt", "Shift", "Meta"];

/** Wires mouse, selection and keyboard events of one window to the popup. */
export function attachTriggers(
	win: Window,
	popup: LookupPopup,
	settings: () => Settings,
	listen: <K extends keyof DocumentEventMap>(type: K, handler: (event: DocumentEventMap[K]) => void) => void,
): () => void {
	const doc = win.document;
	let hoverTimer: number | undefined;
	let caretTimer: number | undefined;
	let lastInput = 0;
	let mouse = { x: -1, y: -1 };
	let buttonDown = false;

	const modifierHeld = (event: MouseEvent | KeyboardEvent) => {
		const { hoverModifier } = settings();
		if (hoverModifier === "ctrl") return event.ctrlKey || event.metaKey;
		if (hoverModifier === "alt") return event.altKey;
		if (hoverModifier === "shift") return event.shiftKey;
		return true;
	};

	const hover = () => {
		if (buttonDown || popup.pinned || selectedText(doc)) return;
		const found = wordAtPoint(doc, mouse.x, mouse.y);
		if (found) popup.show(doc, found.rect, found.word, "hover");
		else popup.scheduleHide();
	};

	listen("mousemove", (event: MouseEvent) => {
		win.clearTimeout(hoverTimer);
		const current = settings();
		if (!current.enabled || !current.hoverLookup) return;
		mouse = { x: event.clientX, y: event.clientY };
		if (popup.contains(event.target)) return;
		if (popup.trigger === "hover" && wordAtPoint(doc, mouse.x, mouse.y)?.word !== popup.word) {
			popup.scheduleHide();
		} else {
			popup.cancelHide();
		}
		if (inNote(event.target as Node) && modifierHeld(event)) {
			hoverTimer = win.setTimeout(hover, current.hoverDelay);
		}
	});

	listen("mousedown", (event: MouseEvent) => {
		win.clearTimeout(hoverTimer);
		buttonDown = true;
		if (!popup.contains(event.target)) popup.hide();
	});

	listen("mouseup", (event: MouseEvent) => {
		buttonDown = false;
		const current = settings();
		if (!current.enabled || !current.selectionLookup || event.button !== 0) return;
		if (popup.contains(event.target)) return;
		// Wait for the editor to finish updating the selection.
		win.setTimeout(() => {
			const found = selectedText(doc);
			if (found && found.word.length <= MAX_AUTO_SELECTION) {
				popup.show(doc, found.rect, found.word, "selection");
			}
		}, 10);
	});

	listen("keydown", (event: KeyboardEvent) => {
		if (event.key === "Escape") return popup.hide();
		if (MODIFIER_KEYS.includes(event.key)) {
			const current = settings();
			// Pressing the hover key while resting on a word looks it up.
			if (current.enabled && current.hoverLookup && current.hoverModifier !== "none" && modifierHeld(event)) {
				win.clearTimeout(hoverTimer);
				hoverTimer = win.setTimeout(hover, 50);
			}
		} else if (!popup.contains(event.target)) {
			win.clearTimeout(hoverTimer);
			popup.hide();
		}
	});

	listen("input", () => (lastInput = Date.now()));

	listen("selectionchange", () => {
		win.clearTimeout(caretTimer);
		const current = settings();
		if (!current.enabled || !current.caretLookup) return;
		caretTimer = win.setTimeout(() => {
			// Do not pop up while typing.
			if (buttonDown || Date.now() - lastInput < 1500) return;
			const found = wordAtCaret(doc);
			if (found) popup.show(doc, found.rect, found.word, "caret");
		}, current.hoverDelay);
	});

	// The popup is anchored to a screen position, so scrolling the note closes it.
	listen("wheel", (event: WheelEvent) => {
		win.clearTimeout(hoverTimer);
		if (!popup.contains(event.target)) popup.hide();
	});

	return () => {
		win.clearTimeout(hoverTimer);
		win.clearTimeout(caretTimer);
	};
}
