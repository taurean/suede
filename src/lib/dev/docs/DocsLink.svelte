<!--
@component
Dev-only. A link to the docs index, a module's page, or one export on it.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { DOCS_URL, urlOf } from './shell';

	const { path, name, children }: { path?: string; name?: string; children: Snippet } = $props();
</script>

<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the docs are no SvelteKit route -->
<a href={path === undefined ? DOCS_URL : urlOf(path, name)}>{@render children()}</a>
