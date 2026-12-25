<!--
  공개 전 질문 시트 "질문에 답하기"(flows 2절 "질문 시트", proto-yard.md "공개 전 질문 시트", "[질문 | 함께한 사람] 전환").
  - [질문] 먼저. 첫 줄 "하나만 남겨도 괜찮아요." 질문 줄은 시즌 주인이 정한 순서(position) 그대로, 두 줄까지.
  - 공개일 질문(answer_phase after_reveal)은 공개 전에 없다(flows 2, #89 PM 결정: 처음 온 사람에게도 숨김).
  - 구역 머리글(#737 F3, flows 2 "질문 시트의 구역 머리글"): 찬 구역마다 픽셀 아이콘 + 글자(지난날 모래시계 / 오늘 해 / 다가올 날 별) + 그 구역 질문 줄 목록. 빈 구역은 머리글도 없다. 머리글은 누르는 것이 아니고 [함께한 사람]에는 없다.
  - 없는 것: 개수, n/m, 진행 막대, 남의 답 본문·개수.
  - 시트 제목은 칸을 바꿔도 "질문에 답하기" 그대로다(proto는 칸 따라 바뀜, #89 보고).
  - 흐름 02(#168): 나만 보는 답은 칩 "내 답" 그대로, 줄 이름만 "…, 나만 보는 내 답 보기"(4-5, #479).
    [질문] 칸은 내 답 목록(나만 보기 상태)이 있어야 그린다. 못 받으면 칸 안 한 줄 + "다시 시도하기"(2-6), 틀린 칩을 그리지 않는다.
    [함께한 사람]은 시즌 요약으로 따로 그린다: 남기기 전 한 줄 + "초대장 보내기"(2-3), 남긴 뒤 나 → 가나다순 + 맨 아래 초대 링크(2-4).
    사람 줄을 누르면 onperson(2-5: 시트가 닫히고 마당에 그 사람 말풍선). 초대 링크는 로그인한 사람에게만(flows 0-15).
-->
<script lang="ts">
	import type { SeasonParticipant, SeasonQuestion } from '#lib/features/season/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import type { SheetSize } from '#lib/ui/sheet/settle.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import { tick, untrack } from 'svelte';
	import { messages } from './messages';
	import SoloNote from './SoloNote.svelte';
	import { ZoneFold } from './zone-fold.svelte';
	import ZoneHeading from './ZoneHeading.svelte';
	import { groupByZone, ZONE_GLYPH, ZONE_NAME } from './zones';

	type Props = {
		questions: readonly SeasonQuestion[];
		/** 내 답이 있는 질문 id → 나만 보는 답인가 */
		mine: ReadonlyMap<string, boolean>;
		/** 내 답 본문(질문 id → 서버가 준 본문). 질문 줄 아래 미리보기(#479). 남의 답은 없다 */
		bodies?: ReadonlyMap<string, string>;
		/** [질문] 칸 불러오기 상태(내 답 목록). failed면 2-6 */
		questionsState: 'ready' | 'loading' | 'failed';
		/** 서버가 준 함께한 사람(볼 수 있는 계정일 때만 있다) */
		participants: readonly SeasonParticipant[];
		/** 초대장 보내기 입구를 둔다(혼자 시즌이 아니면 로그인 전에도) */
		canInvite: boolean;
		/** 혼자 시즌(시즌 주인): 초대 코드. 있으면 [함께한 사람] 맨 아래에 안내(#241) */
		soloCode?: string | null;
		/** 혼자 시즌의 공개일이 지났다(혼자 시즌은 공개 뒤에도 이 시트 그대로, #201): 링크 줄 없이 짧은 문장만 */
		soloRevealed?: boolean;
		size?: SheetSize;
		onclose: () => void;
		onpick: (question: SeasonQuestion) => void;
		/** 2-6 다시 시도하기 */
		onretry: () => void;
		/** [함께한 사람] 줄을 눌렀다 */
		onperson: (nickname: string) => void;
		oninvite: () => void;
		/** 닫힌 시즌(#410, #401): 새로 쓸 수 없다. 내 답이 있는 줄만 "내 답" 칩, 답 없는 줄은 글자만 */
		closed?: boolean;
		/** 글쓰기에서 남기고 돌아왔다(#737 F4): 그 질문 줄의 칩에 초점을 둔다. 열 때만 읽는다 */
		restore?: string | null;
		/** 구역 접힘(마당 화면이 들고 있어 시트를 닫았다 열어도 그대로, #737). 없으면 이 시트만 */
		fold?: ZoneFold;
		/** 시트 안 스크롤 자리. 글쓰기를 열면 시트가 내려가므로 마당 화면이 들고 있다가 남기고 돌아왔을 때 되돌린다(#737 F4) */
		scrollTop?: number;
		/** 질문 보태기 열림(서버 `viewer.can_contribute`, #737). true일 때만 [질문] 맨 아래 "질문 보태기" 단추(30개가 차면 문장) */
		canContribute?: boolean;
		oncontribute?: () => void;
		/** 질문 목록(참여자 보기)에서 ←로 돌아왔다: 스크롤 자리를 되돌리고 "질문 보태기"(없으면 마지막 줄)에 초점. 열 때만 읽는다 */
		restoreContribute?: boolean;
	};

	let {
		questions,
		mine,
		bodies = new Map(),
		questionsState,
		participants,
		canInvite,
		soloCode = null,
		soloRevealed = false,
		size = $bindable('base'),
		onclose,
		onpick,
		onretry,
		onperson,
		oninvite,
		closed = false,
		restore = null,
		fold = new ZoneFold(),
		scrollTop = $bindable(0),
		canContribute = false,
		oncontribute,
		restoreContribute = false
	}: Props = $props();

	function rowLabel(q: SeasonQuestion): string {
		const p = mine.get(q.id);
		if (p === undefined) return messages.rowWrite(q.text);
		return p ? messages.rowPrivate(q.text) : messages.rowMine(q.text);
	}

	/** 미리보기 본문: 두 줄 안에 들어갈 만큼만 DOM에 둔다(줄바꿈은 CSS가 빈칸으로 접는다) */
	const previewOf = (id: string): string | null => {
		const b = bodies.get(id);
		return b === undefined || b.trim() === '' ? null : b.slice(0, 200);
	};

	const shown = $derived(
		[...questions].filter((q) => q.phase === 'before_reveal').sort((a, b) => a.position - b.position)
	);

	const groups = $derived(groupByZone(shown));

	/** 나 맨 위 → 나머지 가나다순(proto "정렬 규칙") */
	const people = $derived([
		...participants.filter((p) => p.isMe),
		...participants.filter((p) => !p.isMe).sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'))
	]);

	type Tab = 'questions' | 'people';
	let tab = $state<Tab>('questions');
	const uid = $props.id();
	const TABS: { id: Tab; label: string }[] = [
		{ id: 'questions', label: messages.tabQuestions },
		{ id: 'people', label: messages.tabPeople }
	];

	// 시트가 아래에서 올라오는 동안(220ms) 질문 줄을 숨긴다. 움직이는 줄을 누르거나 재지 않게(줄 자리는 시트가 멈춘 뒤 정해진다).
	let list = $state<HTMLElement>();
	let settled = $state(false);
	$effect(() => {
		const sheet = list?.closest<HTMLElement>('[role="dialog"]');
		if (!sheet) return;
		let live = true;
		void Promise.all(sheet.getAnimations().map((a) => a.finished))
			.catch(() => undefined)
			.then(() => {
				if (live) settled = true;
			});
		return () => {
			live = false;
		};
	});

	/** 시트 본문의 스크롤 칸(가장 가까운 스크롤되는 조상) */
	function scroller(): HTMLElement | null {
		for (let a = list?.parentElement ?? null; a; a = a.parentElement) {
			if (/(auto|scroll)/.test(getComputedStyle(a).overflowY)) return a;
		}
		return null;
	}
	// 스크롤 자리를 알린다(남기고 돌아왔을 때 되돌리려고)
	$effect(() => {
		const el = settled ? scroller() : null;
		if (!el) return;
		const onScroll = () => (scrollTop = el.scrollTop);
		el.addEventListener('scroll', onScroll, { passive: true });
		return () => el.removeEventListener('scroll', onScroll);
	});

	// 남기고 돌아왔다: 줄이 보이게 된 뒤(올라오는 동안은 숨김) 스크롤 자리를 되돌리고 그 질문 줄(칩이 "내 답"이 된 같은 단추)에 초점
	let restored = false;
	$effect(() => {
		if (!settled || restored || restore === null || !list) return;
		restored = true;
		const id = restore;
		// 접힌 구역의 줄이면 먼저 펴고 그 줄에 초점을 둔다(숨은 줄에는 초점이 가지 않는다)
		fold.expand(shown.find((q) => q.id === id)?.zone ?? 'present');
		const top = untrack(() => scrollTop);
		void tick().then(() => {
			const el = scroller();
			if (el) el.scrollTop = top;
			const row = list?.querySelector<HTMLElement>(`[data-qid="${CSS.escape(id)}"]`);
			row?.focus({ preventScroll: true });
			row?.scrollIntoView({ block: 'nearest' });
		});
	});

	/** 30개가 찼다(보이는 공개 전 질문): 버튼 자리에 문장만 */
	const full = $derived(shown.length >= 30);

	// 질문 목록에서 돌아왔다: 스크롤 자리를 되돌리고 "질문 보태기"에 초점(없어졌으면 마지막 줄)
	let restoredContribute = false;
	$effect(() => {
		if (!settled || restoredContribute || !restoreContribute || !list) return;
		restoredContribute = true;
		const top = untrack(() => scrollTop);
		void tick().then(() => {
			const el = scroller();
			if (el) el.scrollTop = top;
			const target =
				list?.querySelector<HTMLElement>('[data-contribute]') ??
				[...(list?.querySelectorAll<HTMLElement>('.row') ?? [])].at(-1) ??
				null;
			target?.focus({ preventScroll: true });
		});
	});

	function onTabKey(e: KeyboardEvent) {
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
		e.preventDefault();
		tab = tab === 'questions' ? 'people' : 'questions';
		document.getElementById(`${uid}-tab-${tab}`)?.focus();
	}
</script>

<Sheet title={messages.sheetTitle} sizable bind:size {onclose}>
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
			{#if questionsState === 'failed'}
				<div class="fail">
					<p role="alert">{messages.questionsFailed}</p>
					<button type="button" class="btn line" onclick={onretry}>{commonMessages.retry}</button>
				</div>
			{:else}
				{#if !closed}<p class="lead">{messages.sheetLead}</p>{/if}
				<div class="groups" class:settling={!settled || questionsState === 'loading'} bind:this={list}>
					{#each groups as g (g.zone)}
						<ZoneHeading
							id="{uid}-zone-{g.zone}"
							controls="{uid}-rows-{g.zone}"
							label={ZONE_NAME[g.zone]}
							glyph={ZONE_GLYPH[g.zone]}
							expanded={!fold.isFolded(g.zone)}
							ontoggle={() => fold.toggle(g.zone)}
							tight={g === groups[0] && !closed}
						/>
						<ul class="rows" id="{uid}-rows-{g.zone}" hidden={fold.isFolded(g.zone)} aria-labelledby="{uid}-zone-{g.zone}">
							{#each g.rows as q (q.id)}
						{@const has = mine.has(q.id)}
						{@const pv = previewOf(q.id)}
						{@const priv = mine.get(q.id) === true}
						<li>
							{#if closed && !has}
								<p class="row plain"><span class="q">{q.text}</span></p>
							{:else}
								<button
									type="button"
									class="row"
									data-qid={q.id}
									class:has-pv={pv !== null}
									class:priv={priv && pv !== null}
									aria-label={rowLabel(q)}
									aria-describedby={pv !== null ? `${uid}-pv-${q.id}` : undefined}
									onclick={() => onpick(q)}
								>
									<span class="tx">
										<span class="q">{q.text}</span>
										{#if pv !== null}
											<span class="pv" id="{uid}-pv-{q.id}"
												>{#if priv}<span class="pvl">{messages.privateMark} ·</span> {/if}{pv}</span
											>
										{/if}
									</span>
									<span class="chip" class:mine={has} aria-hidden="true">{has ? messages.mine : messages.write}</span>
								</button>
							{/if}
						</li>
					{/each}
						</ul>
					{/each}
					{#if canContribute && !closed}
						{#if full}
							<p class="thirty">{messages.contributeFull}</p>
						{:else}
							<button type="button" class="btn line contribute" data-contribute onclick={oncontribute}>{messages.contribute}</button>
						{/if}
					{/if}
				</div>
			{/if}
		{:else if people.length > 0}
			<ul class="people">
				{#each people as p (p.nickname)}
					<li class:mine={p.isMe}>
						<button type="button" class="person" onclick={() => onperson(p.nickname)}>
							<span class="avatar"><PersonIcon icon={p.icon} size="face" cell={3} /></span>
							<span class="n"><span class="nk">{p.nickname}</span>{#if p.isMe}<span class="me">{messages.me}</span>{/if}</span>
						</button>
					</li>
				{/each}
			</ul>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
			{#if soloCode}<SoloNote beforeReveal={!soloRevealed} code={soloCode} />{/if}
		{:else}
			<p class="lead">{messages.peopleBeforeLeave}</p>
			{#if canInvite}<button type="button" class="btn line invite" onclick={oninvite}>{messages.invite}</button>{/if}
			{#if soloCode}<SoloNote beforeReveal={!soloRevealed} code={soloCode} />{/if}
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
	.rows,
	.people {
		list-style: none;
		padding-bottom: 0;
	}
	.groups {
		padding-bottom: 24px;
	}
	.groups.settling {
		visibility: hidden;
	}
	.row {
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
	.row.plain {
		cursor: default;
	}
	.tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.tx > .q {
		flex: none;
	}
	.row.has-pv {
		align-items: flex-start;
		padding: 10px 0;
	}
	.row.has-pv .chip {
		align-self: flex-start;
	}
	/* 내 답 미리보기(#479, 시안 3절): 질문 아래 두 줄까지, 줄바꿈은 빈칸으로. 날짜·글자 수·개수 없음 */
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
	/* 나만 보는 답 줄: 옅은 빗금(사람 아래 답 목록과 같은 표시) */
	.row.priv {
		background: repeating-linear-gradient(135deg, rgb(0 0 0 / 0.035) 0 2px, transparent 2px 8px);
	}
	.q {
		flex: 1;
		font: var(--t-row);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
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
	.people li {
		border-bottom: 1px solid var(--hair);
	}
	.person {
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
	.people {
		padding-bottom: 0;
	}
	.invite {
		margin: 20px 0 24px;
	}
	.contribute {
		margin: 20px 0 0;
	}
	.thirty {
		margin: 20px 0 0;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.lead + .invite {
		margin-top: 4px;
	}
	/* 2-6: [질문] 칸 세로 가운데 한 줄(가운데 정렬) + 너비 꽉 찬 보조 버튼, 사이 16px */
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
	/* 목록 얼굴: 그림 14×14칸 × 3px = 42px, 동그라미 44px(#737 F9)(person-icon-parts.md 4절, 12-06 대표) */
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
	/* 닉네임 + 내 표시 "(나)"(#459): 닉네임만 줄임표, (나)는 줄지 않고 가볍게 */
	.n {
		display: flex;
		align-items: baseline;
		min-width: 0;
		font: var(--t-row);
		color: var(--tx);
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
</style>
