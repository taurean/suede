import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { createExtractor } from './extract';
import type { ModuleDocs } from './model';

const LIBRARY = join(process.cwd(), 'src/lib');

/** The docs of a `src/lib` that holds only `sources`, with the project's real dependencies. */
function project(sources: Record<string, string>) {
	const files = new Map(
		Object.entries(sources).map(([path, source]) => [join(LIBRARY, path), source])
	);
	const extractor = createExtractor(process.cwd(), {
		list: () => [...files.keys()],
		read: (file) => files.get(file)
	});
	return {
		modules: extractor.modules,
		page: (path: string) => pageOf(extractor.modules(), path),
		save(path: string, source: string) {
			files.set(join(LIBRARY, path), source);
			extractor.changed(join(LIBRARY, path));
		},
		/** Deletes a file that the watcher has not reported yet. */
		removeUnnoticed(path: string) {
			files.delete(join(LIBRARY, path));
		},
		remove(path: string) {
			files.delete(join(LIBRARY, path));
			extractor.changed(join(LIBRARY, path));
		}
	};
}

function pageOf(modules: ModuleDocs[], path: string): ModuleDocs {
	const page = modules.find((module) => module.path === path);
	if (!page) throw new Error(`No docs for ${path}, only for ${modules.map(({ path }) => path)}`);
	return page;
}

function entry(page: ModuleDocs, name: string) {
	const found = page.entries.find((entry) => entry.name === name);
	if (!found) throw new Error(`${page.path} has no ${name}`);
	return found;
}

function prop(page: ModuleDocs, name: string) {
	const found = page.component?.props.find((prop) => prop.name === name);
	if (!found) throw new Error(`${page.path} has no prop ${name}`);
	return found;
}

describe('modules', () => {
	const { modules, page } = project({
		'index.ts': '// place files here\n',
		'utils/slug.ts': 'export const slug = 1;',
		'utils/slug.test.ts': 'export const helper = 1;',
		'utils/globals.d.ts': 'export type Ambient = 1;',
		'server/secrets.ts': `
			import { env } from '$env/dynamic/private';
			if (!env.KEY) throw new Error('no key');
			/** Signs a message. */
			export function sign(message: string): string { return message + env.KEY; }
			throw new Error('imported');
		`,
		'mail.server.ts': 'export const from = "a";',
		'server.ts': 'export const port = 1;',
		'observer.ts': 'export const seen = 1;',
		'dev/tool.ts': 'export const tool = 1;',
		'ui/Card.svelte': '<p>Card</p>',
		'ui/Card.example.svelte': '<p>Example</p>',
		'ui/Card.svelte.ts': 'export const cardCount = 1;'
	});

	it('are the files that export something, without tests, examples, ambient types or dev tools', () => {
		expect(modules().map(({ path }) => path)).toEqual([
			'mail.server.ts',
			'observer.ts',
			'server.ts',
			'server/secrets.ts',
			'ui/Card.svelte',
			'ui/Card.svelte.ts',
			'utils/slug.ts'
		]);
	});

	it('are server-only by directory or file name, as in SvelteKit', () => {
		const serverOnly = modules().filter(({ isServerOnly }) => isServerOnly);

		expect(serverOnly.map(({ path }) => path)).toEqual([
			'mail.server.ts',
			'server.ts',
			'server/secrets.ts'
		]);
	});

	it('are documented without being run', () => {
		expect(entry(page('server/secrets.ts'), 'sign').signatures[0]).toMatchObject({
			code: 'sign(message: string): string',
			description: 'Signs a message.'
		});
	});

	it('keep a component apart from the .svelte.ts module beside it', () => {
		expect(page('ui/Card.svelte').component).toBeDefined();
		expect(page('ui/Card.svelte.ts').component).toBeUndefined();
		expect(entry(page('ui/Card.svelte.ts'), 'cardCount').type).toBe('1');
	});
});

