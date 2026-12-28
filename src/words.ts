export interface WordSpan {
	word: string;
	start: number;
	end: number;
}

const HYPHENS = new Set(["-", "\u2010", "\u2011"]);

/** Splits text into words. Uses the platform segmenter so Chinese and Japanese work too. */
export function segmentWords(text: string): WordSpan[] {
	const words: WordSpan[] = [];
	const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
	for (const { segment, index, isWordLike } of segmenter.segment(text)) {
		if (!isWordLike) continue;
		const previous = words[words.length - 1];
		// Keep "well-known" together.
		if (previous && index === previous.end + 1 && HYPHENS.has(text[previous.end])) {
			previous.end = index + segment.length;
			previous.word = text.slice(previous.start, previous.end);
		} else {
			words.push({ word: segment, start: index, end: index + segment.length });
		}
	}
	return words;
}

/** The word containing the character at `offset`, or ending right before it. */
export function wordAt(text: string, offset: number): WordSpan | null {
	const words = segmentWords(text);
	return (
		words.find((w) => offset >= w.start && offset < w.end) ??
		words.find((w) => offset === w.end) ??
		null
	);
}

/** Base forms to try when a word has no entry of its own. Most likely first. */
export function candidates(input: string): string[] {
	const word = input
		.replace(/[\u2018\u2019]/g, "'")
		.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
	const forms = [input.trim(), word];
	const lower = word.toLowerCase();

	// Possessives, and elisions such as French "l'homme" or Italian "dell'arte".
	forms.push(lower.replace(/'s$/, ""));
	const elision = /^(?:l|d|j|m|t|s|n|c|qu|dell|nell|all|un)'(.+)$/.exec(lower);
	if (elision) forms.push(elision[1]);

	// English inflections. Wrong guesses are harmless: they are only used if the dictionary has them.
	const suffix = (ending: string, ...replacements: string[]) => {
		if (!lower.endsWith(ending) || lower.length - ending.length < 2) return;
		const stem = lower.slice(0, -ending.length);
		for (const replacement of replacements) forms.push(stem + replacement);
	};
	suffix("ies", "y");
	suffix("es", "");
	suffix("s", "");
	suffix("ied", "y");
	suffix("ier", "y");
	suffix("iest", "y");
	suffix("ily", "y");
	suffix("ly", "");
	for (const ending of ["ed", "ing", "er", "est"]) {
		if (!lower.endsWith(ending)) continue;
		const stem = lower.slice(0, -ending.length);
		if (/([b-df-hj-np-tv-z])\1$/.test(stem)) {
			suffix(ending, "", "e");
			forms.push(stem.slice(0, -1));
		} else {
			suffix(ending, "e", "");
		}
	}

	return [...new Set(forms.filter(Boolean))];
}
