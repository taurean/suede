import { mount } from 'svelte';
import Docs from './Docs.svelte';
import type { DocsPage } from './model';
import { pageIn } from './shell';

/** Shows a docs page in `target`, and returns a function that brings it up to date. */
export function showDocs(target: HTMLElement, firstPage: DocsPage): () => Promise<void> {
	let page = $state.raw(firstPage);
	let latestRequest = 0;

	mount(Docs, {
		target,
		props: {
			get page() {
				return page;
			}
		}
	});

	return async function refresh() {
		const request = ++latestRequest;
		const response = await fetch(location.href);
		const html = await response.text();
		// A save during the request has started another, which may have answered already.
		if (request === latestRequest)
			page = pageIn(new DOMParser().parseFromString(html, 'text/html'));
	};
}
