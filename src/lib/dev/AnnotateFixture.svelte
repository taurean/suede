<script lang="ts">
	import AnnotateFixtureButton from './AnnotateFixtureButton.svelte';

	const { onaction }: { onaction: (name: string) => void } = $props();

	const html = '<p>from <em>html</em></p>';
</script>

<main>
	<h1>Fixture page</h1>
	<p>A paragraph.</p>
	<AnnotateFixtureButton onclick={() => onaction('button')}>Save</AnnotateFixtureButton>
	<a href="#elsewhere" onclick={() => onaction('link')}>Elsewhere</a>
	<form
		onsubmit={(event) => {
			event.preventDefault();
			onaction('submit');
		}}
	>
		<button>Send</button>
	</form>
	<button disabled>Unavailable</button>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- a constant, here to test such content -->
	<section>{@html html}</section>

	<button popovertarget="fixture-popover">Open popover</button>
	<div id="fixture-popover" popover="auto"><span>In the popover</span></div>

	<dialog aria-label="App dialog"><p>In the dialog</p></dialog>
</main>
