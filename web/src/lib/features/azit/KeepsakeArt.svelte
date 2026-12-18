<!--
  카드의 기념품 그림 칸(flows 11 "큰 카드"·"작은 카드"·내 아지트 "기념품 카드", #543). 12/25는 모든 기념품이 트리다(계약 `object_type` "tree" 하나).
  테두리 2 먹 + 모서리 10 칸 안에 트리 그림. 장식이라 `aria-hidden`이다(이름은 카드 글자가 말한다).
  `soon`(곧 올 기념품): 그림에만 blur(4px) + 채도 .5·대비 .75·밝기 1.08·배율 1.2, 위에 옅은 막(바탕색 35%). 칸 테두리는 흐리지 않는다(칸이 가장자리를 자른다).
-->
<script lang="ts">
	import { keepsakeIcon } from './room-art';

	let { size, soon = false }: { size: number; soon?: boolean } = $props();
	const pic = keepsakeIcon();
</script>

<span class="pic" class:soon style:width="{size}px" style:height="{size}px" aria-hidden="true">
	<svg viewBox="0 0 {pic.w} {pic.h}" shape-rendering="crispEdges" focusable="false">
		{#each pic.rects as r, n (n)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
	</svg>
</span>

<style>
	.pic {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 10px;
		background: #e5f0e8;
		overflow: hidden;
		box-sizing: border-box;
	}
	svg {
		display: block;
		width: 70%;
		height: 70%;
	}
	.soon svg {
		filter: blur(4px) saturate(0.5) contrast(0.75) brightness(1.08);
		transform: scale(1.2);
	}
	/* 위에 옅은 막: 흐려도 트리 윤곽이 덜 보이게 */
	.soon::after {
		content: '';
		position: absolute;
		inset: 0;
		background: color-mix(in srgb, var(--paper) 35%, transparent);
	}
</style>
