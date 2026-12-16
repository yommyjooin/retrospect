<!--
  질문 세트 카드 그림(#464, system.md 7절). 28 × 16칸을 SVG 사각형으로 그린다(가로로 이은 같은 색 칸은 한 번에, PersonIcon과 같은 방식).
  장식이라 읽지 않는다(aria-hidden). 카드 이름이 이미 말한다. 2px 먹 테두리를 그림 자신이 두른다(바깥 116 × 68).
-->
<script lang="ts">
	import { SET_ART, SET_ART_CELL, SET_ART_COLS, SET_ART_PALETTE, SET_ART_ROWS, type SetArtKey } from './question-set-art';

	let { art }: { art: SetArtKey } = $props();

	const runs = $derived.by(() => {
		const out: { x: number; y: number; w: number; fill: string }[] = [];
		SET_ART[art].forEach((row, y) => {
			let x = 0;
			while (x < row.length) {
				let end = x + 1;
				while (end < row.length && row.charAt(end) === row.charAt(x)) end++;
				out.push({ x, y, w: end - x, fill: SET_ART_PALETTE[row.charAt(x)] ?? 'transparent' });
				x = end;
			}
		});
		return out;
	});
</script>

<svg
	class="art"
	width={SET_ART_COLS * SET_ART_CELL}
	height={SET_ART_ROWS * SET_ART_CELL}
	viewBox="0 0 {SET_ART_COLS} {SET_ART_ROWS}"
	shape-rendering="crispEdges"
	aria-hidden="true"
	focusable="false"
>
	{#each runs as r (`${r.x}.${r.y}`)}
		<rect x={r.x} y={r.y} width={r.w} height="1" fill={r.fill} />
	{/each}
</svg>

<style>
	.art {
		display: block;
		box-sizing: content-box;
		flex: none;
		border: 2px solid var(--ink);
	}
</style>
