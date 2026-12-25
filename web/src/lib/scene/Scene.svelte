<!--
	장면 하나: canvas 하나(그림, 스크린리더에서 숨김) + 누르는 곳(DOM 버튼). web-client-scene.md 1-3, 2-3, 2-4.
	장면 상자는 부모가 준 크기를 다 채운다. 마당에서는 하단 내비 아래까지 덮는다(높이 = 마당 전체 높이 H).
	글자(시즌 이름, 공개일 칩, 말풍선)는 이 부품 밖 DOM이 그 위에 얹는다.
	트리 가장자리 선(#691, system.md 7-1, tree-edge.md 안1): 트리 모양 둘레 노랑 2px를 그림 위 캔버스 하나에 둔다(장식, aria-hidden).
	- 반짝 쉼은 없다(12-23 #714: 공개일 연출에서만 쓰는 모양이라 마당 장면에서는 뺐다).
	- 키보드 초점(`:focus-visible`): 노랑 + 바깥 남색 받침 2px 고정(WCAG 2.4.7). 네모 outline은 없다(고대비 forced-colors만 outline).
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { drawScene } from './draw/index';
	import { drawTreeRing } from './draw/ring';
	import LivingSnow from './LivingSnow.svelte';
	import { pickPersonAt, sceneHitBoxes } from './layout/index';
	import { createFrameLoop } from './motion/frame-loop';
	import { prefersReducedMotion, twinkleBeat } from './motion/index';
	import { SKY, THEME_CLASS } from './palette';
	import type { CssBox, SceneGeom, SceneInput } from './types';
	import { browserWatchEnv, watchSceneSize } from './watch';

	type Props = {
		input: SceneInput;
		/** 트리 버튼을 눌렀을 때 */
		onTree?: () => void;
		/** 사람 버튼을 눌렀을 때(자리 번호) */
		onPerson?: (seat: number) => void;
		/** 누르는 곳이 함께 읽힐 안내 요소 id(proto-yard.md `yhint`) */
		describedBy?: string;
		/** 장면 위에 얹는 글(말풍선 등). 구도를 받아 장면 칸으로 자리를 잡는다. 누름을 막지 않게 쓰는 쪽이 pointer-events를 정한다 */
		overlay?: Snippet<[SceneGeom]>;
		/** 트리 버튼 이름을 바꾼다(공개 후 읽는 사람 "트리: 모두의 답 읽기", #201). 없으면 "트리: 질문 보기" */
		treeLabel?: string;
		/** 그림만(누르는 곳 없음). 공개일 연출이 장면을 배경으로 겹쳐 쓴다(#282) */
		passive?: boolean;
		/** 장면 폭(CSS px)을 알릴 때마다. 공개 전 사람 자리 차례가 폭으로 정해진다(#678) */
		onSize?: (width: number) => void;
		/** 멈춤: 별 반짝을 세운다(마당 정지 단추, WCAG 2.2.2). 풀면 별 반짝이 이어진다 */
		paused?: boolean;
		/** 공개 후 마당의 눈 내림(#737 F7a): 'both' 두 겹, 'back' 뒤 겹만(느린 기기가 앞 겹을 끔), 없으면 없음. 움직임 줄이기에서는 어느 쪽이든 그리지 않는다 */
		snow?: 'both' | 'back';
		/** 하늘 별을 살아 있는 마당 값으로(#765). 없으면 공개 후 마당만 */
		living?: boolean;
	};

	let { input, onTree, onPerson, describedBy, overlay, treeLabel, passive = false, onSize, paused = false, snow, living }: Props = $props();

	let box = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();
	let ringCanvas = $state<HTMLCanvasElement>();
	/** 트리 가장자리 선: null 없음, focus 키보드 초점(남색 받침) */
	let ringMode = $state<'focus' | null>(null);
	let geom = $state<SceneGeom | null>(null);
	let reducedMotion = $state(true);
	const started = typeof performance === 'undefined' ? 0 : performance.now();
	/** 뒷모습 색 씨앗: 장면을 띄울 때마다 새로 뽑는다(web-client-scene.md 3-3, 보안과 상관없어 Math.random) */
	const backSeed = Math.floor(Math.random() * 2_147_483_000) + 1;

	const boxes = $derived(geom && !passive ? sceneHitBoxes(input, geom) : []);
	const me = $derived(new Set(input.people.filter((p) => p.isMe).map((p) => `seat:${p.seat}`)));

	function paint(g: SceneGeom, scene: SceneInput, time: number) {
		const ctx = canvas?.getContext('2d');
		if (!canvas || !ctx) return;
		if (canvas.width !== g.pixelWidth) canvas.width = g.pixelWidth;
		if (canvas.height !== g.pixelHeight) canvas.height = g.pixelHeight;
		drawScene(ctx, scene, g, { reducedMotion, time, backSeed, living });
	}

	// --- 트리 가장자리 선(#691): 키보드 초점일 때만 ---
	// 선 그림: 구도나 받침 여부가 바뀔 때만 다시 그린다
	$effect(() => {
		const g = geom;
		const mode = ringMode;
		const ctx = ringCanvas?.getContext('2d');
		if (!g || !ringCanvas || !ctx) return;
		if (ringCanvas.width !== g.pixelWidth) ringCanvas.width = g.pixelWidth;
		if (ringCanvas.height !== g.pixelHeight) ringCanvas.height = g.pixelHeight;
		if (mode === null) return;
		drawTreeRing(ctx, g, { backing: mode === 'focus' });
	});

	/** 트리에 키보드 초점이 오면 고정 선. 마우스·터치로 온 초점(:focus-visible이 아님)에는 선이 없다 */
	function onTreeFocus(e: FocusEvent & { currentTarget: HTMLButtonElement }) {
		if (!e.currentTarget.matches(':focus-visible')) return;
		ringMode = 'focus';
	}
	function onTreeBlur() {
		if (ringMode === 'focus') ringMode = null;
	}

	// 크기·dpr 바뀜을 본다. 움직임 줄이기 설정도 바뀌면 따라간다.
	$effect(() => {
		if (!box) return;
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reducedMotion = prefersReducedMotion((q) => window.matchMedia(q));
		const onMotion = () => (reducedMotion = query.matches);
		query.addEventListener('change', onMotion);
		const stop = watchSceneSize(box, (g) => {
				geom = g;
				onSize?.(g.width);
			}, browserWatchEnv(window));
		return () => {
			stop();
			query.removeEventListener('change', onMotion);
		};
	});

	// 구도·입력이 바뀌면 다시 그린다. 움직임 줄이기가 아니면 별이 박자마다 반짝인다.
	// 반짝임의 시계는 그릴 때마다(requestAnimationFrame) 쌓는 시간이다: 멈추면 그 박자에서 서고 풀면 이어진다.
	$effect(() => {
		const g = geom;
		const scene = input;
		const hold = paused;
		if (!g) return;
		const now = untrack(() => performance.now() - started);
		paint(g, scene, now);
		// 연출 배경(passive)은 별 반짝임을 쉬어 연출 중 메인 스레드를 비워 둔다(#282)
		if (reducedMotion || passive || hold) return;
		let clock = now;
		let beat = twinkleBeat(clock, false);
		const loop = createFrameLoop((dt) => {
			clock += dt;
			const next = twinkleBeat(clock, false);
			if (next === beat) return;
			beat = next;
			paint(g, scene, clock);
		});
		loop.start();
		return () => loop.stop();
	});

	/**
	 * 누른 버튼을 정한다. 사람 버튼끼리 겹친 곳(288px 미만)을 포인터(터치·마우스)로 누르면
	 * 누른 점에서 가운데가 가장 가까운 사람 버튼이다(DOM 순서가 아님, proto-yard.md "좁은 화면 자리 배치" 6).
	 * 키보드(Enter/Space, detail 0)나 좌표가 그 버튼 밖이면 받은 버튼 그대로다.
	 */
	function pressed(e: MouseEvent, b: CssBox): string {
		if (e.detail === 0 || !box || !b.id.startsWith('seat:')) return b.id;
		const r = box.getBoundingClientRect();
		const x = e.clientX - r.left;
		const y = e.clientY - r.top;
		if (x < b.left || x > b.left + b.width || y < b.top || y > b.top + b.height) return b.id;
		return pickPersonAt(boxes, x, y)?.id ?? b.id;
	}

	function press(id: string) {
		if (id === 'tree') onTree?.();
		else if (id.startsWith('seat:')) onPerson?.(Number(id.slice(5)));
	}
</script>

<div class="scene {THEME_CLASS[input.colorTheme]}" style:background={SKY} bind:this={box}>
	<canvas
		bind:this={canvas}
		aria-hidden="true"
		style:width={geom ? `${geom.width}px` : '100%'}
		style:height={geom ? `${geom.height}px` : '100%'}
	></canvas>
	{#if snow && geom && !reducedMotion && !passive}
		<LivingSnow layer="back" {geom} seed={backSeed} {paused} />
	{/if}
	{#if ringMode !== null && !passive}
		<canvas
			bind:this={ringCanvas}
			class="ring"
			aria-hidden="true"
			style:width={geom ? `${geom.width}px` : '100%'}
			style:height={geom ? `${geom.height}px` : '100%'}
		></canvas>
	{/if}
	{#if snow === 'both' && geom && !reducedMotion && !passive}
		<LivingSnow layer="front" {geom} seed={backSeed} {paused} />
	{/if}
	{#each boxes as b (b.id)}
		<button
			type="button"
			class="hit"
			class:tree={b.id === 'tree'}
			aria-label={b.id === 'tree' && treeLabel ? treeLabel : b.label}
			aria-describedby={describedBy}
			style:left="{b.left}px"
			style:top="{b.top}px"
			style:width="{b.width}px"
			style:height="{b.height}px"
			onfocus={b.id === 'tree' ? onTreeFocus : undefined}
			onblur={b.id === 'tree' ? onTreeBlur : undefined}
			onclick={(e) => press(pressed(e, b))}
		>
			<!-- 공개 후 마당은 "나" 글자 대신 발밑 금 고리(#714, flows 06). 공개 전 마당은 지금 그대로 -->
			{#if me.has(b.id) && input.phase !== 'after_reveal'}<span class="me" aria-hidden="true">나</span>{/if}
		</button>
	{/each}
	{#if geom && overlay}{@render overlay(geom)}{/if}
</div>

<style>
	.scene {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}
	canvas {
		position: absolute;
		left: 0;
		top: 0;
		display: block;
		image-rendering: pixelated;
	}
	.hit {
		position: absolute;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.hit:focus-visible {
		outline: 3px dotted #fff1a8;
		outline-offset: -3px;
	}
	/* 트리의 키보드 초점은 트리 모양 선으로 그린다(위 canvas.ring, #691). 네모 outline은 고대비(forced-colors)에서만 */
	.hit.tree:focus-visible {
		outline: none;
	}
	@media (forced-colors: active) {
		.hit.tree:focus-visible {
			outline: 3px dotted #fff1a8;
		}
	}
	/* 트리 가장자리 선: 그림 위, 누르는 곳 아래. 누름을 받지 않는다 */
	canvas.ring {
		pointer-events: none;
	}
	/* 누르기를 받지 않는다: 표가 뒤에 선 사람 버튼 아래끝 16px과 겹친다(web-client-scene.md 4-4) */
	.me {
		pointer-events: none;
		position: absolute;
		left: 50%;
		top: -16px;
		transform: translateX(-50%);
		padding: 0 4px;
		font: var(--t-meta-strong);
		line-height: 16px;
		color: var(--cta-ink);
		background: var(--cta);
	}
</style>
