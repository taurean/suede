import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { styleText } from 'node:util';
import type { Plugin, ViteDevServer } from 'vite';
import type { createExtractor } from './extract.ts';
import type { DocsPage } from './model.ts';
import { CHANGE_EVENT, DOCS_URL, shellOf } from './shell.ts';

type Extractor = ReturnType<typeof createExtractor>;

function readIfPresent(file: string): string | undefined {
	try {
		return readFileSync(file, 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
		throw error;
	}
}

/** The part of a docs URL after `/dev/docs/`, or nothing for another URL. */
function docsPathOf(url: string): string | undefined {
	const { pathname } = new URL(url, 'http://localhost');
	if (pathname !== DOCS_URL && !pathname.startsWith(`${DOCS_URL}/`)) return;
	const path = pathname.slice(DOCS_URL.length + 1);
	try {
		return decodeURIComponent(path);
	} catch {
		// A stray `%`. No file is documented under it, so the 404 shows it as typed.
		return path;
	}
}

function pageFor(path: string, extractor: Extractor, library: string): DocsPage {
	const modules = extractor.modules();
	if (path === '') {
		return {
			kind: 'index',
			modules: modules.map(({ path, component, isServerOnly, entries, reExports }) => ({
				path,
				isComponent: component !== undefined,
				isServerOnly,
				exportNames: [...entries, ...reExports].map(({ name }) => name)
			}))
		};
	}
	const docs = modules.find((module) => module.path === path);
	if (!docs) return { kind: 'missing', path };
	const example = join(library, path.replace(/\.svelte$/, '.example.svelte'));
	return {
		kind: 'module',
		docs,
		exampleSource: docs.component && readIfPresent(example)
	};
}

function printDocsUrl(server: ViteDevServer) {
	const printUrls = server.printUrls.bind(server);
	server.printUrls = () => {
		printUrls();
		const { local = [], network = [] } = server.resolvedUrls ?? {};
		const [address] = [...local, ...network];
		if (!address) return;
		const url = styleText('cyan', new URL(DOCS_URL, address).href);
		server.config.logger.info(
			`  ${styleText('green', '➜')}  ${styleText('bold', 'Docs')}:    ${url}`
		);
	};
}

/**
 * Dev-only. Serves docs for everything `src/lib` exports at `/dev/docs`, read from the source.
 * The pages are no SvelteKit routes, since a build would keep an entry for each of those.
 */
export function devDocs(): Plugin {
	return {
		name: 'dev-docs',
		apply: 'serve',
		configureServer(server) {
			const { root } = server.config;
			const library = join(root, 'src/lib');
			let extractor: Extractor | undefined;

			// Through Vite, because an import from here would load TypeScript with the dev server.
			async function loadExtractor(): Promise<Extractor> {
				const module = await server.ssrLoadModule(join(import.meta.dirname, 'extract.ts'));
				return module.createExtractor(root, {
					list: () =>
						readdirSync(library, { recursive: true, withFileTypes: true })
							.filter((entry) => entry.isFile())
							.map(({ parentPath, name }) => join(parentPath, name)),
					read: readIfPresent
				});
			}

			function changed(file: string) {
				if (!file.startsWith(join(root, 'src/'))) return;
				extractor?.changed(file);
				server.environments.client.hot.send(CHANGE_EVENT);
			}
			for (const event of ['add', 'change', 'unlink']) server.watcher.on(event, changed);

			server.middlewares.use(async (request, response, next) => {
				const url = request.originalUrl ?? '/';
				const path = docsPathOf(url);
				if (path === undefined) return next();
				try {
					extractor ??= await loadExtractor();
					const page = pageFor(path, extractor, library);
					const html = await server.transformIndexHtml(DOCS_URL, shellOf(page));
					response
						.writeHead(page.kind === 'missing' ? 404 : 200, { 'content-type': 'text/html' })
						.end(html);
				} catch (error) {
					next(error);
				}
			});
			printDocsUrl(server);
		}
	};
}
