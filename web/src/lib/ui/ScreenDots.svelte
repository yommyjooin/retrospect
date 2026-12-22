<!--
  화면 기다림 점(flows 00 0-17, #714). 불러오기 점 셋(`PixelDots`)을 보이는 화면(뷰포트) 가운데에 둔다. 보이는 글은 없고
  화면 읽기에는 "불러오는 중"이 읽힌다(`role="status"`). 페이지 기다림(`Loading`)과 목록 기다림(각 화면)이 이 한 부품을 같이 쓰므로
  두 기다림 사이에 점이 자리를 옮기지 않는다. 어느 화면도 모른다(frontend.md 1절).
  - 자리: `position: fixed`로 뷰포트 가운데. 넓은 화면의 가운데 한 칸과 아래 탭과도 상관없다. 누름을 막지 않는다.
  - `delay`(ms): 그 뒤에야 점이 보인다. 잠깐 걸리는 일에는 점을 깜빡이지 않으려는 것이고, CSS 애니메이션 지연으로 센다
    (스크립트 타이머로 상태를 짐작하지 않는다). 읽히는 글은 처음부터 있다. 0이면 곧바로.
  - 움직임 줄이기에서도 지연 뒤에는 점이 보여야 하므로 그 규칙만 `!important`다(`PixelDots`와 같은 예외).
-->
<script lang="ts">
	import PixelDots from './PixelDots.svelte';

	let { delay = 0, srLabel = '불러오는 중' }: { delay?: number; srLabel?: string } = $props();
</script>

<div class="wait" role="status" aria-busy="true">
	<span class="dots" class:late={delay > 0} style:--wait-delay="{delay}ms"><PixelDots /></span>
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
	.late {
		visibility: hidden;
		animation: wait-show 0s linear var(--wait-delay) forwards;
	}
	@keyframes wait-show {
		to {
			visibility: visible;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.late {
			animation: wait-show 0s linear var(--wait-delay) forwards !important;
		}
	}
</style>
