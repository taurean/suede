<script lang="ts">
	import SuedeButton from './SuedeButton.svelte';
</script>

<div>
	<SuedeButton>Save</SuedeButton>
	<SuedeButton disabled>Save</SuedeButton>
	<SuedeButton href="#example-link">Read more</SuedeButton>
</div>

<style>
	div {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--gap-lg);
	}
</style>
