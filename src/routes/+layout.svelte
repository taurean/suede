<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';

	let { children } = $props();

	onMount(() => {
		// Not `dev` from `$app/env`, which leaves the tool's code in the build.
		if (!import.meta.env.DEV) return;
		const mounted = import('#lib/dev/mount.js').then(({ mountAnnotate }) => mountAnnotate());
		return () => mounted.then((unmount) => unmount());
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}
