<!--
  아지트 방 그림(design/current/azit-room-1216.md, flows 11 "첫 책장"·"12/25 아지트 탭 화면"). 남의 아지트(#501)와 내 아지트 탭(#489)이 같은 부품을 쓴다.
  빈 방 + 첫 책장(모두가 가진다) + 방석 위 주인의 사람 아이콘 + 받은 기념품.
  - 기념품 하나가 그림 하나다. 읽는 이름은 기념품 이름("2026 크리스마스 트리", 시즌 이름 없음). 곧 올 기념품·흐린 그림은 이 부품이 그리지 않는다(부르는 쪽이 주지 않는다).
  - 책장도 이름이 있는 그림이다("책장"). 사람 아이콘은 `iconLabel`을 주면 이름이 있는 그림("내 아이콘"), 아니면 장식이다. `icon`이 null이면(닉네임 전) 그리지 않는다.
  - 그림 전체의 역할은 `artRole`: 남의 방은 group(안의 그림 이름이 읽힌다), 내 방은 img(이름 "내 아지트 방", 문구 9절).
  - `describeParts` false: 장면이 쓴다. 책장·기념품 그림을 장식으로 두고(장면 그림이 이름을 말한다) 방 전체 이름만 둔다.
  - `highlight`: 장면의 강조(W-4): 책장 또는 기념품 하나가 제자리에서 8px 튀기(1.1초 주기). 노란 테두리는 뺐다(#644 대표 12-21 안 A). 움직임 줄이기면 global.css가 애니메이션을 꺼서 강조 표시가 없다(별은 넣지 않는다).
    `drop`이면 그 기념품이 위에서 떨어진다(도착 장면). 방 위에 올릴 것(말풍선 등)은 `children`.
  - `pulse`(12-22 #691, flows 11 "기념품 카드 누름"): 카드를 누른 기념품 하나가 반짝한다(빛과 별이 한 번 일고 그림이 8px 한 번 튄다, 0.8초). `n`이 바뀔 때마다(같은 카드를 다시 눌러도) 처음부터 다시 한다.
    그 기념품이 방에 없으면 아무 일도 없다. 움직임 줄이기면 global.css가 애니메이션을 꺼서 그림은 그대로다.
  - 창밖(#714 F3, flows 11 "아지트 방 F2·F3·F4"): 창 `<g data-azit-window data-time data-snow>` 하나. 보는 기기의 지역 시각·월로 하늘(새벽·낮·노을·밤)과 눈(내림·가끔·없음)을 정한다. 방 불빛은 그대로다.
    시각대가 바뀌는 정각(0·5·8·16·19시)에 맞춰 한 번 깨어 다시 정하고(달력 경계라 움직임 시계가 아니다), 탭이 다시 보일 때도 다시 정한다.
    눈은 requestAnimationFrame이 쌓은 시간으로 내린다(12fps 걸음). 움직임 줄이기면 눈이 멈춘 그림(내림일 때만 눈이 보인다)이다. 서버 값·저장 없음.
  - 방 그림은 장식이다: 누르는 곳이 없다. 넓은 화면은 칸 폭에 맞춰 커진다.
-->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { createFrameLoop } from '#lib/scene/motion/frame-loop.js';
	import { prefersReducedMotion } from '#lib/scene/motion/index.js';
	import { keepsakeName, type KeepsakeKey } from './keepsake';
	import { messages } from './messages';
	import { avatarFoot, avatarFootPoint, OUTLINE, ROOM_VIEW, ROOM_VIEW_FIXED, roomDraws, windowDraws, windowFlake, type Draw, type Rect } from './room-art';
	import { FLAKES, flakeAt, nextWindowChange, snowFalling, windowView } from './window-view';

	type Highlight = { kind: 'shelf' } | { kind: 'keepsake'; key: KeepsakeKey; drop?: boolean };
	type Props = {
		/** 받은 기념품(오브제 × 해). 부르는 쪽이 정한 순서 그대로 놓는다 */
		keepsakes: readonly KeepsakeKey[];
		/** 방 주인의 사람 아이콘(서버 `Icon`). null이면 아이콘을 그리지 않는다 */
		icon: unknown;
		/** 그림 대체 글 */
		label: string;
		artRole?: 'group' | 'img';
		/** 있으면 사람 아이콘이 이름 있는 그림이 된다 */
		iconLabel?: string;
		describeParts?: boolean;
		/** 방 높이를 CSS 변수 `--azit-room-h` 하나로 고정한다(방 화면 #543). 아니면 칸 폭에 맞춰 커진다(장면) */
		fixed?: boolean;
		highlight?: Highlight | null;
		/** 카드를 눌러 한 번 반짝할 기념품. `n`은 누른 횟수(바뀔 때마다 다시 반짝) */
		pulse?: { key: KeepsakeKey; n: number } | null;
		/** 방 그림 위에 얹는 것(말풍선 등). 누르지 못하는 겹침 칸 안에 그려진다 */
		children?: Snippet;
	};
	let { keepsakes, icon, label, artRole = 'group', iconLabel, describeParts = true, fixed = false, highlight = null, pulse = null, children }: Props = $props();

	const draws = $derived(roomDraws(keepsakes));
	const foot = avatarFoot();
	const point = avatarFootPoint();
	/** 높이 고정 방의 그림 배율: 폭에 맞추되 높이가 모자라면 높이에 맞춘다(slice). 방 상자 크기에서 센다 */
	const SCALE = 'max(100cqw / 390, 100cqh / 400)';
	const view = $derived(fixed ? ROOM_VIEW_FIXED : ROOM_VIEW);
	const hasIcon = $derived(icon !== null && icon !== undefined);
	const person = $derived(toPersonIcon(icon));

	const sameKey = (a: KeepsakeKey, b: KeepsakeKey) => a.object_type === b.object_type && a.year === b.year;

	// --- 창밖 ---
	let sky = $state(windowView(new Date()));
	let reduced = $state(true);
	/** 눈 시계(ms): 그릴 때마다 쌓는다. 12fps 걸음으로 `snowT`가 바뀐다 */
	let snowT = $state(0);
	let clock = 0;
	const SNOW_STEP_MS = 83;
	/** 움직임 줄이기의 눈 그림이 서는 시각(ms) */
	const STILL_SNOW_T = 4_000;

	function refreshWindow() {
		const next = windowView(new Date());
		if (next.time !== sky.time || next.snow !== sky.snow) sky = next;
	}

	const flakes = $derived.by(() => {
		if (sky.snow === 'none') return [];
		const t = reduced ? STILL_SNOW_T : snowT;
		// 움직임 줄이기: 눈이 멈춘 그림은 내림일 때만(가끔은 그림이 없다)
		if (reduced ? sky.snow !== 'falls' : !snowFalling(sky.snow, t)) return [];
		return FLAKES.map((f) => {
			const at = flakeAt(f, t);
			return windowFlake(at.x, at.y, f.size);
		});
	});

	const snowLoop = createFrameLoop((dt) => {
		clock += dt;
		const step = Math.floor(clock / SNOW_STEP_MS) * SNOW_STEP_MS;
		if (step !== snowT) snowT = step;
	});

	onMount(() => {
		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reduced = prefersReducedMotion((q) => window.matchMedia(q));
		const onMotion = () => (reduced = query.matches);
		query.addEventListener('change', onMotion);
		// 창이 바뀔 수 있는 다음 정각에 한 번 깨어 다시 정한다. 탭이 숨겨져 있었으면 다시 보일 때 정한다
		let wake: ReturnType<typeof setTimeout> | undefined;
		const schedule = () => {
			clearTimeout(wake);
			const now = new Date();
			wake = setTimeout(() => {
				refreshWindow();
				schedule();
			}, nextWindowChange(now).getTime() - now.getTime() + 50);
		};
		const onVisible = () => {
			if (document.visibilityState !== 'visible') return;
			refreshWindow();
			schedule();
		};
		schedule();
		document.addEventListener('visibilitychange', onVisible);
		return () => {
			clearTimeout(wake);
			document.removeEventListener('visibilitychange', onVisible);
			query.removeEventListener('change', onMotion);
			snowLoop.stop();
		};
	});

	// 눈이 내릴 수 있는 달이고 움직임 줄이기가 아니면 눈 시계를 돌린다
	$effect(() => {
		const run = sky.snow !== 'none' && !reduced;
		untrack(() => (run ? snowLoop.start() : snowLoop.stop()));
	});
</script>

{#snippet rects(list: readonly Rect[])}
	{#each list as r, k (k)}<rect x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />{/each}
{/snippet}

{#snippet node(item: Draw)}
	{#if item.kind === 'poly'}
		<polygon
			points={item.poly.points}
			fill={item.poly.fill}
			stroke={item.poly.stroke ? OUTLINE : undefined}
			stroke-width={item.poly.stroke ? 1.5 : undefined}
			stroke-linejoin="round"
		/>
	{:else if item.kind === 'line'}
		<line x1={item.line.a[0]} y1={item.line.a[1]} x2={item.line.b[0]} y2={item.line.b[1]} stroke={item.line.color} stroke-width={item.line.width} />
	{:else if item.kind === 'rects'}
		{@render rects(item.rects)}
	{:else if item.kind === 'window'}
		<g data-azit-window data-time={sky.time} data-snow={sky.snow} aria-hidden="true">
			{#each windowDraws(sky.time) as inner, n (n)}{@render node(inner)}{/each}
			{@render rects(flakes)}
		</g>
	{:else if item.kind === 'part'}
		{@const hot = highlight?.kind === 'shelf'}
		<g
			class:hop={hot}
			role={describeParts ? 'img' : undefined}
			aria-label={describeParts ? messages.bookshelf : undefined}
			aria-hidden={describeParts ? undefined : true}
		>
			{#each item.draws as inner, n (n)}{@render node(inner)}{/each}
		</g>
	{:else}
		{@const hot = highlight?.kind === 'keepsake' && sameKey(highlight.key, item.key)}
		{@const drop = hot && highlight?.kind === 'keepsake' && highlight.drop === true}
		{@const pulses = pulse !== null && sameKey(pulse.key, item.key) ? pulse.n : 0}
		{@const pop = pulses > 0}
		<!-- 누를 때마다 그림 묶음을 새로 만들어 반짝을 처음부터 다시 한다(다른 기념품은 키가 0이라 그대로다) -->
		{#key pulses}
			<g
				class:hop={hot && !drop}
				class:drop
				class:pop
				role={describeParts ? 'img' : undefined}
				aria-label={describeParts ? keepsakeName(item.key) : undefined}
				aria-hidden={describeParts ? undefined : true}
			>
				{@render rects(item.rects)}
				{#if pop}
					<!-- 별 둘: 그림 위 양옆에서 한 번 켜졌다 꺼진다 -->
					<g class="spark" aria-hidden="true">
						{@render star(item.box.x - 4, item.box.y + 6)}
						{@render star(item.box.x + item.box.w + 1, item.box.y - 2)}
					</g>
				{/if}
			</g>
		{/key}
	{/if}
{/snippet}

{#snippet star(x: number, y: number)}
	<g transform="translate({x} {y})">
		<rect x="2" y="0" width="2" height="6" fill="#fff3c2" />
		<rect x="0" y="2" width="6" height="2" fill="#fff3c2" />
	</g>
{/snippet}

<div class="room" class:fixed>
	<svg
		viewBox="{view.x} {view.y} {view.w} {view.h}"
		preserveAspectRatio={fixed ? 'xMidYMin slice' : undefined}
		shape-rendering="crispEdges"
		role={artRole}
		aria-label={label}
	>
		{#each draws as item, n (n)}{@render node(item)}{/each}
	</svg>
	{#if hasIcon}
		<span
			class="avatar"
			style:left={fixed ? `calc(50cqw + ${point.x - 195} * ${SCALE})` : `${foot.left * 100}%`}
			style:top={fixed ? `calc(${point.y - ROOM_VIEW_FIXED.y} * ${SCALE})` : `${foot.top * 100}%`}
			role={iconLabel ? 'img' : undefined}
			aria-label={iconLabel}
			aria-hidden={iconLabel ? undefined : true}
		>
			<PersonIcon icon={person} size="large" cell={3} />
		</span>
	{/if}
	{#if children}<div class="over">{@render children()}</div>{/if}
</div>

<style>
	.room {
		position: relative;
		width: 100%;
		aspect-ratio: 390 / 340;
		background: #1a1038;
	}
	/* 높이 고정(#543): 방 높이는 `--azit-room-h` 한 곳(global.css). 그림 상자 = 방 상자라 방 그림 이름이 붙은 svg가 방 크기다 */
	.room.fixed {
		aspect-ratio: auto;
		height: var(--azit-room-h);
		overflow: hidden;
		container-type: size;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	/* 방석 위에 앉는다: 발 자리를 그림 상자 비율로 두고 가운데 아래를 맞춘다 */
	.avatar {
		position: absolute;
		display: block;
		transform: translate(-50%, -100%);
		pointer-events: none;
	}
	.over {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	/* 장면의 강조(W-4): 튀기는 0%→25% 위로 8px, 25%→55% 제자리, 나머지 쉼(1.1초 주기). 빛 테두리는 없다(#644) */
	.hop {
		animation: hop 1.1s ease-in-out infinite;
	}
	/* 카드를 누름(#691): 한 번 튀고(8px) 빛이 한 번 일었다 꺼진다. 0.8초, 반복 없음 */
	.pop {
		animation:
			hop 0.8s ease-in-out,
			glow 0.8s ease-out;
	}
	.spark {
		opacity: 0;
		animation: spark 0.8s ease-out;
	}
	/* 도착 장면: 위에서 떨어진 뒤 튄다 */
	.drop {
		animation:
			drop 0.9s cubic-bezier(0.3, 0, 0.7, 1) both,
			hop 1.1s ease-in-out 1.2s infinite;
	}
	@keyframes hop {
		0%,
		55%,
		100% {
			transform: translateY(0);
		}
		25% {
			transform: translateY(-8px);
		}
	}
	@keyframes glow {
		25% {
			filter: drop-shadow(0 0 5px #fff3c2);
		}
	}
	@keyframes spark {
		20%,
		50% {
			opacity: 1;
		}
	}
	@keyframes drop {
		from {
			transform: translateY(-140px);
			opacity: 0;
		}
		60% {
			opacity: 1;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}
</style>
