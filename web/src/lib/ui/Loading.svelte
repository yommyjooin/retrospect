<!--
  화면 전체 기다림. 바탕만 두고 글자는 없다. `label`이 있으면 `delay`ms가 지난 뒤 한 줄을 띄우고, 그 위에 픽셀 점 셋을 같이 띄운다
  (`PixelDots`, system.md 7-1 "불러오기 점"). 글이 없는 화면에는 점도 없다. 글 줄은 `role="status"`다(점은 `aria-hidden`).
  `dots`(ms)를 주면 글 대신 뷰포트 가운데 점 셋(`ScreenDots`)을 그 지연 뒤에 띄운다. 보이는 글은 없고 화면 읽기에는 `srLabel`이 읽힌다(0-17, #714).
  `label`이 없으면 스크린리더에게만 `srLabel`을 읽힌다. 어느 화면·오브제도 모른다(frontend.md 1절).
  바탕 `background`는 CSS 값이다. 기본은 색 테마의 `--bg2`이고, 밤하늘이 필요하면 부르는 쪽이 넘긴다.
-->
<script lang="ts">
	import PixelDots from './PixelDots.svelte';
	import ScreenDots from './ScreenDots.svelte';

	let {
		label,
		delay = 1000,
		dots,
		srLabel = '불러오는 중',
		background = 'var(--bg2)'
	}: { label?: string; delay?: number; dots?: number; srLabel?: string; background?: string } = $props();
	let late = $state(false);

	$effect(() => {
		if (!label) return;
		const timer = setTimeout(() => (late = true), delay);
		return () => clearTimeout(timer);
	});
</script>

<main class="loading" style:background aria-busy="true">
	{#if dots !== undefined}
		<ScreenDots delay={dots} {srLabel} />
	{:else if !label}
		<p class="sr-only" role="status">{srLabel}</p>
	{:else if late}
		<div class="stack">
			<PixelDots />
			<p role="status">{label}</p>
		</div>
	{/if}
</main>

<style>
	.loading {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	/* 점 줄(높이 20) 아래 16px 띄워 글, 합쳐 세로 가운데(loading.md "배치") */
	.stack {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}
	p:not(.sr-only) {
		margin: 0;
		font: var(--t-title);
		color: var(--on-bg);
	}
</style>
