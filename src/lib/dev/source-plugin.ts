import { parse, type AST } from 'svelte/compiler';
import type { Plugin } from 'vite';

/** An attribute added before `column`, counted from 0, of the original line. */
type Stamp = { line: number; column: number; attribute: string };

type StampedSource = {
	code: string;
	stamps: Stamp[];
	map: { version: 3; sources: string[]; names: string[]; mappings: string };
};

type StampableElement = AST.RegularElement | AST.SvelteElement;

function* elementsIn(node: unknown): Generator<StampableElement> {
	if (!node || typeof node !== 'object') return;
	if ('type' in node && (node.type === 'RegularElement' || node.type === 'SvelteElement')) {
		yield node as StampableElement;
	}
	for (const child of Object.values(node)) yield* elementsIn(child);
}

function hasOwnDataSource(element: StampableElement): boolean {
	return element.attributes.some(
		(attribute) => attribute.type === 'Attribute' && attribute.name === 'data-source'
	);
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** One number of a source map's `mappings`: base64 digits of 5 bits, lowest first. */
function encodeVlq(value: number): string {
	let rest = value < 0 ? (-value << 1) | 1 : value << 1;
	let encoded = '';
	do {
		const digit = rest & 31;
		rest >>>= 5;
		encoded += BASE64[rest > 0 ? digit | 32 : digit];
	} while (rest > 0);
	return encoded;
}

/** Maps every character but the stamps, since a debugger may stop at any column. */
function encodeMappings(lines: string[], stampsByLine: Map<number, Stamp[]>): string {
	let lastColumnAbove = 0;
	return lines
		.map((line, index) => {
			const stampLengths = new Map(
				stampsByLine.get(index + 1)?.map(({ column, attribute }) => [column, attribute.length])
			);
			const segments = [[0, 0, index > 0 ? 1 : 0, -lastColumnAbove].map(encodeVlq).join('')];
			for (let column = 1; column <= line.length; column++) {
				const generatedStep = 1 + (stampLengths.get(column) ?? 0);
				segments.push([generatedStep, 0, 0, 1].map(encodeVlq).join(''));
			}
			lastColumnAbove = line.length;
			return segments.join(',');
		})
		.join(';');
}

/**
 * Adds `data-source="file:line:column"` to the opening tag of every element in a Svelte file.
 * Returns nothing for a file that does not parse, which Svelte then reports itself.
 */
export function stampSource(code: string, file: string): StampedSource | undefined {
	let root: AST.Root;
	try {
		root = parse(code, { modern: true });
	} catch {
		return;
	}

	const stamps = Array.from(elementsIn(root.fragment))
		.filter((element) => !hasOwnDataSource(element))
		.map(({ name_loc: { start, end } }) => ({
			line: end.line,
			column: end.column,
			// The name's column from 0 is the column of the `<` before it from 1.
			attribute: ` data-source="${file}:${start.line}:${start.column}"`
		}));
	const stampsByLine = Map.groupBy(stamps, ({ line }) => line);

	const lines = code.split('\n');
	const stampedLines = lines.map((line, index) => {
		let stamped = '';
		let copied = 0;
		for (const { column, attribute } of stampsByLine.get(index + 1) ?? []) {
			stamped += line.slice(copied, column) + attribute;
			copied = column;
		}
		return stamped + line.slice(copied);
	});

	return {
		code: stampedLines.join('\n'),
		stamps,
		// With no source named, Vite fills in this file and its original content.
		map: {
			version: 3,
			sources: [''],
			names: [],
			mappings: encodeMappings(lines, stampsByLine)
		}
	};
}

/**
 * Svelte's dev output records where each component is used, with columns counted in the stamped
 * code. This puts back the original ones, at the same width so that the source map still fits.
 */
export function restoreUsageColumns(js: string, stamps: Stamp[]): string {
	return js.replace(
		/('component',\s*[^\s,]+,\s*(\d+),\s*)(\d+)(?=,\s*\{ componentTag: )/g,
		(_, before: string, line: string, stampedColumn: string) => {
			let column = Number(stampedColumn);
			for (const stamp of stamps) {
				if (stamp.line === Number(line) && stamp.column < column) column -= stamp.attribute.length;
			}
			return before + String(column).padEnd(stampedColumn.length);
		}
	);
}

/**
 * Dev-only. Marks each element of the project's Svelte files with where it was written, for the
 * annotate tool. Svelte's own record of it is wrong on a server-rendered page for elements that
 * follow a component.
 */
export function annotateSource(): Plugin[] {
	// Component tests would otherwise see the attribute; the annotate tool's own ones need it.
	const directory = process.env.VITEST ? 'src/lib/dev/' : 'src/';
	const stampsById = new Map<string, Stamp[]>();
	let root: string;

	return [
		{
			name: 'annotate-source:stamp',
			apply: 'serve',
			enforce: 'pre',
			configResolved(config) {
				root = config.root;
			},
			transform: {
				filter: { id: /\.svelte$/ },
				handler(code, id) {
					if (!id.startsWith(`${root}/${directory}`)) return;
					const stamped = stampSource(code, id.slice(root.length + 1));
					if (!stamped) return;
					stampsById.set(id, stamped.stamps);
					return { code: stamped.code, map: stamped.map };
				}
			}
		},
		{
			name: 'annotate-source:usage-columns',
			apply: 'serve',
			enforce: 'post',
			transform: {
				filter: { id: /\.svelte$/ },
				handler(js, id) {
					const stamps = stampsById.get(id);
					return stamps && { code: restoreUsageColumns(js, stamps), map: null };
				}
			}
		}
	];
}
