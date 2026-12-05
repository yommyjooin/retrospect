<script lang="ts">
	import '#lib/ui/global.css';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

{@render children()}
