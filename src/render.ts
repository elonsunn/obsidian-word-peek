import createDOMPurify from "dompurify";

export interface ResourceSource {
	resource(name: string): Buffer | null;
}

export interface EntryHandlers {
	lookup(word: string): void;
	missing(message: string): void;
}

const MIME: Record<string, string> = {
	png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml",
	webp: "image/webp", bmp: "image/bmp", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
	oga: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", flac: "audio/flac", spx: "audio/ogg",
	ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
};

// Dictionaries assume a light page, so entries stay light even in dark themes.
const BASE_CSS = `
:host { display: block; contain: content; background: #fff; color: #1f1f1f; border-radius: 4px; }
.mdict-body { padding: 6px 10px; overflow-x: auto; overflow-wrap: anywhere; user-select: text; font-size: 14px; line-height: 1.45; }
img { max-width: 100%; }
a { cursor: pointer; }
`;

/** Turns a dictionary reference into an MDD resource name, or null for web and data URLs. */
function resourceName(url: string): string | null {
	const stripped = url.trim().replace(/^(file|sound):\/\//i, "");
	if (!stripped || /^([a-z][a-z0-9+.-]+:|\/\/|#)/i.test(stripped)) return null;
	const name = stripped.split(/[?#]/)[0];
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

function dataUrl(source: ResourceSource, url: string): string | null {
	const name = resourceName(url);
	const data = name && source.resource(name);
	if (!name || !data) return null;
	const mime = MIME[name.slice(name.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
	return `data:${mime};base64,${data.toString("base64")}`;
}

/** Inlines url() references from the dictionary and drops anything that would go online. */
function localizeCss(css: string, source: ResourceSource): string {
	return css
		.replace(/@import[^;]*;?/gi, "")
		.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_match, _quote, url: string) =>
			/^data:/i.test(url) ? `url("${url}")` : `url("${dataUrl(source, url) ?? ""}")`,
		);
}

/**
 * Dictionary HTML is untrusted and Obsidian has Node access, so it is sanitized
 * (no scripts or event handlers) before it reaches the page.
 */
export function renderEntry(
	doc: Document,
	source: ResourceSource,
	html: string,
	handlers: EntryHandlers,
): HTMLElement {
	const host = doc.createElement("div");
	host.className = "mdict-entry";
	const shadow = host.attachShadow({ mode: "open" });

	const addStyle = (css: string) => {
		const style = doc.createElement("style");
		style.textContent = css;
		shadow.appendChild(style);
	};
	addStyle(BASE_CSS);

	const parsed = new DOMParser().parseFromString(html, "text/html");
	for (const link of Array.from(parsed.querySelectorAll('link[rel~="stylesheet" i][href]'))) {
		const name = resourceName(link.getAttribute("href") ?? "");
		const css = name ? source.resource(name) : null;
		if (css) addStyle(localizeCss(css.toString("utf8").replace(/^\uFEFF/, ""), source));
	}

	const fragment: DocumentFragment = createDOMPurify(window).sanitize(html, {
		RETURN_DOM_FRAGMENT: true,
		FORCE_BODY: true,
		FORBID_TAGS: ["form", "input", "textarea", "select", "iframe", "object", "embed", "base", "meta"],
		ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|entry|sound|file|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
	}) as unknown as DocumentFragment;

	// The fragment is still detached here, so nothing loads before its URLs are rewritten.
	for (const element of Array.from(fragment.querySelectorAll("*"))) {
		const isLink = element.tagName === "A" || element.tagName === "AREA";
		for (const attr of ["src", "poster", "background", "href", "xlink:href"]) {
			const value = element.getAttribute(attr);
			if (value === null || (isLink && attr.endsWith("href"))) continue;
			if (/^(data:|#)/i.test(value)) continue;
			const local = dataUrl(source, value);
			if (local) element.setAttribute(attr, local);
			else element.removeAttribute(attr);
		}
		element.removeAttribute("srcset");
		const inline = element.getAttribute("style");
		if (inline) element.setAttribute("style", localizeCss(inline, source));
		if (element.tagName === "STYLE") element.textContent = localizeCss(element.textContent ?? "", source);
	}

	const body = doc.createElement("div");
	body.className = "mdict-body";
	body.appendChild(doc.importNode(fragment, true));
	shadow.appendChild(body);

	const onClick = (event: Event) => {
		const link = (event.target as Element).closest?.("a[href], area[href]");
		if (!link) return;
		event.preventDefault();
		const href = link.getAttribute("href") ?? "";
		if (/^entry:\/\//i.test(href) || /^bword:\/\//i.test(href)) {
			const [word, anchor] = href.replace(/^\w+:\/\//, "").split("#");
			if (word) handlers.lookup(resourceName(word) ?? word);
			else if (anchor) scrollToAnchor(shadow, anchor);
		} else if (href.startsWith("#")) {
			scrollToAnchor(shadow, href.slice(1));
		} else if (/^sound:\/\//i.test(href)) {
			const url = dataUrl(source, href);
			if (!url) handlers.missing("Sound file not found in this dictionary");
			else new Audio(url).play().catch(() => handlers.missing("This audio format cannot be played"));
		} else if (/^https?:\/\//i.test(href)) {
			window.open(href);
		}
	};
	shadow.addEventListener("click", onClick);
	shadow.addEventListener("auxclick", (event) => event.preventDefault());
	return host;
}

function scrollToAnchor(root: ShadowRoot, anchor: string): void {
	const escaped = CSS.escape(anchor);
	root.querySelector(`#${escaped}, [name="${escaped}"]`)?.scrollIntoView({ block: "nearest" });
}
