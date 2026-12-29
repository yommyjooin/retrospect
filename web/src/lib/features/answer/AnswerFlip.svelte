<!--
  넘겨보기(흐름 03 ②, #201, flows 7 "넘겨보기", design/current/flow-03-reveal.md 4-1–4-7, html openFlip·renderFlip).
  전체 화면 종이 카드 한 장에 답 하나. 세 모양:
  - 질문별(question): 카드 맨 위 머리 질문(두 줄, 누르면 펼침, 넘기면 다시 접힘). 구역은 계약에 없어 공개 전 질문 모두가 한 구역, 공개일 질문이 다른 구역(flip.ts).
  - 사람별(person): 머리에 그 사람. 끝 장에 "다음 사람". 답이 없으면 빈 장(4-6), 내 빈 장은 "질문 보고 쓰기"(4-7).
  - 한 통씩(mixed): 섞인 순서, 카드에 소인 "12.25 도착"(4-4). 내 나만 보는 답은 뺀다.
  넘기기: 아래 ←/→, 좌우 스와이프(Pointer Events), 키보드 ←/→. 왼쪽 위 ←·Esc = 들어온 곳(onclose). 움직임 줄이기는 global.css가 애니메이션을 끈다.
  순번·진행 막대·개수 없음. 받은 답(ReadAnswer)만 그린다. 남의 나만 보는 답은 서버가 주지 않고 read.ts가 한 번 더 거른다.
  한마디(#481): 카드 안 목록(CommentThread), 카드 밖 맨 아래 입력 줄(CommentBar, 남의 답 카드만), 지우기 확인 시트. 카드마다 상태 하나(CardComments)를 이 화면이 들고 있는다.
  공개일 연출 본체는 이 화면에 없다.
-->
<script lang="ts">
	import { bodyLocked } from './lock';
	import { onDestroy, untrack } from 'svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import CommentBar from './CommentBar.svelte';
	import CommentDeleteSheet from './CommentDeleteSheet.svelte';
	import CommentThread from './CommentThread.svelte';
	import { auth, bindAccount } from '#lib/features/auth/index.js';
	import { CardComments } from './comments.svelte';
	import { seoulStamp, type SeasonParticipant, type SeasonQuestion } from '#lib/features/season/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import { inertBehind } from '#lib/ui/inert.js';
	import { mixedDeck, nextPerson, personDeck, questionDeck } from './flip';
	import { dayLabel } from '#lib/ui/day.js';
	import { messages } from './messages';
	import type { ReadAnswer } from './read';

	type Props = {
		mode: 'person' | 'question' | 'mixed';
		/** person: 닉네임, question: 질문 id, mixed: 쓰지 않는다 */
		target: string;
		/** question·person: 처음 보일 답 id(사람별은 [함께한 사람] 펼친 답 줄에서 올 때, #460) */
		start?: string;
		questions: readonly SeasonQuestion[];
		answers: readonly ReadAnswer[];
		participants: readonly SeasonParticipant[];
		/** 한 통씩 카드의 소인 날짜 */
		revealAt: string;
		/** 들어온 곳: 시트에서 왔으면 list(끝 장 "목록으로 돌아가기"), 마당에서 왔으면 tree */
		from: 'list' | 'tree';
		onclose: () => void;
		/** 한 통씩 넘겨 읽기 끝 장 "트리로 가기"(#489: 기념품 도착 장면이 이 끝에 뜬다). 없으면 onclose */
		onfinish?: () => void;
		/** 내 빈 장 "질문 보고 쓰기" */
		/** 닫힌 시즌(#427): 내 빈 장에 남기기 권유와 쓰기 버튼이 없다 */
		closed?: boolean;
		/** 지난 시즌(#293): 쓰기 입구가 없는 모양은 닫힌 시즌과 같다 */
		past?: boolean;
		onwrite: () => void;
		/** 사람이 이 화면을 닫은 뒤, 여기서 보낸 한마디 요청의 401이 로그인을 껐다(계약 15). 없으면 첫 주소로 간다 */
		onlogoutafterclose?: () => void;
	};

	let { mode, target, start, questions, answers, participants, revealAt, from, closed: closedProp = false, past = false, onclose, onfinish, onwrite, onlogoutafterclose }: Props = $props();
	/** 쓰기 입구가 없다: 닫힌 시즌 또는 지난 시즌(`lock.ts`) */
	const closed = $derived(bodyLocked({ closed: closedProp, past }));

	/** 사람별 끝 장 "다음 사람"으로 바뀐 사람 */
	let moved = $state<string | null>(null);
	const person = $derived(moved ?? target);
	/** 섞인 순서를 이 화면에서 한 번만 정한다(다시 그려도 차례가 바뀌지 않게 씨앗을 둔다) */
	const seed = Math.floor(Math.random() * 2 ** 31);

	function seeded(s: number): () => number {
		let a = s;
		return () => {
			a = (a + 0x6d2b79f5) | 0;
			let t = Math.imul(a ^ (a >>> 15), 1 | a);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		};
	}

	const deck = $derived(
		mode === 'person'
			? personDeck(answers, questions, person)
			: mode === 'question'
				? questionDeck(answers, questions, target)
				: mixedDeck(answers, questions, seeded(seed))
	);

	let i = $state(untrack(() => (mode === 'question' || mode === 'person' ? Math.max(0, deck.findIndex((a) => a.id === start)) : 0)));
	let dir = $state<'next' | 'prev' | null>(null);
	/** 머리 질문 펼침(넘기면 접힘) */
	let unfolded = $state(false);

	const end = $derived(i >= deck.length);
	const card = $derived(end ? null : (deck[i] ?? null));
	const qText = $derived(new Map(questions.map((q): [string, string] => [q.id, q.text])));
	const isReveal = (questionId: string) => questions.find((q) => q.id === questionId)?.phase === 'after_reveal';
	const fromList = $derived(from === 'list');
	const isMe = $derived(participants.find((p) => p.nickname === person)?.isMe ?? false);
	const icon = $derived(participants.find((p) => p.nickname === person)?.icon);
	const following = $derived(mode === 'person' ? nextPerson(participants, answers, person) : null);

	const live = $derived(
		card ? messages.flipLive(card.authorNickname, qText.get(card.questionId) ?? '') : messages.flipLiveEnd
	);
	const title = $derived(
		mode === 'person'
			? messages.flipPersonTitle(person)
			: mode === 'mixed'
				? messages.flipMixedTitle
				: card
					? (qText.get(card.questionId) ?? messages.readTitle)
					: messages.readTitle
	);

	// --- 한마디(#481): 카드마다 상태 하나. 다시 돌아온 카드는 쓰던 글을 그대로 두고 목록만 다시 받는다 ---
	let toast = $state<string | null>(null);
	let toastKey = $state(0);
	const notify = (text: string) => {
		toast = text;
		toastKey += 1;
	};
	// 이 읽기 시트를 연 계정(#755)
	const account = bindAccount();
	const threads: Record<string, CardComments> = {};
	// 사람이 닫았다(로그인한 채 사라짐): 그 뒤의 401은 이 화면이 옮기지 않는다. 로그아웃 때문에 사라지는 것은 아니다
	onDestroy(() => {
		if (auth.status === 'in' && onlogoutafterclose) for (const t of Object.values(threads)) t.whenLeft = onlogoutafterclose;
	});
	const thread = $derived.by(() => {
		if (!card) return null;
		return (threads[card.id] ??= new CardComments(card.id, card.isMine, notify, account));
	});
	$effect(() => {
		const t = thread;
		if (t) untrack(() => void t.load());
	});

	function go(step: 1 | -1) {
		const ni = Math.min(deck.length, Math.max(0, i + step));
		if (ni === i) return;
		dir = step > 0 ? 'next' : 'prev';
		unfolded = false;
		i = ni;
	}

	function followPerson(nickname: string) {
		moved = nickname;
		dir = 'next';
		unfolded = false;
		i = 0;
	}

	function onkey(e: KeyboardEvent) {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
		// 지우기 확인 시트가 열려 있으면 Esc는 시트만 닫는다(아래 읽기 시트의 Esc 닫기가 같이 돌지 않게 여기서 막는다). ←/→는 넘기지 않는다
		if (thread?.deleting) {
			if (e.key === 'Escape') {
				thread.cancelDelete();
				e.preventDefault();
				e.stopPropagation();
			}
			return;
		}
		// 입력칸에서 쓰는 중 ←/→는 글자 옮기기다
		if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return;
		if (e.key === 'ArrowRight') go(1);
		else if (e.key === 'ArrowLeft') go(-1);
		else if (e.key === 'Escape') onclose();
		else return;
		// 아래에 깔린 시트의 Esc 닫기가 같이 돌지 않게 한다
		e.preventDefault();
		e.stopPropagation();
	}

	// --- 스와이프: 가로로 충분히 끌고 세로보다 클 때만 넘긴다(스크롤을 막지 않는다: touch-action pan-y) ---
	const SWIPE_PX = 60;
	let drag: { id: number; x: number; y: number } | null = null;

	function onpointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button, a'))) return;
		drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
		e.currentTarget.setPointerCapture(e.pointerId);
	}

	function onpointerup(e: PointerEvent) {
		const d = drag;
		drag = null;
		if (!d || d.id !== e.pointerId) return;
		const dx = e.clientX - d.x;
		const dy = e.clientY - d.y;
		if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
	}

	// --- 열린 동안 뒤 화면 inert, 포커스 ---
	let root = $state<HTMLElement>();
	let back = $state<HTMLButtonElement>();
	$effect(() => {
		if (!root) return;
		const release = inertBehind(root);
		back?.focus();
		return release;
	});
</script>

<svelte:window onkeydowncapture={onkey} />

{#snippet face(who: SeasonParticipant['icon'] | undefined, cell: number)}
	{#if who}<span class="avatar" style:--cell="{cell * 16}px"><PersonIcon icon={who} size="face" {cell} /></span>{/if}
{/snippet}

<!-- 쓴 사람: 얼굴 + 닉네임이 링크 하나, 그 사람의 아지트로(#714 11 자리 표 9). 내 답은 내 아지트 탭 -->
{#snippet whoLink(nickname: string, who: SeasonParticipant['icon'] | undefined, mine: boolean, cell: number)}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitPathOf가 resolve로 만든 주소 -->
	<a class="wl" href={azitPathOf(nickname, mine)}>
		{@render face(who, cell)}
		<span class="nick">{nickname}</span>
		{#if mine}<span class="own" aria-hidden="true">{messages.me}</span>{/if}
	</a>
{/snippet}

{#snippet home(primary: boolean)}
	<button type="button" class="btn" class:primary class:line={!primary} onclick={onclose}
		>{fromList ? messages.toList : messages.toTree}</button
	>
{/snippet}

<div class="flip surface-theme" role="dialog" aria-modal="true" aria-label={title} bind:this={root}>
	<header class="fhd">
		<button type="button" class="back" aria-label={messages.flipBack} bind:this={back} onclick={onclose}>
			<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 4h7v1H1zM2 3h1v1H2zM3 2h1v1H3zM4 1h1v1H4zM2 5h1v1H2zM3 6h1v1H3zM4 7h1v1H4z" fill="currentColor" />
			</svg>
		</button>
		<div class="mid">
			{#if mode === 'person'}
				{@render whoLink(person, icon, isMe, 2)}
			{:else if mode === 'mixed'}
				<span class="kick">{messages.flipMixedTitle}</span>
			{/if}
		</div>
		<span class="spacer" aria-hidden="true"></span>
	</header>

	{#if mode === 'question' && card}
		<div class="fq">
			{#if isReveal(card.questionId)}<span class="rq">{messages.revealQuestion}</span>{/if}
			<button type="button" class="fqb" aria-expanded={unfolded} onclick={() => (unfolded = !unfolded)}>
				<span class="ft" class:clamp={!unfolded}>{qText.get(card.questionId) ?? ''}</span>
			</button>
		</div>
	{/if}

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="stage" {onpointerdown} {onpointerup} onpointercancel={() => (drag = null)}>
		{#key `${person}/${i}`}
			{#if card}
				<article
					class="leaf surface-paper cur"
					class:in-next={dir === 'next'}
					class:in-prev={dir === 'prev'}
					aria-roledescription={messages.flipCardRole}
					aria-label={messages.flipLive(card.authorNickname, qText.get(card.questionId) ?? '')}
				>
					{#if mode === 'mixed'}
						<p class="pmark" aria-hidden="true">{seoulStamp(revealAt)}<b>{messages.stampArrived}</b></p>
					{/if}
					{#if card.isPrivate}<p class="pv">{messages.privateMark}</p>{/if}
					{#if mode !== 'question'}
						{#if isReveal(card.questionId)}<p class="rq">{messages.revealQuestion}</p>{/if}
						<p class="lq" class:padded={mode === 'mixed'}>{qText.get(card.questionId) ?? ''}</p>
					{/if}
					{#if mode === 'person'}
						<p class="meta">{dayLabel(card.createdAt)}</p>
					{:else}
						<div class="lwho">
							{@render whoLink(card.authorNickname, card.authorIcon, card.isMine, 3)}
							<span class="meta">{dayLabel(card.createdAt)}</span>
						</div>
					{/if}
					<p class="lans">{card.body}</p>
					{#if thread}<CommentThread c={thread} />{/if}
				</article>
			{:else}
				<article
					class="leaf surface-paper cur endleaf"
					class:in-next={dir === 'next'}
					class:in-prev={dir === 'prev'}
					aria-label={messages.flipLiveEnd}
				>
					{#if mode === 'mixed'}
						<h4>{messages.mixedEndTitle}</h4>
						<p>{messages.mixedEndLine}</p>
						<button type="button" class="btn primary" onclick={onfinish ?? onclose}>{messages.toTreeGo}</button>
					{:else if mode === 'person' && deck.length === 0}
						{@render face(icon, 4)}
						<h4>{messages.noSharedAnswer}</h4>
						{#if isMe && closed}
							{@render home(true)}
						{:else if isMe}
							<p>{messages.emptyMineLine}</p>
							<button type="button" class="btn primary" onclick={onwrite}>{messages.writeFromEmpty}</button>
							{@render home(false)}
						{:else}
							{@render home(true)}
						{/if}
					{:else if mode === 'person'}
						{@render face(icon, 4)}
						<h4>{messages.personEnd(person, isMe)}</h4>
						<p>{messages.personEndLine}</p>
						{#if following}
							<button type="button" class="btn primary" onclick={() => followPerson(following)}
								>{messages.nextPerson(following)}</button
							>
							{@render home(false)}
						{:else}
							{@render home(true)}
						{/if}
					{:else}
						<h4>{isReveal(target) ? messages.zoneEndReveal : messages.zoneEnd}</h4>
						<p>{messages.zoneEndLine(fromList)}</p>
						{@render home(true)}
					{/if}
				</article>
			{/if}
		{/key}
	</div>

	{#if thread && card}
		<CommentBar c={thread} nickname={card.authorNickname} mine={thread.isMine} />
	{/if}

	<nav class="fnav">
		<button type="button" class="rbtn" aria-label={messages.flipPrev} disabled={i === 0} onclick={() => go(-1)}>
			<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 4h7v1H1zM2 3h1v1H2zM3 2h1v1H3zM4 1h1v1H4zM2 5h1v1H2zM3 6h1v1H3zM4 7h1v1H4z" fill="currentColor" />
			</svg>
		</button>
		<button type="button" class="rbtn" aria-label={messages.flipNext} disabled={end} onclick={() => go(1)}>
			<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 4h7v1H1zM6 3h1v1H6zM5 2h1v1H5zM4 1h1v1H4zM6 5h1v1H6zM5 6h1v1H5zM4 7h1v1H4z" fill="currentColor" />
			</svg>
		</button>
	</nav>
	<p class="sr-only" role="status">{live}</p>
	<Toast text={toast} key={toastKey} onhide={() => (toast = null)} />
	{#if thread}<CommentDeleteSheet c={thread} />{/if}
</div>

<style>
	.flip {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 30;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--on-bg);
		/* 키보드가 화면 높이를 줄이지 않는 기기(iOS)에서는 입력 줄이 키보드 위로 온다(system.md 8-4) */
		padding-bottom: var(--kb, 0px);
		box-sizing: border-box;
	}
	.fhd {
		flex: none;
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 8px;
	}
	.back {
		flex: none;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--on-bg);
		cursor: pointer;
	}
	.spacer {
		flex: none;
		width: 48px;
	}
	.mid {
		flex: 1;
		min-width: 0;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 8px;
		font: var(--t-title);
	}
	.nick {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.kick {
		font: var(--t-label);
		color: var(--on-bg-sub);
	}
	/* 내 표시 "(나)"(#459): 닉네임 바로 뒤, 줄지 않고 가볍게(400, 닉네임보다 옅게) */
	.own {
		flex: none;
		white-space: nowrap;
		font-weight: 400;
		opacity: 0.75;
	}
	.avatar {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--cell);
		height: var(--cell);
		border: 2px solid var(--line);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.fq {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 2px var(--pad) 12px;
		text-align: center;
	}
	.fqb {
		width: 100%;
		min-height: 48px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--on-bg);
		font: var(--t-title);
		text-align: center;
		cursor: pointer;
	}
	.ft {
		overflow-wrap: anywhere;
	}
	.ft.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.rq {
		font: var(--t-meta-strong);
		color: var(--on-bg-sub);
	}
	.stage {
		flex: 1;
		min-height: 0;
		position: relative;
		overflow: hidden;
		touch-action: pan-y;
	}
	.leaf {
		position: absolute;
		top: 4px;
		bottom: 8px;
		left: 24px;
		right: 24px;
		display: flex;
		flex-direction: column;
		padding: 22px 18px 14px;
		overflow-y: auto;
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--ink);
		border-radius: 14px;
		box-shadow: var(--shadow);
	}
	.leaf::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		height: 7px;
		background: repeating-linear-gradient(-45deg, var(--red) 0 8px, var(--paper) 8px 14px, var(--link) 14px 22px, var(--paper) 22px 28px);
	}
	.leaf.in-next {
		animation: lin-next 0.2s ease-out;
	}
	.leaf.in-prev {
		animation: lin-prev 0.2s ease-out;
	}
	@keyframes lin-next {
		from {
			transform: translateX(40px);
			opacity: 0.4;
		}
	}
	@keyframes lin-prev {
		from {
			transform: translateX(-40px);
			opacity: 0.4;
		}
	}
	.leaf .rq,
	.leaf .meta,
	.pv {
		color: var(--meta);
	}
	.pv {
		font: var(--t-meta-strong);
	}
	.meta {
		font: var(--t-meta);
	}
	.lq {
		margin-top: 10px;
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	.lq.padded {
		padding-right: 76px;
	}
	.pmark {
		position: absolute;
		top: 14px;
		right: 14px;
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 4px 8px;
		border: 2px solid var(--red);
		border-radius: 6px;
		color: var(--red);
		font: var(--t-pixel);
		transform: rotate(4deg);
	}
	.pmark b {
		font: var(--t-meta-strong);
	}
	.lwho {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 12px;
	}
	.lwho .wl {
		font: var(--t-title);
	}
	.lwho .meta {
		margin-left: auto;
		flex: none;
	}
	/* 쓴 사람 링크(#714): 얼굴 + 닉네임이 한 덩어리, 누르는 영역 48 이상 */
	.wl {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-width: 48px;
		min-height: 48px;
		color: inherit;
		text-decoration: none;
	}
	.lans {
		flex: 1;
		margin-top: 14px;
		font: var(--t-read);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.endleaf {
		align-items: center;
		justify-content: center;
		gap: 10px;
		text-align: center;
	}
	.endleaf h4 {
		font: var(--t-title);
	}
	.endleaf p {
		font: var(--t-body);
		color: var(--sub);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		margin-top: 4px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.fnav {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 4px 14px 12px;
	}
	.rbtn {
		width: 52px;
		height: 52px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink);
		cursor: pointer;
	}
	.rbtn:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.rbtn:disabled {
		opacity: 0.4;
		box-shadow: none;
		cursor: default;
	}
</style>
