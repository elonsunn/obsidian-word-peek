import { wordAt } from "./words";

/** Places where lookup is active: the editor, reading view and the PDF text layer. */
const NOTE_AREAS = ".markdown-source-view .cm-content, .markdown-preview-view, .textLayer";
const BLOCKS = ".cm-line, p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, div";

export interface FoundWord {
	word: string;
	rect: DOMRect;
}

export function inNote(node: Node | null): boolean {
	const element = node instanceof Element ? node : node?.parentElement;
	return !!element?.closest(NOTE_AREAS);
}

/** Expands a position inside a text node to the whole word, even across formatting spans. */
export function wordAtPosition(node: Node, offset: number): (FoundWord & { range: Range }) | null {
	if (node.nodeType !== Node.TEXT_NODE || !inNote(node)) return null;
	const doc = node.ownerDocument!;
	const block = node.parentElement!.closest(BLOCKS);
	if (!block) return null;

	const nodes: { node: Text; start: number }[] = [];
	let text = "";
	let position = -1;
	const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
	for (let current = walker.nextNode() as Text | null; current; current = walker.nextNode() as Text | null) {
		if (current === node) position = text.length + offset;
		nodes.push({ node: current, start: text.length });
		text += current.data;
	}
	const span = position < 0 ? null : wordAt(text, position);
	if (!span) return null;

	const locate = (index: number) => {
		const found = [...nodes].reverse().find((n) => n.start <= index)!;
		return [found.node, index - found.start] as const;
	};
	const range = doc.createRange();
	range.setStart(...locate(span.start));
	const [endNode, endOffset] = locate(span.end - 1);
	range.setEnd(endNode, endOffset + 1);
	return { word: span.word, rect: range.getBoundingClientRect(), range };
}

/** The word under the mouse, only if the pointer is really on its letters. */
export function wordAtPoint(doc: Document, x: number, y: number): FoundWord | null {
	const caret = doc.caretRangeFromPoint(x, y);
	if (!caret) return null;
	const found = wordAtPosition(caret.startContainer, caret.startOffset);
	const hit = found && Array.from(found.range.getClientRects()).some(
		(r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom,
	);
	return hit ? found : null;
}

/** The current selection in a note, if it is non-empty. */
export function selectedText(doc: Document): FoundWord | null {
	const selection = doc.getSelection();
	if (!selection || selection.isCollapsed || !inNote(selection.anchorNode)) return null;
	const word = selection.toString().replace(/\s+/g, " ").trim();
	if (!word) return null;
	return { word, rect: selection.getRangeAt(0).getBoundingClientRect() };
}

export function wordAtCaret(doc: Document): FoundWord | null {
	const selection = doc.getSelection();
	if (!selection?.isCollapsed || !selection.focusNode) return null;
	return wordAtPosition(selection.focusNode, selection.focusOffset);
}
