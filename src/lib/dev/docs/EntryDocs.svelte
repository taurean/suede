<!--
@component
Dev-only. One export, or one member of a class.
-->
<script lang="ts">
	import Code from './Code.svelte';
	import EntryDocs from './EntryDocs.svelte';
	import FieldTable from './FieldTable.svelte';
	import type { Entry } from './model';
	import Prose from './Prose.svelte';

	const { entry, isMember = false }: { entry: Entry; isMember?: boolean } = $props();
	const { name, label } = $derived(entry);
</script>

{#snippet examples(codes: string[])}
	{#each codes as code, index (index)}
		<p class="caption">Example</p>
		<Code {code} label="Example of {name}" />
	{/each}
{/snippet}

<div id={isMember ? undefined : name} class={['entry', { member: isMember }]}>
	<svelte:element this={isMember ? 'h4' : 'h3'}>
		{#if isMember}{name}{:else}<a href="#{encodeURIComponent(name)}">{name}</a>{/if}
		<span class="label">{label}</span>
	</svelte:element>

	<Prose text={entry.description} />
	{#if entry.type !== undefined}<Code code="{name}: {entry.type}" label="Type of {name}" />{/if}
	{#if entry.definition}<Code code={entry.definition} label="Definition of {name}" />{/if}

	{#each entry.signatures as signature, index (index)}
		{@const { code, description, parameters, returns } = signature}
		<Code {code} label="Signature of {name}" />
		<Prose text={description} />
		{#if parameters.length > 0}
			<FieldTable
				label="Parameters of {code}"
				heading="Parameter"
				fields={parameters.map(({ isOptional, ...parameter }) => ({
					...parameter,
					notes: isOptional ? ['optional'] : []
				}))}
			/>
		{/if}
		{#if label !== 'constructor'}
			<div class="returns">
				<p class="caption">Returns <code>{returns.type}</code></p>
				<Prose text={returns.description} />
			</div>
		{/if}
		{@render examples(signature.examples)}
	{/each}
	{@render examples(entry.examples)}

	{#each entry.members as member (`${member.label} ${member.name}`)}
		<EntryDocs entry={member} isMember />
	{/each}
</div>

<style>
	.entry {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--gap-md);
		scroll-margin-top: var(--gap-xl);
	}

	.member {
		margin-top: var(--gap-sm);
		padding-left: var(--gap-lg);
		border-left: 1px solid var(--hue-z0-border);
	}

	h3,
	h4 {
		margin: 0;
		font-family: var(--ff-mono);
		font-size: var(--text-xl);
		font-weight: var(--fw-semibold);
		line-height: var(--leading-tight);
		overflow-wrap: anywhere;
	}

	h4 {
		font-size: var(--text-md);
	}

	h3 a {
		color: inherit;
		text-decoration-color: var(--hue-z0-divider);
		text-underline-offset: 0.2em;
	}

	.label {
		margin-left: var(--gap-sm);
		color: var(--hue-z0-muted);
		font-family: var(--ff-sans);
		font-size: var(--text-sm);
		font-weight: var(--fw-regular);
	}

	.caption {
		margin: 0;
		color: var(--hue-z0-muted);
		font-size: var(--text-sm);
		line-height: var(--leading-loose);
		overflow-wrap: anywhere;
	}

	.caption code {
		color: var(--hue-z0-fg);
		font-size: inherit;
	}
</style>
