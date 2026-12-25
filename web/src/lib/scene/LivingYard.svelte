<!--
	살아 있는 마당(#714 1단계, flows 07 "살아 있는 마당", 시안 azit-714-r2.md R2): 땅 띠·하늘 띠 캔버스 두 장. 기존 장면 캔버스는 건드리지 않는다
	(장면은 TWINKLE_MS마다 전체를 다시 그려서 같은 캔버스에 얹으면 걸음마다 전체를 지워야 한다).
	- 계획은 `motion/living-yard.ts`(순수 함수)가 짠다. 이 부품은 ① 마당 크기·금지 구역을 DOM에서 읽고 ② 8fps 걸음으로 칠하고 ③ 멈출 때를 안다.
	- 금지 구역: 누르는 것(button·a[href]·role=button), 말풍선(role=status, 글 있음), 머리 띠(header·banner), 아래 탭(nav), `data-living-block`을 단 것.
	  둘레 6px를 더한다(얼굴 공 둘레 포함). 마운트 때 한 번이 아니라 배치가 바뀔 때마다(관찰자) 다시 읽고, 구역이 달라졌으면 같은 씨앗으로 계획을 다시 짠다.
	- 시계: `requestAnimationFrame`이 부르는 `createFrameLoop`의 dt를 쌓은 값. `paused`(멈춤 단추·시트가 덮음)이면 루프를 세우고 그림을 그대로 둔다.
	- 움직임 줄이기: 루프 없음. 계획의 `still()`(출연진 하나 + 발자국 두세 개)을 한 번 칠한다.
	- 성능 예산(시안): 평균 프레임이 24ms를 넘으면 앞 눈 겹, 하늘 사건, 땅 사건 차례로 끈다. 끄면 이 방문에서는 다시 켜지 않는다.
	- 누름을 받지 않고(pointer-events: none) 화면 읽기에서 숨는다(aria-hidden). 글자가 없다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { clearAll, paintLiving, type Painted } from './draw/living';
	import { createFrameLoop } from './motion/frame-loop';
	import {
		createLivingYard,
		livingLayersAfterDrops,
		livingStrips,
		STEP_MS,
		type LivingBox,
		type LivingFrame,
		type LivingLayer,
		type LivingYard
	} from './motion/living-yard';
	import { prefersReducedMotion } from './motion/index';

	type Props = {
		/** 멈춤: 멈춤 단추를 눌렀거나 시트가 덮고 있다. 그림은 그대로 두고 시계를 세운다 */
		paused?: boolean;
		/** 느려서 끈 단계 수(0부터). 끄는 차례: 앞 눈 겹 → 하늘 사건 → 땅 사건. 앞 눈 겹은 마당이 이 값으로 끈다(#737 F7a) */
		drops?: number;
	};
	let { paused = false, drops = $bindable(0) }: Props = $props();

	/** 금지 구역 둘레(CSS px). 얼굴 공 둘레 6px(시안 R1 "바깥 반지름 +6px")와 같다 */
	const ZONE_PAD = 6;
	const ZONE_SELECTOR =
		'[data-living-block], button, a[href], [role="button"], [role="status"], header, [role="banner"], nav, [role="navigation"]';
	/** 평균 프레임이 이 값(ms)을 넘으면 앞 눈 겹 → 하늘 → 땅 순서로 끈다 */
	const SLOW_MS = 24;
	const SLOW_WINDOW = 60;
	/** 처음 이만큼의 프레임은 세지 않는다(열 때의 렌더·레이아웃이 평균을 올린다) */
	const WARM_FRAMES = 45;

	let root = $state<HTMLDivElement>();
	let ground = $state<HTMLCanvasElement>();
	let sky = $state<HTMLCanvasElement>();
	let width = $state(0);
	let height = $state(0);

	/** 마당을 열 때마다 한 번 뽑는 씨앗(보안과 상관없어 Math.random) */
	const seed = Math.floor(Math.random() * 4294967296) >>> 0;
	const strips = $derived(livingStrips(height));

	let yard: LivingYard | null = null;
	let zonesKey = '';
	let dirty = true;
	let clock = 0;
	let lastTick = -1;
	let reduced = true;
	let off = { sky: false, ground: false };
	const painted: Record<LivingLayer, Painted[]> = { ground: [], sky: [] };
	let frameKey = '';
	let slowSum = 0;
	let slowCount = 0;
	let frames = 0;

	const canvasOf = (layer: LivingLayer) => (layer === 'ground' ? ground : sky);

	function readZones(el: HTMLElement): LivingBox[] {
		const base = el.getBoundingClientRect();
		const area = base.width * base.height;
		const out: LivingBox[] = [];
		for (const node of document.querySelectorAll(ZONE_SELECTOR)) {
			if (el.contains(node)) continue;
			const cs = getComputedStyle(node);
			if (cs.visibility !== 'visible' || cs.display === 'none') continue;
			const r = node.getBoundingClientRect();
			if (r.width < 1 || r.height < 1 || r.width * r.height > area / 2) continue;
			if (node.matches('[role="status"]') && (node.textContent ?? '').trim() === '') continue;
			out.push({
				x: Math.floor(r.left - base.left - ZONE_PAD),
				y: Math.floor(r.top - base.top - ZONE_PAD),
				w: Math.ceil(r.width + 2 * ZONE_PAD),
				h: Math.ceil(r.height + 2 * ZONE_PAD)
			});
		}
		return out;
	}

	/** 구역이 달라졌으면 같은 씨앗으로 계획을 다시 짠다. 그림은 새 계획으로 다시 칠한다 */
	function rebuild() {
		dirty = false;
		if (!root || width < 1 || height < 1) return;
		const blocked = readZones(root);
		const key = `${width}x${height}:${blocked.map((b) => `${b.x},${b.y},${b.w},${b.h}`).join(';')}`;
		if (key === zonesKey && yard) return;
		zonesKey = key;
		yard = createLivingYard({ seed, width, height, blocked });
		frameKey = '';
	}

	function paint(frame: LivingFrame) {
		const dpr = window.devicePixelRatio || 1;
		for (const layer of ['ground', 'sky'] as const) {
			const canvas = canvasOf(layer);
			const ctx = canvas?.getContext('2d');
			if (!canvas || !ctx) continue;
			const sprites = off[layer] ? [] : frame.moving.filter((m) => m.layer === layer);
			// 발자국은 땅 띠에만 있다
			const prints = layer === 'ground' ? frame.footprints : [];
			painted[layer] = paintLiving(ctx, { y0: strips[layer].y0, dpr }, painted[layer], sprites, prints);
		}
	}

	function repaintAll(frame: LivingFrame) {
		for (const layer of ['ground', 'sky'] as const) {
			const ctx = canvasOf(layer)?.getContext('2d');
			if (ctx) clearAll(ctx);
			painted[layer] = [];
		}
		paint(frame);
	}

	function render(q: number) {
		if (!yard) return;
		const frame = yard.frame(q);
		const key = JSON.stringify([frame.moving.map((m) => [m.kind, m.pose, m.box.x, m.box.y, m.alpha, m.pixels.length]), frame.footprints.map((f) => [f.x, f.y, f.alpha])]);
		const fresh = frameKey === '';
		if (key === frameKey) return;
		frameKey = key;
		if (fresh) repaintAll(frame);
		else paint(frame);
	}

	function drawStill() {
		if (!yard) return;
		const s = yard.still();
		repaintAll({ moving: s.figure ? [s.figure] : [], footprints: s.footprints });
	}

	/** 느린 기기: 평균 프레임이 24ms를 넘으면 앞 눈 겹, 하늘 사건, 땅 사건 차례로 끈다. 한 번 끄면 이 방문에서는 다시 켜지 않는다 */
	function watchSpeed(dt: number) {
		if (dt <= 0) return;
		frames += 1;
		if (frames <= WARM_FRAMES) return;
		slowSum += dt;
		slowCount += 1;
		if (slowCount < SLOW_WINDOW) return;
		if (slowSum / slowCount > SLOW_MS && drops < 3) {
			drops += 1;
			const left = livingLayersAfterDrops(drops);
			off.sky = !left.includes('sky');
			off.ground = !left.includes('ground');
			frameKey = '';
		}
		slowSum = 0;
		slowCount = 0;
	}

	const loop = createFrameLoop((dt) => {
		clock += dt;
		watchSpeed(dt);
		// 배치를 다시 읽는 것도 걸음(8fps)마다 한 번만: 관찰자는 표시만 하고 읽기는 여기서 한다
		const tick = Math.floor(clock / STEP_MS);
		if (tick === lastTick) return;
		lastTick = tick;
		if (dirty) rebuild();
		render(tick * STEP_MS);
	});

	let once = 0;
	/** 루프가 서 있을 때(멈춤·움직임 줄이기) 배치가 바뀌면 한 번만 다시 본다 */
	function markDirty() {
		dirty = true;
		if (loop.running || once !== 0) return;
		once = requestAnimationFrame(() => {
			once = 0;
			if (!reduced) return;
			rebuild();
			drawStill();
		});
	}

	// 크기 바뀜·움직임 줄이기 설정·배치 관찰
	$effect(() => {
		const el = root;
		if (!el) return;
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reduced = prefersReducedMotion((q) => window.matchMedia(q));
		const onMotion = () => {
			reduced = query.matches;
			frameKey = '';
			sync();
		};
		query.addEventListener('change', onMotion);
		const resize = new ResizeObserver(() => {
			const r = el.getBoundingClientRect();
			width = Math.round(r.width);
			height = Math.round(r.height);
			markDirty();
		});
		resize.observe(el);
		const watch = el.parentElement;
		const mutation = new MutationObserver((list) => {
			// 내 캔버스와 다른 장면 캔버스의 투명도 변화(트리 가장자리 반짝 쉼)는 배치가 아니다
			if (list.every((m) => el.contains(m.target) || m.target instanceof HTMLCanvasElement)) return;
			markDirty();
		});
		if (watch) mutation.observe(watch, { subtree: true, childList: true, attributes: true, attributeFilter: ['style', 'class', 'aria-label'] });
		untrack(sync);
		return () => {
			loop.stop();
			if (once !== 0) cancelAnimationFrame(once);
			once = 0;
			query.removeEventListener('change', onMotion);
			resize.disconnect();
			mutation.disconnect();
		};
	});

	// 캔버스 크기는 띠 크기 × dpr. 크기가 바뀌면 지워지므로 다시 칠한다
	$effect(() => {
		const dpr = window.devicePixelRatio || 1;
		const w = width;
		const st = strips;
		for (const layer of ['ground', 'sky'] as const) {
			const canvas = canvasOf(layer);
			if (!canvas || w < 1) continue;
			const pw = Math.round(w * dpr);
			const ph = Math.round((st[layer].y1 - st[layer].y0) * dpr);
			if (canvas.width !== pw) canvas.width = pw;
			if (canvas.height !== ph) canvas.height = ph;
		}
		untrack(() => {
			frameKey = '';
			painted.ground = [];
			painted.sky = [];
			markDirty();
		});
	});

	function sync() {
		if (reduced) {
			loop.stop();
			markDirty();
			return;
		}
		if (paused) loop.stop();
		else loop.start();
	}

	// 멈춤이 바뀌면 시계를 세우거나 잇는다
	$effect(() => {
		const stop = paused;
		void stop;
		untrack(sync);
	});
</script>

<div class="living" bind:this={root} aria-hidden="true">
	<canvas
		bind:this={sky}
		data-living-yard
		aria-hidden="true"
		style:top="{strips.sky.y0}px"
		style:width="{width}px"
		style:height="{strips.sky.y1 - strips.sky.y0}px"
	></canvas>
	<canvas
		bind:this={ground}
		data-living-yard
		aria-hidden="true"
		style:top="{strips.ground.y0}px"
		style:width="{width}px"
		style:height="{strips.ground.y1 - strips.ground.y0}px"
	></canvas>
</div>

<style>
	.living {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	canvas {
		position: absolute;
		left: 0;
		display: block;
		pointer-events: none;
	}
</style>
