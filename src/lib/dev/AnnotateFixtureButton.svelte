<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	const { children, ...rest }: HTMLButtonAttributes = $props();
</script>

<button class="fixture-button" {...rest}>{@render children?.()}</button>

<style>
	.fixture-button {
		color: rebeccapurple;
	}
</style>
