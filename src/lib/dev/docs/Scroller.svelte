<!--
@component
Dev-only. Scrolls wide content in its own box. The keyboard can scroll it too, but only stops at
it when there is something to scroll.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	const { label, children }: { label: string; children: Snippet } = $props();

	let boxWidth = $state(0);
	let contentWidth = $state(0);
	const overflows = $derived(contentWidth > boxWidth);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
	class="box"
	bind:clientWidth={boxWidth}
	role={overflows ? 'region' : undefined}
	aria-label={overflows ? label : undefined}
	tabindex={overflows ? 0 : undefined}
>
	<div class="content" bind:offsetWidth={contentWidth}>{@render children()}</div>
</div>

<style>
	.box {
		overflow-x: auto;
	}

	.content {
		width: fit-content;
		min-width: 100%;
	}
</style>
