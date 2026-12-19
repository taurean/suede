import { mount, unmount } from 'svelte';
import Annotate from './Annotate.svelte';

/** Everything the tool handles itself, so the app never reacts to its clicks or typing. */
const OWN_EVENTS = [
	'pointerdown',
	'pointerup',
	'mousedown',
	'mouseup',
	'click',
	'touchstart',
	'touchend',
	'keydown',
	'keyup'
];

/** Adds the annotate tool to the page and returns a function that removes it. */
export function mountAnnotate(): () => void {
	const host = document.createElement('suede-annotate');
	// Inline and important, so no app rule can restyle or move the host.
	host.style.cssText = `
		all: initial !important;
		direction: ltr !important;
		position: fixed !important;
		z-index: 2147483647 !important;
	`;
	for (const type of OWN_EVENTS) {
		host.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
	}
	document.body.appendChild(host);

	const component = mount(Annotate, {
		target: host.attachShadow({ mode: 'open' }),
		props: { host }
	});

	return () => {
		void unmount(component);
		host.remove();
	};
}
