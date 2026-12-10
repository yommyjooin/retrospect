<!--
  불러오는 중(flow-01-entry.md 1-1·1-2, flows 1-A): 밤하늘 바탕만, 글자 없음. 1초가 넘으면 한 줄.
-->
<script lang="ts">
	import { SKY } from '#lib/scene/palette.js';
	import { messages } from './messages';

	/** `quiet`: 1초가 넘어도 글자를 띄우지 않는다(웹 첫 주소의 세션 확인 중, flows 1-C) */
	let { quiet = false }: { quiet?: boolean } = $props();
	let late = $state(false);

	$effect(() => {
		if (quiet) return;
		const timer = setTimeout(() => (late = true), 1000);
		return () => clearTimeout(timer);
	});
</script>

<main class="sky" style:background={SKY} aria-busy="true">
	{#if quiet}<p class="sr" role="status">불러오는 중</p>{:else if late}<p>{messages.loading}</p>{/if}
</main>

<style>
	.sky {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
	p:not(.sr) {
		font: var(--t-title);
		color: var(--on-bg);
	}
</style>
