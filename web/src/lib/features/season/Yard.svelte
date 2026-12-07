<!--
  마당 공개 전(flows 2절, proto-yard.md "화면 구조", flow-01-entry.md 2-1·2-2·6-1).
  장면(트리 + 눈길 위 사람) 위에 시즌 이름, 공개일 칩, 들어올 때 말풍선 하나를 얹는다.
  - 눈길 사람: 함께한 사람(시즌 요약 participants)이 있으면 그 사람들(닉네임 + 아이콘 작은 그림).
    없으면(로그인 전·남기기 전) 시즌의 사람 수(people_count)만큼 뒷모습(얼굴·닉네임 없음, 색은 자리마다 무작위, 12-05 Q0-7 A안).
    뒷모습을 누르면 말풍선 "답을 하나 남기면 누구인지 보여요"(12-06 6차).
  - 말풍선은 누름을 통과시킨다(pointer-events: none). 어디를 눌러도 닫히고 눌린 곳의 동작이 일어난다(proto "닫기").
  - 없는 것: 인원수, 답 개수, ← 와 아래 탭(로그인 전 ❓Q0-5).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cssY } from '#lib/scene/layout/index.js';
	import { Scene, type SceneGeom, type SceneInput } from '#lib/scene/index.js';
	import type { EntryBubble } from './bubbles';
	import { revealDay, type InviteSeason, type SeasonParticipant } from './invite';
	import { messages } from './messages';

	type Props = {
		season: InviteSeason;
		participants: readonly SeasonParticipant[];
		bubble: EntryBubble;
		/** 말풍선이 닫혔다(눌림, 키, 2.5초) */
		onbubbleclose: (kind: 'invite' | 'hint') => void;
		onTree: () => void;
		/** 머리를 바꿔 끼운다(시즌 주인 머리 OwnerHead, #171). 없으면 시즌 이름만 */
		head?: Snippet;
	};

	let { season, participants, bubble, onbubbleclose, onTree, head }: Props = $props();

	const SEATS = 10;
	const HINT_MS = 2500;

	const day = $derived(revealDay(season.revealAt));

	/**
	 * 함께한 사람 → 자리 0–9. 서버 순서 그대로, 10명이 넘으면 나를 마지막 자리에 둔다.
	 * 함께한 사람을 받지 못한 사람(로그인 전·남기기 전)에게는 사람 수만큼 뒷모습(10자리까지).
	 */
	const input: SceneInput = $derived.by(() => {
		if (participants.length === 0) {
			const n = Math.min(SEATS, season.peopleCount);
			return {
				colorTheme: 'night',
				phase: 'before_reveal',
				people: Array.from({ length: n }, (_v, seat) => ({ seat, isMe: false, state: 'waiting' }))
			};
		}
		const list = participants.slice(0, SEATS);
		const me = participants.find((p) => p.isMe);
		if (me && !list.includes(me)) list[SEATS - 1] = me;
		return {
			colorTheme: 'night',
			phase: 'before_reveal',
			people: list.map((p, seat) => ({ seat, nickname: p.nickname, icon: p.icon, isMe: p.isMe, state: 'waiting' }))
		};
	});

	/** 뒷모습을 눌렀다: 누구인지 묻는 말풍선(다음 누름·키에 닫힌다) */
	let askedWho = $state(false);
	function onPerson(seat: number) {
		const p = input.people.find((x) => x.seat === seat);
		if (p && p.nickname === undefined) askedWho = true;
	}
	$effect(() => {
		if (!askedWho) return;
		const close = () => (askedWho = false);
		window.addEventListener('pointerdown', close, true);
		window.addEventListener('keydown', close, true);
		return () => {
			window.removeEventListener('pointerdown', close, true);
			window.removeEventListener('keydown', close, true);
		};
	});

	let bubbleHeight = $state(0);

	/** 말풍선 자리(flow-01-entry.md "초대 말풍선 자리" placeBubble): 가운데 = 장면 46칸, 위 한계 max(Y(22), 96), 아래 한계 Y(68) − 8 − 높이 */
	function bubbleTop(g: SceneGeom, h: number): number {
		const lo = Math.max(cssY(g, 22), 56 + 40);
		const hi = cssY(g, 68) - 8 - h;
		const want = cssY(g, 46) - h / 2;
		return Math.max(lo, Math.min(want, hi));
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

<div class="yard theme-night surface-theme">
	<Scene {input} {onTree} {onPerson}>
		{#snippet overlay(g: SceneGeom)}
			{#if bubble !== null}
				<div
					class="bubble surface-paper"
					role="status"
					bind:clientHeight={bubbleHeight}
					style:top="{bubbleTop(g, bubbleHeight)}px"
				>
					{#if bubble === 'invite'}
						<p>{#each messages.inviteBubble(day) as line (line)}<span class="line">{line}</span>{/each}</p>
					{:else}
						<p>{#each messages.entryHint as line (line)}<span class="line">{line}</span>{/each}</p>
					{/if}
				</div>
			{:else if askedWho}
				<div
					class="bubble surface-paper"
					role="status"
					bind:clientHeight={bubbleHeight}
					style:top="{bubbleTop(g, bubbleHeight)}px"
				>
					<p>{messages.waitingPersonBubble}</p>
				</div>
			{/if}
		{/snippet}
	</Scene>
	{#if head}
		{@render head()}
	{:else}
		<header class="head">
			<h1>{season.title}</h1>
		</header>
	{/if}
	<p class="chip">{messages.revealChip(day)}</p>
</div>

<style>
	.yard {
		position: fixed;
		inset: 0;
		height: 100dvh;
		overflow: hidden;
	}
	.head {
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		min-height: 56px;
		display: flex;
		align-items: center;
		padding: 0 18px;
		pointer-events: none;
	}
	h1 {
		font: var(--t-scene);
		color: var(--tx);
		text-shadow: var(--title-shadow);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chip {
		position: absolute;
		top: 60px;
		left: 12px;
		padding: 8px 12px 7px;
		border: 1.5px solid var(--ink);
		border-radius: 999px;
		background: #fff;
		color: var(--ink);
		font: var(--t-pixel);
		pointer-events: none;
	}
	.bubble {
		position: absolute;
		left: 50%;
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
		box-shadow: 0 3px 0 var(--ink);
		pointer-events: none;
		animation: rise 250ms ease-out;
	}
	.bubble::after {
		content: '';
		position: absolute;
		left: 50%;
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
	@keyframes rise {
		from {
			opacity: 0;
			transform: translate(-50%, 6px);
		}
	}
</style>
