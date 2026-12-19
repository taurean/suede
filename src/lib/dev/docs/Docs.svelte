<!--
@component
Dev-only. A page of the docs at `/dev/docs`. `live-docs.svelte.ts` gives it new data on every change.
-->
<script lang="ts">
	import DocsLink from './DocsLink.svelte';
	import type { DocsPage } from './model';
	import ModuleIndex from './ModuleIndex.svelte';
	import ModulePage from './ModulePage.svelte';

	const { page }: { page: DocsPage } = $props();

	const title = $derived(
		page.kind === 'index' ? 'Docs' : `${page.kind === 'module' ? page.docs.path : page.path} · Docs`
	);
</script>

<svelte:head><title>{title}</title></svelte:head>

<main>
	{#if page.kind === 'index'}
		<ModuleIndex modules={page.modules} />
	{:else if page.kind === 'module'}
		<ModulePage docs={page.docs} exampleSource={page.exampleSource} />
	{:else}
		<h1>No docs at <code>{page.path}</code></h1>
		<p>
			<code>src/lib</code> has no such file, or it exports nothing. It may have been renamed or deleted.
		</p>
		<p><DocsLink>All docs</DocsLink></p>
	{/if}
</main>

<style>
	/* The page says itself that a file has an error. The overlay would cover that. */
	:global(vite-error-overlay) {
		display: none;
	}

	main {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--gap-2xl);
		max-width: 64rem;
		margin: 0 auto;
		padding: var(--gap-2xl) var(--gap-lg) var(--gap-5xl);
	}

	h1,
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	h1 {
		font-size: var(--text-4xl);
		line-height: var(--leading-tight);
	}

	p {
		font-size: var(--text-md);
		line-height: var(--leading-loose);
	}

	code {
		font-family: var(--ff-mono);
		font-size: 0.9em;
	}
</style>
