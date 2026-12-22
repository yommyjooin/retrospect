<!--
  불러오기 점(system.md 7-1, design/explorations/1222-yard/loading.md, #691). 픽셀 점 셋이 왼쪽부터 차례로 튄다.
  장식이라 `aria-hidden`이다. 읽히는 글은 부르는 쪽이 `role="status"`로 둔다. 어느 화면도 모른다(frontend.md 1절).
  - 기본: 마당 불러오는 중 글 위(`--dot-*` 토큰: 8px 사각, 금색, 12px, 주기 1.4s, 시차 .18s).
  - `small`: 흰 종이 화면 "불러오는 중…" 줄 옆(6px, 글자 색 `currentColor`, 6px 오름). 움직임 규칙은 같다.
  - 움직임 줄이기: 점은 제자리에서 한 개씩 차례로 밝아진다(100% ↔ 50%, .7s). 전역 `animation: none !important`를
    이겨야 하므로 이 규칙만 `!important`다(web-client-ui.md 5절의 예외, loading.md "움직임 줄이기").
-->
<script lang="ts">
	let { small = false }: { small?: boolean } = $props();
</script>

<span class="dots" class:small aria-hidden="true"><i style="--i: 0"></i><i style="--i: 1"></i><i style="--i: 2"></i></span>

<style>
	.dots {
		display: inline-flex;
		align-items: flex-end;
		gap: var(--dot-gap);
		height: calc(var(--dot-size) + var(--dot-rise));
	}
	.small {
		--dot-size: 6px;
		--dot-gap: 4px;
		--dot-color: currentColor;
		--dot-rise: 6px;
		margin-inline-start: 8px;
		vertical-align: middle;
	}
	i {
		display: block;
		width: var(--dot-size);
		height: var(--dot-size);
		background: var(--dot-color);
		/* 4px씩(작은 점 2px씩) 끊어 오르고 내린다: 오름 3칸 + 내림 3칸 = 튀는 0.6s, 나머지는 쉼 */
		animation: dot-hop var(--dot-period) step-end infinite;
		animation-delay: calc(var(--i) * var(--dot-stagger));
	}
	@keyframes dot-hop {
		0% {
			transform: translateY(0);
		}
		7.14% {
			transform: translateY(calc(var(--dot-rise) / -3));
		}
		14.29% {
			transform: translateY(calc(var(--dot-rise) * -2 / 3));
		}
		21.43% {
			transform: translateY(calc(var(--dot-rise) * -1));
		}
		28.57% {
			transform: translateY(calc(var(--dot-rise) * -2 / 3));
		}
		35.71% {
			transform: translateY(calc(var(--dot-rise) / -3));
		}
		42.86% {
			transform: translateY(0);
		}
		100% {
			transform: translateY(0);
		}
	}
	@keyframes dot-lit {
		0% {
			opacity: 1;
		}
		33.333% {
			opacity: 0.5;
		}
		100% {
			opacity: 0.5;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		/* 점마다 한 칸(.7s)씩 늦게 밝아지도록 음수 지연으로 위상을 민다: 0, −1.4s, −2.8s */
		i {
			animation: dot-lit calc(var(--dot-period) * 1.5) step-end infinite !important;
			animation-delay: calc(var(--i) * -1 * var(--dot-period)) !important;
		}
	}
</style>
