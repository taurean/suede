import { describe, expect, it } from 'vitest';
import { leadLocation, locate, toMarkdown, type Note } from './annotate';

const LIBRARY_FILE = 'node_modules/.pnpm/some-ui@1.0.0/node_modules/some-ui/dist/label.svelte';

/** An element as Svelte leaves it in dev: `stamp` is the source plugin's, `meta` is Svelte's. */
function fakeElement({
	stamp = null,
	meta,
	parent = null
}: {
	stamp?: string | null;
	meta?: object | null;
	parent?: Element | null;
}): Element {
	return {
		getAttribute: (name: string) => (name === 'data-source' ? stamp : null),
		__svelte_meta: meta,
		parentElement: parent
	} as unknown as Element;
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
	it('names the file, line and column an element was written at', () => {
		const element = fakeElement({ stamp: 'src/routes/(app)/[slug]/+page.svelte:4:3' });

		expect(locate(element)).toEqual({
			source: { file: 'src/routes/(app)/[slug]/+page.svelte', line: 4, column: 3 },
			usedIn: []
		});
	});

	it('names every project component around the element, nearest first', () => {
		const element = fakeElement({
			stamp: 'src/lib/Button.svelte:17:1',
			meta: {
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

	it('keeps the real line, and the usage, of an element Svelte gave the next one’s line', () => {
		const element = fakeElement({
			stamp: 'src/lib/Card.svelte:5:10',
			meta: {
				loc: { file: 'src/lib/Card.svelte', line: 6, column: 0 },
				parent: usedIn('src/routes/+page.svelte', 8, 'Card')
			}
		});

		expect(locate(element)).toEqual({
			source: { file: 'src/lib/Card.svelte', line: 5, column: 10 },
			usedIn: [{ component: 'Card', file: 'src/routes/+page.svelte', line: 8, column: 1 }]
		});
	});

	it('leaves out the usage of an element Svelte took for one of another component', () => {
		const element = fakeElement({
			stamp: 'src/lib/Card.svelte:6:1',
			meta: {
				loc: { file: 'src/lib/Page.svelte', line: 11, column: 0 },
				parent: usedIn('src/routes/+page.svelte', 4, 'Page')
			}
		});

		expect(locate(element).usedIn).toEqual([]);
	});

	it('leads with the project file that uses a library component', () => {
		const places = locate(
			fakeElement({
				meta: {
					loc: { file: LIBRARY_FILE, line: 3, column: 0 },
					parent: usedIn(LIBRARY_FILE, 2, 'Inner', usedIn('src/routes/+page.svelte', 12, 'Label'))
				},
				parent: fakeElement({ stamp: 'src/routes/+page.svelte:10:1' })
			})
		);

		expect(leadLocation(places)).toEqual({ file: 'src/routes/+page.svelte', line: 12, column: 1 });
		expect(places.source).toBeUndefined();
	});

	it('names the nearest located ancestor of an element Svelte did not render', () => {
		const section = fakeElement({ stamp: 'src/routes/+page.svelte:6:2' });
		const paragraph = fakeElement({ meta: null, parent: section });
		const places = locate(fakeElement({ parent: paragraph }));

		expect(places).toEqual({
			usedIn: [],
			inside: { file: 'src/routes/+page.svelte', line: 6, column: 2 }
		});
	});

	it('does not repeat a project line that Svelte gave an element written elsewhere', () => {
		const element = fakeElement({
			meta: { loc: { file: 'src/routes/+page.svelte', line: 9, column: 0 }, parent: null },
			parent: fakeElement({ stamp: 'src/routes/+page.svelte:6:2' })
		});

		expect(locate(element)).toEqual({
			usedIn: [],
			inside: { file: 'src/routes/+page.svelte', line: 6, column: 2 }
		});
	});

	it("does not take the app's own data-source attribute for a location", () => {
		expect(locate(fakeElement({ stamp: 'api:v1' }))).toEqual({ usedIn: [] });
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

	it('gives only the usage of a library element', () => {
		const markdown = toMarkdown([
			{
				...heading,
				source: undefined,
				usedIn: [{ component: 'Label', file: 'src/routes/+page.svelte', line: 12, column: 1 }]
			}
		]);

		expect(markdown).toContain(
			'"suede"\n- Used in: `<Label>` at `src/routes/+page.svelte:12:1`\n- Selector:'
		);
	});

	it('uses the first line of a long note as its heading and keeps the rest', () => {
		const markdown = toMarkdown([{ ...heading, note: 'make this larger\nand bolder\n\nplease' }]);

		expect(markdown).toContain(
			'## 1. make this larger\nand bolder\n\nplease\n\n- Element: `<h1>` "suede"'
		);
	});
});