describe('functions', () => {
	const { page } = project({
		'text.ts': `
			interface Options {
				/** Where to cut. */
				length: number;
				suffix?: string;
			}

			/** Reads one value. */
			export function read(key: string): string;
			/** Reads several. */
			export function read(key: string[]): string[];
			export function read(key: string | string[]) { return key; }

			/**
			 * Cuts \`text\` short.
			 *
			 * @param text - What to cut.
			 * @param options How to cut it.
			 * @param options.suffix Goes after the cut.
			 * @returns The short text.
			 * @example
			 * cut('Long text', { length: 4 });
			 */
			export function cut(text: string, { length, suffix = '…' }: Options, ...rest: number[]) {
				return Promise.resolve(text.slice(0, length) + suffix + rest);
			}

			/** Doubles. */
			export const double = <T extends number>(value: T, times = 2) => value * times;

			type Handler = (event: Event) => void;
			/** Runs on save. */
			export const onSave: Handler = () => {};

			export function bare() {}

			export function scheme(version: string | undefined, year?: number) {}
		`
	});
	const text = page('text.ts');

	it('show every overload with its own description, and not the implementation', () => {
		const { label, signatures } = entry(text, 'read');

		expect(label).toBe('function');
		expect(signatures.map(({ code, description }) => [code, description])).toEqual([
			['read(key: string): string', 'Reads one value.'],
			['read(key: string[]): string[]', 'Reads several.']
		]);
	});

	it('show parameters, the inferred return type, @param, @returns and @example', () => {
		expect(entry(text, 'cut').signatures).toEqual([
			{
				code: 'cut(text: string, { length, suffix }: Options, ...rest: number[]): Promise<string>',
				description: 'Cuts `text` short.',
				parameters: [
					{ name: 'text', type: 'string', isOptional: false, description: 'What to cut.' },
					{
						name: '{ length, suffix }',
						type: 'Options',
						isOptional: false,
						description: 'How to cut it.'
					},
					{ name: 'length', type: 'number', isOptional: false, description: 'Where to cut.' },
					{
						name: 'suffix',
						type: 'string',
						isOptional: true,
						defaultValue: "'…'",
						description: 'Goes after the cut.'
					},
					{ name: '...rest', type: 'number[]', isOptional: false, description: '' }
				],
				returns: { type: 'Promise<string>', description: 'The short text.' },
				examples: ["cut('Long text', { length: 4 });"]
			}
		]);
	});

	it('include constants that hold a function', () => {
		expect(entry(text, 'double')).toMatchObject({
			label: 'function',
			signatures: [
				{
					code: 'double<T extends number>(value: T, times?: number): number',
					description: 'Doubles.',
					parameters: [
						{ name: 'value', type: 'T' },
						{ name: 'times', type: 'number', isOptional: true, defaultValue: '2' }
					]
				}
			]
		});
		expect(entry(text, 'onSave').signatures[0]).toMatchObject({
			code: 'onSave(event: Event): void',
			description: 'Runs on save.'
		});
	});

	it('keep `undefined` in the type of a parameter that must be passed', () => {
		expect(entry(text, 'scheme').signatures[0].parameters).toMatchObject([
			{ name: 'version', type: 'string | undefined', isOptional: false },
			{ name: 'year', type: 'number', isOptional: true }
		]);
	});

	it('without JSDoc have an empty description and no examples', () => {
		expect(entry(text, 'bare').signatures).toEqual([
			{
				code: 'bare(): void',
				description: '',
				parameters: [],
				returns: { type: 'void', description: '' },
				examples: []
			}
		]);
	});
});

