import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import '../../../app.css';
import Docs from './Docs.svelte';
import { showDocs } from './live-docs.svelte';
import type { ComponentDocs, DocsPage, Entry, ModuleDocs } from './model';
import { shellOf } from './shell';

const SLUG: Entry = {
	name: 'slug',
	label: 'function',
	description: '',
	signatures: [
		{
			code: 'slug(text: string): string',
			description: '',
			parameters: [{ name: 'text', type: 'string', isOptional: false, description: '' }],
			returns: { type: 'string', description: '' },
			examples: []
		}
	],
	members: [],
	examples: []
};

const NO_PROPS: ComponentDocs = { description: '', props: [], inheritedFrom: [] };

function showModule(docs: Partial<ModuleDocs>, exampleSource?: string) {
	return render(Docs, {
		page: {
			kind: 'module',
			docs: { path: 'text.ts', isServerOnly: false, entries: [], reExports: [], ...docs },
			exampleSource
		}
	});
}

const headings = () =>
	Array.from(document.querySelectorAll('h1, h2, h3'), (heading) => heading.textContent?.trim());

afterEach(() => {
	vi.restoreAllMocks();
});

describe('docs index', () => {
	it('lists components and modules apart, links each export, and labels server-only ones', async () => {
		render(Docs, {
			page: {
				kind: 'index',
				modules: [
					{ path: 'ui/Card.svelte', isComponent: true, isServerOnly: false, exportNames: [] },
					{ path: 'server/[id].ts', isComponent: false, isServerOnly: true, exportNames: ['sign'] }
				]
			}
		});

		expect(headings()).toEqual(['Docs', 'Components', 'Modules']);
		await expect
			.element(page.getByRole('link', { name: 'ui/Card.svelte' }))
			.toHaveAttribute('href', '/dev/docs/ui/Card.svelte');
		await expect
			.element(page.getByRole('link', { name: 'sign' }))
			.toHaveAttribute('href', '/dev/docs/server/%5Bid%5D.ts#sign');
		expect(page.getByText('Server only').elements()).toHaveLength(1);
	});

	it('says where to put code when nothing is exported', async () => {
		render(Docs, { page: { kind: 'index', modules: [] } });

		expect(headings()).toEqual(['Docs']);
		await expect.element(page.getByText(/Nothing here exports anything yet/)).toBeVisible();
	});
});

describe('docs page of a file', () => {
	it('shows an export without JSDoc at its anchor, with no empty columns or headings', () => {
		showModule({ entries: [SLUG] });

		expect(headings()).toEqual(['text.ts', 'Exports', 'slug function']);
		expect(document.querySelector('#slug h3')).not.toBeNull();
		const columns = Array.from(document.querySelectorAll('thead th'), (th) => th.textContent);
		expect(columns).toEqual(['Parameter', 'Type']);
	});

	it('shows each prop as required or optional, and sums up the inherited ones', async () => {
		showModule({
			path: 'Field.svelte',
			component: {
				description: 'Asks for `text`.',
				props: [
					{ name: 'label', type: 'string', isRequired: true, isBindable: false, description: '' },
					{
						name: 'value',
						type: 'string',
						defaultValue: "''",
						isRequired: false,
						isBindable: true,
						description: 'What was typed.'
					}
				],
				inheritedFrom: ['HTMLInputAttributes']
			}
		});

		const rows = Array.from(document.querySelectorAll('tbody tr'), (row) =>
			Array.from(row.children, (cell) => cell.textContent?.replace(/\s+/g, ' ').trim())
		);
		expect(rows).toEqual([
			['label required', 'string', '', ''],
			['value optional, bindable', 'string', "''", 'What was typed.']
		]);
		await expect
			.element(page.getByText('Also takes the other props of HTMLInputAttributes.'))
			.toBeVisible();
	});

	it('reads as complete for a component with no props and no example', async () => {
		showModule({ path: 'Rule.svelte', component: NO_PROPS });

		expect(headings()).toEqual(['Rule', 'Props']);
		await expect.element(page.getByText('Takes no props.')).toBeVisible();
	});

	it('says that a file with a syntax error may have incomplete docs', async () => {
		showModule({ entries: [SLUG], syntaxError: { message: 'Unexpected token', line: 3 } });

		await expect
			.element(page.getByRole('status'))
			.toHaveTextContent(/syntax error.* may be incomplete.*Line 3: Unexpected token/);
	});

	it('links a re-export to where it is declared, and names the package of another', async () => {
		showModule({
			reExports: [
				{ name: 'slug', source: './slug', target: { path: 'utils/slug.ts', name: 'slug' } },
				{ name: '*', source: 'svelte/store' }
			]
		});

		await expect
			.element(page.getByRole('link', { name: 'slug' }))
			.toHaveAttribute('href', '/dev/docs/utils/slug.ts#slug');
		await expect.element(page.getByText('Everything from svelte/store')).toBeVisible();
	});
});

