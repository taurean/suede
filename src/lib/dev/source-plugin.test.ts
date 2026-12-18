import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { dirname, join } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { compile } from 'svelte/compiler';
import { render } from 'svelte/server';
import { createServer } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import AnnotateFixture from './AnnotateFixture.svelte';
import { annotateSource, restoreUsageColumns, stampSource } from './source-plugin';

const FILE = 'src/routes/+page.svelte';

/** Where an editor puts the cursor for the first `text` in `code`, counting columns from 1. */
function position(code: string, text: string): string {
	const before = code.slice(0, code.indexOf(text)).split('\n');
	return `${before.length}:${before[before.length - 1].length + 1}`;
}

function stamps(code: string): string[] {
	return Array.from(
		code.matchAll(/<([\w:]+) data-source="([^"]+)"/g),
		([, tag, at]) => `${tag} ${at}`
	);
}

describe('stampSource', () => {
	it('gives every element the line and column of its opening tag', () => {
		const code = `<script lang="ts">
	import Card from './Card.svelte';
	let { tag, open }: { tag: string; open: boolean } = $props();
</script>

<Card>
	<h1>Title</h1>
</Card><p>After <em>the</em> card</p>
{#if open}
	<button
		type="button">Go</button>
{/if}
<svelte:element this={tag}>Any</svelte:element>
`;

		expect(stamps(stampSource(code, FILE)!.code)).toEqual([
			`h1 ${FILE}:${position(code, '<h1')}`,
			`p ${FILE}:${position(code, '<p>')}`,
			`em ${FILE}:${position(code, '<em')}`,
			`button ${FILE}:${position(code, '<button')}`,
			`svelte:element ${FILE}:${position(code, '<svelte:element')}`
		]);
	});

	it('leaves components alone, so a stamp cannot arrive through their rest props', () => {
		expect(stampSource('<Card title="a" />', FILE)?.code ?? '').not.toContain('data-source');
	});

	it("leaves an element that has the app's own data-source attribute alone", () => {
		const code = '<ul data-source="api"><li>One</li></ul>';

		expect(stamps(stampSource(code, FILE)!.code)).toEqual(['ul api', `li ${FILE}:1:23`]);
	});

	it('leaves a file with a syntax error for Svelte to report', () => {
		expect(stampSource('<p>{#if}</p>', FILE)).toBeUndefined();
	});

	it('keeps every line where it was, and maps columns back to the original', () => {
		const code = '<main>\n\t<b>one</b><button onclick={() => save()}>Save</button>\n</main>\n';
		const stamped = stampSource(code, FILE)!;
		const map = new SourceMap({
			...stamped.map,
			file: FILE,
			sourceRoot: '',
			sourcesContent: [code]
		});

		for (const text of ['one', 'save()', 'Save', '</main>']) {
			const [line, column] = position(stamped.code, text).split(':').map(Number);
			const [originalLine, originalColumn] = position(code, text).split(':').map(Number);
			expect(map.findOrigin(line, column), text).toMatchObject({
				lineNumber: originalLine,
				columnNumber: originalColumn
			});
		}
	});
});

describe('restoreUsageColumns', () => {
	it("gives each component its column in the original file, not the stamped one's", () => {
		const code = `<script>
	import Card from './Card.svelte';
</script>
<Card /><p><b>x</b><Card>inner <i>text</i><Card /></Card></p>
`;
		const stamped = stampSource(code, FILE)!;
		const usageColumns = (js: string) =>
			Array.from(js.matchAll(/'component',\s*\w+,\s*(\d+),\s*(\d+)/g), ([, line, column]) => [
				Number(line),
				Number(column)
			]);
		const compiled = (source: string) =>
			compile(source, { dev: true, filename: FILE, generate: 'client' }).js.code;

		const original = usageColumns(compiled(code));
		expect(original).toHaveLength(3);
		expect(usageColumns(compiled(stamped.code))).not.toEqual(original);
		expect(usageColumns(restoreUsageColumns(compiled(stamped.code), stamped.stamps))).toEqual(
			original
		);
	});
});

describe('annotateSource', () => {
	it('stamps a server-rendered page, which the component tests then hydrate', async () => {
		const { body } = render(AnnotateFixture, { props: { onaction: () => {} } });

		expect(body).toContain('<h1 data-source="src/lib/dev/AnnotateFixture.svelte:10:2">');
		await expect(body).toMatchFileSnapshot('./annotate-fixture.ssr.txt');
	});

	it('hot reloads an edit that only moves an element, with its new line', async () => {
		// Inside the project, so that the page can import Svelte.
		mkdirSync('.svelte-kit', { recursive: true });
		const root = mkdtempSync(join(process.cwd(), '.svelte-kit/annotate-'));
		onTestFinished(() => rmSync(root, { recursive: true }));
		const url = '/src/lib/dev/Page.svelte';
		const file = join(root, url);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, '<h1>Title</h1>\n');

		const server = await createServer({
			root,
			configFile: false,
			logLevel: 'silent',
			plugins: [annotateSource(), svelte({ configFile: false })],
			server: { middlewareMode: true, ws: false, watch: null }
		});
		onTestFinished(() => server.close());
		const { client } = server.environments;
		const send = vi.spyOn(client.hot, 'send');
		const served = async () => (await client.transformRequest(url))?.code;
		expect(await served()).toContain('data-source="src/lib/dev/Page.svelte:1:1"');

		writeFileSync(file, '\n\n<h1>Title</h1>\n');
		server.watcher.emit('change', file);

		await vi.waitFor(() =>
			expect(send).toHaveBeenCalledWith(
				expect.objectContaining({
					type: 'update',
					updates: [expect.objectContaining({ path: url })]
				})
			)
		);
		expect(await served()).toContain('data-source="src/lib/dev/Page.svelte:3:1"');
	});
});