describe('types, constants and classes', () => {
	const { page } = project({
		'shapes.ts': `
			/** A point on the page. */
			export interface Point {
				/** From the left. */
				x: number;
			}
			export type Side = 'start' | 'end';
			export enum Level { Low, High }

			/** The default side. */
			export const side: Side = 'start';
			export const SIZES = { small: 1, large: 2 } as const;
			export let current = 'a';

			export const Mode = { Light: 'light' } as const;
			export type Mode = (typeof Mode)[keyof typeof Mode];

			export default { name: 'shapes' };

			/** Counts things. */
			export class Counter<T> extends Map<string, T> {
				/** How many so far. */
				count = 0;
				readonly #secret = 1;
				private hidden = 2;
				protected kept = 3;
				static limit = 10;
				constructor(public start: number) { super(); }
				/** @param by How far. */
				add(by: number): this { return this; }
				get total() { return this.count; }
				private reset() {}
			}
		`
	});
	const shapes = page('shapes.ts');

	it('are in the order of the source', () => {
		expect(shapes.entries.map(({ name }) => name)).toEqual([
			'Point',
			'Side',
			'Level',
			'side',
			'SIZES',
			'current',
			'Mode',
			'default',
			'Counter'
		]);
	});

	it('show a type with its definition as written', () => {
		expect(entry(shapes, 'Point')).toMatchObject({
			label: 'interface',
			description: 'A point on the page.',
			definition: 'export interface Point {\n\t/** From the left. */\n\tx: number;\n}'
		});
		expect(entry(shapes, 'Side').definition).toBe("export type Side = 'start' | 'end';");
		expect(entry(shapes, 'Level').definition).toBe('export enum Level { Low, High }');
	});

	it('show a constant with its type', () => {
		expect(entry(shapes, 'side')).toMatchObject({
			label: 'constant',
			type: 'Side',
			description: 'The default side.'
		});
		expect(entry(shapes, 'SIZES').type).toBe('{ readonly small: 1; readonly large: 2; }');
		expect(entry(shapes, 'current')).toMatchObject({ label: 'variable', type: 'string' });
		expect(entry(shapes, 'default').type).toBe('{ name: string; }');
	});

	it('show a name that is both a constant and a type once, with both', () => {
		expect(shapes.entries.filter(({ name }) => name === 'Mode')).toHaveLength(1);
		expect(entry(shapes, 'Mode')).toMatchObject({
			type: '{ readonly Light: "light"; }',
			definition: 'export type Mode = (typeof Mode)[keyof typeof Mode];'
		});
	});

	it('show only the public members of a class', () => {
		const counter = entry(shapes, 'Counter');

		expect(counter).toMatchObject({
			label: 'class',
			description: 'Counts things.',
			definition: 'export class Counter<T> extends Map<string, T>'
		});
		expect(counter.members.map(({ label, name }) => `${label} ${name}`)).toEqual([
			'constructor new Counter',
			'property count',
			'property start',
			'method add',
			'property total',
			'static property limit'
		]);
		expect(counter.members[1]).toMatchObject({ type: 'number', description: 'How many so far.' });
		expect(counter.members[3].signatures[0]).toMatchObject({
			code: 'add(by: number): this',
			parameters: [{ name: 'by', description: 'How far.' }]
		});
	});
});

describe('re-exports', () => {
	const { page } = project({
		'index.ts': `
			import { slug } from './slug';
			export { slug };
			export { slug as toSlug, missing } from './slug.js';
			export * from '#lib/shapes.js';
			export { default as Card, type Size } from '#lib/ui/Card.svelte';
			export * as all from './shapes';
			export { tick, type Snippet } from 'svelte';
			export * from 'svelte/store';
			export { default as logo } from './logo.svg';
			export { gone } from './gone';
			export { tool } from './dev/tool';
			function local() {}
			export { local as renamed };
		`,
		'slug.ts': 'function make() {}\nexport { make as slug };',
		'shapes.ts': 'export type Shape = 1;',
		'ui/Card.svelte':
			'<script module lang="ts">export type Size = 1;</script>\n<script lang="ts">let { size }: { size: Size } = $props();</script>',
		'dev/tool.ts': '/** Helps. */\nexport const tool = 1;'
	});
	const index = page('index.ts');

	it('link to the page and the name where each is declared', () => {
		const targets = Object.fromEntries(
			index.reExports.filter(({ target }) => target).map(({ name, target }) => [name, target])
		);

		expect(targets).toEqual({
			slug: { path: 'slug.ts', name: 'slug' },
			toSlug: { path: 'slug.ts', name: 'slug' },
			Shape: { path: 'shapes.ts', name: 'Shape' },
			Card: { path: 'ui/Card.svelte' },
			Size: { path: 'ui/Card.svelte', name: 'Size' },
			all: { path: 'shapes.ts' }
		});
	});

	it('name the source of one that has no page, and keep a whole package to one line', () => {
		const sources = index.reExports
			.filter(({ target }) => !target)
			.map(({ name, source }) => `${name} from ${source}`);

		expect(sources.sort()).toEqual([
			'* from svelte/store',
			'Snippet from svelte',
			'gone from ./gone',
			'logo from ./logo.svg',
			'missing from ./slug.js',
			'tick from svelte'
		]);
	});

	it('are documented in place when renamed in the file, or declared where there are no docs', () => {
		expect(index.entries.map(({ name }) => name).sort()).toEqual(['renamed', 'tool']);
		expect(entry(index, 'tool').description).toBe('Helps.');
	});
});

