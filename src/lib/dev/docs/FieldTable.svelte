<!--
@component
Dev-only. A table of parameters or props. Leaves out a column that no row fills.
-->
<script lang="ts">
	import Prose from './Prose.svelte';
	import Scroller from './Scroller.svelte';

	type Field = {
		name: string;
		type: string;
		defaultValue?: string;
		description: string;
		/** Shown under the name, such as `required`. */
		notes: string[];
	};

	const { label, heading, fields }: { label: string; heading: string; fields: Field[] } = $props();

	const hasDefaults = $derived(fields.some(({ defaultValue }) => defaultValue !== undefined));
	const hasDescriptions = $derived(fields.some(({ description }) => description));
</script>

<Scroller {label}>
	<table aria-label={label}>
		<thead>
			<tr>
				<th scope="col">{heading}</th>
				<th scope="col">Type</th>
				{#if hasDefaults}<th scope="col">Default</th>{/if}
				{#if hasDescriptions}<th scope="col">Description</th>{/if}
			</tr>
		</thead>
		<tbody>
			{#each fields as { name, type, defaultValue, description, notes }, index (index)}
				<tr>
					<th scope="row">
						<code>{name}</code>
						{#if notes.length > 0}<span class="notes">{notes.join(', ')}</span>{/if}
					</th>
					<td class="type"><code>{type}</code></td>
					{#if hasDefaults}
						<td
							>{#if defaultValue !== undefined}<code>{defaultValue}</code>{/if}</td
						>
					{/if}
					{#if hasDescriptions}
						<td class="description"><Prose text={description} /></td>
					{/if}
				</tr>
			{/each}
		</tbody>
	</table>
</Scroller>

<style>
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-sm);
		line-height: var(--leading-loose);
		text-align: left;
	}

	th,
	td {
		padding: var(--gap-sm) var(--gap-xl) var(--gap-sm) 0;
		border-bottom: 1px solid var(--hue-z0-border);
		vertical-align: top;
		font-weight: var(--fw-regular);
	}

	thead th {
		color: var(--hue-z0-muted);
	}

	code {
		font-family: var(--ff-mono);
	}

	tbody th code {
		font-weight: var(--fw-semibold);
		white-space: nowrap;
	}

	.notes {
		display: block;
		color: var(--hue-z0-muted);
	}

	.type {
		min-width: 14rem;
	}

	.description {
		min-width: 18rem;
	}
</style>
