<script lang="ts">
	import Scroller from './Scroller.svelte';

	const { code, label }: { code: string; label: string } = $props();
</script>

<div class="code">
	<Scroller {label}><pre><code>{code}</code></pre></Scroller>
</div>

<style>
	.code {
		border: 1px solid var(--hue-z1-border);
		border-radius: var(--radius-md);
		background: var(--hue-z1-bg);
		color: var(--hue-z1-fg);
	}

	pre {
		width: max-content;
		margin: 0;
		padding: var(--gap-md) var(--gap-lg);
		font-family: var(--ff-mono);
		font-size: var(--text-sm);
		line-height: var(--leading-loose);
		tab-size: 2;
	}

	code {
		font: inherit;
	}
</style>
