<script lang="ts">
	import DocsLink from './DocsLink.svelte';
	import EntryDocs from './EntryDocs.svelte';
	import Example from './Example.svelte';
	import FieldTable from './FieldTable.svelte';
	import type { ModuleDocs } from './model';
	import Prose from './Prose.svelte';

	const { docs, exampleSource }: { docs: ModuleDocs; exampleSource?: string } = $props();

	const { path, component, syntaxError, entries, reExports } = $derived(docs);
	const name = $derived(path.split('/').at(-1)!);
	const inherited = $derived(
		component &&
			new Intl.ListFormat('en').format(component.inheritedFrom.map((name) => `\`${name}\``))
	);
</script>

<nav aria-label="Docs"><DocsLink>All docs</DocsLink></nav>

<header>
	<h1>{component ? name.replace(/\.svelte$/, '') : name}</h1>
	<p class="path">
		<code>src/lib/{path}</code>
		{#if docs.isServerOnly}<span class="server">Server only</span>{/if}
	</p>
	<div role="status">
		{#if syntaxError}
			<p class="notice">
				<strong>This file has a syntax error, so these docs may be incomplete.</strong>
				Line {syntaxError.line}: {syntaxError.message}
			</p>
		{/if}
	</div>
</header>

{#if component}
	<Prose text={component.description} />

	{#if exampleSource !== undefined}
		<section>
			<h2>Example</h2>
			<Example {path} source={exampleSource} />
		</section>
	{/if}

	<section>
		<h2>Props</h2>
		{#if component.generics}
			<Prose text={`Generic over \`${component.generics}\`.`} />
		{/if}
		{#if component.props.length > 0}
			<FieldTable
				label="Props of {name}"
				heading="Prop"
				fields={component.props.map(({ isRequired, isBindable, ...prop }) => ({
					...prop,
					notes: [isRequired ? 'required' : 'optional', ...(isBindable ? ['bindable'] : [])]
				}))}
			/>
		{/if}
		{#if inherited}
			<Prose
				text={`${component.props.length > 0 ? 'Also takes the other props' : 'Takes the props'} of ${inherited}.`}
			/>
		{:else if component.props.length === 0}
			<Prose text="Takes no props." />
		{/if}
	</section>
{/if}

{#if entries.length > 0}
	<section class="entries">
		<h2>Exports</h2>
		{#each entries as entry (entry.name)}<EntryDocs {entry} />{/each}
	</section>
{/if}

{#if reExports.length > 0}
	<section>
		<h2>Re-exports</h2>
		<ul>
			{#each reExports as { name, source, target } (`${name} ${source}`)}
				<li id={name === '*' ? undefined : name}>
					{#if target}
						<DocsLink path={target.path} name={target.name}>{name}</DocsLink> from
						<code>src/lib/{target.path}</code>
					{:else if name === '*'}
						Everything from <code>{source}</code>
					{:else}
						{name} from <code>{source}</code>
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	h1 {
		margin: 0;
		font-size: var(--text-4xl);
		line-height: var(--leading-tight);
		overflow-wrap: anywhere;
	}

	h2 {
		margin: 0;
		font-size: var(--text-2xl);
		line-height: var(--leading-tight);
	}

	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--gap-lg);
	}

	.entries {
		gap: var(--gap-3xl);
	}

	nav,
	.path,
	.notice,
	li {
		font-size: var(--text-md);
		line-height: var(--leading-loose);
		overflow-wrap: anywhere;
	}

	.path {
		margin: var(--gap-xs) 0 0;
		color: var(--hue-z0-muted);
	}

	code {
		font-family: var(--ff-mono);
		font-size: 0.9em;
	}

	.server {
		margin-left: var(--gap-sm);
		color: var(--hue-z0-fg);
		font-weight: var(--fw-semibold);
	}

	.notice {
		margin: var(--gap-xl) 0 0;
		padding: var(--gap-md) var(--gap-lg);
		border-left: 3px solid var(--hue-red-600);
		background: var(--hue-z1-bg);
	}

	ul {
		display: grid;
		gap: var(--gap-xs);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
