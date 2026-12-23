<!--
  31명 이상 마당·끝 장면에서 눈길의 내 사람 발밑 금 고리(#714, flows 06 "31명 이상"). 연출 4단계 고리(`me-ring.ts` `ringShape`)와 같은 모양이다.
  글자 없음, 화면 읽기에서 숨는다. 정지 그림이다(반짝 점은 공 둘레 고리만 가진다).
-->
<script lang="ts">
	import { ringShape } from './me-ring';

	type Props = {
		/** 장면 칸 하나의 CSS px */
		cell: number;
		/** 가로 칸 수의 홀짝(사람 그림 가운데가 칸 가운데인가) */
		halfCell: boolean;
		left: number;
		top: number;
	};
	let { cell, halfCell, left, top }: Props = $props();
	const ring = $derived(ringShape(halfCell));
</script>

<span class="foot" data-me-ring aria-hidden="true" style:left="{left}px" style:top="{top}px">
	<svg width={ring.w * cell} height={ring.h * cell} viewBox="0 0 {ring.w} {ring.h}" shape-rendering="crispEdges" focusable="false">
		{#each ring.cells as c (`${c.x}.${c.y}`)}
			<rect x={c.x} y={c.y} width="1" height="1" fill={c.ink ? '#141414' : '#F5C842'} />
		{/each}
	</svg>
</span>

<style>
	.foot {
		position: absolute;
		display: block;
		line-height: 0;
		pointer-events: none;
	}
</style>
