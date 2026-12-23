<!--
  내 얼굴 공 둘레 "나" 고리(#714 R1-C, flows 06 "트리 얼굴 공의 '나'"). 공(48px·32px) 가운데에 맞춘 캔버스 하나다. 글자 없음, 화면 읽기에서 숨는다(aria-hidden).
  - 금 한 칸 + 먹 한 칸(칸 3px). 공 위에 얹는다(공 테두리 위를 고리가 덮고 그림자는 고리 아래).
  - 반짝 점: 마당이 보인 뒤 처음 5초만 돈다(`SPARKLE_MS`, 상수 하나). 시계는 requestAnimationFrame이 쌓은 시간이고 `paused`(마당 멈춤)이면 선다.
    같은 화면 안에서는 다시 돌지 않는다(이 부품이 살아 있는 동안 5초를 한 번만 쓴다). 움직임 줄이기는 처음부터 정지 고리.
  - 부모가 공 가운데에 놓는다: 부모(position: relative)의 가운데에서 이 캔버스가 스스로 가운데를 맞춘다.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { meRingShape, paintMeRing, RING_CELL, SPARKLE_MS, SPARKLE_STEP_MS } from '#lib/scene/draw/me-ring.js';
	import { createFrameLoop } from '#lib/scene/motion/frame-loop.js';
	import { prefersReducedMotion } from '#lib/scene/motion/index.js';

	type Props = {
		/** 공 지름(CSS px): 48 또는 32(16–30명) */
		ball: 48 | 32;
		/** 마당 멈춤. 반짝 점이 그 자리에서 선다 */
		paused?: boolean;
	};
	let { ball, paused = false }: Props = $props();

	let canvas = $state<HTMLCanvasElement>();
	const shape = $derived(meRingShape(ball));

	let clock = 0;
	let drawn = '';
	let reduced = true;
	let finished = false;

	function draw() {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return;
		const dpr = window.devicePixelRatio || 1;
		const cell = Math.round(RING_CELL * dpr);
		const px = 2 * shape.half * cell;
		// 기기 픽셀이 칸의 정수배가 되게 캔버스를 잡고, CSS 크기를 기기 픽셀에서 되돌려 가운데를 지킨다
		if (canvas.width !== px) canvas.width = px;
		if (canvas.height !== px) canvas.height = px;
		canvas.style.width = `${px / dpr}px`;
		canvas.style.height = `${px / dpr}px`;
		canvas.style.margin = `${-px / dpr / 2}px 0 0 ${-px / dpr / 2}px`;
		const frame = finished || reduced ? null : Math.floor(clock / SPARKLE_STEP_MS);
		const key = `${px}:${frame}`;
		if (key === drawn) return;
		drawn = key;
		paintMeRing(ctx, shape, dpr, frame);
	}

	const loop = createFrameLoop((dt) => {
		clock += dt;
		if (clock >= SPARKLE_MS) {
			finished = true;
			loop.stop();
		}
		draw();
	});

	onMount(() => {
		reduced = prefersReducedMotion((q) => window.matchMedia(q));
		if (reduced) finished = true;
		draw();
		return () => loop.stop();
	});

	$effect(() => {
		void shape;
		if (!canvas) return;
		drawn = '';
		draw();
		if (!finished && !paused) loop.start();
		else loop.stop();
	});
</script>

<canvas bind:this={canvas} data-me-ring aria-hidden="true"></canvas>

<style>
	canvas {
		position: absolute;
		left: 50%;
		top: 50%;
		display: block;
		pointer-events: none;
	}
</style>
