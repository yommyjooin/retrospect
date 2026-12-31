<!--
  웹 첫 주소의 장면과 그 아래 칸(#120, flows landing-120.md "화면의 부분"·"장면"). 그림은 lib/scene/mail-scene.ts.
  - 그림은 한 번(9.6초) 움직이고 마지막 모습에서 멈춘다. 누르면 처음부터. 화면이 가려지거나(`visibilitychange`) 위에 시트가 뜨면(`paused`) 시간이 멈춘다.
  - 처음부터 움직이는 것은 이 문서에서 처음 그려질 때뿐이다(모듈의 `started`). `still`(카카오에서 돌아옴)·움직임 줄이기는 마지막 모습이다.
  - 시간은 requestAnimationFrame과 performance.now로 잰다. 그림을 움직이는 일이라 상태를 짐작하는 타이머가 아니다.
  - 접기: 그림 자리 = 창 높이 - 아래 칸의 높이(이어진 문장은 빼고 그림 아래 문장은 넣는다). 접힘과 상관없는 값이라 접힘·펴짐이 되풀이되지 않는다.
    184px(92칸 × 2)보다 작거나 캔버스를 못 쓰면 접는다. 접었다 펴지면 마지막 모습이다.
-->
<script module lang="ts">
	/** 이 문서에서 장면을 시작한 적이 있다 */
	let started = false;
</script>

<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { drawMailScene, MAIL_CONTENT_W, MAIL_END, MAIL_H, MAIL_W } from '#lib/scene/index.js';
	import { messages } from './messages';

	type Props = {
		/** 위에 시트가 떠 있다 */
		paused: boolean;
		/** 저절로 움직이지 않고 마지막 모습으로 연다 */
		still: boolean;
		/** 그림 아래 문장 뒤의 칸. 그림을 접었는지를 받는다. 이어진 문장에는 `data-story`를 단다 */
		children: Snippet<[boolean]>;
	};

	let { paused, still, children }: Props = $props();

	/** 그림의 두 배 높이 */
	const LEAST_ROOM = MAIL_H * 2;

	const media = window.matchMedia('(prefers-reduced-motion: reduce)');
	let reduced = $state(media.matches);
	let folded = $state(false);
	let noCanvas = false;
	let scale = $state(2);
	/** 캔버스의 너비(칸). 칸보다 그림이 좁으면 넓혀 땅이 양 끝에 닿게 한다 */
	let cells = $state(MAIL_W);
	let caption = $state(0);
	let canvas = $state<HTMLCanvasElement>();
	let below = $state<HTMLElement>();

	/** 장면의 시각(초). 움직이는 동안은 `base` + (지금 - `since`) */
	let base = untrack(() => still) || started || media.matches ? MAIL_END : 0;
	onMount(() => void (started = true));
	let since = 0;
	let frame: number | null = null;

	function draw(t: number): void {
		const context = canvas?.getContext('2d');
		if (context) caption = drawMailScene(context, t);
	}

	const clock = () => Math.min(MAIL_END, base + (performance.now() - since) / 1000);

	function stop(): void {
		if (frame === null) return;
		cancelAnimationFrame(frame);
		frame = null;
		base = clock();
	}

	function run(): void {
		if (frame !== null || paused || document.hidden || folded || !canvas || base >= MAIL_END) return;
		since = performance.now();
		const tick = () => {
			const t = clock();
			draw(t);
			if (t < MAIL_END) frame = requestAnimationFrame(tick);
			else {
				frame = null;
				base = MAIL_END;
			}
		};
		frame = requestAnimationFrame(tick);
	}

	function finish(): void {
		stop();
		base = MAIL_END;
		draw(base);
	}

	function replay(): void {
		stop();
		base = 0;
		draw(0);
		run();
	}

	const outer = (el: Element) => {
		const style = getComputedStyle(el);
		return el.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
	};

	function measure(): void {
		const column = below?.parentElement;
		if (!below || !column) return;
		const style = getComputedStyle(column);
		let used = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
		for (const el of below.children) if (!el.hasAttribute('data-story')) used += outer(el);
		const room = window.innerHeight - used;
		const next = noCanvas || room < LEAST_ROOM - 0.01;
		if (next && !folded) {
			stop();
			base = MAIL_END;
		}
		folded = next;
		// 위아래와 그림의 내용이 가운데 칸에 모두 들어가는 가장 큰 정수배. 가로는 양옆의 빈 곳만 잘린다
		const width = column.clientWidth;
		scale = Math.max(2, Math.min(Math.floor(width / MAIL_CONTENT_W), Math.floor(room / MAIL_H)));
		cells = Math.max(MAIL_W, 2 * Math.ceil(width / scale / 2));
	}

	// 캔버스가 생겼다(처음, 다시 펴짐): 지금 시각을 그리고 이어 간다
	$effect(() => {
		if (!canvas) return;
		untrack(() => {
			if (!canvas?.getContext('2d')) {
				noCanvas = true;
				folded = true;
				return;
			}
			draw(base);
			measure();
			run();
		});
		return () => stop();
	});

	// 캔버스 너비가 바뀌면 지워지므로 지금 시각을 다시 그린다
	$effect(() => {
		void cells;
		untrack(() => draw(frame === null ? base : clock()));
	});

	$effect(() => {
		if (paused) stop();
		else untrack(run);
	});

	$effect(() => {
		if (!below) return;
		const observer = new ResizeObserver(measure);
		observer.observe(below);
		for (const el of below.children) observer.observe(el);
		window.addEventListener('resize', measure);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', measure);
		};
	});

	$effect(() => {
		const onChange = () => {
			reduced = media.matches;
			if (reduced) finish();
		};
		const onVisibility = () => (document.hidden ? stop() : run());
		media.addEventListener('change', onChange);
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			media.removeEventListener('change', onChange);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

{#snippet picture()}
	<canvas
		bind:this={canvas}
		width={cells}
		height={MAIL_H}
		style:width="{cells * scale}px"
		style:height="{MAIL_H * scale}px"
		aria-hidden="true"
	></canvas>
{/snippet}

{#if !folded}
	{#if reduced}
		<div class="art">{@render picture()}</div>
	{:else}
		<button type="button" class="art press" aria-label={messages.landingReplay} onclick={replay}>{@render picture()}</button>
	{/if}
{/if}
<div class="below" bind:this={below}>
	<p class="caption" class:off={folded} aria-hidden="true">{messages.landingCaptions[caption]}</p>
	{@render children(folded)}
</div>

<style>
	.art {
		flex: 1 1 0;
		min-height: 0;
		align-self: stretch;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		margin: 0 calc(-1 * var(--pad));
		padding: 0;
		overflow: hidden;
		border: 0;
		background: none;
	}
	.press {
		cursor: pointer;
	}
	canvas {
		display: block;
		flex: none;
		image-rendering: pixelated;
	}
	.below {
		position: relative;
		flex: none;
		display: flex;
		flex-direction: column;
	}
	.caption {
		margin: 12px 0 16px;
		font: var(--t-note);
		color: #fff1c9;
		text-align: center;
	}
	/* 접어도 높이를 잴 수 있게 자리에서만 뺀다 */
	.caption.off {
		position: absolute;
		left: 0;
		right: 0;
		visibility: hidden;
	}
</style>
