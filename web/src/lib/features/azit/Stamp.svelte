<!--
  기념품 우표 칸(12-22 #691, flows 11 "기념품 이름 줄과 우표", system.md 7-1, 시안 `design/explorations/1222-azit/azit-1222-3.html` `.stampc`).
  점선 바깥틀 + 열두 색 가운데 하나의 면 + 면 가운데의 그림 + 오른쪽 아래 둥근 소인(해 네 자리만). 칸 전체가 장식(`aria-hidden`)이라 이름은 카드 글자가 말한다. 소인에 숨은 글을 두지 않는다.
  - 색: `postageIndex`(이름 표의 색 칸 또는 공식, `keepsake-names.ts`)가 정한 번호의 `--postage-N-face`(면)·`--postage-N-art`(그림)이다.
  - `soon`(곧 올 기념품): 그림만 blur(4px). 면·테두리·소인은 또렷하다.
  - `size`: `list` 목록 카드(칸 52×56, 그림 28, 소인 32) / `card` 도착 엽서(칸 78×90, 그림 44, 소인 44).
-->
<script lang="ts">
	import type { KeepsakeKey } from './keepsake';
	import { postageIndex } from './keepsake-names';
	import { keepsakeIcon } from './room-art';

	let { keepsake, size = 'list', soon = false }: { keepsake: KeepsakeKey; size?: 'list' | 'card'; soon?: boolean } = $props();

	const n = $derived(postageIndex(keepsake));
	const pic = keepsakeIcon();
</script>

<span
	class="stamp {size}"
	class:soon
	style:--face="var(--postage-{n}-face)"
	style:--art="var(--postage-{n}-art)"
	aria-hidden="true"
>
	<span class="face">
		<svg viewBox="-1 -1 {pic.w + 2} {pic.h + 2}" shape-rendering="crispEdges" focusable="false">
			{#each pic.rects as r, k (k)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill="currentColor" />{/each}
		</svg>
	</span>
	<span class="pmk">{keepsake.year}</span>
</span>

<style>
	.stamp {
		position: relative;
		flex: none;
		display: block;
		box-sizing: border-box;
		width: var(--w);
		height: var(--h);
		padding: 3px;
		border: 2px dashed var(--ink);
		border-radius: 2px;
		background: var(--paper);
	}
	.list {
		--w: 52px;
		--h: 56px;
		--art-px: 28px;
		--pmk-px: 32px;
		padding: 2px;
	}
	.card {
		--w: 78px;
		--h: 90px;
		--art-px: 44px;
		--pmk-px: 44px;
		padding: 5px;
	}
	/* 도착 엽서: 소인은 엽서가 놓인 뒤 0.3초에 찍힌다 */
	.card .pmk {
		animation: pmk 0.3s ease-out 1.6s backwards;
	}
	/* 그림은 면의 가로·세로 가운데 */
	.face {
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		border: 2px solid var(--ink);
		background: var(--face);
		color: var(--art);
		overflow: hidden;
	}
	svg {
		display: block;
		flex: none;
		width: var(--art-px);
		height: var(--art-px);
	}
	.soon svg {
		filter: blur(4px);
		opacity: 0.8;
	}
	/* 소인: 면의 오른쪽 아래에 걸쳐 그림 일부를 덮는다. 칸 밖으로 나가지 않는다 */
	.pmk {
		position: absolute;
		right: 0;
		bottom: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: var(--pmk-px);
		height: var(--pmk-px);
		border: 2px solid var(--postmark);
		border-radius: 50%;
		background: rgb(255 253 246 / 0.94);
		color: var(--postmark);
		font: 400 13px / 1 var(--f-pixel);
		letter-spacing: -0.04em;
		transform: rotate(-14deg);
	}
	@keyframes pmk {
		from {
			opacity: 0;
			transform: scale(1.7) rotate(-14deg);
		}
		60% {
			opacity: 1;
		}
	}
</style>
