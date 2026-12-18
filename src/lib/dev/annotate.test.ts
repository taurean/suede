import { describe, expect, it } from 'vitest';
import { leadLocation, locate, toMarkdown, type Note } from './annotate';

const LIBRARY_FILE = 'node_modules/.pnpm/some-ui@1.0.0/node_modules/some-ui/dist/label.svelte';

type FakeElement = { __svelte_meta?: object | null; parentElement: Element | null };

function fakeElement(fake: Partial<FakeElement>): Element {
	return { parentElement: null, ...fake } as Element;
}

function usedIn(file: string, line: number, componentTag: string, parent: object | null = null) {
	return { type: 'component', file, line, column: 0, componentTag, parent };
}

const heading: Note = {
	note: 'make this larger',
	tag: 'h1',
	text: 'suede',
	source: { file: 'src/routes/+page.svelte', line: 1, column: 1 },
	usedIn: [],
	selector: 'main > h1',
	route: '/'
};

describe('locate', () => {
	it('reports the column an editor shows, counting from 1', () => {
		const element = fakeElement({
			__svelte_meta: { parent: null, loc: { file: 'src/routes/+page.svelte', line: 4, column: 2 } }
		});

		expect(locate(element).source).toEqual({ file: 'src/routes/+page.svelte', line: 4, column: 3 });
	});

	it('names every project component around the element, nearest first', () => {
		const element = fakeElement({
			__svelte_meta: {
				loc: { file: 'src/lib/Button.svelte', line: 17, column: 0 },
				parent: usedIn('src/lib/Card.svelte', 5, 'Button', {
					type: 'each',
					file: 'src/routes/+page.svelte',
					line: 8,
					column: 0,
					parent: usedIn(
						'src/routes/+page.svelte',
						9,
						'Card',
						usedIn('node_modules/@sveltejs/kit/src/runtime/components/root.svelte', 38, 'Component')
					)
				})
			}
		});

		expect(locate(element).usedIn).toEqual([
			{ component: 'Button', file: 'src/lib/Card.svelte', line: 5, column: 1 },
			{ component: 'Card', file: 'src/routes/+page.svelte', line: 9, column: 1 }
		]);
	});

	it('leads with the project file that uses a library component', () => {
		const places = locate(
			fakeElement({
				__svelte_meta: {
					loc: { file: LIBRARY_FILE, line: 3, column: 0 },
					parent: usedIn(LIBRARY_FILE, 2, 'Inner', usedIn('src/routes/+page.svelte', 12, 'Label'))
				}
			})
		);

		expect(leadLocation(places)).toMatchObject({ file: 'src/routes/+page.svelte', line: 12 });
	});

	it('names the nearest located ancestor of an element Svelte did not render', () => {
		const section = fakeElement({
			__svelte_meta: { parent: null, loc: { file: 'src/routes/+page.svelte', line: 6, column: 1 } }
		});
		const paragraph = fakeElement({ __svelte_meta: null, parentElement: section });
		const places = locate(fakeElement({ parentElement: paragraph }));

		expect(places).toEqual({
			usedIn: [],
			inside: { file: 'src/routes/+page.svelte', line: 6, column: 2 }
		});
	});

	it('has no location to give when nothing around the element has one', () => {
		expect(locate(fakeElement({}))).toEqual({ usedIn: [] });
	});
});

describe('toMarkdown', () => {
	it('numbers the notes and gives each its details', () => {
		const button: Note = {
			note: 'use the quiet style',
			tag: 'button',
			text: 'Save',
			source: { file: 'src/lib/Button.svelte', line: 17, column: 1 },
			usedIn: [{ component: 'Button', file: 'src/routes/about/+page.svelte', line: 9, column: 2 }],
			selector: 'form > button.primary',
			route: '/about'
		};

		expect(toMarkdown([heading, button])).toBe(`# UI notes (2)

Locations are from when each note was written; lines may have moved since.

## 1. make this larger
- Element: \`<h1>\` "suede"
- Source: \`src/routes/+page.svelte:1:1\`
- Selector: \`main > h1\`
- Route: \`/\`

## 2. use the quiet style
- Element: \`<button>\` "Save"
- Source: \`src/lib/Button.svelte:17:1\`
- Used in: \`<Button>\` at \`src/routes/about/+page.svelte:9:2\`
- Selector: \`form > button.primary\`
- Route: \`/about\`
`);
	});

	it('gives the enclosing location and no source for an element without one', () => {
		const markdown = toMarkdown([
			{
				...heading,
				text: '',
				source: undefined,
				inside: { file: 'src/routes/+page.svelte', line: 6, column: 2 }
			}
		]);

		expect(markdown).toContain(
			'- Element: `<h1>`\n- Inside: `src/routes/+page.svelte:6:2`\n- Selector:'
		);
		expect(markdown).not.toContain('Source');
	});

	it('puts the project file above the library path', () => {
		const markdown = toMarkdown([
			{
				...heading,
				source: { file: LIBRARY_FILE, line: 3, column: 1 },
				usedIn: [{ component: 'Label', file: 'src/routes/+page.svelte', line: 12, column: 1 }]
			}
		]);

		expect(markdown).toContain(
			`- Used in: \`<Label>\` at \`src/routes/+page.svelte:12:1\`\n- Source: \`${LIBRARY_FILE}:3:1\``
		);
	});

	it('uses the first line of a long note as its heading and keeps the rest', () => {
		const markdown = toMarkdown([{ ...heading, note: 'make this larger\nand bolder\n\nplease' }]);

		expect(markdown).toContain(
			'## 1. make this larger\nand bolder\n\nplease\n\n- Element: `<h1>` "suede"'
		);
	});
});
