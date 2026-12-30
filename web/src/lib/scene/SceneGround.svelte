<!--
  장면 상자 아래 칸의 바탕(#871 봉투 줄 뒤·옆·아래, 안전 영역까지): 장면의 바닥 색과 눈 그림을 이어 그린다. 그림만이다.
  장면과 같은 구도(sceneWidth·sceneHeight)로 그려 아랫변에서 이어진다. 색은 장면(테마)이 정한다. 감싼 상자를 가득 채운다(부모가 position: relative).
-->
<script lang="ts">
	import { drawGround } from './draw/index';
	import { sceneGeom } from './layout/index';
	import type { SceneInput } from './types';

	type Props = { input: SceneInput; sceneWidth: number; sceneHeight: number };
	let { input, sceneWidth, sceneHeight }: Props = $props();

	let canvas = $state<HTMLCanvasElement>();
	let height = $state(0);

	$effect(() => {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx || height <= 0 || sceneWidth <= 0 || sceneHeight <= 0) return;
		const g = sceneGeom({ width: sceneWidth, height: sceneHeight, dpr: window.devicePixelRatio || 1 });
		const px = Math.round(height * g.dpr);
		canvas.width = g.pixelWidth;
		canvas.height = px;
		drawGround(ctx, input, g, px);
	});
</script>

<div class="ground" bind:clientHeight={height} aria-hidden="true">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.ground {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
	}
</style>
