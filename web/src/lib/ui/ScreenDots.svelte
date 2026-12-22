<!--
  화면 기다림 점(flows 00 0-17, #714). 불러오기 점 셋(`PixelDots`)을 보이는 화면(뷰포트) 가운데에 둔다. 보이는 글은 없고
  화면 읽기에는 "불러오는 중"이 읽힌다(`role="status"`). 페이지 기다림(`Loading`)과 목록 기다림(각 화면)이 이 한 부품을 같이 쓰므로
  두 기다림 사이에 점이 자리를 옮기지 않는다. 어느 화면도 모른다(frontend.md 1절).
  - 자리: `position: fixed`로 뷰포트 가운데. 넓은 화면의 가운데 한 칸과 아래 탭과도 상관없다. 누름을 막지 않는다.
  - `delay`(ms): 그 뒤에야 점이 보인다(전역 `.wait-late`, CSS 애니메이션 지연). 읽히는 글은 처음부터 있다. 0이면 곧바로.
  - 이어받기: 지금 보이는(지연이 끝난) 점이 이미 있으면 새 점은 지연 없이 보인다. 페이지 기다림 → 목록 기다림에서 새 가지가
    옛 가지보다 먼저 만들어지므로(Svelte 5) 모듈의 "보이는 점 수"로 안다. 보인다는 것은 `animationend`(지연 애니메이션 끝)로 안다. 시간을 짐작하지 않는다.
  - 보이던 점이 사라진 같은 그림 프레임 안에 새 점이 만들어져도 이어 받는다(`justGone`, 프레임 하나 사이라 빈 프레임이 없다).
  - 상태 영역에 `aria-busy="true"`를 둔다(계약 시험 flow-14 states가 이 표시를 기다린다).
-->
<script module lang="ts">
	/** 지금 보이는 점의 수(새 점이 옛 점보다 먼저 만들어지면 둘이 잠깐 같이 있다) */
	let visibleCount = 0;
	/** 보이던 점이 방금 사라졌다. 옛 점이 먼저 사라지고 새 점이 만들어지는 순서(느린 덩어리 받기 등)도 이어 받는다. 다음 그림 프레임에서 지운다 */
	let justGone = false;
</script>

<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import PixelDots from './PixelDots.svelte';

	let { delay = 0, srLabel = '불러오는 중' }: { delay?: number; srLabel?: string } = $props();

	const wait = untrack(() => (visibleCount > 0 || justGone ? 0 : delay));
	/** 이 점이 보이는 상태인가(지연이 없거나 지연 애니메이션이 끝났다) */
	let shown = wait === 0;
	if (shown) visibleCount += 1;

	function onEnd(e: AnimationEvent) {
		if (e.target !== e.currentTarget || shown) return;
		shown = true;
		visibleCount += 1;
	}

	onDestroy(() => {
		if (!shown) return;
		visibleCount -= 1;
		justGone = true;
		requestAnimationFrame(() => (justGone = false));
	});
</script>

<div class="wait" role="status" aria-busy="true">
	<span class="dots" class:wait-late={wait > 0} style:--wait-delay="{wait}ms" onanimationend={onEnd}>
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
