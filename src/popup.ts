import type { Dictionary, Entry } from "./dictionary";
import { renderEntry } from "./render";
import { candidates, segmentWords } from "./words";

export interface Result {
	dictionary: Dictionary;
	entries: Entry[];
}

/** Looks the word up as written, then as its likely base forms. */
export function search(dictionaries: Dictionary[], word: string): Result[] {
	const forms = candidates(word);
	return dictionaries.flatMap((dictionary) => {
		for (const form of forms) {
			const entries = dictionary.lookup(form);
			if (entries.length > 0) return [{ dictionary, entries }];
		}
		return [];
	});
}

export type Trigger = "hover" | "caret" | "selection" | "command";

export interface PopupOptions {
	dictionaries(): Dictionary[];
	size(): { width: number; height: number };
	notify(message: string): void;
}

const HIDE_DELAY = 350;

export class LookupPopup {
	private element: HTMLElement | null = null;
	private anchor: DOMRect | null = null;
	private history: string[] = [];
	private hideTimer: number | undefined;
	/** A pinned popup stays until it is dismissed, instead of following the mouse. */
	pinned = false;
	trigger: Trigger | null = null;
	word = "";

	constructor(private options: PopupOptions) {}

	get isOpen(): boolean {
		return this.element !== null;
	}

	contains(target: EventTarget | null): boolean {
		return !!this.element && !!target && this.element.contains(target as Node);
	}

	/** Shows the popup next to `anchor`. Hover and caret lookups stay silent when nothing is found. */
	show(doc: Document, anchor: DOMRect, word: string, trigger: Trigger): void {
		const passive = trigger === "hover" || trigger === "caret";
		if (this.isOpen && this.word === word && this.element?.ownerDocument === doc) {
			this.cancelHide();
			return;
		}
		const dictionaries = this.options.dictionaries();
		if (dictionaries.length === 0) {
			if (!passive) this.options.notify("Word Peek: add an MDX dictionary in the plugin settings.");
			return;
		}
		const results = search(dictionaries, word);
		if (passive && results.length === 0) return;

		this.hide();
		this.element = doc.body.appendChild(doc.createElement("div"));
		this.element.className = "mdict-popup";
		this.element.addEventListener("mouseenter", () => this.cancelHide());
		this.element.addEventListener("mouseleave", () => this.scheduleHide());
		this.element.addEventListener("mousedown", () => (this.pinned = true));
		this.anchor = anchor;
		this.trigger = trigger;
		this.pinned = !passive;
		this.history = [];
		this.render(word, results);
	}

	private navigate(word: string): void {
		this.history.push(this.word);
		this.pinned = true;
		this.render(word, search(this.options.dictionaries(), word));
	}

	private render(word: string, results: Result[]): void {
		const popup = this.element;
		if (!popup) return;
		const doc = popup.ownerDocument;
		const add = <K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, cls: string, text = "") => {
			const child = parent.appendChild(doc.createElement(tag));
			child.className = cls;
			child.textContent = text;
			return child;
		};
		this.word = word;
		popup.replaceChildren();

		const header = add(popup, "div", "mdict-header");
		if (this.history.length > 0) {
			const back = add(header, "button", "mdict-button", "\u2190");
			back.setAttribute("aria-label", "Back");
			back.addEventListener("click", () => {
				const previous = this.history.pop()!;
				this.render(previous, search(this.options.dictionaries(), previous));
			});
		}
		add(header, "span", "mdict-word", word);
		const close = add(header, "button", "mdict-button mdict-close", "\u00d7");
		close.setAttribute("aria-label", "Close");
		close.addEventListener("click", () => this.hide());

		const content = add(popup, "div", "mdict-content");
		for (const { dictionary, entries } of results) {
			add(content, "div", "mdict-dictionary", `${dictionary.name} \u00b7 ${entries[0].headword}`);
			for (const entry of entries) {
				content.appendChild(
					renderEntry(doc, dictionary, entry.html, {
						lookup: (next) => this.navigate(next),
						missing: (message) => this.options.notify(message),
					}),
				);
			}
		}

		if (results.length === 0) {
			add(content, "div", "mdict-empty", "No entry found.");
			const parts = segmentWords(word);
			if (parts.length > 1) {
				add(content, "div", "mdict-empty", "Look up a single word:");
				const chips = add(content, "div", "mdict-chips");
				for (const part of parts.slice(0, 40)) {
					add(chips, "button", "mdict-button", part.word).addEventListener("click", () => this.navigate(part.word));
				}
			}
		}
		this.position();
	}

	private position(): void {
		const popup = this.element;
		const anchor = this.anchor;
		const view = popup?.ownerDocument.defaultView;
		if (!popup || !anchor || !view) return;
		const margin = 8;
		const size = this.options.size();
		const width = Math.min(size.width, view.innerWidth - 2 * margin);
		const below = view.innerHeight - anchor.bottom - 2 * margin;
		const above = anchor.top - 2 * margin;
		const placeBelow = below >= Math.min(size.height, above);
		popup.style.width = `${width}px`;
		popup.style.maxHeight = `${Math.max(120, Math.min(size.height, placeBelow ? below : above))}px`;
		popup.style.left = `${Math.max(margin, Math.min(anchor.left, view.innerWidth - width - margin))}px`;
		popup.style.top = placeBelow ? `${anchor.bottom + 6}px` : "";
		popup.style.bottom = placeBelow ? "" : `${view.innerHeight - anchor.top + 6}px`;
	}

	scheduleHide(): void {
		if (!this.element || this.pinned || this.hideTimer !== undefined) return;
		this.hideTimer = window.setTimeout(() => this.hide(), HIDE_DELAY);
	}

	cancelHide(): void {
		window.clearTimeout(this.hideTimer);
		this.hideTimer = undefined;
	}

	hide(): void {
		this.cancelHide();
		this.element?.remove();
		this.element = null;
		this.anchor = null;
		this.trigger = null;
		this.pinned = false;
		this.word = "";
	}
}
