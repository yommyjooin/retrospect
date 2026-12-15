<!--
  공개 후 읽기 시트 "질문별로 읽기"(흐름 03 ①, #201, design/current/flow-03-reveal.md 3-1–3-8, flows 7 "읽기 시트"·"함께하지 않은 사람의 읽기 시트").
  - 85% 높이(Sheet tall), 손잡이로 전체 화면(3-6). [질문 | 함께한 사람] 칸 늘.
  - 읽는 사람(canRead):
    - [질문] 공개 전 질문 줄(position 순서)은 처음 모두 접힘. 줄 = 펼침 버튼(이름 = 질문 글, aria-expanded) + 오른쪽 칩(흐름 02와 같은 이름).
      펼치면 답 카드: 내 답 맨 위 → 가나다순, 얼굴 + 닉네임 + 두 줄 + 서울 날짜(created_at). 내 나만 보는 답은 회색 "나만 보는 답".
      내가 답하지 않은 질문에 빈 자리 없음. 맨 아래 따로 놓인 공개일 질문 카드(같은 줄 모양).
    - 답 목록을 받지 못하면 칸 세로 가운데 한 줄 + "다시 시도하기"(Q7-19). [함께한 사람]은 시즌 요약으로 따로.
    - [함께한 사람] 나 → 가나다순, 줄을 누르면 사람별 넘겨보기(onperson). 맨 아래 초대 링크(로그인한 사람).
  - 함께하지 않은 사람: [질문]은 맨 위 한 줄 + 질문 줄("{질문}, 쓰기"만, 펼침·답 카드 없음), 공개일 질문 카드는 문장만.
    [함께한 사람]은 한 줄 + 초대 링크. 답 목록을 받아도(계약 위반) 그리지 않는다(canRead가 false면 answers를 보지 않는다).
  - 닫힌 시즌(closed, #410 #401): 새 답을 남길 수 없으므로 어느 사람이든 "쓰기" 칩이 없다. 내 답이 있는 질문 줄에만 "내 답" 칩(내 답 읽기, 나만 보는 답은 "저장"만)을 두고, 답이 없는 줄은 글자만이다.
    함께하지 않은 사람은 맨 위 한 줄도 없다.
  - 로그인 링크(#262, flows 1-C): 로그인 전 함께하지 않은 사람의 [질문] 칸, 맨 위 한 줄 바로 아래. 누르면 여는 쪽이 로그인 시트를 연다(onlogin).
  - "공개일 연출 다시 보기"(3-9, #282)는 읽는 사람의 [질문] 칸 맨 아래 글자 버튼이다(onreplay). 없는 것: 개수, 순위, 진행 막대.
-->
<script lang="ts">
	import type { SeasonParticipant, SeasonQuestion } from '#lib/features/season/index.js';
	import { seoulDay } from '#lib/features/season/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import type { SheetSize } from '#lib/ui/sheet/settle.js';
	import { SvelteSet } from 'svelte/reactivity';
	import { commonMessages } from '#lib/ui/messages.js';
	import { messages } from './messages';
	import { peopleOrder, readingOrder, type ReadAnswer } from './read';

	type Tab = 'questions' | 'people';
	type Props = {
		questions: readonly SeasonQuestion[];
		/** 읽는 사람이다(함께한 사람·시즌 주인) */
		canRead: boolean;
		/** 내 답이 있는 질문 id → 나만 보는 답인가 */
		mine: ReadonlyMap<string, boolean>;
		/** 답 목록 불러오기(읽는 사람). failed면 Q7-19 */
		answersState: 'ready' | 'loading' | 'failed';
		/** 읽을 수 있는 답(읽는 사람에게만 여는 쪽이 준다) */
		answers: readonly ReadAnswer[];
		participants: readonly SeasonParticipant[];
		canInvite: boolean;
		size?: SheetSize;
		/** 보이는 칸. 여는 쪽이 [질문] 칸으로 돌려 놓을 수 있게 묶는다(내 빈 장 "질문 보고 쓰기") */
		tab?: Tab;
		onclose: () => void;
		onpick: (question: SeasonQuestion) => void;
		onretry: () => void;
		/** [함께한 사람] 줄: 사람별 넘겨보기 */
		onperson: (nickname: string) => void;
		/** 답 카드: 질문별 넘겨보기 */
		oncard: (answer: ReadAnswer) => void;
		oninvite: () => void;
		/** 공개일 연출 다시 보기(읽는 사람만, 맨 아래) */
		onreplay?: () => void;
		/** 로그인 링크 "이미 답을 남겼다면 로그인"(함께하지 않은 로그인 전 사람만, #262). 없으면 링크를 그리지 않는다 */
		onlogin?: () => void;
		/** 닫힌 시즌: 새로 쓸 수 없다(답 없는 질문 줄에 "쓰기" 없음, 함께하지 않은 사람은 맨 위 한 줄도 없음, flows 7 "닫힌 시즌") */
		closed?: boolean;
	};

	let {
		questions,
		canRead,
		mine,
		answersState,
		answers,
		participants,
		canInvite,
		size = $bindable('base'),
		tab = $bindable('questions'),
		onclose,
		onpick,
		onretry,
		onperson,
		oncard,
		oninvite,
		onreplay,
		onlogin,
		closed = false
	}: Props = $props();

	const uid = $props.id();

	const before = $derived(
		[...questions].filter((q) => q.phase === 'before_reveal').sort((a, b) => a.position - b.position)
	);
	const revealQ = $derived(
		[...questions].filter((q) => q.phase === 'after_reveal').sort((a, b) => a.position - b.position)
	);
	/** 질문 id → 그 질문의 답(읽는 순서). 함께하지 않은 사람에게는 비어 있다 */
	const byQuestion = $derived.by(() => {
		const m: Record<string, ReadAnswer[]> = {};
		if (!canRead) return m;
		for (const a of readingOrder(answers)) (m[a.questionId] ??= []).push(a);
		return m;
	});
	const people = $derived(canRead ? peopleOrder(participants) : []);

	function chipLabel(q: SeasonQuestion): string {
		const p = mine.get(q.id);
		if (p === undefined) return messages.rowWrite(q.text);
		return p ? messages.rowPrivate(q.text) : closed ? messages.rowMineClosed(q.text) : messages.rowMine(q.text);
	}

	/** 펼친 질문 줄(처음엔 모두 접힘) */
	const open = new SvelteSet<string>();
	function toggle(id: string) {
		if (open.has(id)) open.delete(id);
		else open.add(id);
	}

	const TABS: { id: Tab; label: string }[] = [
		{ id: 'questions', label: messages.tabQuestions },
		{ id: 'people', label: messages.tabPeople }
	];
	function onTabKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		tab = tab === 'questions' ? 'people' : 'questions';
		document.getElementById(`${uid}-tab-${tab}`)?.focus();
	}
</script>

{#snippet chip(q: SeasonQuestion)}
	{@const has = mine.has(q.id)}
	{#if has || !closed}
		<button type="button" class="qw" aria-label={chipLabel(q)} onclick={() => onpick(q)}>
			<span class="chip" class:mine={has} aria-hidden="true">{has ? messages.mine : messages.write}</span>
		</button>
	{/if}
{/snippet}

{#snippet row(q: SeasonQuestion)}
	{@const isOpen = open.has(q.id)}
	{@const list = byQuestion[q.id] ?? []}
	<div class="qhd">
		<button
			type="button"
			class="qfold"
			aria-expanded={isOpen}
			aria-controls="{uid}-qa-{q.id}"
			onclick={() => toggle(q.id)}
		>
			<span class="t">{q.text}</span>
			<svg class="chev" class:up={isOpen} viewBox="0 0 9 9" width="18" height="18" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 3h1v1H1zM2 4h1v1H2zM3 5h1v1H3zM4 6h1v1H4zM5 5h1v1H5zM6 4h1v1H6zM7 3h1v1H7z" fill="currentColor" />
			</svg>
		</button>
		{@render chip(q)}
	</div>
	<div class="qa" id="{uid}-qa-{q.id}" hidden={!isOpen}>
		{#if isOpen}
			{#each list as a (a.id)}
				{@const day = seoulDay(a.createdAt)}
				<button
					type="button"
					class="arow"
					aria-label={messages.cardLabel(a.authorNickname, a.isMine, a.isPrivate, day)}
					onclick={() => oncard(a)}
				>
					<span class="avatar"><PersonIcon icon={a.authorIcon} size="face" cell={3} /></span>
					<span class="at">
						{#if a.isPrivate}<span class="pv">{messages.privateMark}</span>{/if}
						<span class="n"
							>{a.authorNickname}{#if a.isMine}<span class="own" aria-hidden="true">{messages.me}</span>{/if}</span
						>
						<span class="x">{a.body}</span>
						<span class="d">{day}</span>
					</span>
				</button>
			{/each}
		{/if}
	</div>
{/snippet}

<Sheet title={messages.readTitle} sizable tall bind:size {onclose}>
	<div class="tabs" role="tablist">
		{#each TABS as t (t.id)}
			<button
				type="button"
				role="tab"
				id="{uid}-tab-{t.id}"
				aria-selected={tab === t.id}
				aria-controls="{uid}-panel"
				tabindex={tab === t.id ? 0 : -1}
				class:on={tab === t.id}
				onkeydown={onTabKey}
				onclick={() => (tab = t.id)}>{t.label}</button
			>
		{/each}
	</div>
	<div id="{uid}-panel" role="tabpanel" aria-labelledby="{uid}-tab-{tab}">
		{#if tab === 'questions'}
			{#if !canRead}
				{#if !closed}<p class="lead">{messages.outsiderLead}</p>{/if}
				{#if onlogin}
					<button type="button" class="tlink" aria-label={messages.loginLinkLabel} onclick={onlogin}>{messages.loginLink}</button>
				{/if}
				<ul class="rows">
					{#each before as q (q.id)}
						<li>
							{#if closed && !mine.has(q.id)}
								<p class="qpick plain"><span class="t">{q.text}</span></p>
							{:else}
								<button type="button" class="qpick" aria-label={chipLabel(q)} onclick={() => onpick(q)}>
									<span class="t">{q.text}</span>
									<span class="chip" class:mine={mine.has(q.id)} aria-hidden="true"
										>{mine.has(q.id) ? messages.mine : messages.write}</span
									>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
				{#each revealQ as q (q.id)}
					<section class="rqcard" aria-label={messages.revealQuestion}>
						<h3 class="rqh">{messages.revealQuestion}</h3>
						<p class="qtxt">{q.text}</p>
					</section>
				{/each}
			{:else if answersState === 'failed'}
				<div class="fail">
					<p role="alert">{messages.answersFailed}</p>
					<button type="button" class="btn line" onclick={onretry}>{commonMessages.retry}</button>
				</div>
			{:else}
				<div class="rows" class:settling={answersState === 'loading'} aria-busy={answersState === 'loading'}>
					{#each before as q (q.id)}
						{@render row(q)}
					{/each}
				</div>
				{#each revealQ as q (q.id)}
					<section class="rqcard" aria-label={messages.revealQuestion}>
						<h3 class="rqh">{messages.revealQuestion}</h3>
						{@render row(q)}
					</section>
				{/each}
				<div class="end"></div>
			{/if}
			{#if canRead && onreplay}
				<button type="button" class="btn ghost replay" onclick={onreplay}>{messages.replay}</button>
			{/if}
		{:else if people.length > 0}
			<ul class="people">
				{#each people as p (p.nickname)}
					<li class:me={p.isMe}>
						<button
							type="button"
							class="person"
							aria-label={messages.personLabel(p.nickname, p.isMe)}
							onclick={() => onperson(p.nickname)}
						>
							<span class="avatar"><PersonIcon icon={p.icon} size="face" cell={3} /></span>
							<span class="name">{p.nickname}</span>
							{#if p.isMe}<span class="me-tag" aria-hidden="true">{messages.me}</span>{/if}
						</button>
					</li>
				{/each}
			</ul>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
		{:else}
			<p class="lead">{messages.peopleBeforeLeave}</p>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
		{/if}
	</div>
</Sheet>

<style>
	.tabs {
		display: flex;
		gap: 4px;
		padding: 4px;
		margin-bottom: 12px;
		border-radius: var(--r);
		background: var(--paper2);
	}
	.tabs button {
		flex: 1;
		min-height: 48px;
		border: 2px solid transparent;
		border-radius: calc(var(--r) - 4px);
		background: transparent;
		color: var(--meta);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.tabs button.on {
		border-color: var(--line);
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow-press);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
		margin-bottom: 8px;
	}
	/* 글자 링크(밑줄, 버튼 모양 아님). 누르는 칸은 48px */
	.tlink {
		display: inline-flex;
		align-items: center;
		min-height: 48px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx-sub);
		font: var(--t-body);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	.rows {
		list-style: none;
	}
	.rows.settling {
		visibility: hidden;
	}
	.qhd {
		display: flex;
		align-items: center;
		gap: 8px;
		border-bottom: 1px solid var(--hair);
	}
	.qfold {
		flex: 1;
		min-width: 0;
		min-height: var(--row-h);
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 0;
		border: 0;
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	.t {
		flex: 1;
		font: var(--t-row);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.qfold[aria-expanded='true'] .t {
		display: block;
	}
	.chev {
		flex: none;
		color: var(--meta);
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.qw {
		flex: none;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.chip {
		flex: none;
		padding: 4px 12px;
		border: 2px solid var(--line);
		border-radius: 999px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-label);
		box-shadow: var(--shadow-press);
	}
	.chip.mine {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.qpick {
		width: 100%;
		min-height: var(--row-h);
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 0;
		border: 0;
		border-bottom: 1px solid var(--hair);
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	.qpick.plain {
		cursor: default;
	}
	.qa {
		padding: 4px 0 8px;
	}
	/* 답 카드(3-2): 얼굴 48 + 닉네임 + 두 줄 + 날짜 */
	.arow {
		width: 100%;
		min-height: 64px;
		display: flex;
		align-items: flex-start;
		gap: 12px;
		padding: 10px 0;
		border: 0;
		border-bottom: 1px solid var(--hair);
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	.at {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.pv {
		font: var(--t-meta-strong);
		color: var(--meta);
	}
	.n {
		font: var(--t-row);
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.own,
	.me-tag {
		padding: 0 6px;
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-meta-strong);
	}
	.x {
		font: var(--t-body);
		color: var(--tx);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.d {
		font: var(--t-meta);
		color: var(--meta);
	}
	/* 공개일 질문 카드(3-4): 종이2, 먹 테두리, 그림자 3 */
	.rqcard {
		margin: 20px 0 0;
		padding: 12px 14px 4px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper2);
		box-shadow: 0 3px 0 var(--ink);
	}
	.rqh {
		font: var(--t-label);
		color: var(--meta);
	}
	.qtxt {
		padding: 8px 0 12px;
		font: var(--t-row);
		color: var(--tx);
	}
	.rqcard .qhd {
		border-bottom: 0;
	}
	.end {
		height: 24px;
	}
	.people {
		list-style: none;
	}
	.people li {
		border-bottom: 1px solid var(--hair);
	}
	.people li.me {
		border-bottom: 2px solid #b9b3a4;
	}
	.person {
		width: 100%;
		min-height: var(--row-h);
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	/* 목록 얼굴: 그림 14×14칸 × 3px = 42px, 동그라미 48px */
	.avatar {
		width: 48px;
		height: 48px;
		flex: none;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.name {
		font: var(--t-row);
		color: var(--tx);
	}
	.invite {
		margin: 20px 0 24px;
	}
	.lead + .invite {
		margin-top: 4px;
	}
	.fail {
		min-height: 240px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 16px;
		padding-bottom: 24px;
		text-align: center;
	}
	.fail p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
</style>
