<!--
  불러오는 중(flow-01-entry.md 1-1·1-2, flows 1-A): 밤하늘 바탕만, 글자 없음. 1초가 넘으면 한 줄.
-->
<script lang="ts">
	import { SKY } from '#lib/scene/palette.js';
	import { messages } from './messages';

	let late = $state(false);

	$effect(() => {
		const timer = setTimeout(() => (late = true), 1000);
		return () => clearTimeout(timer);
	});
</script>

<main class="sky" style:background={SKY} aria-busy="true">
	{#if late}<p>{messages.loading}</p>{/if}
</main>

<style>
	.sky {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	p {
		font: var(--t-title);
		color: var(--on-bg);
	}
</style>