describe('components', () => {
	const { page } = project({
		'Button.svelte': `<!--
@component
A button, or a link.

    indented
-->
<script module lang="ts">
	/** Shared by every button. */
	export const SIZES = ['sm', 'lg'] as const;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Props = Omit<HTMLButtonAttributes & HTMLAnchorAttributes, 'type'> & {
		/** What the button does. */
		type?: HTMLButtonAttributes['type'];
		label: string;
		children?: Snippet;
		'data-kind'?: string;
	};

	let { href, type = 'button', class: className, children, 'data-kind': kind, ...rest }: Props =
		$props();

	/** Moves focus to it. */
	export function focus() {}
</script>

<svelte:head><script type="application/json">{ "not": "code" }</script></svelte:head>
<button {type}>{@render children?.()}</button>`,
		'Picker.svelte': `<script lang="ts" generics="T extends Record<string, unknown>">
	import { Dialog } from 'bits-ui';

	let {
		items,
		pick,
		query = $bindable(''),
		open = $bindable(),
		...rest
	}: { items: T[]; pick: (item: T) => void; query?: string; open?: boolean } & Dialog.ContentProps =
		$props();
</script>`,
		'Fancy.svelte': `<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Button from './Button.svelte';
	const { glow, ...rest }: ComponentProps<typeof Button> & { glow: number } = $props();
</script>`,
		'Alert.svelte': `<script lang="ts">
	interface Base<V> { value: V; note: V | undefined }
	type Props = ({ kind: 'link'; href: string } | { kind: 'text' }) & Base<string>;
	const props: Props = $props();
</script>`,
		'Plain.svelte': '<hr />',
		'Untyped.svelte': '<script>let { children } = $props();</script>',
		'Wrapper.svelte': `<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements';
	let props: HTMLAttributes<HTMLElement> = $props();
</script>`
	});
	const button = page('Button.svelte');

	it('show the @component comment and what either script block exports', () => {
		expect(button.component?.description).toBe('A button, or a link.\n\n    indented');
		expect(button.entries.map(({ name, description }) => [name, description])).toEqual([
			['SIZES', 'Shared by every button.'],
			['focus', '']
		]);
		expect(entry(button, 'focus').signatures[0].description).toBe('Moves focus to it.');
	});

	it('list declared and destructured props, and name where the rest come from', () => {
		expect(button.component?.props.map(({ name }) => name)).toEqual([
			'href',
			'type',
			'class',
			'children',
			'data-kind',
			'label'
		]);
		const type = prop(button, 'type');
		// TypeScript lists the members of a union in no promised order.
		expect(type.type.split(' | ').sort()).toEqual(['"button"', '"reset"', '"submit"', 'null']);
		expect(type).toMatchObject({
			name: 'type',
			defaultValue: "'button'",
			isRequired: false,
			isBindable: false,
			description: 'What the button does.'
		});
		expect(prop(button, 'class').type).toBe('ClassValue | null');
		expect(prop(button, 'children').type).toBe('Snippet<[]>');
		expect(prop(button, 'label').isRequired).toBe(true);
		expect(button.component?.inheritedFrom).toEqual([
			'HTMLButtonAttributes',
			'HTMLAnchorAttributes'
		]);
	});

	it('list the own props of a generic bits-ui wrapper, with its bindable defaults', () => {
		const { component } = page('Picker.svelte');

		expect(component).toEqual({
			description: '',
			generics: 'T extends Record<string, unknown>',
			inheritedFrom: ['Dialog.ContentProps'],
			props: [
				{ name: 'items', type: 'T[]', isRequired: true, isBindable: false, description: '' },
				{
					name: 'pick',
					type: '(item: T) => void',
					isRequired: true,
					isBindable: false,
					description: ''
				},
				{
					name: 'query',
					type: 'string',
					defaultValue: "''",
					isRequired: false,
					isBindable: true,
					description: ''
				},
				{ name: 'open', type: 'boolean', isRequired: false, isBindable: true, description: '' }
			]
		});
	});

	it('list the props of a project component that another one wraps', () => {
		const fancy = page('Fancy.svelte');

		expect(prop(fancy, 'glow').isRequired).toBe(true);
		expect(prop(fancy, 'label')).toMatchObject({ type: 'string', isRequired: true });
		expect(fancy.component?.props.map(({ name }) => name)).not.toContain('href');
		expect(fancy.component?.inheritedFrom).toEqual(['ComponentProps<typeof Button>']);
	});

	it('list the props of every variant, requiring only what all of them require', () => {
		const alert = page('Alert.svelte');

		expect(prop(alert, 'kind')).toMatchObject({ type: '"link" | "text"', isRequired: true });
		expect(prop(alert, 'href')).toMatchObject({ type: 'string', isRequired: false });
		expect(prop(alert, 'value')).toMatchObject({ type: 'string', isRequired: true });
		expect(prop(alert, 'note')).toMatchObject({ type: 'string | undefined', isRequired: true });
	});

	it('cope with no props, untyped props and only inherited ones', () => {
		expect(page('Plain.svelte').component).toEqual({
			description: '',
			props: [],
			inheritedFrom: []
		});
		expect(prop(page('Untyped.svelte'), 'children').type).toBe('any');
		expect(page('Wrapper.svelte').component).toMatchObject({
			props: [],
			inheritedFrom: ['HTMLAttributes<HTMLElement>']
		});
	});
});

