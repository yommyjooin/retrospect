<!--
  화면 전체 기다림. 바탕만 두고 글자는 없다. `label`이 있으면 `delay`ms가 지난 뒤 한 줄을 띄운다.
  `label`이 없으면 스크린리더에게만 `srLabel`을 읽힌다. 어느 화면·오브제도 모른다(frontend.md 1절).
  바탕 `background`는 CSS 값이다. 기본은 색 테마의 `--bg2`이고, 밤하늘이 필요하면 부르는 쪽이 넘긴다.
-->
<script lang="ts">
	let {
		label,
		delay = 1000,
		srLabel = '불러오는 중',
		background = 'var(--bg2)'
	}: { label?: string; delay?: number; srLabel?: string; background?: string } = $props();
	let late = $state(false);

	$effect(() => {
		if (!label) return;
		const timer = setTimeout(() => (late = true), delay);
		return () => clearTimeout(timer);
	});
</script>

<main class="loading" style:background aria-busy="true">
	{#if !label}<p class="sr" role="status">{srLabel}</p>{:else if late}<p>{label}</p>{/if}
</main>

<style>
	.loading {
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
