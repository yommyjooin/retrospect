<!--
  화면 기다림 점(flows 00 0-17, #714). 불러오기 점 셋(`PixelDots`)을 보이는 화면(뷰포트) 가운데에 둔다. 보이는 글은 없고
  화면 읽기에는 "불러오는 중"이 읽힌다(`role="status"`). 페이지 기다림(`Loading`)과 목록 기다림(각 화면)이 이 한 부품을 같이 쓰므로
  두 기다림 사이에 점이 자리를 옮기지 않는다. 어느 화면도 모른다(frontend.md 1절).
  - 자리: `position: fixed`로 뷰포트 가운데. 넓은 화면의 가운데 한 칸과 아래 탭과도 상관없다. 누름을 막지 않는다.
  - `delay`(ms): 그 뒤에야 점이 보인다(전역 `.wait-late`, CSS 애니메이션 지연). 읽히는 글은 처음부터 있다. 0이면 곧바로.
  - 이어받기: 이미 보이던 점이 사라진 같은 화면 갱신(페이지 기다림 → 목록 기다림)에서 새로 붙는 점은 지연 없이 보인다.
    보이던 점이 사라질 때 표시를 하고 같은 갱신이 끝나면(마이크로태스크) 지운다. 시간을 짐작하지 않는다.
  - 상태 영역(`role="status"`)에 `aria-busy`를 두지 않는다: 일부 화면 읽기가 읽기를 미룬다.
-->
<script module lang="ts">
	/** 보이던 점이 방금 사라졌다(같은 화면 갱신 안) */
	let handoff = false;
</script>

<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import PixelDots from './PixelDots.svelte';

	let { delay = 0, srLabel = '불러오는 중' }: { delay?: number; srLabel?: string } = $props();

	const wait = untrack(() => (handoff ? 0 : delay));
	/** 점이 보이는 상태인가(지연이 없거나 지연 애니메이션이 끝났다) */
	let shown = wait === 0;

	onDestroy(() => {
		if (!shown) return;
		handoff = true;
		queueMicrotask(() => (handoff = false));
	});
</script>

<div class="wait" role="status">
	<span class="dots" class:wait-late={wait > 0} style:--wait-delay="{wait}ms" onanimationend={() => (shown = true)}>
		<PixelDots />
	</span>
	<span class="sr-only">{srLabel}</span>
</div>

<style>
	.wait {
		position: fixed;
		inset: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}
</style>
