<!--
	공개 후 마당의 눈 내림 한 겹(#737 F7a, flows 07 "마당 값 (12-24 #737 F7a)" 눈 내림 표).
	- 값(개수·바퀴·눈송이 자리)은 `motion/living-yard.ts` `livingSnow`가 씨앗으로 정한다. 이 부품은 그 값을 CSS로 칠한다.
	- 움직임은 CSS 애니메이션이다(JS 타이머·프레임 루프 없음): 아래로 한 칸씩 뚝뚝(`steps()`), 4초마다 1칸 좌우(`translate`).
	  멈춤은 `animation-play-state`다. 멈추면 `getAnimations()`의 재생 상태가 paused가 된다.
	- 뒤 겹은 트리 뒤: 트리 그림은 장면 캔버스 안에 있어, 트리 칸을 마스크로 뺀다(`mask-composite: exclude`).
	- 누름을 받지 않고(pointer-events: none) 화면 읽기에서 숨는다(aria-hidden). 글자가 없다.
-->
<script lang="ts">
	import { livingSnow, UNIT } from './motion/living-yard';
	import { CANVAS_H, CANVAS_W, treeShapeCells } from './sprites/yard';
	import type { SceneGeom } from './types';

	type Props = {
		layer: 'back' | 'front';
		geom: SceneGeom;
		seed: number;
		/** 멈춤: 애니메이션을 세운다(마당 정지 단추·큰 시트가 덮음) */
		paused: boolean;
	};
	let { layer, geom, seed, paused }: Props = $props();

	const snow = $derived(livingSnow({ seed, width: Math.round(geom.width), height: Math.round(geom.height) })[layer]);
	/** 한 걸음 = 1칸 */
	const steps = $derived(Math.max(1, Math.round(geom.height / UNIT)));

	/** 트리 칸을 채운 마스크 그림(칸 1개 = 1픽셀). 뒤 겹에서 이 자리를 뺀다 */
	function treeMaskUrl(): string {
		const canvas = document.createElement('canvas');
		canvas.width = CANVAS_W;
		canvas.height = CANVAS_H;
		const ctx = canvas.getContext('2d');
		if (!ctx) return '';
		ctx.fillStyle = '#000';
		for (const key of treeShapeCells()) {
			const [x, y] = key.split(',').map(Number) as [number, number];
			ctx.fillRect(x, y, 1, 1);
		}
		return canvas.toDataURL();
	}
	const mask = $derived(layer === 'back' ? treeMaskUrl() : '');
</script>

<div
	class="snow {layer}"
	class:paused
	data-living-snow={layer}
	aria-hidden="true"
	style:--h="{Math.round(geom.height)}px"
	style:--loop="{snow.loopMs}ms"
	style:--steps={steps}
	style:--tree-mask="url({mask})"
	style:--mx="{geom.left}px"
	style:--my="{geom.top}px"
	style:--mw="{CANVAS_W * geom.cell}px"
	style:--mh="{CANVAS_H * geom.cell}px"
>
	{#each snow.flakes as f, i (i)}
		<i
			style:left="{f.x}px"
			style:top="{-f.h}px"
			style:width="{f.w}px"
			style:height="{f.h}px"
			style:animation-delay="{-(f.y / geom.height) * snow.loopMs}ms, {-(i % 2) * 4000}ms"
		></i>
	{/each}
</div>

<style>
	.snow {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.back {
		--flake: rgb(201 211 255 / 0.75);
		/* 트리 칸만 빼고 나머지 전부 */
		-webkit-mask-image: linear-gradient(#000, #000), var(--tree-mask);
		-webkit-mask-repeat: no-repeat, no-repeat;
		-webkit-mask-position: 0 0, var(--mx) var(--my);
		-webkit-mask-size: 100% 100%, var(--mw) var(--mh);
		-webkit-mask-composite: xor;
		mask-image: linear-gradient(#000, #000), var(--tree-mask);
		mask-repeat: no-repeat, no-repeat;
		mask-position: 0 0, var(--mx) var(--my);
		mask-size: 100% 100%, var(--mw) var(--mh);
		mask-composite: exclude;
	}
	.front {
		--flake: #fff;
	}
	i {
		position: absolute;
		display: block;
		background: var(--flake);
		animation:
			fall var(--loop) steps(var(--steps), end) infinite,
			sway 8s steps(1, end) infinite;
	}
	.paused i {
		animation-play-state: paused;
	}
	@keyframes fall {
		from {
			transform: translateY(0);
		}
		to {
			transform: translateY(calc(var(--h) + 12px));
		}
	}
	@keyframes sway {
		0% {
			translate: 0 0;
		}
		50% {
			translate: 3px 0;
		}
	}
</style>
