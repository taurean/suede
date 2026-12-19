import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createLogger, createServer, type Plugin, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import type { DocsPage } from './model';
import { devDocs } from './plugin';

/** Stands for a project whose `hooks.server.ts` sends every request to a login page. */
const redirectToLogin: Plugin = {
	name: 'redirect-to-login',
	configureServer: (server) => () => {
		server.middlewares.use((_request, response) => {
			response.writeHead(302, { location: '/login' }).end();
		});
	}
};

const CARD_EXAMPLE = '<script>\n\timport Card from "./Card.svelte";\n</script>\n<Card />';

const info = vi.fn<(message: string) => void>();
let root: string;
let server: ViteDevServer;
let origin: string;

function save(path: string, source: string): string {
	const file = join(root, 'src/lib', path);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, source);
	return file;
}

async function open(path: string) {
	const response = await fetch(origin + path, { redirect: 'manual' });
	const html = await response.text();
	const data = /type="application\/json">(.*?)<\/script>/s.exec(html)?.[1];
	return { status: response.status, html, page: data && (JSON.parse(data) as DocsPage) };
}

// One server, because each would load TypeScript's libraries again.
beforeAll(async () => {
	// Inside the project, so that its source can import packages.
	mkdirSync('.svelte-kit', { recursive: true });
	root = mkdtempSync(join(process.cwd(), '.svelte-kit/docs-'));
	writeFileSync(join(root, 'tsconfig.json'), '{ "extends": "$app/tsconfig" }');
	cpSync('src/lib/dev', join(root, 'src/lib/dev'), { recursive: true });
	save('utils/slug.ts', 'export function slug() {}');
	save('ui/Card.svelte', '<p>Card</p>');
	save('ui/Card.example.svelte', CARD_EXAMPLE);
	save('[id] é.ts', 'export const id = 1;');

	const customLogger = { ...createLogger('silent'), info };
	server = await createServer({
		root,
		configFile: false,
		customLogger,
		plugins: [devDocs(), svelte({ configFile: false }), redirectToLogin],
		server: { host: '127.0.0.1', port: 0, watch: null }
	});
	await server.listen();
	origin = server.resolvedUrls!.local[0].replace(/\/$/, '');
	await open('/dev/docs');
}, 60_000);

afterAll(async () => {
	await server.close();
	rmSync(root, { recursive: true });
});

describe('devDocs', () => {
	it('serves the index, before the project redirects', async () => {
		expect((await open('/')).status).toBe(302);
		for (const url of ['/dev/docs', '/dev/docs/']) {
			expect(await open(url)).toMatchObject({
				status: 200,
				page: {
					kind: 'index',
					modules: [
						{ path: '[id] é.ts', isComponent: false, exportNames: ['id'] },
						{ path: 'ui/Card.svelte', isComponent: true, exportNames: [] },
						{ path: 'utils/slug.ts', isComponent: false, exportNames: ['slug'] }
					]
				}
			});
		}
	});

	it('serves a page for each file, with the source of its example', async () => {
		expect(await open('/dev/docs/utils/slug.ts')).toMatchObject({
			status: 200,
			page: { kind: 'module', docs: { path: 'utils/slug.ts' } }
		});
		const card = await open('/dev/docs/ui/Card.svelte');
		expect(card.html).toContain('/@vite/client');
		expect(card.page).toMatchObject({ kind: 'module', exampleSource: CARD_EXAMPLE });
	});

	it('answers 404 for a path with no docs, and names it', async () => {
		expect(await open('/dev/docs/%5Bid%5D%20%C3%A9.ts')).toMatchObject({ status: 200 });
		expect(await open('/dev/docs/old/thing%20one.ts')).toMatchObject({
			status: 404,
			page: { kind: 'missing', path: 'old/thing one.ts' }
		});
		expect(await open('/dev/docs/%zz')).toMatchObject({
			status: 404,
			page: { kind: 'missing', path: '%zz' }
		});
	});

	it('leaves other paths to the project', async () => {
		expect((await open('/dev/docs-of-mine')).status).toBe(302);
		expect((await open('/dev/docs.html')).status).toBe(302);
	});

	it('tells open pages about a saved file, and then serves its new docs', async () => {
		const send = vi.spyOn(server.environments.client.hot, 'send');
		onTestFinished(() => send.mockRestore());
		const added = '/dev/docs/utils/added.ts';

		const file = save('utils/added.ts', 'export const first = 1;');
		server.watcher.emit('add', file);
		expect(send).toHaveBeenLastCalledWith('dev-docs:change');
		expect((await open(added)).page).toMatchObject({ docs: { entries: [{ name: 'first' }] } });

		save('utils/added.ts', 'export const second = 1;');
		server.watcher.emit('change', file);
		expect((await open(added)).page).toMatchObject({ docs: { entries: [{ name: 'second' }] } });

		rmSync(file);
		server.watcher.emit('unlink', file);
		expect((await open(added)).status).toBe(404);
	});

	it("prints its address after Vite's own", () => {
		info.mockClear();

		server.printUrls();

		const printed = info.mock.calls.map(([message]) => message);
		expect(printed.length).toBeGreaterThan(1);
		expect(printed.at(-1)).toContain('Docs');
		expect(printed.at(-1)).toContain(`${origin}/dev/docs`);
	});
});