describe('changes', () => {
	const CARD = `<script lang="ts">
	let { size = 1 }: { size?: number } = $props();
</script>

<p>{size}</p>`;
	const { modules, page, save, remove, removeUnnoticed } = project({
		'index.ts': "export * from './slug';",
		'Card.svelte': CARD,
		'ok.ts': 'export const ok = 1;'
	});
	modules();

	it('follow a file that is added, renamed inside and deleted', () => {
		expect(page('index.ts').reExports).toEqual([{ name: '*', source: './slug' }]);

		save('slug.ts', 'export function slug() {}');
		expect(entry(page('slug.ts'), 'slug').label).toBe('function');
		expect(page('index.ts').reExports[0].target).toEqual({ path: 'slug.ts', name: 'slug' });

		save('slug.ts', 'export function toSlug() {}');
		expect(page('slug.ts').entries.map(({ name }) => name)).toEqual(['toSlug']);

		remove('slug.ts');
		expect(modules().map(({ path }) => path)).not.toContain('slug.ts');
	});

	it('leave out a file deleted before its change is reported', () => {
		save('old.ts', 'export const old = 1;');
		modules();
		save('new.ts', 'export const fresh = 1;');
		removeUnnoticed('old.ts');
		removeUnnoticed('new.ts');

		expect(modules().map(({ path }) => path)).toEqual(['Card.svelte', 'index.ts', 'ok.ts']);
	});

	it('say where a half-typed component has its syntax error, and recover', () => {
		save('Card.svelte', CARD.replace('<p>{size}</p>', '<p>{size</p>'));
		expect(page('Card.svelte').syntaxError).toMatchObject({ line: 5 });
		expect(page('Card.svelte').syntaxError?.message).not.toContain('\n');
		expect(prop(page('Card.svelte'), 'size').defaultValue).toBe('1');
		expect(entry(page('ok.ts'), 'ok').type).toBe('1');

		for (const broken of ['<script lang="ts">\n\tlet { si', '<script>let { size }: {', '{#if}']) {
			save('Card.svelte', broken);
			expect(page('Card.svelte').syntaxError, broken).toBeDefined();
		}

		save('Card.svelte', CARD);
		expect(page('Card.svelte').syntaxError).toBeUndefined();
		expect(prop(page('Card.svelte'), 'size').type).toBe('number');
	});

	it('keep the page of a module whose syntax error hides its exports', () => {
		save('broken.ts', 'const a = 1;\nexport functio');

		expect(page('broken.ts').syntaxError).toMatchObject({ line: 2 });
	});
});

describe('a tsconfig.json that extends a missing file', () => {
	it('is an error that names both files, not docs full of `any`', () => {
		mkdirSync('.svelte-kit', { recursive: true });
		const root = mkdtempSync(join(process.cwd(), '.svelte-kit/docs-'));
		onTestFinished(() => rmSync(root, { recursive: true }));
		writeFileSync(join(root, 'tsconfig.json'), '{ "extends": "./missing.json" }');

		expect(() => createExtractor(root, { list: () => [], read: () => undefined })).toThrow(
			/tsconfig\.json.*missing\.json/
		);
	});
});

describe('a default-exported class without a name', () => {
	it('is defined by its own first line, not the text before it', () => {
		const { page } = project({
			'anonymous.ts': "import { tick } from 'svelte';\nexport default class {\n\twait = tick;\n}"
		});

		expect(entry(page('anonymous.ts'), 'default').definition).toBe('export default class');
	});
});
