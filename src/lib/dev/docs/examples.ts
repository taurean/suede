import type { Component } from 'svelte';

// Not in a component: the Svelte plugin would drop the hot update for a new example there.
const examples = import.meta.glob<{ default: Component }>('/src/lib/**/*.example.svelte');

/** Loads the example beside a component, whose path is relative to `src/lib`. */
export async function loadExample(path: string): Promise<Component> {
	const file = `/src/lib/${path.replace(/\.svelte$/, '.example.svelte')}`;
	const load = examples[file];
	if (!load) throw new Error(`Vite has not found ${file} yet.`);
	return (await load()).default;
}
