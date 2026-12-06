<!--
  사람 그림 하나(web-client-scene.md 3-2, person-icon-parts.md 4절). 장면 캔버스 밖(닉네임 짓기 큰 그림, 목록 얼굴)에 쓴다.
  - 정수 배율만: 칸 하나 = cell CSS px(큰 그림 5px = 100×110, 목록 얼굴 3px = 42×42). 흐림 없이 칸 경계에 그린다.
  - label이 있으면 role="img" + 그 이름(낭독 이름, 피부는 말하지 않는다). 없으면 꾸밈 그림(aria-hidden).
-->
<script lang="ts">
	import { artRuns, renderPerson, type PersonIcon, type PersonSize } from './sprites/person/index';

	type Props = {
		icon: PersonIcon;
		size: PersonSize;
		/** 칸 하나의 CSS px(정수) */
		cell: number;
		/** 목도리를 두르는가(시즌 테마). 기본 true */
		scarf?: boolean;
		/** 스크린리더 이름. 없으면 꾸밈 그림 */
		label?: string;
	};

	let { icon, size, cell, scarf = true, label }: Props = $props();

	const art = $derived(renderPerson(icon, size, { scarf }));
	const runs = $derived(artRuns(art));
	const cols = $derived((art.map[0]?.length ?? 0) + 2);
	const rows = $derived(art.map.length + 2);
	const px = $derived(Math.max(1, Math.round(cell)));
</script>

<svg
	class="person"
	width={cols * px}
	height={rows * px}
	viewBox="0 0 {cols} {rows}"
	shape-rendering="crispEdges"
	focusable="false"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
>
	{#each runs as r, i (i)}
		<rect x={r.x} y={r.y} width={r.w} height="1" fill={r.color} />
	{/each}
</svg>

<style>
	.person {
		display: block;
		flex: none;
	}
</style>
