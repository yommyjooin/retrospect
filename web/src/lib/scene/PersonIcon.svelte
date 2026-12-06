<!--
  사람 아이콘 한 장(web-client-scene.md 3-2). 칸 격자를 SVG 사각형으로 그린다(가로로 이은 같은 색 칸은 한 번에).
  label이 있으면 role="img" + 그 이름, 없으면 aria-hidden(이웃 글이 이름을 말할 때).
  cell은 칸 하나의 CSS px(정수만, docs/design/system.md 7절). 큰 그림 5px = 100×110.
-->
<script lang="ts">
	import { renderPerson, type PersonIcon, type PersonSize } from './sprites/person/index';

	type Props = {
		icon: PersonIcon;
		size?: PersonSize;
		cell?: number;
		scarf?: boolean;
		label?: string;
	};

	let { icon, size = 'large', cell = 5, scarf = true, label }: Props = $props();

	const grid = $derived(renderPerson(icon, size, { scarf }));
	const runs = $derived.by(() => {
		const out: { x: number; y: number; w: number; fill: string }[] = [];
		for (let y = 0; y < grid.h; y++) {
			let x = 0;
			while (x < grid.w) {
				const fill = grid.get(x, y);
				let end = x + 1;
				while (end < grid.w && grid.get(end, y) === fill) end++;
				if (fill !== '') out.push({ x, y, w: end - x, fill });
				x = end;
			}
		}
		return out;
	});
</script>

<svg
	class="person"
	width={grid.w * cell}
	height={grid.h * cell}
	viewBox="0 0 {grid.w} {grid.h}"
	shape-rendering="crispEdges"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	focusable="false"
>
	{#each runs as r (`${r.x}.${r.y}`)}
		<rect x={r.x} y={r.y} width={r.w} height="1" fill={r.fill} />
	{/each}
</svg>

<style>
	.person {
		display: block;
		flex: none;
	}
</style>
