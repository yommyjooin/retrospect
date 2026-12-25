<!--
  마당 공개 전(flows 2절, proto-yard.md "화면 구조", flow-01-entry.md 2-1·2-2·6-1, flow-02-before.md 1-1–1-4·2-5·3-3).
  #168에서 features/season에서 옮겼다. 장면(트리 + 눈길 위 사람) 위에 머리(← · 시즌 이름 · 공유), 공개일 칩, 말풍선 하나를 얹는다.
  - 머리·공개일 칩: YardTop(#201에서 뺐다). 로그인한 사람에게만 ←와 공유 버튼, 칩은 머리 아래 4px(1-4).
  - 눈길 사람: 함께한 사람(시즌 요약 participants)이 있으면 그 사람들(닉네임 + 아이콘 작은 그림).
    없으면(로그인 전·남기기 전) 시즌의 사람 수(people_count)만큼 뒷모습(얼굴·닉네임 없음, 색은 자리마다 무작위, 12-05 Q0-7 A안).
  - 사람을 누르면 그 사람 위 말풍선: 함께한 사람은 닉네임 + "답은 12월 25일에 함께 공개돼요"(1-2), 뒷모습은
    "답을 하나 남기면 누구인지 보여요"(1-3B). 답으로 가는 길이 없다. 같은 사람을 다시 누르거나 빈 곳을 누르면 닫힌다.
  - 말풍선은 누름을 통과시킨다(pointer-events: none). 어디를 눌러도 닫히고 눌린 곳의 동작이 일어난다(proto "닫기").
  - 반짝임(sparkle.ts가 판정): 새 답(들어올 때 트리 아래 한 번), 내 사람(남김·고쳐 남김·다시 남김), [함께한 사람]에서 고른 사람(1.5초).
    그림만이다(aria-hidden). 숫자를 붙이지 않는다.
  - 시즌 주인(#171): head 자리에 머리를 바꿔 끼운다(features/season OwnerHead: ← | 이름 | 공유 | 관리). 칩은 그 아래에 그대로 둔다.
  - 없는 것: 인원수, 답 개수.
-->
<script lang="ts">
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { cssY, sceneHitBoxes, waitingSeatOrder, ME_TAG } from '#lib/scene/layout/index.js';
	import { Scene, type SceneGeom, type SceneInput } from '#lib/scene/index.js';
	import { revealDay, type InviteSeason, type SeasonParticipant } from '#lib/features/season/index.js';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import type { EntryBubble } from './bubbles';
	import InviteBubbleText from './InviteBubbleText.svelte';
	import type { InviteText } from './invite-text';
	import { messages } from './messages';
	import { nextPick, SPARKLE_MS } from './sparkle';
	import Tour from './Tour.svelte';
	import { beforeSteps, pickTarget, type Target } from './tour';
	import YardMotion from './YardMotion.svelte';
	import { createYardMotion } from './yard-motion.svelte';
	import YardTop from './YardTop.svelte';

	type Props = {
		season: InviteSeason;
		participants: readonly SeasonParticipant[];
		bubble: EntryBubble;
		/** 초대 말풍선 글(마당 그림을 고른 값 하나에서 부르는 쪽이 만든다, #717) */
		invite: InviteText;
		/** 로그인한 사람: 머리에 ←와 공유 버튼 */
		loggedIn: boolean;
		/** 말풍선이 닫혔다(눌림, 키, 2.5초) */
		onbubbleclose: (kind: 'invite' | 'hint') => void;
		onTree: () => void;
		onback: () => void;
		/** ←의 읽는 이름. 없으면 "시즌 목록으로"(#544) */
		backLabel?: string;
		oninvite: () => void;
		/** 머리의 초대장 입구를 둔다(혼자 시즌은 없다, #737) */
		canInvite?: boolean;
		/** [함께한 사람]에서 고른 사람(2-5): 반짝 + 말풍선. key가 바뀔 때마다 한 번 */
		focus?: { nickname: string; key: number } | null;
		/** 내 사람 반짝(3-3·4-2·4-7). 값이 바뀔 때마다 한 번(내 사람이 눈길에 서면) */
		meSparkle?: number;
		/** 들어올 때 새 답 반짝임 한 번(sparkle.ts showsNewAnswerSparkle) */
		newAnswers?: boolean;
		/** 둘러보기가 떠 있다(#462, flows 2절). 시작·표시 적기는 부르는 쪽이 한다. 떠 있는 동안 첫 진입 안내·초대 말풍선은 없다 */
		tour?: boolean;
		/** 둘러보기가 끝났다. focusTree: 포커스를 트리로 */
		ontourend?: (focusTree: boolean) => void;
		/** 머리를 바꿔 끼운다(시즌 주인 머리 OwnerHead, #171). 없으면 기본 머리 */
		head?: Snippet;
		/** 큰 시트(질문 시트·글쓰기·로그인·질문 추가하기·초대·확인)가 마당을 덮고 있다: 움직임이 선다(#765) */
		covered?: boolean;
	};

	let {
		season,
		participants,
		bubble,
		invite,
		loggedIn,
		onbubbleclose,
		onTree,
		onback,
		backLabel,
		oninvite,
		canInvite = true,
		focus = null,
		meSparkle = 0,
		newAnswers = false,
		tour = false,
		ontourend = () => {},
		head,
		covered = false
	}: Props = $props();

	/** 공개 전 마당도 공개 후 마당과 같은 움직임(눈·별·사건·"정지")을 쓴다(#765). 사람 그림은 뒷모습 그대로다 */
	const motion = createYardMotion(() => covered);

	const SEATS = 10;
	const HINT_MS = 2500;
	/** 누름 직전에 닫힌 말풍선과 같은 사람을 누른 것으로 보는 시간 */
	const SAME_PRESS_MS = 1000;

	const day = $derived(revealDay(season.revealAt));

	/**
	 * 함께한 사람 → 자리 0–9. 서버 순서 그대로 가운데부터 채운 차례(waitingSeatOrder)로, 10명이 넘으면 나를 마지막 자리에 둔다.
	 * 함께한 사람을 받지 못한 사람(로그인 전·남기기 전)에게는 사람 수만큼 뒷모습(10자리까지).
	 */
	function onSize(w: number) {
		sceneW = w;
	}
	/** 장면 폭(장면 엔진이 쓰는 값). 사람이 서는 차례가 이 폭으로 정해진다(#678) */
	let sceneW = $state(0);
	const order = $derived(waitingSeatOrder(sceneW));
	const input: SceneInput = $derived.by(() => {
		if (participants.length === 0) {
			const n = Math.min(SEATS, season.peopleCount);
			return {
				colorTheme: 'night',
				phase: 'before_reveal',
				people: Array.from({ length: n }, (_v, i) => ({ seat: order[i] ?? i, isMe: false, state: 'waiting' }))
			};
		}
		const list = participants.slice(0, SEATS);
		const me = participants.find((p) => p.isMe);
		if (me && !list.includes(me)) list[SEATS - 1] = me;
		return {
			colorTheme: 'night',
			phase: 'before_reveal',
			people: list.map((p, i) => ({ seat: order[i] ?? i, nickname: p.nickname, icon: p.icon, isMe: p.isMe, state: 'waiting' }))
		};
	});

	// --- 사람 말풍선(1-2, 1-3B, 2-5) ---
	let pick = $state<number | null>(null);
	let justClosed: number | null = null;
	let justClosedAt = 0;
	const picked = $derived(pick === null ? undefined : input.people.find((p) => p.seat === pick));

	function onPerson(seat: number) {
		const recent = performance.now() - justClosedAt < SAME_PRESS_MS ? justClosed : null;
		justClosed = null;
		pick = nextPick(recent, seat);
	}
	$effect(() => {
		const open = pick;
		if (open === null) return;
		// 닉네임 줄 링크(#714)를 누르거나 키보드로 쓰는 동안에는 닫지 않는다(링크가 눌리기 전에 사라지지 않게). Tab은 링크로 가는 길이다
		const close = (e: Event) => {
			if (e.target instanceof Element && e.target.closest('[data-person-link]')) return;
			if (e instanceof KeyboardEvent && e.key === 'Tab') return;
			justClosed = open;
			justClosedAt = performance.now();
			pick = null;
		};
		window.addEventListener('pointerdown', close, true);
		window.addEventListener('keydown', close, true);
		return () => {
			window.removeEventListener('pointerdown', close, true);
			window.removeEventListener('keydown', close, true);
		};
	});

	// --- 반짝임 ---
	type Flash = { id: number; target: 'tree' | number };
	let flashes = $state<Flash[]>([]);
	let flashId = 0;
	function flash(target: Flash['target']) {
		const id = (flashId += 1);
		flashes = [...flashes, { id, target }];
		setTimeout(() => (flashes = flashes.filter((f) => f.id !== id)), SPARKLE_MS);
	}

	onMount(() => {
		if (untrack(() => newAnswers)) flash('tree');
	});

	let doneFocus = 0;
	$effect(() => {
		const f = focus;
		if (!f || f.key === doneFocus) return;
		doneFocus = f.key;
		const p = untrack(() => input.people.find((x) => x.nickname === f.nickname));
		if (!p) return;
		pick = p.seat;
		flash(p.seat);
	});

	let doneMe = 0;
	$effect(() => {
		const k = meSparkle;
		const me = input.people.find((p) => p.isMe);
		if (k === doneMe || !me) return;
		doneMe = k;
		flash(me.seat);
	});

	let bubbleHeight = $state(0);
	let personBubbleWidth = $state(0);

	// --- 둘러보기(#462): 트리 → 눈길 위 사람 → 공개일 칩 ---
	let yardEl = $state<HTMLElement>();
	let chip = $state<{ cx: number; bottom: number } | null>(null);
	function measureChip() {
		const el = yardEl?.querySelector('.chip');
		const host = yardEl?.getBoundingClientRect();
		if (!el || !host) return;
		const r = el.getBoundingClientRect();
		chip = { cx: r.left - host.left + r.width / 2, bottom: r.bottom - host.top };
	}
	$effect(() => {
		if (!tour) return;
		void tick().then(measureChip);
		window.addEventListener('resize', measureChip);
		return () => window.removeEventListener('resize', measureChip);
	});

	function tourSteps(g: SceneGeom) {
		const boxes = sceneHitBoxes(input, g);
		const treeBox = boxes.find((b) => b.id === 'tree');
		if (!treeBox || !chip) return [];
		const targets: Target[] = [];
		for (const p of input.people) {
			const b = boxes.find((x) => x.id === `seat:${p.seat}`);
			if (b) targets.push({ id: b.id, cx: b.left + b.width / 2, top: b.top - (p.isMe ? ME_TAG : 0), bottom: b.top + b.height, isMe: p.isMe });
		}
		const target = pickTarget(targets, g.width / 2);
		const who = target ? input.people.find((p) => `seat:${p.seat}` === target.id) : undefined;
		return beforeSteps({
			tree: treeBox,
			person: target ? { cx: target.cx, top: target.top, named: who?.nickname !== undefined } : null,
			chip
		});
	}

	/** 말풍선 자리(flow-01-entry.md "초대 말풍선 자리" placeBubble): 가운데 = 장면 46칸, 위 한계 max(Y(22), 96), 아래 한계 Y(68) − 8 − 높이 */
	function bubbleTop(g: SceneGeom, h: number): number {
		const lo = Math.max(cssY(g, 22), 56 + 40);
		const hi = cssY(g, 68) - 8 - h;
		const want = cssY(g, 46) - h / 2;
		return Math.max(lo, Math.min(want, hi));
	}

	/** 사람 말풍선 자리: 그 사람 버튼 위 8px, 가운데는 그 사람. 화면 밖으로 나가지 않게 좌우를 줄인다 */
	function personPlace(g: SceneGeom, seat: number, w: number, h: number) {
		const box = sceneHitBoxes(input, g).find((b) => b.id === `seat:${seat}`);
		if (!box) return null;
		const center = box.left + box.width / 2;
		const half = w / 2;
		const left = Math.max(12 + half, Math.min(g.width - 12 - half, center));
		const tag = input.people.find((p) => p.seat === seat)?.isMe ? ME_TAG : 0;
		return { left, top: Math.max(96, box.top - tag - 12 - h), tail: center - left };
	}

	function flashPlace(g: SceneGeom, target: Flash['target']) {
		const id = target === 'tree' ? 'tree' : `seat:${target}`;
		const box = sceneHitBoxes(input, g).find((b) => b.id === id);
		if (!box) return null;
		return target === 'tree'
			? { left: box.left + box.width / 2, top: box.top + box.height - 12 }
			: { left: box.left + box.width / 2, top: box.top + box.height / 3 };
	}

	// 닫기: 어디를 눌러도(pointerdown), 키를 눌러도. 첫 진입 안내는 2.5초 뒤에도.
	$effect(() => {
		const kind = bubble;
		if (kind === null) return;
		const close = () => onbubbleclose(kind);
		window.addEventListener('pointerdown', close, true);
		window.addEventListener('keydown', close, true);
		const timer = kind === 'hint' ? setTimeout(close, HINT_MS) : undefined;
		return () => {
			window.removeEventListener('pointerdown', close, true);
			window.removeEventListener('keydown', close, true);
			if (timer !== undefined) clearTimeout(timer);
		};
	});
</script>

<div class="yard theme-night surface-theme" bind:this={yardEl}>
	<Scene {input} paused={motion.held} snow={motion.snow} living {onTree} {onPerson} {onSize}>
		{#snippet overlay(g: SceneGeom)}
			{#each flashes as f (f.id)}
				{@const at = flashPlace(g, f.target)}
				{#if at}
					<span class="sparkle" class:tree={f.target === 'tree'} aria-hidden="true" style:left="{at.left}px" style:top="{at.top}px"
						><i></i><i></i><i></i><i></i></span
					>
				{/if}
			{/each}
			{#if tour}
				{@const steps = tourSteps(g)}
				{#if steps.length > 0}<Tour {steps} width={g.width} onend={ontourend} />{/if}
			{/if}
			{#if bubble !== null}
				<div
					class="bubble center surface-paper"
					role="status"
					bind:clientHeight={bubbleHeight}
					style:top="{bubbleTop(g, bubbleHeight)}px"
				>
					{#if bubble === 'invite'}
						<InviteBubbleText {invite} />
					{:else}
						<p>{#each messages.entryHint as line (line)}<span class="line">{line}</span>{/each}</p>
					{/if}
				</div>
			{:else if picked}
				{@const at = personPlace(g, picked.seat, personBubbleWidth, bubbleHeight)}
				{#if at}
					<div
						class="bubble surface-paper"
						role="status"
						bind:clientHeight={bubbleHeight}
						bind:clientWidth={personBubbleWidth}
						style:left="{at.left}px"
						style:top="{at.top}px"
						style:--tail="{at.tail}px"
					>
						{#if picked.nickname === undefined}
							<p>{messages.waitingPersonBubble}</p>
						{:else}
							<p>
								<!-- 닉네임 줄은 그 사람의 아지트로 가는 링크(#714 11 자리 표 1·2, 높이 48, 끝 ›). 공개 안내 줄은 링크가 아니다 -->
								<!-- eslint-disable svelte/no-navigation-without-resolve -- azitPathOf가 resolve로 만든 주소 -->
								<a
									class="line plink"
									data-person-link
									href={azitPathOf(picked.nickname, picked.isMe)}
									aria-label={picked.isMe ? messages.myAzitLink : messages.personAzitLink(picked.nickname)}
									><strong>{picked.nickname}{picked.isMe ? messages.meMark : ''}</strong><span class="go" aria-hidden="true">›</span></a
								><!-- eslint-enable svelte/no-navigation-without-resolve --><span class="line">{messages.personBubbleLine(day)}</span>
							</p>
						{/if}
					</div>
				{/if}
			{/if}
		{/snippet}
	</Scene>
	<YardMotion {motion} />
	<YardTop title={season.title} {loggedIn} chip={messages.revealChip(day)} {head} {onback} {backLabel} {oninvite} {canInvite} />
</div>

<style>
	.yard {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		height: 100dvh;
		overflow: hidden;
	}
	.bubble {
		position: absolute;
		transform: translateX(-50%);
		width: max-content;
		max-width: min(280px, calc(100% - 40px));
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		font: var(--t-body);
		text-align: left;
		box-shadow: var(--shadow);
		pointer-events: none;
		animation: rise 250ms ease-out;
	}
	.bubble.center {
		left: 50%;
	}
	.bubble::after {
		content: '';
		position: absolute;
		left: calc(50% + var(--tail, 0px));
		bottom: -8px;
		width: 12px;
		height: 12px;
		margin-left: -6px;
		background: var(--paper);
		border-right: 2px solid var(--line);
		border-bottom: 2px solid var(--line);
		transform: rotate(45deg);
	}
	.line {
		display: block;
	}
	/* 닉네임 줄 링크(#714): 누를 수 있는 줄. 말풍선 나머지는 누름을 장면에 넘긴다(pointer-events 없음) */
	.plink {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 48px;
		margin: -12px -14px 0;
		padding: 0 14px;
		color: var(--tx);
		text-decoration: none;
		pointer-events: auto;
	}
	.plink strong {
		font: var(--t-body-strong);
	}
	.go {
		font: var(--t-title);
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translate(-50%, 6px);
		}
	}
	/* 반짝임: 픽셀 별 넷이 번갈아 켜진다. 움직임 줄이기면 멈춘 별로 1.5초 */
	.sparkle {
		position: absolute;
		width: 40px;
		height: 40px;
		margin: -20px 0 0 -20px;
		pointer-events: none;
	}
	.sparkle i {
		position: absolute;
		width: 6px;
		height: 6px;
		background: #fff1a8;
		box-shadow: 0 0 0 2px var(--ink);
		animation: twinkle 500ms steps(2, jump-none) infinite;
	}
	.sparkle i:nth-child(1) {
		left: 2px;
		top: 4px;
	}
	.sparkle i:nth-child(2) {
		right: 2px;
		top: 0;
		animation-delay: 125ms;
	}
	.sparkle i:nth-child(3) {
		left: 8px;
		bottom: 2px;
		animation-delay: 250ms;
	}
	.sparkle i:nth-child(4) {
		right: 6px;
		bottom: 8px;
		animation-delay: 375ms;
	}
	@keyframes twinkle {
		from {
			opacity: 1;
		}
		to {
			opacity: 0.2;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sparkle i,
		.bubble {
			animation: none;
		}
	}
</style>
