<!--
  시즌 관리(flows 10-B·10-C, flow-04-season.md C-1–C-23). 마당 "관리"에서 여는 종이 화면, 아래 탭 없음.
  - 시즌 정보 줄: 시즌 이름 / 질문 / 공개일 / 공개일 질문 / 답 받는 기간 / 누가. 고칠 수 없는 줄은 버튼이 아니고 값만 보인다(흐린 버튼 없음).
  - 초대 링크 보내기(링크 시즌만, 닫힌 시즌도 됨), 함께한 사람(한 줄 5개, 나 먼저 → 가나다순, 숫자 없음).
  - 맨 아래 하나만: 남의 답 없음 "시즌 지우기" / 있음 "답 받기 멈추기" / 멈춘 공개 전 "답 다시 받기".
  - 질문 다듬기(관리)는 같은 화면 안 보기 전환. 시트는 화면 안 상태다(기록을 쌓지 않는다).
    평소 줄은 [글 ›], "편집"을 누르면 [−][글][≡](#675 5절). − 는 답 없는 질문이면 지우기 확인 시트, 답이 달린 질문이면 바로 보관(+ "되돌리기" 토스트).
  - 시즌 정보는 seasons 계약(#172·#280·#295·#330), 함께한 사람은 answers 계약의 시즌 요약으로 받는다. 개수는 보이지 않는다(질문의 "답 있음" 여부만, 12-06 11차).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { QUESTION_MAX, rowAfterRemoval, TITLE_MAX } from './create';
	import DateTimeRows from './DateTimeRows.svelte';
	import DeadlineSheet from './DeadlineSheet.svelte';
	import { chosenDeadline, deadlineRequestValue, deadlineValueText } from './contribute-deadline';
	import { deadlineMessages as dm } from './contribute-messages';
	import NameField from './NameField.svelte';
	import { loadViewer, type SeasonParticipant } from './invite';
	import InviteSheet from './InviteSheet.svelte';
	import type { VisibilityWire, ZoneWire } from './manage-wire';
	import {
		addQuestion,
		changeContributeCloses,
		changePastSeasonAt,
		changeRevealAt,
		changeVisibility,
		closeSeason,
		deleteQuestion,
		deleteSeason,
		findOwnedSeason,
		isRevealed,
		manageRules,
		patchQuestion,
		patchSeason,
		questionEditable,
		reopenSeason,
		visibleBefore,
		type ManageResult,
		type OwnedQuestion,
		type OwnedSeason
	} from './owner';
	import { createMessages as cm, manageMessages as m, visibilityNames, zoneNames } from './owner-messages';
	import QuestionEditSheet from './QuestionEditSheet.svelte';
	import ReorderList from './ReorderList.svelte';
	import { ZONES } from './question-sets';
	import { dayLabel as plainDay } from '#lib/ui/day.js';
	import { DAY_MS, HOUR_MS, dateRange, dayLabel, seoulDate, timeLabel, toIso } from './when';
	import WhoCards from './WhoCards.svelte';

	type Props = {
		season: OwnedSeason;
		people: readonly SeasonParticipant[];
		/** ← 마당으로 */
		onback: () => void;
		/** 닫았다 → 마당 + 토스트(10-C 화면 순서 3) */
		onclosed: () => void;
		/** 지웠다 → 시즌 탭 `/seasons` + 토스트(#261) */
		ondeleted: () => void;
		onunauthorized: () => void;
	};

	let { season, people, onback, onclosed, ondeleted, onunauthorized }: Props = $props();

	// 처음 값만 props에서 받는다. 그 뒤는 서버 응답으로 바뀐다
	let s = $state<OwnedSeason>((() => season)());
	let nowMs = $state(Date.now());
	const rules = $derived(manageRules(s, nowMs));
	const revealed = $derived(isRevealed(s, nowMs));

	let refreshedPeople = $state<readonly SeasonParticipant[] | null>(null);
	const collator = new Intl.Collator('ko');
	const orderedPeople = $derived(
		[...(refreshedPeople ?? people)].sort(
			(a, b) => Number(b.isMe) - Number(a.isMe) || collator.compare(a.nickname, b.nickname)
		)
	);

	async function refreshPeople() {
		const result = await loadViewer(s.code);
		if (result.kind === 'ok' && result.value.isOwner) refreshedPeople = result.value.participants;
		else if (result.kind === 'unauthorized') onunauthorized();
	}

	const revealQuestions = $derived(s.questions.filter((q) => q.phase === 'after_reveal'));
	const visible = $derived(visibleBefore(s));
	const archived = $derived(s.questions.filter((q) => q.phase === 'before_reveal' && q.archived));
	const grouped = $derived(
		ZONES.map((z) => ({ zone: z, list: visible.filter((q) => (q.zone ?? 'present') === z) })).filter(
			(g) => g.list.length > 0
		)
	);

	let view = $state<'main' | 'questions'>('main');

	// --- 질문 다듬기 편집 모드(#675 5절) ---
	let editing = $state(false);
	let undoToast = $state<{ text: string; key: number } | null>(null);
	let undoKey = 0;
	/** 되돌릴 수 있는 마지막 보관 */
	let archivedId: string | null = null;
	let body = $state<HTMLElement>();

	function dropUndo() {
		undoToast = null;
		archivedId = null;
	}
	function openQuestions() {
		editing = false;
		dropUndo();
		view = 'questions';
	}
	function leaveQuestions() {
		editing = false;
		dropUndo();
		view = 'main';
	}
	function toggleEditing() {
		if (busy) return;
		editing = !editing;
	}
	function focusRow(id: string, kind: 'minus' | 'text') {
		void tick().then(() => {
			body?.querySelector<HTMLElement>(kind === 'minus' ? `[data-minus="${id}"]` : `[data-qtext="${id}"]`)?.focus();
		});
	}

	type SheetState =
		| { kind: 'title' }
		| { kind: 'reveal' }
		| { kind: 'transition' }
		| { kind: 'contribute' }
		| { kind: 'revealQuestion'; q: OwnedQuestion }
		| { kind: 'who' }
		| { kind: 'invite' }
		| { kind: 'question'; q: OwnedQuestion }
		| { kind: 'add' }
		| { kind: 'deleteQuestion'; q: OwnedQuestion }
		| { kind: 'last' }
		| { kind: 'close'; instead: boolean }
		| { kind: 'reopen' }
		| { kind: 'delete' }
		| null;
	let sheet = $state<SheetState>(null);
	let busy = $state(false);
	let error = $state('');

	function open(next: SheetState) {
		error = '';
		nowMs = Date.now();
		sheet = next;
		if (next?.kind === 'title') titleValue = s.title;
		if (next?.kind === 'reveal') whenValue = Date.parse(s.revealAt);
		if (next?.kind === 'transition') whenValue = Date.parse(s.transitionAt);
		if (next?.kind === 'who') whoValue = s.visibility;
	}
	const close = () => {
		sheet = null;
		error = '';
	};

	function failLine(res: ManageResult): string {
		return res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	async function reload() {
		const previous = s;
		const res = await findOwnedSeason(s.code);
		if (res.kind === 'ok' && s === previous) s = res.season;
		else if (res.kind === 'unauthorized') onunauthorized();
		nowMs = Date.now();
	}

	/** 요청 하나: 성공이면 시즌을 바꾸고 true. 거절이면 시트 안 한 줄 */
	async function run(req: () => Promise<ManageResult>, refused: (code: string) => string): Promise<boolean> {
		if (busy) return false;
		busy = true;
		error = '';
		const res = await req();
		busy = false;
		nowMs = Date.now();
		if (res.kind === 'ok') {
			s = res.season;
			return true;
		}
		if (res.kind === 'unauthorized') {
			onunauthorized();
			return false;
		}
		if (res.kind === 'refused') {
			error = refused(res.code);
			if (['season_revealed', 'season_closed', 'season_past', 'others_answered', 'question_locked'].includes(res.code)) void reload();
			return false;
		}
		error = failLine(res);
		return false;
	}

	// --- 시즌 이름 ---
	let titleValue = $state('');
	async function saveTitle() {
		if (titleValue.trim() === '') {
			error = cm.emptyTitle;
			return;
		}
		if (
			await run(
				() => patchSeason(s.id, { title: titleValue.trim() }),
				(code) => (code === 'invalid_title' ? m.invalidTitle : m.refused)
			)
		) {
			close();
			showNotice(m.savedTitle);
		}
	}

	// --- 공개일·전환일 ---
	let whenValue = $state(0);
	const revealRange = $derived(dateRange(nowMs));
	const transitionRange = $derived({
		min: seoulDate(Math.max(Date.parse(s.revealAt) + DAY_MS, nowMs + HOUR_MS)),
		max: seoulDate(Date.parse(s.revealAt) + 90 * DAY_MS)
	});

	async function saveReveal() {
		// 지금 + 1시간 이후(12-05 Q6-7). 서버도 400 invalid_reveal_at
		nowMs = Date.now();
		if (!(whenValue >= nowMs + HOUR_MS)) {
			error = m.withinHour;
			return;
		}
		const ok = await run(
			() => changeRevealAt(s.id, { reveal_at: toIso(whenValue) }),
			(code) => (code === 'invalid_reveal_at' ? m.withinHour : m.refused)
		);
		if (ok) {
			close();
			showNotice(m.savedReveal);
		}
	}

	async function saveTransition() {
		const reveal = Date.parse(s.revealAt);
		nowMs = Date.now();
		if (!(whenValue >= reveal + DAY_MS && whenValue <= reveal + 90 * DAY_MS)) {
			error = m.transitionRange;
			return;
		}
		if (whenValue < nowMs + HOUR_MS) {
			error = m.withinHour;
			return;
		}
		const ok = await run(
			() => changePastSeasonAt(s.id, { past_season_at: toIso(whenValue) }),
			(code) => (code === 'invalid_past_season_at' ? m.transitionRange : m.refused)
		);
		if (ok) {
			close();
			showNotice(m.savedTransition);
		}
	}

	// --- 질문 추가하기(마감 정하기, #737) ---
	/** 시트가 정한 값(ms, 없으면 null)을 서버에 보낸다. 바뀐 것이 없으면 시트가 요청 없이 닫는다 */
	async function saveContribute(value: number | null) {
		const revealMs = Date.parse(s.revealAt);
		const ok = await run(
			() => changeContributeCloses(s.id, deadlineRequestValue(value, revealMs)),
			(code) => (code === 'invalid_contribute_closes_at' ? dm.range : m.refused)
		);
		if (ok) {
			close();
			showNotice(dm.saved);
		}
	}

	// --- 누가 ---
	let whoValue = $state<VisibilityWire>('link');
	async function saveWho() {
		if (whoValue === s.visibility) {
			close();
			return;
		}
		const to = whoValue;
		const ok = await run(
			() => changeVisibility(s.id, { visibility: to }),
			(code) => (code === 'others_answered' ? m.whoRefused : m.refused)
		);
		if (!ok) return;
		void refreshPeople();
		if (to === 'link') {
			// 혼자 → 링크로 바꾸면 초대 시트를 띄운다(만든 직후와 같게, flows 10-B)
			sheet = { kind: 'invite' };
			showNotice(m.toLink);
		} else {
			close();
			showNotice(m.toPrivate);
		}
	}

	// --- 질문 ---
	async function saveRevealQuestion(q: OwnedQuestion, text: string) {
		if (await run(() => patchQuestion(s.id, q.id, { text }), questionRefusal)) {
			close();
			showNotice(m.savedRevealQuestion);
		}
	}

	async function saveQuestion(q: OwnedQuestion, text: string, zone: ZoneWire | null) {
		const changedText = !q.hasAnswers && text !== q.text ? { text } : null;
		const changedZone = zone !== null && zone !== q.zone ? { zone } : null;
		const body = changedText && changedZone ? { ...changedText, ...changedZone } : changedText ?? changedZone;
		if (!body) {
			close();
			return;
		}
		const ok = await run(() => patchQuestion(s.id, q.id, body), questionRefusal);
		if (ok) {
			close();
			showNotice(m.savedQuestion);
		}
	}

	function questionRefusal(code: string): string {
		if (code === 'question_locked') return m.lockedAnswered;
		if (code === 'duplicate_question') return m.duplicateQuestion;
		if (code === 'too_many_questions') return cm.thirty;
		return m.refused;
	}

	/** ≡로 놓은 자리(구역 안 toIndex번, 0부터)를 저장한다. 차례가 그대로면 보내지 않는다. 실패면 목록은 저장된 차례 그대로이고 한 줄로 알린다 */
	async function moveQuestion(q: OwnedQuestion, toIndex: number): Promise<boolean> {
		if (!rules.addQuestions || busy) return false;
		const zone = grouped.find((g) => g.zone === (q.zone ?? 'present'));
		if (!zone || zone.list.findIndex((x) => x.id === q.id) === toIndex) return false;
		const ok = await run(() => patchQuestion(s.id, q.id, { zone_index: toIndex + 1 }), questionRefusal);
		if (!ok && error) showNotice(error);
		return ok;
	}

	async function addOne(text: string, zone: ZoneWire | null) {
		const ok = await run(() => addQuestion(s.id, { text, zone: zone ?? 'present' }), questionRefusal);
		if (ok) {
			close();
			showNotice(m.addedQuestion);
		}
	}

	async function archive(q: OwnedQuestion) {
		if (visible.length <= 1) {
			// 마지막 질문은 보관도 안내 시트로(❓Q5-13 추천)
			open({ kind: 'last' });
			return;
		}
		let refusal: string | undefined;
		const ok = await run(() => patchQuestion(s.id, q.id, { archived: true }), (code) => {
			refusal = code;
			if (code === 'question_holds_last_visible_answer' || code === 'last_question') return '';
			return questionRefusal(code);
		});
		if (ok) {
			close();
			showNotice(m.archived);
		} else if (refusal === 'last_question') open({ kind: 'last' });
		else if (refusal === 'question_holds_last_visible_answer') showNotice(m.holdsLastAnswer);
	}

	async function unarchive(q: OwnedQuestion) {
		error = '';
		const ok = await run(
			() => patchQuestion(s.id, q.id, { archived: false }),
			(code) => (code === 'too_many_questions' ? m.archiveThirty : m.refused)
		);
		showNotice(ok ? m.unarchived : error || commonMessages.serverLine);
	}

	// --- 편집 모드의 − (#675 5절) ---
	/** 뺀 뒤 포커스를 받을 줄의 id(뺀 줄을 뺀 목록 기준) */
	function focusAfterRemoval(q: OwnedQuestion): string | null {
		const zone = q.zone ?? 'present';
		const index = visible.filter((x) => (x.zone ?? 'present') === zone).findIndex((x) => x.id === q.id);
		const rest = visible.filter((x) => x.id !== q.id);
		return rowAfterRemoval(rest, (x) => x.zone ?? 'present', zone, index)?.id ?? null;
	}

	/** −: 마지막 보이는 공개 전 질문이면 안내 시트, 답이 달렸으면 바로 보관, 아니면 지우기 확인 시트. 요청 중에는 아무 일도 없다 */
	function pressMinus(q: OwnedQuestion) {
		if (busy) return;
		if (visible.length <= 1) open({ kind: 'last' });
		else if (q.hasAnswers) void archiveByMinus(q);
		else open({ kind: 'deleteQuestion', q });
	}

	async function archiveByMinus(q: OwnedQuestion) {
		const target = focusAfterRemoval(q);
		let refusal: string | undefined;
		const ok = await run(
			() => patchQuestion(s.id, q.id, { archived: true }),
			(code) => {
				refusal = code;
				if (code === 'question_holds_last_visible_answer' || code === 'last_question') return '';
				return questionRefusal(code);
			}
		);
		if (ok) {
			archivedId = q.id;
			undoKey += 1;
			undoToast = { text: m.archived, key: undoKey };
			if (target) focusRow(target, editing ? 'minus' : 'text');
		} else if (refusal === 'last_question') open({ kind: 'last' });
		else if (refusal === 'question_holds_last_visible_answer') showNotice(m.holdsLastAnswer);
		else {
			showNotice(error || commonMessages.serverLine);
			error = '';
		}
	}

	async function undoArchive() {
		const id = archivedId;
		if (!id || busy) return;
		dropUndo();
		const ok = await run(
			() => patchQuestion(s.id, id, { archived: false }),
			(code) => (code === 'too_many_questions' ? m.archiveThirty : m.refused)
		);
		if (ok) focusRow(id, editing ? 'minus' : 'text');
		else {
			showNotice(error || commonMessages.serverLine);
			error = '';
		}
	}

	function askDelete(q: OwnedQuestion) {
		if (q.phase === 'before_reveal' && visible.length <= 1 && !q.archived) open({ kind: 'last' });
		else open({ kind: 'deleteQuestion', q });
	}

	async function confirmDeleteQuestion(q: OwnedQuestion) {
		if (busy) return;
		busy = true;
		const target = focusAfterRemoval(q);
		const res = await deleteQuestion(s.id, q.id);
		busy = false;
		if (res.kind === 'ok') {
			s = res.season;
			close();
			showNotice(m.deletedQuestion);
			if (editing && target) focusRow(target, 'minus');
		} else if (res.kind === 'unauthorized') onunauthorized();
		else if (res.kind === 'refused' && res.code === 'last_question') open({ kind: 'last' });
		else if (res.kind === 'refused' && res.code === 'question_holds_last_visible_answer') {
			close();
			showNotice(m.holdsLastAnswer);
		} else error = res.kind === 'refused' ? m.refused : failLine(res);
	}

	// --- 닫기·다시 열기·지우기(10-C) ---
	async function confirmClose() {
		if (busy) return;
		busy = true;
		const res = await closeSeason(s.id);
		busy = false;
		if (res.kind === 'ok') {
			sheet = null;
			showNotice(m.closed);
			onclosed();
		} else if (res.kind === 'unauthorized') onunauthorized();
		else error = res.kind === 'refused' ? m.refused : failLine(res);
	}

	async function reopen() {
		if (busy) return;
		busy = true;
		const res = await reopenSeason(s.id);
		busy = false;
		nowMs = Date.now();
		if (res.kind === 'ok') {
			sheet = null;
			s = res.season;
			showNotice(m.reopened);
		} else if (res.kind === 'unauthorized') onunauthorized();
		else {
			sheet = null;
			showNotice(res.kind === 'refused' ? m.refused : failLine(res));
			void reload();
		}
	}

	async function confirmDelete() {
		if (busy) return;
		busy = true;
		const res = await deleteSeason(s.id);
		busy = false;
		if (res.kind === 'deleted') {
			sheet = null;
			showNotice(m.deleted);
			ondeleted();
		} else if (res.kind === 'others_answered') {
			// 지우는 사이 누가 남겼다: 닫기 확인 시트로(C-19)
			open({ kind: 'close', instead: true });
			void reload();
		} else if (res.kind === 'unauthorized') onunauthorized();
		else error = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	function toDeleteSeason() {
		leaveQuestions();
		open(rules.bottom === 'delete' ? { kind: 'delete' } : { kind: 'close', instead: false });
	}

	const whenText = (iso: string) => `${dayLabel(Date.parse(iso), nowMs)} ${timeLabel(Date.parse(iso))}`;
	/** 답 받는 기간 줄 값: 끝나는 때 + "까지"(#737 문구 2). 요일은 뺀다: 390에서 한 줄에 들어가게(PM 12-24) */
	const untilText = (iso: string) => `${plainDay(Date.parse(iso), nowMs)} ${timeLabel(Date.parse(iso))}까지`;
	const firstQuestion = $derived(visible[0]?.text ?? '');
</script>

{#snippet row(label: string, value: string, editable: boolean, onclick: () => void, accessibleName?: string)}
	{#if editable}
		<button type="button" class="row" aria-label={accessibleName} {onclick}>
			<span class="key">{label}</span>
			<span class="val">{value}</span>
			<span class="arr" aria-hidden="true"></span>
		</button>
	{:else}
		<div class="row locked">
			<span class="key">{label}</span>
			<span class="val">{value}</span>
		</div>
	{/if}
{/snippet}

<div class="manage surface-paper paper-screen">
	{#if view === 'main'}
		<BackHead label={m.back} onclick={onback} sticky><h1>{m.title}</h1></BackHead>
		<main class="body">
			<section class="block" aria-labelledby="info-h">
				<div class="bh">
					<h2 class="label" id="info-h">{m.info}</h2>
					{#if s.closed}<span class="status-chip">{m.closedTag}</span>{/if}
				</div>
				<div class="rows">
					{@render row(m.rowTitle, s.title, rules.title, () => open({ kind: 'title' }))}
					{@render row(m.rowQuestions, firstQuestion, true, openQuestions)}
					{@render row(m.rowReveal, whenText(s.revealAt), rules.revealAt, () => open({ kind: 'reveal' }))}
					{#if rules.contributeRow}
						{@render row(
							dm.row,
							deadlineValueText(Date.parse(s.contributeClosesAt), Date.parse(s.revealAt), nowMs),
							rules.contribute,
							() => open({ kind: 'contribute' })
						)}
					{/if}
					{#each revealQuestions as q, index (q.id)}
						{@render row(
							index === 0 ? m.rowRevealQuestion : '',
							q.text,
							rules.revealQuestion && !q.hasAnswers && !q.archived,
							() => open({ kind: 'revealQuestion', q }),
							`${m.rowRevealQuestion} ${q.text}`
						)}
					{/each}
					{@render row(m.rowTransition, untilText(s.transitionAt), rules.transitionAt, () =>
						open({ kind: 'transition' })
					)}
					{@render row(m.rowWho, visibilityNames[s.visibility].name, rules.visibility, () => open({ kind: 'who' }))}
				</div>
			</section>
			{#if rules.invite}
				<button type="button" class="btn line" onclick={() => open({ kind: 'invite' })}>{m.invite}</button>
			{/if}
			<section class="block" aria-labelledby="people-h">
				<h2 class="label" id="people-h">{m.people}</h2>
				<ul class="people" role="list">
					{#each orderedPeople as p (p.nickname)}
						<li>
							<!-- 얼굴 + 닉네임이 링크 하나, 그 사람의 아지트로(#714 11 자리 표 15). 나는 내 아지트 탭 -->
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitPathOf가 resolve로 만든 주소 -->
							<a class="plink" href={azitPathOf(p.nickname, p.isMe)}>
								<span class="face"><PersonIcon icon={p.icon} size="face" cell={3} /></span>
								<span class="nm"
									><span class="pn" title={p.nickname}>{p.nickname}</span>{#if p.isMe}<span class="me">{m.me}</span>{/if}</span
								>
							</a>
						</li>
					{/each}
				</ul>
				<p class="note">{m.peopleLine}</p>
			</section>
			<div class="bottom">
				{#if rules.bottom === 'delete'}
					<button type="button" class="dl" onclick={() => open({ kind: 'delete' })}>{m.delete}</button>
				{:else if rules.bottom === 'close'}
					<button type="button" class="dl" onclick={() => open({ kind: 'close', instead: false })}>{m.close}</button>
				{:else if rules.bottom === 'reopen'}
					<button type="button" class="btn line" onclick={() => open({ kind: 'reopen' })}>{m.reopen}</button>
				{/if}
			</div>
		</main>
	{:else}
		<BackHead label={m.info} onclick={leaveQuestions} sticky><h1>{m.questionsTitle}</h1></BackHead>
		<main class="body" class:toasting={undoToast !== null} bind:this={body}>
			{#each grouped as g, gi (g.zone)}
				<section class="zone" aria-labelledby="mz-{g.zone}">
					<div class="zhead">
						<h2 class="label" id="mz-{g.zone}">{zoneNames[g.zone]}</h2>
						{#if gi === 0}
							<button type="button" class="btn ghost" aria-disabled={busy} onclick={toggleEditing}
								>{editing ? cm.editDone : cm.edit}</button
							>
						{/if}
					</div>
					<ReorderList
						items={g.list}
						keyOf={(q: OwnedQuestion) => q.id}
						labelOf={(q: OwnedQuestion) => q.text}
						enabled={rules.addQuestions}
						{editing}
						removeName={(q: OwnedQuestion) => (q.hasAnswers ? m.archiveName(q.text) : cm.removeName(q.text))}
						onremove={pressMinus}
						{busy}
						onmove={(id: string | number, to: number) => {
							const q = g.list.find((x: OwnedQuestion) => x.id === id);
							return q ? moveQuestion(q, to) : false;
						}}
					>
						{#snippet card(q: OwnedQuestion)}
							<button type="button" class="qcard" data-qtext={q.id} onclick={() => open({ kind: 'question', q })}>
								<span class="qt">{q.text}</span>
								<span class="arr" aria-hidden="true"></span>
							</button>
						{/snippet}
					</ReorderList>
				</section>
			{/each}
			{#if rules.addQuestions && !editing}
				{#if visible.length < QUESTION_MAX}
					<button type="button" class="btn line sm addq" onclick={() => open({ kind: 'add' })}
						><span aria-hidden="true">+</span> {cm.addQuestion}</button
					>
				{:else}
					<p class="note strong">{cm.thirty}</p>
				{/if}
			{/if}
			{#if archived.length > 0 && !editing}
				<section class="zone" aria-labelledby="mz-archived">
					<h2 class="label" id="mz-archived">{m.archivedLabel}</h2>
					<ul class="qs">
						{#each archived as q (q.id)}
							<li class="arch">
								<span class="qt">{q.text}</span>
								{#if visible.length < QUESTION_MAX}
									<button type="button" class="btn line sm" disabled={busy} onclick={() => unarchive(q)}
										>{m.unarchive}</button
									>
								{/if}
							</li>
						{/each}
					</ul>
					{#if visible.length >= QUESTION_MAX}<p class="note">{m.archiveThirty}</p>{/if}
				</section>
			{/if}
		</main>
	{/if}
</div>

<ActionToast
	text={undoToast?.text ?? null}
	key={undoToast?.key}
	action={undoToast ? { label: cm.undo, onclick: undoArchive } : undefined}
	onhide={dropUndo}
	duration={5000}
/>

{#if sheet?.kind === 'title'}
	<!-- 키보드가 올라오는 시트는 높이 예외(system.md 6절): 지금 높이 -->
	<Sheet title={m.titleSheet} onclose={close}>
		<div class="sb">
			<NameField label={m.rowTitle} max={TITLE_MAX} bind:value={titleValue} {error} />
			<button type="button" class="btn primary" disabled={busy} onclick={saveTitle}>{m.save}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'reveal'}
	<!-- 달력·시각 고르기 시트도 높이 예외(system.md 6절) -->
	<Sheet title={m.revealSheet} onclose={close}>
		<div class="sb">
			<p class="lead">{m.revealSheetLine}</p>
			<DateTimeRows
				bind:value={whenValue}
				{nowMs}
				min={revealRange.min}
				max={revealRange.max}
				minAt={nowMs + HOUR_MS}
				maxAt={nowMs + 365 * DAY_MS}
				{error}
				onchange={() => (error = '')}
			/>
			<button type="button" class="btn primary" disabled={busy} onclick={saveReveal}>{m.save}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'contribute'}
	<DeadlineSheet
		revealMs={Date.parse(s.revealAt)}
		chosen={chosenDeadline(Date.parse(s.contributeClosesAt), Date.parse(s.revealAt))}
		{nowMs}
		{busy}
		{error}
		onsave={(v: number | null) => void saveContribute(v)}
		onclose={close}
	/>
{:else if sheet?.kind === 'transition'}
	<Sheet size="fit" title={m.transitionSheet} onclose={close}>
		<div class="sb">
			<p class="lead">{m.transitionSheetLine}</p>
			<DateTimeRows
				bind:value={whenValue}
				{nowMs}
				min={transitionRange.min}
				max={transitionRange.max}
				minAt={Math.max(Date.parse(s.revealAt) + DAY_MS, nowMs + HOUR_MS)}
				maxAt={Date.parse(s.revealAt) + 90 * DAY_MS}
				{error}
				onchange={() => (error = '')}
			/>
			<button type="button" class="btn primary" disabled={busy} onclick={saveTransition}>{m.save}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'revealQuestion'}
	{@const q = sheet.q}
	<QuestionEditSheet
		title={m.revealQuestionSheet}
		line={cm.revealQuestionLine}
		text={q.text}
		zone={null}
		submit={m.save}
		{busy}
		{error}
		onsubmit={(text: string) => saveRevealQuestion(q, text)}
		onclose={close}
	/>
{:else if sheet?.kind === 'who'}
	<Sheet size="fit" title={m.whoSheet} onclose={close}>
		<div class="sb">
			<WhoCards bind:value={whoValue} label={m.whoSheet} />
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="button" class="btn primary" disabled={busy} onclick={saveWho}>{m.save}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'invite'}
	<InviteSheet code={s.code} title={s.title} revealAt={s.revealAt} closed={s.closed} onclose={close} />
{:else if sheet?.kind === 'add'}
	<QuestionEditSheet
		title={cm.addTitle}
		text=""
		zone="present"
		zoneLabel={cm.addZoneLabel}
		submit={cm.add}
		{busy}
		{error}
		onsubmit={addOne}
		onclose={close}
	/>
{:else if sheet?.kind === 'question'}
	{@const q = sheet.q}
	{@const editable = questionEditable(s, q, nowMs)}
	{@const canChangeZone = rules.addQuestions}
	<QuestionEditSheet
		title={canChangeZone ? cm.editTitle : m.lockedTitle}
		text={q.text}
		zone={canChangeZone ? (q.zone ?? 'present') : null}
		{editable}
		lockedLine={revealed ? m.lockedRevealed : s.closed ? m.lockedClosed : m.lockedAnswered}
		submit={canChangeZone ? m.save : undefined}
		{busy}
		{error}
		onsubmit={(text: string, zone: ZoneWire | null) => saveQuestion(q, text, zone)}
		onclose={close}
	>
		{#snippet actions()}
			<p class="lead">{m.archiveLine}</p>
			<button type="button" class="btn line" disabled={busy} onclick={() => archive(q)}>{m.archive}</button>
			<button type="button" class="btn dl" onclick={() => askDelete(q)}>{m.deleteQuestion}</button>
		{/snippet}
	</QuestionEditSheet>
{:else if sheet?.kind === 'deleteQuestion'}
	{@const q = sheet.q}
	<Sheet size="fit" title={m.deleteQuestionTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{q.hasAnswers ? m.deleteQuestionLine : m.deleteQuestionLineEmpty}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="button" class="btn danger" disabled={busy} onclick={() => confirmDeleteQuestion(q)}
				>{m.deleteConfirm}</button
			>
			<button type="button" class="btn line" onclick={close}>{m.keep}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'last'}
	<Sheet size="fit" title={m.lastTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{m.lastLine}</p>
			<button type="button" class="btn line" onclick={toDeleteSeason}>{m.toDeleteSeason}</button>
			<button type="button" class="btn line" onclick={close}>{m.keep}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'close'}
	<Sheet size="fit" title={m.closeTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{sheet.instead ? m.closeInstead : revealed ? m.closeLineRevealed : m.closeLine}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="button" class="btn primary" disabled={busy} onclick={confirmClose}>{m.close}</button>
			<button type="button" class="btn line" onclick={close}>{m.keepClose}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'reopen'}
	<Sheet size="fit" title={m.reopenTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{m.reopenLine}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="button" class="btn primary" disabled={busy} onclick={reopen}>{m.reopen}</button>
			<button type="button" class="btn line" onclick={close}>{m.keepClose}</button>
		</div>
	</Sheet>
{:else if sheet?.kind === 'delete'}
	<Sheet size="fit" title={m.deleteTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{m.deleteLine}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<button type="button" class="btn danger" disabled={busy} onclick={confirmDelete}>{m.deleteConfirm}</button>
			<button type="button" class="btn line" onclick={close}>{m.keep}</button>
		</div>
	</Sheet>
{/if}

<style>
	.manage {
		min-height: 100dvh;
		background: var(--paper);
		color: var(--tx);
	}
	/* 머리 줄은 ui/BackHead. 줄 안 제목(snippet)은 이 화면의 스타일이 입힌다 */
	.manage h1 {
		font: 400 var(--fs-5) / var(--lh-title) var(--f-title);
		color: var(--tx);
	}
	.body {
		display: flex;
		flex-direction: column;
		gap: 24px;
		padding: 8px var(--pad) 48px;
	}
	.body.toasting {
		padding-bottom: calc(48px + 80px);
	}
	.block,
	.zone {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.bh {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.label {
		font: var(--t-label);
		color: var(--tx);
	}
	.zhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.addq {
		align-self: flex-start;
	}
	.zhead .btn.ghost {
		width: auto;
		padding: 0 4px;
	}
	.rows {
		display: flex;
		flex-direction: column;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		overflow: hidden;
	}
	/* 정보 표 줄(#730 8B): 이름 한 층, 값과 › 한 층. 값이 줄 폭을 쓴다 */
	.row {
		display: grid;
		grid-template-columns: 1fr 18px;
		grid-template-areas: 'k k' 'v a';
		align-items: center;
		align-content: center;
		gap: 2px 8px;
		min-height: 72px;
		padding: 10px 14px;
		border: 0;
		background: none;
		color: var(--ink);
		text-align: left;
		font: inherit;
	}
	button.row {
		cursor: pointer;
	}
	.row + .row {
		border-top: 1px solid var(--hair);
	}
	.row.locked {
		grid-template-columns: 1fr;
		grid-template-areas: 'k' 'v';
	}
	.key {
		grid-area: k;
		font: var(--t-label);
		color: var(--sub);
	}
	.val {
		grid-area: v;
		min-width: 0;
		font: var(--t-body);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.locked .val {
		color: var(--sub);
	}
	.row .arr {
		grid-area: a;
	}
	.arr {
		font: var(--t-row);
		color: var(--sub);
	}
	/* › 는 그림 글자라 글 내용(textContent)에 넣지 않는다: 값 줄이 "까지"로 끝나는 글로 남는다(#737) */
	.arr::after {
		content: '›';
	}
	.people {
		list-style: none;
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		gap: 12px 8px;
	}
	.people li {
		min-width: 0;
	}
	.plink {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		min-width: 0;
		min-height: 96px;
		color: inherit;
		text-decoration: none;
	}
	.face {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 48px;
	}
	/* 닉네임(두 줄까지 "…") 뒤에 내 표시 "(나)"(#459). (나)는 줄임표에 먹히지 않고 자리가 없으면 아랫줄로 내려간다 */
	.nm {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: baseline;
		max-width: 100%;
		min-width: 0;
		font: var(--t-meta);
		color: var(--ink);
	}
	.pn {
		min-width: 0;
		max-width: 100%;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.me {
		flex: none;
		white-space: nowrap;
		font-weight: 400;
		color: var(--meta);
	}
	.note {
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.note.strong {
		color: var(--tx);
	}
	.bottom {
		display: flex;
		justify-content: center;
		padding-top: 8px;
	}
	.qs {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.qcard {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		width: 100%;
		min-height: 56px;
		padding: 10px 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.qt {
		overflow-wrap: anywhere;
		flex: 1;
		min-width: 0;
		font: var(--t-body);
		color: var(--ink);
	}
	.arch {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 8px 8px 12px;
		border: 2px dashed var(--line);
		border-radius: var(--r);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
	}
	.sb {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.btn,
	.dl {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0 16px;
		cursor: pointer;
	}
	.btn {
		width: 100%;
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.btn.danger {
		background: var(--err);
		color: #fff;
	}
	.dl {
		border: 0;
		background: none;
		color: var(--err);
		font: var(--t-button-s);
		text-decoration: underline;
	}
	.btn:disabled {
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
</style>