describe('docs example', () => {
	it('runs beside its source', async () => {
		showModule(
			{ path: 'components/ui/SuedeButton.svelte', component: NO_PROPS },
			'<SuedeButton />'
		);

		await expect.element(page.getByRole('button', { name: 'Save' }).first()).toBeVisible();
		await expect.element(page.getByText('<SuedeButton />')).toBeVisible();
	});

	it('that throws leaves a message and the rest of the page', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		showModule({ path: 'dev/docs/ThrowingFixture.svelte', component: NO_PROPS }, 'source');

		await expect
			.element(page.getByText('This example threw an error. The fixture always throws'))
			.toBeVisible();
		await expect.element(page.getByText('Takes no props.')).toBeVisible();
		expect(log).toHaveBeenCalled();
	});

	it('that does not load leaves a message and the rest of the page', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		showModule({ path: 'Gone.svelte', component: NO_PROPS }, 'source');

		await expect.element(page.getByText(/This example did not load\./)).toBeVisible();
		await expect.element(page.getByText('Takes no props.')).toBeVisible();
	});
});

describe('docs for a path with nothing', () => {
	it('names the path and links to the index', async () => {
		render(Docs, { page: { kind: 'missing', path: 'old/slug.ts' } });

		await expect
			.element(page.getByRole('heading', { name: 'No docs at old/slug.ts' }))
			.toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'All docs' }))
			.toHaveAttribute('href', '/dev/docs');
	});
});

describe('wide signatures and tables', () => {
	const WIDE: Entry = {
		...SLUG,
		signatures: [
			{
				...SLUG.signatures[0],
				code: `slug(${'text: Record<string, string>, '.repeat(8)}): string`,
				parameters: [
					{
						name: 'aParameterWithAVeryLongName',
						type: 'Record<string, Record<string, string>>',
						isOptional: true,
						defaultValue: '{ separator: {} }',
						description: 'What to make a slug of.'
					}
				]
			}
		]
	};

	const box = (name: RegExp) => page.getByRole('region', { name });

	afterEach(() => page.viewport(414, 896));

	it('scroll in their own box at 320px, by keyboard too, and the page does not', async () => {
		await page.viewport(320, 700);
		showModule({ entries: [WIDE] });

		await expect.element(box(/^Signature of slug/)).toHaveAttribute('tabindex', '0');
		await expect.element(box(/^Parameters of slug/)).toHaveAttribute('tabindex', '0');
		expect(document.documentElement.scrollWidth).toBe(320);

		const table = box(/^Parameters of slug/).element();
		(table as HTMLElement).focus();
		await userEvent.keyboard('{ArrowRight}');
		await expect.poll(() => table.scrollLeft).toBeGreaterThan(0);
	});

	it('are no keyboard stop where they fit', async () => {
		await page.viewport(1200, 700);
		showModule({ entries: [SLUG] });

		await expect.element(page.getByRole('table')).toBeVisible();
		expect(document.querySelectorAll('[tabindex]')).toHaveLength(0);
	});
});

describe('an open docs page', () => {
	const typed = (type: string): DocsPage => ({
		kind: 'module',
		docs: {
			path: 'text.ts',
			isServerOnly: false,
			entries: [{ ...SLUG, signatures: [], label: 'constant', type }],
			reExports: []
		}
	});

	function open(first: DocsPage) {
		const target = document.body.appendChild(document.createElement('div'));
		// Taller than any window, so that there is something to scroll.
		target.style.minHeight = '300vh';
		onTestFinished(() => {
			target.remove();
		});
		return showDocs(target, first);
	}

	it('shows the new docs after a change, and stays where it was scrolled to', async () => {
		const request = vi
			.spyOn(window, 'fetch')
			.mockResolvedValue(new Response(shellOf(typed('"</script>"'))));
		const refresh = open(typed('number'));
		await expect.element(page.getByText('slug: number')).toBeInTheDocument();
		window.scrollTo(0, 120);

		await refresh();

		await expect.element(page.getByText('slug: "</script>"')).toBeInTheDocument();
		await expect.element(page.getByText('slug: number')).not.toBeInTheDocument();
		expect(request).toHaveBeenCalledWith(location.href);
		expect(window.scrollY).toBe(120);
	});

	it('shows the last of two quick changes, whichever answer comes first', async () => {
		const answers: ((page: DocsPage) => void)[] = [];
		vi.spyOn(window, 'fetch').mockImplementation(
			() =>
				new Promise((resolve) => {
					answers.push((page) => resolve(new Response(shellOf(page))));
				})
		);
		const refresh = open(typed('number'));
		const both = Promise.all([refresh(), refresh()]);

		answers[1](typed('newest'));
		await expect.element(page.getByText('slug: newest')).toBeInTheDocument();
		answers[0](typed('older'));
		await both;

		await expect.element(page.getByText('slug: newest')).toBeInTheDocument();
	});
});
