import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Docs from './Docs.svelte';
import type { ComponentDocs, Entry, ModuleDocs } from './model';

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
