import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createServer, type Plugin } from 'vite';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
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

async function start(sources: Record<string, string>) {
	// Inside the project, so that its source can import packages.
	mkdirSync('.svelte-kit', { recursive: true });
	const root = mkdtempSync(join(process.cwd(), '.svelte-kit/docs-'));
	onTestFinished(() => rmSync(root, { recursive: true }));
	writeFileSync(join(root, 'tsconfig.json'), '{ "extends": "$app/tsconfig" }');
	cpSync('src/lib/dev', join(root, 'src/lib/dev'), { recursive: true });

	const save = (path: string, source: string) => {
		const file = join(root, 'src/lib', path);
		mkdirSync(join(file, '..'), { recursive: true });
		writeFileSync(file, source);
		return file;
	};
	for (const [path, source] of Object.entries(sources)) save(path, source);

	const info = vi.fn<(message: string) => void>();
	const server = await createServer({
		root,
		configFile: false,
		customLogger: {
			info,
			warn() {},
			warnOnce() {},
			error() {},
			clearScreen() {},
			hasErrorLogged: () => false,
			hasWarned: false
		},
		plugins: [devDocs(), svelte({ configFile: false }), redirectToLogin],
		server: { host: '127.0.0.1', port: 0, watch: null }
	});
	onTestFinished(() => server.close());
	await server.listen();

	const origin = server.resolvedUrls!.local[0].replace(/\/$/, '');
	async function open(path: string) {
		const response = await fetch(origin + path, { redirect: 'manual' });
		const html = await response.text();
		const data = /type="application\/json">(.*?)<\/script>/s.exec(html)?.[1];
		return { status: response.status, html, page: data && (JSON.parse(data) as DocsPage) };
	}
	return { root, server, origin, info, save, open };
}

describe('devDocs', () => {
	it('serves the index and a page for each file, before the project redirects', async () => {
		const { open } = await start({
			'utils/slug.ts': 'export function slug() {}',
			'ui/Card.svelte': '<p>Card</p>',
			'ui/Card.example.svelte': '<script>\n\timport Card from "./Card.svelte";\n</script>\n<Card />'
		});

		expect((await open('/')).status).toBe(302);
		for (const url of ['/dev/docs', '/dev/docs/']) {
			expect(await open(url)).toMatchObject({
				status: 200,
				page: {
					kind: 'index',
					modules: [
						{ path: 'ui/Card.svelte', isComponent: true, exportNames: [] },
						{ path: 'utils/slug.ts', isComponent: false, exportNames: ['slug'] }
					]
				}
			});
		}
		expect(await open('/dev/docs/utils/slug.ts')).toMatchObject({
			status: 200,
			page: { kind: 'module', docs: { path: 'utils/slug.ts' } }
		});
		const card = await open('/dev/docs/ui/Card.svelte');
		expect(card.html).toContain('/@vite/client');
		expect(card.page).toMatchObject({
			kind: 'module',
			exampleSource: '<script>\n\timport Card from "./Card.svelte";\n</script>\n<Card />'
		});
	});

	it('answers 404 for a path with no docs, and names it', async () => {
		const { open } = await start({ '[id] é.ts': 'export const id = 1;' });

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
		const { open } = await start({});

		expect((await open('/dev/docs-of-mine')).status).toBe(302);
		expect((await open('/dev/docs.html')).status).toBe(302);
	});

	it('tells open pages about a saved file, and then serves its new docs', async () => {
		const { server, save, open } = await start({});
		const send = vi.spyOn(server.environments.client.hot, 'send');
		expect((await open('/dev/docs')).page).toEqual({ kind: 'index', modules: [] });

		server.watcher.emit('add', save('slug.ts', 'export const slug = 1;'));
		expect(send).toHaveBeenLastCalledWith('dev-docs:change');
		expect((await open('/dev/docs')).page).toMatchObject({ modules: [{ exportNames: ['slug'] }] });

		server.watcher.emit('change', save('slug.ts', 'export const toSlug = 1;'));
		expect((await open('/dev/docs')).page).toMatchObject({
			modules: [{ exportNames: ['toSlug'] }]
		});

		rmSync(join(server.config.root, 'src/lib/slug.ts'));
		server.watcher.emit('unlink', join(server.config.root, 'src/lib/slug.ts'));
		expect((await open('/dev/docs')).page).toEqual({ kind: 'index', modules: [] });
	});

	it("prints its address after Vite's own", async () => {
		const { server, origin, info } = await start({});

		server.printUrls();

		const printed = info.mock.calls.map(([message]) => message);
		expect(printed.at(-1)).toContain('Docs');
		expect(printed.at(-1)).toContain(`${origin}/dev/docs`);
		expect(printed.length).toBeGreaterThan(1);
	});
});
