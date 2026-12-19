<script lang="ts">
	import DynamicText from './DynamicText.svelte';
	import SuedeButton from './SuedeButton.svelte';

	const titles = ['New chat', 'Suede design system principles', 'Settings'];
	let index = $state(0);
</script>

<p><DynamicText text={titles[index]} /></p>
<SuedeButton onclick={() => (index = (index + 1) % titles.length)}>Change the text</SuedeButton>

<style>
	p {
		margin: 0 0 var(--gap-lg);
		font-size: var(--text-xl);
	}
</style>
