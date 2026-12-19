<script lang="ts">
	import ProjectMark from './ProjectMark.svelte';
</script>

<p><ProjectMark isGreenlit project={3} /></p>
<p><ProjectMark isGreenlit={false} project={7} version="2.31.6" scheme="semver" /></p>
