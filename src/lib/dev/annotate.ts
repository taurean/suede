export type Location = { file: string; line: number; column: number };

export type Usage = Location & { component: string };

/**
 * `inside` is the nearest located ancestor, for an element Svelte did not render itself,
 * such as one from `{@html}`.
 */
export type Places = { source?: Location; usedIn: Usage[]; inside?: Location };

export type ElementDetails = Places & { tag: string; text: string; selector: string };

export type Note = ElementDetails & { note: string; route: string };

/** Undocumented, and set by Svelte in dev only. Nothing outside `locate` reads it. */
type SvelteMeta = { loc: Location; parent: SvelteBlock | null };

type SvelteBlock = Location & { type: string; componentTag?: string; parent: SvelteBlock | null };

const MAX_TEXT_LENGTH = 80;

function isLibraryFile(file: string): boolean {
	return file.split('/').includes('node_modules');
}

/** Svelte counts columns from 0, editors from 1. */
function toLocation({ file, line, column }: Location): Location {
	return { file, line, column: column + 1 };
}

function projectUsages(meta: SvelteMeta): Usage[] {
	const usages: Usage[] = [];
	for (let block = meta.parent; block; block = block.parent) {
		if (block.type === 'component' && block.componentTag && !isLibraryFile(block.file)) {
			usages.push({ component: block.componentTag, ...toLocation(block) });
		}
	}
	return usages;
}

export function locate(element: Element): Places {
	const meta = (element as { __svelte_meta?: SvelteMeta | null }).__svelte_meta;
	if (meta) return { source: toLocation(meta.loc), usedIn: projectUsages(meta) };

	const inside = element.parentElement && leadLocation(locate(element.parentElement));
	return inside ? { usedIn: [], inside } : { usedIn: [] };
}

/** The place to look first: a project file wherever there is one. */
export function leadLocation({ source, usedIn, inside }: Places): Location | undefined {
	if (source && isLibraryFile(source.file) && usedIn.length > 0) {
		const { file, line, column } = usedIn[0];
		return { file, line, column };
	}
	return source ?? inside;
}

function elementText(element: Element): string {
	// SVG elements have no innerText.
	const text = element instanceof HTMLElement ? element.innerText : (element.textContent ?? '');
	const characters = Array.from(text.replace(/\s+/g, ' ').trim());
	if (characters.length <= MAX_TEXT_LENGTH) return characters.join('');
	return `${characters.slice(0, MAX_TEXT_LENGTH).join('').trimEnd()}…`;
}

function selectorStep(element: Element): string {
	const classes = Array.from(element.classList).filter((name) => !/^svelte-/.test(name));
	const step = [element.localName, ...classes].map((name) => CSS.escape(name)).join('.');

	const siblings = Array.from(element.parentElement?.children ?? []);
	if (siblings.filter((sibling) => sibling.matches(step)).length <= 1) return step;

	const sameTag = siblings.filter((sibling) => sibling.localName === element.localName);
	return `${step}:nth-of-type(${sameTag.indexOf(element) + 1})`;
}

/** The shortest path that matches only this element, with its parent kept for context. */
export function selectorFor(element: Element): string {
	const matchesOnlyElement = (selector: string) =>
		element.ownerDocument.querySelectorAll(selector).length === 1;

	const steps: string[] = [];
	for (let current: Element | null = element; current; current = current.parentElement) {
		const byId = current.id && `#${CSS.escape(current.id)}`;
		if (byId && matchesOnlyElement(byId)) return [byId, ...steps].join(' > ');

		steps.unshift(selectorStep(current));
		if (steps.length > 1 && matchesOnlyElement(steps.join(' > '))) break;
	}
	return steps.join(' > ');
}

export function describeElement(element: Element): ElementDetails {
	return {
		tag: element.localName,
		text: elementText(element),
		selector: selectorFor(element),
		...locate(element)
	};
}

function locationCode({ file, line, column }: Location): string {
	return `\`${file}:${line}:${column}\``;
}

function noteSection(note: Note, index: number): string {
	const [heading, ...rest] = note.note.split('\n');
	const body = rest.join('\n').trim();

	const sourceLine = note.source && `- Source: ${locationCode(note.source)}`;
	const usageLines = note.usedIn.map(
		(usage) => `- Used in: \`<${usage.component}>\` at ${locationCode(usage)}`
	);
	const fromLibrary = note.source && isLibraryFile(note.source.file);

	return [
		`## ${index + 1}. ${heading}`,
		body && `${body}\n`,
		`- Element: \`<${note.tag}>\`${note.text && ` "${note.text}"`}`,
		...(fromLibrary ? [...usageLines, sourceLine] : [sourceLine, ...usageLines]),
		note.inside && `- Inside: ${locationCode(note.inside)}`,
		`- Selector: \`${note.selector}\``,
		`- Route: \`${note.route}\``
	]
		.filter(Boolean)
		.join('\n');
}

export function toMarkdown(notes: Note[]): string {
	return [
		`# UI notes (${notes.length})`,
		'Locations are from when each note was written; lines may have moved since.',
		...notes.map(noteSection)
	]
		.join('\n\n')
		.concat('\n');
}
