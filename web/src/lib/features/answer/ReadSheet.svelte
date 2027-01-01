<!--
  공개 후 읽기 시트 "질문별로 읽기"(흐름 03 ①, #201, design/current/flow-03-reveal.md 3-1–3-8, flows 7 "읽기 시트"·"함께하지 않은 사람의 읽기 시트").
  - 85% 높이(Sheet tall), 손잡이로 전체 화면(3-6). [질문 | 함께한 사람] 칸 늘.
  - 읽는 사람(canRead):
    - [질문] 공개 전 질문 줄(position 순서)은 처음 모두 접힘. 줄 = 펼침 버튼(이름 = 질문 글, aria-expanded) + 오른쪽 칩(흐름 02와 같은 이름).
      펼치면 답 카드(이때 "내 답" 칩은 뺀다, #714): 내 답 맨 위 → 가나다순, 얼굴 + 닉네임 + 두 줄 + 서울 날짜(created_at). 내 나만 보는 답은 회색 "나만 보는 답".
      내가 답하지 않은 질문에 빈 자리 없음. 맨 아래 따로 놓인 공개일 질문 카드(같은 줄 모양).
    - 답 목록을 받지 못하면 칸 세로 가운데 한 줄 + "다시 시도하기"(Q7-19). [함께한 사람]은 시즌 요약으로 따로.
    - [함께한 사람] 나 → 가나다순, 줄을 누르면 그 줄 아래에 그 사람의 답 목록이 펼쳐진다(#460, 여럿 펼침, 처음엔 모두 접힘).
      답 줄(질문 + 답 미리보기 + 날짜)을 누르면 사람별 넘겨보기를 그 답부터(onperson). 맨 아래 초대 링크(로그인한 사람).
  - 함께하지 않은 사람: [질문]은 맨 위 한 줄 + 질문 줄("{질문}, 쓰기"만, 펼침·답 카드 없음), 공개일 질문 카드는 문장만.
    [함께한 사람]은 한 줄 + 초대 링크. 답 목록을 받아도(계약 위반) 그리지 않는다(canRead가 false면 answers를 보지 않는다).
  - 닫힌 시즌(closed, #410 #401): 새 답을 남길 수 없으므로 어느 사람이든 "쓰기" 칩이 없다. 내 답이 있는 질문 줄에만 "내 답" 칩(내 답 읽기만, #426)을 두고, 답이 없는 줄은 글자만이다.
    함께하지 않은 사람은 맨 위 한 줄도 없다.
  - 로그인 버튼(#262 #459, flows 1-C): 로그인 전 함께하지 않은 사람의 시트 바닥 영역(스크롤 밖, 두 칸·닫힌 시즌 모두 같은 자리) 주 버튼.
    누르면 여는 쪽이 로그인 시트를 연다(onlogin). onlogin이 없으면(로그인한 사람) 그리지 않는다.
  - "공개일 연출 다시 보기"(3-9, #282)는 읽는 사람의 [질문] 칸 맨 아래 글자 버튼이다(onreplay). 없는 것: 개수, 순위, 진행 막대.
-->
<script lang="ts">
	import { bodyLocked } from './lock';
	import type { SeasonParticipant, SeasonQuestion } from '#lib/features/season/index.js';
		import { PersonIcon } from '#lib/scene/index.js';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import { dayLabel } from '#lib/ui/day.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import type { SheetSize } from '#lib/ui/sheet/settle.js';
	import { SvelteSet } from 'svelte/reactivity';
	import { ZoneFold } from './zone-fold.svelte';
	import ZoneHeading from './ZoneHeading.svelte';
	import { groupByZone, ZONE_GLYPH, ZONE_NAME } from './zones';
	import { onMount, tick } from 'svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import SoloNote from './SoloNote.svelte';
	import { messages } from './messages';
	import { personDeck } from './flip';
	import { faceStack } from './face-stack';
	import { peopleOrder, readingOrder, type ReadAnswer } from './read';

	type Tab = 'questions' | 'people';
	type Props = {
		questions: readonly SeasonQuestion[];
		/** 읽는 사람이다(함께한 사람·시즌 주인) */
		canRead: boolean;
		/** 내 답이 있는 질문 id → 나만 보는 답인가 */
		mine: ReadonlyMap<string, boolean>;
		/** 내 답 본문(질문 id → 서버가 준 본문). 접힌 질문 줄 아래 미리보기(#479). 남의 답은 없다 */
		bodies?: ReadonlyMap<string, string>;
		/** 답 목록 불러오기(읽는 사람). failed면 Q7-19 */
		answersState: 'ready' | 'loading' | 'failed';
		/** 읽을 수 있는 답(읽는 사람에게만 여는 쪽이 준다) */
		answers: readonly ReadAnswer[];
		participants: readonly SeasonParticipant[];
		canInvite: boolean;
		/** 혼자 시즌 주인(#481 Q7-481c B): [함께한 사람] 맨 아래 "혼자 쓰는 시즌이에요."(공개 뒤라 링크 줄 없음). 시즌 초대 코드 */
		soloCode?: string | null;
		size?: SheetSize;
		/** 보이는 칸. 여는 쪽이 [질문] 칸으로 돌려 놓을 수 있게 묶는다(내 빈 장 "질문 보고 쓰기") */
		tab?: Tab;
		onclose: () => void;
		onpick: (question: SeasonQuestion) => void;
		onretry: () => void;
		/** [함께한 사람] 펼친 답 줄: 사람별 넘겨보기를 그 답부터(answerId) */
		onperson: (nickname: string, answerId: string) => void;
		/** 남의 답 카드: 질문별 넘겨보기 */
		oncard: (answer: ReadAnswer) => void;
		/** 펼친 줄 맨 위 내 답 카드: 그 답의 내 답 읽기를 연다(#870) */
		onmine: (answer: ReadAnswer) => void;
		/** 펼친 줄 맨 아래 "이 질문에 답 쓰기"(내 답 없음 × 열린 시즌, #714): 새 답 글쓰기 */
		onwrite: (question: SeasonQuestion) => void;
		oninvite: () => void;
		/** 공개일 연출 다시 보기(읽는 사람만, 맨 아래) */
		onreplay?: () => void;
		/** 로그인 버튼 "이미 답을 남겼다면 로그인"(함께하지 않은 로그인 전 사람만, #262 #459). 없으면 버튼을 그리지 않는다 */
		onlogin?: () => void;
		/** 닫힌 시즌: 새로 쓸 수 없다(답 없는 질문 줄에 "쓰기" 없음, 함께하지 않은 사람은 맨 위 한 줄도 없음, flows 7 "닫힌 시즌") */
		closed?: boolean;
		/** 지난 시즌(#293): 쓰기 입구가 없는 모양은 닫힌 시즌과 같다 */
		past?: boolean;
		/** 글쓰기에서 돌아왔다(남긴 뒤 #737 F4, 내 답 읽기를 닫음 #870): 그 질문 줄을 펼친 채 내 답 카드에 초점을 둔다. 열 때만 읽는다 */
		restore?: string | null;
		/** restore 줄에서 초점을 받을 내 답 카드의 답 id. null이면 첫 내 답 카드. 그 카드가 없으면(지운 답) 줄 머리 */
		restoreAnswer?: string | null;
		/** 연출 다시 보기에서 돌아왔다: 초점은 그 단추. 열 때만 읽는다 */
		restoreReplay?: boolean;
		/** 돌아온 자리(restore·restoreReplay)를 되돌렸다. 여는 쪽은 비워 다시 되돌리지 않는다 */
		onrestored?: () => void;
		/** 펼친 질문 줄(마당 화면이 들고 있어 글쓰기·연출에 다녀와도 그대로). 없으면 이 시트만 */
		openRows?: SvelteSet<string>;
		/** 구역 접힘(마당 화면이 들고 있어 시트를 닫았다 열어도 그대로, #737 Q7-737g). 없으면 이 시트만 */
		fold?: ZoneFold;
	};

	let {
		questions,
		canRead,
		mine,
		bodies = new Map(),
		answersState,
		answers,
		participants,
		canInvite,
		soloCode = null,
		size = $bindable('base'),
		tab = $bindable('questions'),
		onclose,
		onpick,
		onretry,
		onperson,
		oncard,
		onmine,
		onwrite,
		oninvite,
		onreplay,
		onlogin,
		closed: closedProp = false,
		past = false,
		restore = null,
		restoreAnswer = null,
		restoreReplay = false,
		onrestored,
		openRows = new SvelteSet<string>(),
		fold = new ZoneFold()
	}: Props = $props();
	/** 쓰기 입구가 없다: 닫힌 시즌 또는 지난 시즌(`lock.ts`) */
	const closed = $derived(bodyLocked({ closed: closedProp, past }));

	const uid = $props.id();

	const before = $derived(
		[...questions].filter((q) => q.phase === 'before_reveal').sort((a, b) => a.position - b.position)
	);
	const groups = $derived(groupByZone(before));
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
		return p ? messages.rowPrivate(q.text) : messages.rowMine(q.text);
	}

	/** 접힌 줄의 미리보기 본문(펼치면 없다). 내 답 본문만 */
	const previewOf = (id: string): string | null => {
		const b = bodies.get(id);
		return b === undefined || b.trim() === '' ? null : b.slice(0, 200);
	};

	let replayButton = $state<HTMLButtonElement>();
	// 돌아온 자리(처음 펼친 줄과 초점)는 열 때 한 번만 되돌린다. 시트(`Sheet`)가 닫기 단추에 둔 초점 뒤에 옮긴다
	onMount(() => {
		const q = restore;
		const answer = restoreAnswer;
		const toReplay = restoreReplay;
		if (q === null && !toReplay) return;
		if (q !== null) {
			openRows.add(q);
			fold.expand(before.find((x) => x.id === q)?.zone ?? 'reveal');
		}
		void tick().then(() => {
			if (q === null) replayButton?.focus();
			else {
				const only = answer === null ? '' : `[data-answer="${CSS.escape(answer)}"]`;
				const card = document.getElementById(`${uid}-qa-${q}`)?.querySelector<HTMLElement>(`.mycard${only}`);
				(card ?? document.querySelector<HTMLElement>(`[aria-controls="${uid}-qa-${q}"]`))?.focus();
			}
			onrestored?.();
		});
	});
	function toggle(id: string) {
		if (openRows.has(id)) openRows.delete(id);
		else openRows.add(id);
	}

	/** 펼친 사람(닉네임, 처음엔 모두 접힘) */
	const openPeople = new SvelteSet<string>();
	function togglePerson(nickname: string) {
		if (openPeople.has(nickname)) openPeople.delete(nickname);
		else openPeople.add(nickname);
	}
	const questionText = $derived(new Map(questions.map((q) => [q.id, q.text])));
	/** 한 사람의 답(질문 순서). 읽을 수 있는 답만 */
	const personAnswers = (nickname: string) => personDeck(answers, questions, nickname);
	/** 접힌 사람 줄 미리보기: 그 사람의 첫 답(질문 순서) 본문의 첫 줄바꿈 앞까지. 읽을 답이 없으면 null(#714) */
	const firstLine = (nickname: string): string | null => {
		const first = personAnswers(nickname)[0];
		if (!first) return null;
		const line = first.body.trim().split(/\r?\n/, 1)[0] ?? '';
		return line === '' ? null : line;
	};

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

{#snippet faceStackOf(list: readonly ReadAnswer[])}
	{@const stack = faceStack(list)}
	{#if stack !== null}
		<span class="fstack" data-face-stack aria-hidden="true">
			{#each stack.faces as f (f.key)}
				<span class="fw" class:mine={f.mine}>
					<span class="fa" data-face={f.mine ? 'me' : 'other'}><PersonIcon icon={f.icon} size="face" cell={2} /></span>
				</span>
			{/each}
			{#if stack.more > 0}<span class="plus">+{stack.more}</span>{/if}
		</span>
	{/if}
{/snippet}

{#snippet revealGroup()}
	{#if revealQ.length > 0}
		<ZoneHeading
			id="{uid}-zone-reveal"
			controls="{uid}-rows-reveal"
			label={messages.revealQuestion}
			expanded={!fold.isFolded('reveal')}
			ontoggle={() => fold.toggle('reveal')}
		/>
		<div id="{uid}-rows-reveal" role="region" aria-labelledby="{uid}-zone-reveal" hidden={fold.isFolded('reveal')}>
			{#each revealQ as q (q.id)}
				<section class="rqcard">
					{#if canRead}
						{@render row(q)}
					{:else}
						<p class="qtxt">{q.text}</p>
					{/if}
				</section>
			{/each}
		</div>
	{/if}
{/snippet}

{#snippet row(q: SeasonQuestion)}
	{@const isOpen = openRows.has(q.id)}
	{@const list = byQuestion[q.id] ?? []}
	{@const hasMine = mine.has(q.id)}
	{@const myList = list.filter((a) => a.isMine)}
	{@const otherList = list.filter((a) => !a.isMine)}
	<div class="qhd">
		<button
			type="button"
			class="qfold"
			aria-label={hasMine ? messages.foldRowMine(q.text) : q.text}
			aria-expanded={isOpen}
			aria-controls="{uid}-qa-{q.id}"
			onclick={() => toggle(q.id)}
		>
			<span class="tx">
				<span class="t">{q.text}</span>
				{#if !isOpen}{@render faceStackOf(list)}{/if}
			</span>
			<svg class="chev" class:up={isOpen} viewBox="0 0 9 9" width="18" height="18" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 3h1v1H1zM2 4h1v1H2zM3 5h1v1H3zM4 6h1v1H4zM5 5h1v1H5zM6 4h1v1H6zM7 3h1v1H7z" fill="currentColor" />
			</svg>
		</button>
	</div>
	<div class="qa" id="{uid}-qa-{q.id}" hidden={!isOpen}>
		{#if isOpen}
			{#each myList as a (a.id)}
				{@const day = dayLabel(a.createdAt)}
				<button
					type="button"
					class="arow mycard"
					aria-label={a.isPrivate ? messages.myCardPrivate : messages.myCardRead}
					data-answer={a.id}
					aria-describedby="{uid}-mc-{a.id}"
					onclick={() => onmine(a)}
				>
					<span class="avatar"><PersonIcon icon={a.authorIcon} size="face" cell={3} /></span>
					<span class="at" id="{uid}-mc-{a.id}">
						{#if a.isPrivate}<span class="pv">{messages.privateMark}</span>{/if}
						<span class="n"
							><span class="nk">{a.authorNickname}</span><span class="me" aria-hidden="true">{messages.me}</span></span
						>
						<span class="x">{a.body}</span>
						<span class="d">{day}</span>
					</span>
				</button>
			{/each}
			{#each otherList as a (a.id)}
				{@const day = dayLabel(a.createdAt)}
				<button
					type="button"
					class="arow"
					aria-label={messages.cardLabel(a.authorNickname, a.isMine, a.isPrivate, day)}
					onclick={() => oncard(a)}
				>
					<span class="avatar"><PersonIcon icon={a.authorIcon} size="face" cell={3} /></span>
					<span class="at">
						<span class="n"><span class="nk">{a.authorNickname}</span></span>
						<span class="x">{a.body}</span>
						<span class="d">{day}</span>
					</span>
				</button>
			{/each}
			{#if !closed && !hasMine}
				<button type="button" class="wline" onclick={() => onwrite(q)}>
					<PixelIcon glyph="pencil-text" />
					<span>{messages.writeLine}</span>
				</button>
			{/if}
		{/if}
	</div>
{/snippet}

{#snippet loginFoot()}
	<button type="button" class="btn primary login" aria-label={messages.loginLinkLabel} onclick={onlogin}
		>{messages.loginLink}</button
	>
{/snippet}

{#snippet personPanel(p: SeasonParticipant)}
	{@const list = personAnswers(p.nickname)}
	{#if answersState === 'failed'}
		<div class="pfail">
			<p role="alert">{messages.answersFailed}</p>
			<button type="button" class="btn line" onclick={onretry}>{commonMessages.retry}</button>
		</div>
	{:else if answersState === 'loading'}
		<div class="pload" aria-busy="true" role="status" aria-label={messages.loadingPanel}>
			<i style:width="100%"></i><i style:width="82%"></i><i style:width="56%"></i>
		</div>
	{:else if list.length === 0}
		<div class="pempty">
			<p class="pe-t">{messages.noSharedAnswer}</p>
			{#if p.isMe && !closed}
				<p class="pe-s">{messages.emptyMineLine}</p>
				<button type="button" class="tool" onclick={() => (tab = 'questions')}>
					<span class="pill">
						<PixelIcon glyph="pencil-text" />
						<span>{messages.writeFromEmpty}</span>
					</span>
				</button>
			{/if}
		</div>
	{:else}
		<ul class="pans">
			{#each list as a (a.id)}
				{@const day = dayLabel(a.createdAt)}
				{@const qt = questionText.get(a.questionId) ?? ''}
				<li>
					<button
						type="button"
						class="parow"
						class:priv={a.isPrivate}
						aria-label={messages.personAnswerLabel(qt, a.isPrivate, day)}
						onclick={() => onperson(p.nickname, a.id)}
					>
						<span class="pt">
							{#if a.isPrivate}<span class="pv">{messages.privateMark}</span>{/if}
							<span class="pq">{qt}</span>
							<span class="x">{a.body}</span>
							<span class="d">{day}</span>
						</span>
						<svg class="go" viewBox="0 0 9 9" width="16" height="16" aria-hidden="true" shape-rendering="crispEdges">
							<path d="M3 1h1v1H3zM4 2h1v1H4zM5 3h1v1H5zM6 4h1v1H6zM5 5h1v1H5zM4 6h1v1H4zM3 7h1v1H3z" fill="currentColor" />
						</svg>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<Sheet title={messages.readTitle} sizable tall bind:size {onclose} content={`${past}:${closed}`} foot={onlogin ? loginFoot : undefined}>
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
				{#each groups as g, n (g.zone)}
					<ZoneHeading
						id="{uid}-zone-{g.zone}"
						controls="{uid}-rows-{g.zone}"
						label={ZONE_NAME[g.zone]}
						glyph={ZONE_GLYPH[g.zone]}
						expanded={!fold.isFolded(g.zone)}
						ontoggle={() => fold.toggle(g.zone)}
						tight={n === 0 && !closed}
					/>
					<ul class="rows" id="{uid}-rows-{g.zone}" hidden={fold.isFolded(g.zone)} aria-labelledby="{uid}-zone-{g.zone}">
						{#each g.rows as q (q.id)}
						<li>
								{#if closed && !mine.has(q.id)}
									<p class="qpick plain"><span class="t">{q.text}</span></p>
								{:else}
									{@const pv = previewOf(q.id)}
									{@const priv = mine.get(q.id) === true}
									<button
										type="button"
										class="qpick"
										class:has-pv={pv !== null}
										class:priv={priv && pv !== null}
										aria-label={chipLabel(q)}
										aria-describedby={pv !== null ? `${uid}-pv-${q.id}` : undefined}
										onclick={() => onpick(q)}
									>
										<span class="tx">
											<span class="t">{q.text}</span>
											{#if pv !== null}
												<span class="pv" id="{uid}-pv-{q.id}"
													>{#if priv}<span class="pvl">{messages.privateMark} ·</span> {/if}{pv}</span
												>
											{/if}
										</span>
										<span class="chip" class:mine={mine.has(q.id)} aria-hidden="true"
											>{mine.has(q.id) ? messages.mine : messages.write}</span
										>
									</button>
								{/if}
							</li>
						{/each}
					</ul>
				{/each}
				{@render revealGroup()}
			{:else if answersState === 'failed'}
				<div class="fail">
					<p role="alert">{messages.answersFailed}</p>
					<button type="button" class="btn line" onclick={onretry}>{commonMessages.retry}</button>
				</div>
			{:else}
				<div class="rows" class:settling={answersState === 'loading'} aria-busy={answersState === 'loading'}>
					{#each groups as g, n (g.zone)}
						<ZoneHeading
							id="{uid}-zone-{g.zone}"
							controls="{uid}-rows-{g.zone}"
							label={ZONE_NAME[g.zone]}
							glyph={ZONE_GLYPH[g.zone]}
							expanded={!fold.isFolded(g.zone)}
							ontoggle={() => fold.toggle(g.zone)}
							tight={n === 0}
						/>
						<div class="zrows" id="{uid}-rows-{g.zone}" role="group" aria-labelledby="{uid}-zone-{g.zone}" hidden={fold.isFolded(g.zone)}>
							{#each g.rows as q (q.id)}
								{@render row(q)}
							{/each}
						</div>
					{/each}
					{@render revealGroup()}
				</div>
				<div class="end"></div>
			{/if}
			{#if canRead && onreplay}
				<button bind:this={replayButton} type="button" class="btn ghost replay" onclick={onreplay}>{messages.replay}</button>
			{/if}
		{:else if people.length > 0}
			<ul class="people">
				{#each people as p, n (p.nickname)}
					{@const isOpen = openPeople.has(p.nickname)}
					{@const line = isOpen ? null : firstLine(p.nickname)}
					<li class:mine={p.isMe}>
						<div class="prow">
							<button
								type="button"
								class="person"
								class:two={line !== null}
								aria-label={messages.personLabel(p.nickname, p.isMe)}
								aria-expanded={isOpen}
								aria-controls="{uid}-pa-{n}"
								onclick={() => togglePerson(p.nickname)}
							>
								<span class="avatar"><PersonIcon icon={p.icon} size="face" cell={3} /></span>
								<span class="who">
									<span class="n"
										><span class="nk">{p.nickname}</span>{#if p.isMe}<span class="me" aria-hidden="true">{messages.me}</span>{/if}</span
									>
									{#if line !== null}<span class="ppv" aria-hidden="true">{line}</span>{/if}
								</span>
								<svg class="chev" class:up={isOpen} viewBox="0 0 9 9" width="18" height="18" aria-hidden="true" shape-rendering="crispEdges">
									<path d="M1 3h1v1H1zM2 4h1v1H2zM3 5h1v1H3zM4 6h1v1H4zM5 5h1v1H5zM6 4h1v1H6zM7 3h1v1H7z" fill="currentColor" />
								</svg>
							</button>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitPathOf가 resolve로 만든 주소(닉네임 %2F 인코딩, #512) -->
							<a class="azit" href={azitPathOf(p.nickname, p.isMe)} aria-label={p.isMe ? messages.azitLinkMine : messages.azitLinkLabel(p.nickname)}>{messages.azitLink}</a>
						</div>
						<div class="pa" id="{uid}-pa-{n}" hidden={!isOpen}>
							{#if isOpen}{@render personPanel(p)}{/if}
						</div>
					</li>
				{/each}
			</ul>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
			{#if soloCode}<SoloNote beforeReveal={false} code={soloCode} />{/if}
		{:else}
			<p class="lead">{messages.peopleBeforeLeave}</p>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
			{#if soloCode}<SoloNote beforeReveal={false} code={soloCode} />{/if}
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
	.tabs button:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.tabs button.on {
		border-color: var(--line);
		background: var(--paper);
		color: var(--ink);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
		margin-bottom: 8px;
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
		padding: 14px 0;
		border: 0;
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	.tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.tx > .t {
		flex: none;
	}
	/* 함께하지 않은 사람 줄의 내 답 미리보기(#479, 시안 3절): 질문 아래 두 줄까지 */
	.pv {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font: var(--t-preview);
		color: var(--tx-sub);
		white-space: normal;
	}
	.pvl {
		font: var(--t-meta-strong);
		color: var(--meta);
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
	/* 접힌 줄 얼굴 묶음(#714 시안 r5): 얼굴 28px, 겹침 -6px, 내 얼굴은 금 칸 고리, 회색 "+n" */
	.fstack {
		display: flex;
		align-items: center;
		min-height: 28px;
	}
	.fw {
		position: relative;
		flex: none;
		width: 28px;
		height: 28px;
		margin-right: -6px;
	}
	.fw.mine {
		z-index: 2;
		margin-right: 0;
	}
	/* 얼굴 그림(28)이 안쪽 칸(24)보다 크다: 칸 가운데에 두려고 양쪽 2px씩 잘리게 절대 위치로 놓는다(#730 3b-1) */
	.fa {
		display: block;
		position: relative;
		width: 28px;
		height: 28px;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.fa > :global(svg) {
		position: absolute;
		left: -2px;
		top: -2px;
	}
	.fw.mine .fa {
		box-shadow: 0 0 0 3px var(--gold);
	}
	.plus {
		flex: none;
		margin-left: 12px;
		padding: 0 6px;
		min-width: 28px;
		height: 28px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 2px solid var(--ink);
		border-radius: 14px;
		background: #e6e2d6;
		font: var(--t-meta-strong);
		color: var(--ink);
		box-sizing: border-box;
	}
	/* 맨 아래 쓰기 줄(#714): 연필 24 + 글, 높이 48 */
	/* 도구 알약(MyAzit `.tool`·`.pill`과 같은 모양, system.md 5-1): 누르는 영역 48, 보이는 면 36 */
	.tool {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		min-width: 48px;
		min-height: 48px;
		padding: 6px 3px;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.pill {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		box-sizing: border-box;
		min-height: 36px;
		padding: 0 14px 0 12px;
		border: 2px solid var(--ink);
		border-radius: var(--r-pill);
		background: var(--paper);
		font: var(--t-label);
		white-space: nowrap;
	}
	.tool:active .pill {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.tool:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 0;
		border-radius: var(--r-pill);
	}
	.wline {
		width: 100%;
		min-height: 48px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--tx-link);
		font: var(--t-button-s);
		text-align: left;
		cursor: pointer;
	}
	.wline:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.chip {
		flex: none;
		padding: 4px 12px;
		border: 2px solid var(--line);
		border-radius: 999px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-label);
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
	.qpick.has-pv {
		align-items: flex-start;
		padding: 10px 0;
	}
	.qpick.priv {
		background: repeating-linear-gradient(135deg, rgb(0 0 0 / 0.035) 0 2px, transparent 2px 8px);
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
	/* 닉네임 + 내 표시 "(나)"(#459): 닉네임만 줄임표, (나)는 줄지 않고 가볍게(400, --meta) */
	.n {
		font: var(--t-row);
		display: flex;
		align-items: baseline;
		min-width: 0;
	}
	.nk {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.me {
		flex: none;
		white-space: nowrap;
		font-weight: 400;
		color: var(--meta);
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
	/* 공개일 질문 카드(3-4): 종이2, 먹 테두리, 그림자 없음 */
	.rqcard {
		margin: 0;
		padding: 12px 14px 4px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper2);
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
	.prow {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.azit {
		flex: none;
		min-width: 48px;
		min-height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0 6px;
		font: var(--t-meta-strong);
		color: var(--tx-link);
		text-decoration: underline;
	}
	.person {
		flex: 1;
		min-width: 0;
		width: 100%;
		min-height: var(--row-h);
		display: flex;
		align-items: center;
		gap: 8px;
		/* 줄 56 = 얼굴 44 + 위아래 6(Sheet의 .body 단추 min-height 48을 specificity로 이기지 않고 padding으로, #737 F9) */
		padding: 6px 0;
		border: 0;
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	/* 목록 얼굴: 그림 14×14칸 × 3px = 42px, 동그라미 44px(#737 F9) */
	.avatar {
		width: 44px;
		height: 44px;
		flex: none;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.person .n {
		color: var(--tx);
	}
	/* 접힌 줄 미리보기 줄이 있으면 두 줄 72(system.md 10절, 07 사람 줄 값, #737 F9).
	   min-height는 Sheet의 .body 단추 규칙에 져서(62로 나옴) 글 두 줄(50) + 위아래 11로 맞춘다 */
	.person.two {
		padding: 11px 0;
	}
	/* 접힌 사람 줄 미리보기(#714): 첫 답 첫 줄, 한 줄 말줄임. 눈에만 보인다(aria-hidden) */
	.ppv {
		font: var(--t-body);
		color: var(--tx);
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.person .chev {
		margin-right: 4px;
	}
	/* 펼친 답 목록(#460): 사람 줄 바로 아래, 왼쪽 세로선 */
	.pa {
		margin-left: 27px;
		padding-left: 12px;
		border-left: 3px solid #b9b3a4;
	}
	.pans {
		list-style: none;
	}
	.pans li + li {
		border-top: 1px dashed #cfc8b6;
	}
	.parow {
		width: 100%;
		min-height: 72px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 0;
		border: 0;
		background: none;
		color: var(--tx);
		text-align: left;
		cursor: pointer;
	}
	.parow.priv {
		background: repeating-linear-gradient(135deg, rgb(0 0 0 / 0.035) 0 2px, transparent 2px 8px);
	}
	.pt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.pq {
		font: var(--t-label);
		color: var(--meta);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.go {
		flex: none;
		color: var(--meta);
	}
	.pempty {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		padding: 12px 0 16px;
	}
	.pe-t {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.pe-s {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.pfail {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 12px 0 16px;
	}
	.pfail p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.pload {
		min-height: 132px;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px 0;
	}
	.pload i {
		display: block;
		height: 14px;
		border-radius: 7px;
		background: var(--hair);
		animation: breathe 1.6s ease-in-out infinite;
	}
	@keyframes breathe {
		50% {
			opacity: 0.45;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.pload i {
			animation: none;
		}
	}
	/* 로그인 버튼(#459): 시트 바닥 영역 가운데, 알맞은 너비. 이 시트의 강조색 면은 이 버튼 하나 */
	.btn.login {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: auto;
		min-width: 248px;
		max-width: 100%;
		min-height: 56px;
		padding: 8px 28px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		cursor: pointer;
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
