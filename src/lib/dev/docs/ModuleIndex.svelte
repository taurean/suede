<script lang="ts">
	import DocsLink from './DocsLink.svelte';
	import type { ModuleSummary } from './model';

	const { modules }: { modules: ModuleSummary[] } = $props();

	const groups = $derived(
		[
			{ title: 'Components', modules: modules.filter(({ isComponent }) => isComponent) },
			{ title: 'Modules', modules: modules.filter(({ isComponent }) => !isComponent) }
		].filter(({ modules }) => modules.length > 0)
	);
</script>

<header>
	<h1>Docs</h1>
	<p>What <code>src/lib</code> exports, read from its source.</p>
</header>

{#each groups as { title, modules } (title)}
	<section>
		<h2>{title}</h2>
		<ul class="modules">
			{#each modules as { path, isServerOnly, exportNames } (path)}
				<li>
					<DocsLink {path}>{path}</DocsLink>
					{#if isServerOnly}<span class="server">Server only</span>{/if}
					{#if exportNames.length > 0}
						<ul class="exports" aria-label="Exports of {path}">
							{#each exportNames as name, index (index)}
								<li>
									{#if name === '*'}and more{:else}<DocsLink {path} {name}>{name}</DocsLink>{/if}
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{:else}
	<p>
		Nothing here exports anything yet. Put a component in <code>src/lib/components/ui/</code>, or a
		function in a <code>.ts</code> file anywhere in <code>src/lib/</code>, and it appears here.
	</p>
{/each}

<style>
	h1,
	h2,
	p {
		margin: 0;
	}

	h1 {
		font-size: var(--text-4xl);
		line-height: var(--leading-tight);
	}

	h2 {
		font-size: var(--text-2xl);
		line-height: var(--leading-tight);
	}

	p {
		max-width: 68ch;
		font-size: var(--text-md);
		line-height: var(--leading-loose);
	}

	header p {
		margin-top: var(--gap-xs);
		color: var(--hue-z0-muted);
	}

	section,
	.modules {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--gap-lg);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		font-size: var(--text-md);
		line-height: var(--leading-loose);
		overflow-wrap: anywhere;
	}

	.modules > li {
		padding-bottom: var(--gap-lg);
		border-bottom: 1px solid var(--hue-z0-border);
	}

	.exports {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--gap-lg);
		font-family: var(--ff-mono);
	}

	.exports li {
		font-size: var(--text-sm);
		line-height: 1.5rem;
	}

	code {
		font-family: var(--ff-mono);
		font-size: 0.9em;
	}

	.server {
		margin-left: var(--gap-sm);
		font-weight: var(--fw-semibold);
	}
</style>
