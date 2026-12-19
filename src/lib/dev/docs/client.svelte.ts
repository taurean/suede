import { mount } from 'svelte';
import '../../../app.css';
import Docs from './Docs.svelte';
import { CHANGE_EVENT, pageIn } from './shell';

let page = $state.raw(pageIn(document));
let latestRequest = 0;

async function refresh() {
	const request = ++latestRequest;
	const response = await fetch(location.href);
	const html = await response.text();
	// A save during the request has started another, which may have answered already.
	if (request === latestRequest) page = pageIn(new DOMParser().parseFromString(html, 'text/html'));
}

mount(Docs, {
	target: document.body,
	props: {
		get page() {
			return page;
		}
	}
});

import.meta.hot?.on(CHANGE_EVENT, refresh);
