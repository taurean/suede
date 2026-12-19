<script lang="ts">
	import Code from './Code.svelte';
	import { parseProse } from './prose';

	const { text }: { text: string } = $props();
</script>

{#snippet inline(text: string)}
	{#each text.split(/`([^`]+)`/) as part, index (index)}
		{#if index % 2 === 1}<code>{part}</code>{:else}{part}{/if}
	{/each}
{/snippet}

{#each parseProse(text) as block, index (index)}
	{#if block.kind === 'code'}
		<Code code={block.text} label="Code" />
	{:else if block.kind === 'list'}
		<ul>
			{#each block.items as item, index (index)}<li>{@render inline(item)}</li>{/each}
		</ul>
	{:else}
		<p>{@render inline(block.text)}</p>
	{/if}
{/each}

<style>
	p,
	ul {
		max-width: 68ch;
		margin: 0;
		font-size: var(--text-md);
		line-height: var(--leading-loose);
		overflow-wrap: anywhere;
	}

	ul {
		padding-left: var(--gap-xl);
	}

	code {
		font-family: var(--ff-mono);
		font-size: 0.9em;
	}
</style>
