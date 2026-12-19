<script lang="ts">
	import Code from './Code.svelte';
	import { loadExample } from './examples';
	import { CHANGE_EVENT } from './shell';

	const { path, source }: { path: string; source: string } = $props();

	let hasFailed = false;

	const loading = $derived(load(path));

	async function load(path: string) {
		try {
			return await loadExample(path);
		} catch (error) {
			report(error);
			throw error;
		}
	}

	function report(error: unknown) {
		hasFailed = true;
		console.error(error);
	}

	const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

	$effect(() => {
		// The browser keeps a module that failed to load, so only a new page can try it again.
		const retry = () => hasFailed && location.reload();
		import.meta.hot?.on(CHANGE_EVENT, retry);
		return () => import.meta.hot?.off(CHANGE_EVENT, retry);
	});
</script>

{#snippet failure(summary: string, error: unknown)}
	<p class="failure"><strong>{summary}</strong> {messageOf(error)}</p>
{/snippet}

<div class="live">
	{#await loading then Example}
		<svelte:boundary onerror={report}>
			<Example />
			{#snippet failed(error)}{@render failure('This example threw an error.', error)}{/snippet}
		</svelte:boundary>
	{:catch error}
		{@render failure('This example did not load.', error)}
	{/await}
</div>
<Code code={source.trim()} label="Source of the example" />

<style>
	.live {
		padding: var(--gap-xl);
		border: 1px solid var(--hue-z0-border);
		border-radius: var(--radius-md);
		overflow-x: auto;
	}

	.failure {
		margin: 0;
		font-size: var(--text-md);
		line-height: var(--leading-loose);
		overflow-wrap: anywhere;
	}
</style>
