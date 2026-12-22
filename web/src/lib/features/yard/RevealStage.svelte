<!--
  공개일 연출(흐름 03 ③, #282, docs/design/reveal-spec.md, design/current/flow-03-reveal.html openReveal, flows 6 "연출 분기표").
  걸어옴 → 어두워짐 → 손에 불빛 → 안내(탭, 5초) → 내 불빛이 내 장식으로 → 모두의 불빛 → 별·눈가루 → 끝 장면.
  - 시간: 단계 시간과 5초는 페이지 시계(requestAnimationFrame + performance.now)로 센다. animationend·transitionend·WAAPI finished로 단계를 넘기지 않는다.
    앱을 가렸다(document.hidden) 돌아오면 지금 단계를 처음 시간부터 이어 간다(reveal-spec 2절). 단계 규칙은 화면 없는 reveal-plan.ts.
  - 그림: 장면 엔진 두 겹(불 꺼진 트리, 불 켜진 트리 + 크로스페이드)을 passive로 깔고, 위에 어둠·사람·불빛·장식·눈가루를 DOM으로 얹는다. 장면은 답 본문을 모른다.
  - 건너뛰기(머리 오른쪽 48px)는 끝 장면 직전까지 늘 있다. 화면 탭 = 지금 단계 끝내고 다음. Esc는 닫지 않는다. 움직임 줄이기면 열자마자 끝 장면(건너뛰기·안내 없음).
  - 16명 이상(reveal-spec 6-3): 16–30명은 눈길 열 명이 걸어와 mid 장식이 되고 나머지는 화면 아래에서 빛만 올라온다. 31명 이상은 눈길 여덟이 서 있고 빛은 트리 가운데에서 사라진다.
  - 끝 장면 글·버튼은 부르는 쪽이 `end` 조각으로 준다(RevealEnd). 이 부품은 연출 동안 뒤 화면을 inert로 둔다.
  - 안내 상자만 role="status". 사람 그림·빛·눈가루는 aria-hidden.
-->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import {
		crowdMode,
		cssX,
		cssY,
		midSeats,
		ornamentCell,
		sceneGeom,
		STAND_PEOPLE,
		standSeatOrder,
		waitingSeatCell,
		waitingSeatOrder,
		waitingSeatSlot
	} from '#lib/scene/layout/index.js';
	import { PersonIcon, personSpan, Scene, type SceneGeom, type SceneInput } from '#lib/scene/index.js';
	import type { SeasonParticipant } from '#lib/features/season/index.js';
	import { inertBehind } from '#lib/ui/inert.js';
	import { columnWidth } from '#lib/ui/viewport.js';
	import { messages } from './messages';
	import { RING_TOP, ringShape } from './me-ring';
	import OrnamentBall from './OrnamentBall.svelte';
	import { seatOrder, standPick } from './ornaments';
	import {
		ARRIVE,
		DUST_COUNT,
		DUST_SECONDS,
		FINISHED,
		START,
		advance,
		arcPoint,
		dustVector,
		flightAt,
		flightPlan,
		lightOnAt,
		phasesFor,
		progressOf,
		sinceStart,
		skip as skipRun,
		tap,
		walkMs,
		walkPlan,
		type Run
	} from './reveal-plan';

	type Props = {
		/** 시즌 이름(머리 가운데) */
		title: string;
		/** 얼굴 장식 사람(summary.participants). 없으면 빈 목록 */
		roster: readonly SeasonParticipant[];
		/** 끝 장면(글 + 버튼). 연출이 끝나면 이 조각이 그려진다 */
		end: Snippet;
	};

	let { title, roster, end }: Props = $props();

	const FIG_W = 7;
	/** 그림 격자 높이: 테두리 한 칸을 붙인 13칸(사람 그림 11칸 + 위아래 테두리) */
	const FIG_H = 13;
	/** 위 머리 높이(연출 머리 .rvtop) */
	const TOPH = 56;

	const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	// ----- 모델(연출을 열 때 한 번 정한다) -----
	type Who = SeasonParticipant & { orn: number; snow: number | null };
	const model = untrack(() => {
		const g0 = sceneGeom({
			width: columnWidth(window.innerWidth),
			height: window.innerHeight,
			dpr: window.devicePixelRatio || 1
		});
		const total = roster.length;
		const mode = crowdMode(total, g0.S);
		const ordered = seatOrder(roster).map((p, orn): Who => ({ ...p, orn, snow: null }));
		const me = ordered.filter((p) => p.isMe);
		const rest = ordered.filter((p) => !p.isMe);
		// 눈길에 서는 사람: 나 먼저. 31명 이상은 나머지를 섞어 일곱(Q7-21), 그 밖에는 자리 차례 앞에서부터
		const walkers = mode === 'stand' ? standPick(ordered, STAND_PEOPLE) : [...me, ...rest];
		// 서는 차례는 공개 전 마당과 같다(#714): 나 먼저 앞줄 가운데. 31명 이상은 팻말 자리를 뺀다
		const seats: readonly number[] = mode === 'stand' ? standSeatOrder(g0.width) : waitingSeatOrder(g0.width);
		walkers.slice(0, seats.length).forEach((w, i) => (w.snow = seats[i]!));
		const standing = ordered.filter((p) => p.snow !== null);
		const plan = walkPlan(
			standing.map((w) => ({
				x: waitingSeatCell(w.snow!, g0)?.[0] ?? 65,
				back: waitingSeatSlot(w.snow!, g0.width)?.row === 'back'
			}))
		);
		const phases = phasesFor({ people: total, hasMe: me.length > 0, walkMs: walkMs(plan) });
		return {
			total,
			mode,
			people: ordered,
			plan: new Map(standing.map((w, i) => [w.nickname, plan[i]!])),
			phases,
			flights: flightPlan(
				ordered.map((w) => ({ me: w.isMe, off: w.snow === null })),
				total >= 16
			),
			onAt: lightOnAt(total),
			me: me[0] ?? null
		};
	});
	const { total, mode, people, phases, flights, onAt } = model;
	const stand = mode === 'stand';

	// ----- 진행(페이지 시계) -----
	let run = $state<Run>(reduced ? FINISHED : START);
	let nowMs = $state(typeof performance === 'undefined' ? 0 : performance.now());
	const phaseName = $derived(run.done ? null : (phases[run.idx]?.name ?? null));
	const inAsk = $derived(phaseName === 'ask');

	let skipBtn = $state<HTMLButtonElement>();
	let mineBtn = $state<HTMLButtonElement>();
	/** 내 사람 버튼에 키보드 초점이 있나. 버튼은 보이지 않는 누르는 곳이라 초점 표시는 고리가 맡는다(#714) */
	let mineFocus = $state(false);

	/** 다음 진행으로 바꾼다. 안내가 끝나면서 포커스가 내 사람 버튼에 있었으면 건너뛰기로 옮긴다(reveal-spec 2절) */
	function commit(next: Run) {
		if (inAsk && next.idx !== run.idx && document.activeElement === mineBtn) skipBtn?.focus({ preventScroll: true });
		run = next;
	}

	/** 장면 두 겹이 처음 그려질 때까지(두 프레임) 시작하지 않는다. 그동안 시간도 흐르지 않는다 */
	let ready = $state(reduced);

	onMount(() => {
		if (reduced) return;
		let last = performance.now();
		let raf = 0;
		let frames = 0;
		const loop = () => {
			const t = performance.now();
			nowMs = t;
			if (!ready) {
				frames += 1;
				if (frames >= 3) {
					ready = true;
					last = t;
				}
				raf = requestAnimationFrame(loop);
				return;
			}
			if (!document.hidden) commit(advance(run, t - last, phases));
			last = t;
			if (!run.done) raf = requestAnimationFrame(loop);
		};
		raf = requestAnimationFrame(loop);
		// 앱을 가렸다 돌아오면 지금 단계를 처음 시간부터 이어 간다
		const back = () => {
			if (!document.hidden && !run.done) {
				last = performance.now();
				run = { ...run, elapsed: 0 };
			}
		};
		document.addEventListener('visibilitychange', back);
		return () => {
			cancelAnimationFrame(raf);
			document.removeEventListener('visibilitychange', back);
		};
	});

	// 안내 단계가 시작되면 포커스는 내 사람 버튼으로
	$effect(() => {
		if (inAsk) mineBtn?.focus({ preventScroll: true });
	});

	let root = $state<HTMLElement>();
	$effect(() => {
		if (!root) return;
		return inertBehind(root);
	});

	function onTap(e: MouseEvent) {
		if (run.done) return;
		if (e.target instanceof Element && e.target.closest('button')) return;
		commit(tap(run, phases));
	}

	// ----- 그림 -----
	let bw = $state(typeof window === 'undefined' ? 390 : columnWidth(window.innerWidth));
	let bh = $state(typeof window === 'undefined' ? 844 : window.innerHeight);
	const g: SceneGeom = $derived(
		sceneGeom({ width: bw, height: bh, dpr: typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1 })
	);
	const X = (c: number) => cssX(g, c);
	const Y = (c: number) => cssY(g, c);

	const unlit: SceneInput = { colorTheme: 'night', phase: 'before_reveal', people: [] };
	/** 끝 장면의 31명 이상은 눈길 사람을 장면 엔진이 그린다(마당과 같은 모양) */
	// 프레임마다 새 객체를 만들면 장면이 매 프레임 다시 그린다. 끝 장면 여부(원시값)로만 다시 만든다
	const standDone = $derived(stand && run.done);
	const litInput: SceneInput = $derived({
		colorTheme: 'night',
		phase: 'after_reveal',
		people:
			standDone
				? people
						.filter((p) => p.snow !== null)
						.map((p) => ({ seat: p.snow!, icon: p.icon, nickname: p.nickname, isMe: false, state: 'standing' as const }))
				: []
	});

	const midCells = $derived(mode === 'mid' ? (midSeats(total, g.S) ?? []) : []);

	/** 사람 그림 왼쪽 위 칸 */
	function figCell(p: Who): [number, number] {
		return waitingSeatCell(p.snow ?? 0, g) ?? [65, 83];
	}
	/** 불빛이 손에서 나서 닿는 곳 */
	function handOf(p: Who, i: number): [number, number] {
		if (p.snow === null) return [10 + ((i * 37) % 110), 100];
		const [x, y] = figCell(p);
		return [x + FIG_W - 0.5, y + 8.5];
	}
	function seatOf(p: Who): [number, number] {
		if (stand) return [65.5, 50.5];
		const c = mode === 'mid' ? midCells[p.orn] : ornamentCell(p.orn, g.S);
		return c ? [c[0], c[1]] : [65.5, 50.5];
	}

	const sp = $derived(progressOf(run, phases, 'star'));
	const kOn = $derived(run.done ? 1 : Math.max(0, Math.min(1, (sp - 0.1) / 0.45)));
	const darkOpacity = $derived(run.done ? 0 : progressOf(run, phases, 'dark') * (1 - Math.min(1, sp * 1.6)));
	const glow = $derived(!run.done && phaseName === 'star' ? 0.85 * Math.sin(Math.PI * sp) : 0);
	const walkSince = $derived(run.done ? 1000 : Math.max(0, sinceStart(run, phases, 'walk')));
	const lightsSince = $derived(sinceStart(run, phases, 'lights'));
	const starSince = $derived(sinceStart(run, phases, 'star'));

	type Mark = { key: string; left: number; top: number; opacity: number; scale: number; lit: boolean };
	type Fig = { key: string; left: number; top: number; icon: SeasonParticipant['icon']; opacity: number; step: boolean; me: boolean };

	/** 사람(걷는 그림), 손에 든 불빛·날아가는 불빛, 장식 */
	const view = $derived.by(() => {
		const figs: Fig[] = [];
		const lights: Mark[] = [];
		const trail: Mark[] = [];
		const orns: Mark[] = [];
		people.forEach((p, i) => {
			const f = flights[i]!;
			const fl = flightAt(f, sinceStart(run, phases, f.phase));
			const hand = handOf(p, i);
			const seat = seatOf(p);
			const w = model.plan.get(p.nickname);
			if (w && p.snow !== null && !run.done) {
				const wp = Math.max(0, Math.min(1, (walkSince - w.delay) / w.dur));
				const [x, y] = figCell(p);
				const cx = w.from + (x - w.from) * wp;
				const a = fl.q > 0 && !stand ? Math.max(0, 1 - fl.q * 1.6) : 1;
				if (a > 0)
					figs.push({
						key: p.nickname,
						left: X(cx),
						top: Y(y),
						icon: p.icon,
						me: p.isMe,
						opacity: a,
						step: wp > 0 && wp < 1 && Math.floor(walkSince * 7) % 2 === 1
					});
			}
			// 불빛
			if (!run.done) {
				const on = lightsSince < 0 ? -1 : lightsSince - onAt[i]!;
				if (on >= 0 && fl.q < ARRIVE) {
					const flying = fl.q > 0;
					const pos = flying ? arcPoint(hand, seat, fl.q) : hand;
					let scale = on < 0.25 ? 0.3 + (0.7 * on) / 0.25 : 1;
					let opacity = 1;
					if (flying) {
						for (let k = 1; k <= 3; k++) {
							const qq = fl.q - k * 0.06;
							if (qq <= 0) break;
							const t = arcPoint(hand, seat, qq);
							trail.push({ key: `${p.nickname}:${k}`, left: X(t[0]), top: Y(t[1]), opacity: 0.75 - k * 0.2, scale: 0.5, lit: false });
						}
					} else opacity = p.snow === null ? 0 : 0.78 + 0.22 * Math.sin(nowMs / 170 + i * 1.9);
					if (p.isMe && inAsk) scale = 1.45 + 0.3 * Math.sin(nowMs / 220);
					if (opacity > 0) lights.push({ key: p.nickname, left: X(pos[0]), top: Y(pos[1]), opacity, scale, lit: false });
				}
			}
			// 장식(31명 이상은 없다)
			if (!stand) {
				const since = run.done ? 1000 : fl.fe - f.du * ARRIVE;
				if (since >= 0) {
					const s = since < 0.14 ? 0.3 + (0.9 * since) / 0.14 : since < 0.3 ? 1.2 - (0.2 * (since - 0.14)) / 0.16 : 1;
					orns.push({
						key: p.nickname,
						left: X(seat[0]),
						top: Y(seat[1]),
						opacity: 1,
						scale: s,
						lit: !run.done && (since < 0.8 || phaseName === 'star')
					});
				}
			}
		});
		return { figs, lights, trail, orns };
	});

	// 안내 상자·내 사람 버튼 자리
	// 내 사람 그림이 실제로 그려진 칸의 가운데(그림은 머리 모양마다 좌우가 조금 다르다). 버튼·꼬리·고리가 이 가운데를 쓴다
	const mySpan = model.me ? personSpan(model.me.icon, 'small') : null;
	const myMidCell = mySpan ? (mySpan.from + mySpan.to) / 2 : FIG_W / 2;
	const MW = $derived(Math.max(48, (mySpan ? mySpan.to - mySpan.from : FIG_W) * g.S + 20));
	const MH = $derived(Math.max(60, FIG_H * g.S + 16));
	const myCell = $derived(model.me && model.me.snow !== null ? figCell(model.me) : null);
	const myTop = $derived(myCell ? Math.round(Y(myCell[1] + FIG_H / 2) - MH / 2) : 0);
	let askH = $state(0);
	const askTop = $derived(
		Math.max(TOPH + 24, Math.min(bh - askH - 16, Math.max(Y(96), myCell ? myTop + MH : 0) + 12))
	);
	const askTail = $derived(myCell ? Math.round(Math.max(20, Math.min(bw - 32 - 20, X(myCell[0] + myMidCell) - 16))) : 50);

	/** 4단계 "나" 표(#714, 시안 A1): 내 사람 발밑의 금빛 고리. 칸 하나가 사람 그림 칸과 같다. 가로는 내 사람 그림의 가운데에 맞춘다 */
	const ring = ringShape(mySpan ? (mySpan.from + mySpan.to) % 2 === 1 : false);
	const meRing = $derived.by(() => {
		if (!inAsk || !myCell || !mySpan) return null;
		return {
			left: X(myCell[0] + myMidCell - ring.w / 2),
			top: Y(myCell[1] + RING_TOP)
		};
	});

	/** 끝 장면의 "나" 표: 큰 장식은 내 장식 아래, 31명 이상은 눈길의 내 사람 위 */
	const meTag = $derived.by(() => {
		if (!model.me || !run.done) return null;
		if (stand && myCell) return { left: X(myCell[0] + myMidCell), top: myTop - 16 };
		if (!stand) {
			const s = seatOf(model.me);
			return { left: X(s[0]), top: Y(s[1]) + (mode === 'big' ? 27 : 19) };
		}
		return null;
	});

	const sceneLabel = $derived(run.done ? (stand ? messages.revealSceneDoneStand : messages.revealSceneDoneBig) : messages.revealScene);

	/** 눈가루 한 알(별·눈가루 단계 중) */
	const dust = $derived.by(() => {
		if (run.done || phaseName !== 'star') return [];
		return Array.from({ length: DUST_COUNT }, (_v, k) => {
			const d = dustVector(k, g.S);
			const t = starSince - d.delay;
			if (t < 0 || t > DUST_SECONDS) return null;
			const p = t / DUST_SECONDS;
			return { key: k, left: X(65.5) + d.dx * p, top: Y(18.5) + d.dy * p, opacity: 1 - p };
		}).filter((x) => x !== null);
	});
	const burst = $derived.by(() => {
		if (run.done || phaseName !== 'star' || starSince > 1.2) return null;
		const q = starSince / 1.2;
		const scale = q < 0.25 ? 0.2 + (1.2 * q) / 0.25 : 1.4 - (0.4 * (q - 0.25)) / 0.75;
		return { scale, opacity: q < 0.25 ? q / 0.25 : 1 - (q - 0.25) / 0.75 };
	});
</script>

<div class="reveal" bind:this={root}>
	<div class="rvtop">
		<span class="spacer"></span>
		<span class="kick">{title}</span>
		{#if ready && !run.done}
			<button type="button" class="skip" bind:this={skipBtn} onclick={() => commit(skipRun())}>{messages.skip}</button>
		{:else}
			<span class="spacer"></span>
		{/if}
	</div>
	<!-- 화면 탭(건너뛰기·내 사람 버튼 밖) = 다음 단계. 마우스·터치 전용이고 키보드는 버튼(건너뛰기·내 불빛)이 맡는다 -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div class="stage" role="group" aria-label={sceneLabel} style:--k={g.S / 4} onclick={onTap}>
		<div class="layers" bind:clientWidth={bw} bind:clientHeight={bh}>
			<Scene passive input={unlit} />
			<div class="lit" style:opacity={kOn}><Scene passive input={litInput} /></div>
			<div class="dark" style:opacity={darkOpacity}></div>
			<div class="glow" style:left="{X(65.5)}px" style:top="{Y(45)}px" style:opacity={glow} style:transform="scale({0.6 + glow * 0.8})"></div>
			<div class="layer" aria-hidden="true">
				{#each view.orns as o (o.key)}
					<span class="rvf" style:left="{o.left}px" style:top="{o.top}px" style:transform={o.scale === 1 ? undefined : `scale(${o.scale})`}>
						<OrnamentBall
							icon={people.find((p) => p.nickname === o.key)!.icon}
							mid={mode === 'mid'}
							mine={people.find((p) => p.nickname === o.key)!.isMe}
							lit={o.lit}
						/>
					</span>
				{/each}
				{#if meRing}
					<span class="mering" class:focus={mineFocus} data-reveal-me-mark style:left="{meRing.left}px" style:top="{meRing.top}px">
						<svg
							width={ring.w * g.cell}
							height={ring.h * g.cell}
							viewBox="0 0 {ring.w} {ring.h}"
							shape-rendering="crispEdges"
							focusable="false"
						>
							{#each ring.cells as c (`${c.x}.${c.y}`)}
								<rect x={c.x} y={c.y} width="1" height="1" fill={c.ink ? '#141414' : '#F5C842'} />
							{/each}
						</svg>
					</span>
				{/if}
				{#each view.figs as f (f.key)}
					<span class="fig" data-reveal-figure={f.me ? 'me' : 'other'} style:left="{f.left}px" style:top="{f.top}px" style:opacity={f.opacity} style:margin-top={f.step ? '-2px' : undefined}>
						<PersonIcon icon={f.icon} size="small" cell={g.cell} />
					</span>
				{/each}
				{#each view.trail as t (t.key)}
					<span class="trail" style:left="{t.left}px" style:top="{t.top}px" style:opacity={t.opacity}></span>
				{/each}
				{#each view.lights as l (l.key)}
					<span class="light" style:left="{l.left}px" style:top="{l.top}px" style:opacity={l.opacity} style:transform="scale({l.scale})"></span>
				{/each}
				{#if burst}
					<span
						class="burst"
						style:left="{X(65.5)}px"
						style:top="{Y(18.5)}px"
						style:opacity={burst.opacity}
						style:transform="scale({burst.scale})"
					></span>
				{/if}
				{#each dust as d (d.key)}
					<span class="dust" style:left="{d.left}px" style:top="{d.top}px" style:opacity={d.opacity}></span>
				{/each}
				{#if meTag}<span class="metag" style:left="{meTag.left}px" style:top="{meTag.top}px">{messages.meTag}</span>{/if}
			</div>
			<div class="ask" class:on={inAsk} role="status" aria-live="polite" bind:clientHeight={askH} style:top="{askTop}px" style:--tail="{askTail}px">
				{#if inAsk}
					<b>{messages.askTitle}</b><small>{messages.askLine}</small>
				{/if}
			</div>
			{#if inAsk && myCell}
				<button
					type="button"
					class="mine"
					bind:this={mineBtn}
					onfocus={() => (mineFocus = mineBtn?.matches(':focus-visible') ?? false)}
					onblur={() => (mineFocus = false)}
					aria-label={messages.myLight}
					style:width="{MW}px"
					style:height="{MH}px"
					style:left="{Math.round(X(myCell[0] + myMidCell) - MW / 2)}px"
					style:top="{myTop}px"
					onclick={() => commit(tap(run, phases))}
				></button>
			{/if}
		</div>
	</div>
	{#if run.done}{@render end()}{/if}
</div>

<style>
	.reveal {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 30;
		height: 100dvh;
		overflow: hidden;
		background: #0c1230;
		color: #ffffff;
		user-select: none;
		-webkit-user-select: none;
	}
	/* 머리: 가운데 시즌 이름, 오른쪽 건너뛰기, 왼쪽은 비운다(← 없음). 누름은 버튼만 받는다 */
	.rvtop {
		position: absolute;
		inset: 0 0 auto 0;
		z-index: 8;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 56px;
		padding: 4px 8px;
		pointer-events: none;
	}
	.spacer {
		flex: none;
		width: 96px;
	}
	.kick {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-align: center;
		text-overflow: ellipsis;
		white-space: nowrap;
		font: var(--t-scene);
		color: #ffffff;
		text-shadow:
			0 1px 0 #0c1230,
			0 0 6px #0c1230;
	}
	.skip {
		flex: none;
		min-width: 96px;
		min-height: 48px;
		padding: 0 14px;
		border: 2px solid #ffffff;
		border-radius: 24px;
		background: rgba(12, 18, 48, 0.6);
		color: #ffffff;
		font: var(--t-button-s);
		cursor: pointer;
		pointer-events: auto;
	}
	.skip:focus-visible {
		outline: 3px dashed #ffffff;
		outline-offset: 3px;
	}
	.stage {
		position: absolute;
		inset: 0;
		touch-action: manipulation;
	}
	.layers {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.lit,
	.dark,
	.layer,
	.glow {
		position: absolute;
		pointer-events: none;
	}
	.lit,
	.dark,
	.layer {
		inset: 0;
	}
	.dark {
		background: rgba(3, 5, 20, 0.6);
		opacity: 0;
	}
	.glow {
		width: calc(320px * var(--k, 1));
		height: calc(320px * var(--k, 1));
		margin: calc(-160px * var(--k, 1)) 0 0 calc(-160px * var(--k, 1));
		border-radius: 50%;
		background: radial-gradient(circle, rgba(255, 240, 180, 0.85) 0, rgba(255, 214, 110, 0.35) 35%, transparent 68%);
		opacity: 0;
	}
	.fig {
		position: absolute;
		display: block;
	}
	.mering {
		position: absolute;
		display: block;
		line-height: 0;
	}
	.rvf {
		position: absolute;
		display: block;
		transform-origin: center;
	}
	.rvf :global(.ball) {
		position: absolute;
		left: 0;
		top: 0;
		translate: -50% -50%;
	}
	.light {
		position: absolute;
		width: calc(10px * var(--k, 1));
		height: calc(10px * var(--k, 1));
		margin: calc(-5px * var(--k, 1)) 0 0 calc(-5px * var(--k, 1));
		border-radius: 50%;
		background: #fff6c8;
		box-shadow:
			0 0 6px 3px rgba(255, 220, 120, 0.85),
			0 0 16px 6px rgba(255, 190, 80, 0.35);
	}
	.trail {
		position: absolute;
		width: calc(5px * var(--k, 1));
		height: calc(5px * var(--k, 1));
		margin: calc(-2.5px * var(--k, 1)) 0 0 calc(-2.5px * var(--k, 1));
		border-radius: 50%;
		background: #fff1a8;
	}
	.burst {
		position: absolute;
		width: calc(64px * var(--k, 1));
		height: calc(64px * var(--k, 1));
		margin: calc(-32px * var(--k, 1)) 0 0 calc(-32px * var(--k, 1));
		background: #fff6c8;
		clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
	}
	.dust {
		position: absolute;
		width: 6px;
		height: 6px;
		margin: -3px 0 0 -3px;
		border-radius: 1px;
		background: #ffffff;
	}
	.metag {
		position: absolute;
		z-index: 6;
		transform: translateX(-50%);
		padding: 0 6px;
		border: 1.5px solid #141414;
		border-radius: 5px;
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-meta-strong);
		line-height: 18px;
	}
	/* 4단계 안내 상자(reveal-spec 2절): 내 사람 아래, 화면 안 */
	.ask {
		position: absolute;
		left: 16px;
		right: 16px;
		z-index: 5;
		padding: 10px 14px;
		border: 2px solid var(--ink);
		border-radius: 12px;
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 3px 0 var(--ink);
		text-align: center;
		pointer-events: none;
		visibility: hidden;
	}
	.ask.on {
		visibility: visible;
	}
	.ask::before {
		content: '';
		position: absolute;
		left: var(--tail, 50%);
		top: -8px;
		width: 12px;
		height: 12px;
		margin-left: -7px;
		background: var(--paper);
		border-left: 2px solid var(--ink);
		border-top: 2px solid var(--ink);
		transform: rotate(45deg);
	}
	.ask b {
		display: block;
		font: var(--t-title);
	}
	.ask small {
		display: block;
		margin-top: 2px;
		font: var(--t-body);
		color: var(--sub);
	}
	/* 보이지 않는 누르는 곳(48×60px 이상). 모양은 발밑 고리가 맡고, 키보드 초점은 고리 둘레 점선으로 보인다.
	   버튼 둘레에 테두리·점선을 그리면 이웃 사람 그림을 덮는다(앞줄은 사람끼리 거의 맞닿는다) */
	.mine {
		position: absolute;
		z-index: 4;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.mine:focus-visible {
		outline: none;
	}
	/* 윗변 없는 점선 테두리: 윗변이 있으면 발끝 줄 위로 올라와 옆 사람 그림을 덮는다 */
	.mering.focus::after {
		content: '';
		position: absolute;
		inset: 0 -6px -6px;
		border: 3px dashed #ffffff;
		border-top: 0;
		pointer-events: none;
	}
</style>
