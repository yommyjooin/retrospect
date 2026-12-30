<!--
  시즌 관리(flows 10-B·10-C, flow-04-season.md C-1–C-23). 마당 "관리"에서 여는 종이 화면, 아래 탭 없음.
  - 시즌 정보 줄: 시즌 이름 / 질문 / 공개일 / 공개일 질문 / 답 받는 기간 / 누가. 고칠 수 없는 줄은 버튼이 아니고 값만 보인다(흐린 버튼 없음).
  - 초대장 보내기(링크 시즌만, 닫힌 시즌도 됨), 함께한 사람(한 줄 5개, 나 먼저 → 가나다순, 숫자 없음).
  - 맨 아래 하나만: 남의 답 없음 "시즌 지우기" / 있음 "답 받기 멈추기" / 멈춘 공개 전 "답 다시 받기".
  - 질문 목록(관리)은 같은 화면 안 보기 전환. 시트는 화면 안 상태다(기록을 쌓지 않는다).
    모드 없이 `QuestionRows` 한 부품이다: 줄을 눌러 그 자리에서 고치고, 밀면(터치) 단추 하나, 길게 눌러 끌면 순서(12-24 #737 안 A). "보관하기"는 바로 보관(+ "되돌리기" 토스트), "지우기"는 확인 시트.
  - 시즌 정보는 seasons 계약(#172·#280·#295·#330), 함께한 사람은 answers 계약의 시즌 요약으로 받는다. 개수는 보이지 않는다(질문의 "답 있음" 여부만, 12-06 11차).
-->
<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { accountMoved, leavingForAccount } from '#lib/features/auth/index.js';
	import type { AccountBinding } from '#lib/api/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { QUESTION_MAX, TITLE_MAX } from './create';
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
	import { createMessages as cm, manageMessages as m, visibilityNames } from './owner-messages';
	import QuestionEditSheet from './QuestionEditSheet.svelte';
	import QuestionRows from './QuestionRows.svelte';
	import { createListDraft, finePointer, resetListDraft, type ListRow } from './question-list';
	import type { ContributeFail, ContributeResult } from './contribute';
	import { contributeMessages } from './contribute-messages';
	import { dayLabel as plainDay } from '#lib/ui/day.js';
	import { DAY_MS, HOUR_MS, dateRange, dayLabel, seoulDate, timeLabel, toIso } from './when';
	import WhoCards from './WhoCards.svelte';

	type Props = {
		season: OwnedSeason;
		people: readonly SeasonParticipant[];
		/** 이 화면을 연 계정(#755). 쓰기는 모두 이 계정으로 보낸다 */
		account: AccountBinding;
		/** ← 마당으로 */
		onback: () => void;
		/** 닫았다 → 마당 + 토스트(10-C 화면 순서 3) */
		onclosed: () => void;
		/** 지웠다 → 시즌 탭 `/seasons` + 토스트(#261) */
		ondeleted: () => void;
		onunauthorized: () => void;
	};

	let { season, people, account, onback, onclosed, ondeleted, onunauthorized }: Props = $props();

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
	let view = $state<'main' | 'questions'>('main');

	// --- 질문 목록(12-24 #737 안 A): 줄·더하기·옮기기·밀기는 `QuestionRows`, 이 화면은 서버에 보낸다 ---
	let undoToast = $state<{ text: string; key: number; undo: boolean } | null>(null);
	let undoKey = 0;
	/** 되돌릴 수 있는 마지막 보관 */
	let archivedId: string | null = null;
	const listDraft = $state(createListDraft());
	let list = $state<{
		leave: (then: () => void) => void;
		isBusy: () => boolean;
		isDirty: () => boolean;
		focusRowById: (id: string) => void;
	}>();
	/** 버리지 않은 글(고친 열린 줄·쓴 더하기 칸)이 있나. ←·브라우저 뒤로·탭 이동이 모두 이 값 하나를 본다 */
	const unsaved = () => view === 'questions' && (list?.isDirty() ?? false);
	let leavingConfirmed = false;
	beforeNavigate((nav) => {
		if (leavingConfirmed || leavingForAccount() || nav.willUnload || nav.to === null || !unsaved()) return;
		nav.cancel();
		const to = nav.to.url;
		const delta = nav.type === 'popstate' ? nav.delta : undefined;
		list?.leave(() => {
			leavingConfirmed = true;
			if (delta) history.go(delta);
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- 막은 이동의 주소 그대로(이미 resolve를 거친 `nav.to.url`)
			else void goto(to);
		});
	});
	/** 지난 시즌: 전환일이 지났다(서버 409 season_past) */
	const passed = $derived(nowMs >= Date.parse(s.transitionAt));
	/** 다시 보이기·보관 되돌리기가 되는 시즌(열린 시즌, 공개 전·후) */
	const canUnarchive = $derived(!s.closed && !passed);

	function dropUndo() {
		undoToast = null;
		archivedId = null;
	}
	function openQuestions() {
		dropUndo();
		resetListDraft(listDraft);
		view = 'questions';
	}
	function leaveQuestions() {
		dropUndo();
		resetListDraft(listDraft);
		view = 'main';
	}

	type SheetState =
		| { kind: 'title' }
		| { kind: 'reveal' }
		| { kind: 'transition' }
		| { kind: 'contribute' }
		| { kind: 'revealQuestion'; q: OwnedQuestion }
		| { kind: 'who' }
		| { kind: 'invite' }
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
		if (accountMoved(account)) return;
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
				() => patchSeason(s.id, { title: titleValue.trim() }, account),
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
			() => changeRevealAt(s.id, { reveal_at: toIso(whenValue) }, account),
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
			() => changePastSeasonAt(s.id, { past_season_at: toIso(whenValue) }, account),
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
			() => changeContributeCloses(s.id, deadlineRequestValue(value, revealMs), account),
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
			() => changeVisibility(s.id, { visibility: to }, account),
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
		if (await run(() => patchQuestion(s.id, q.id, { text }, account), questionRefusal)) {
			close();
			showNotice(m.savedRevealQuestion);
		}
	}

	function questionRefusal(code: string): string {
		if (code === 'question_locked') return m.lockedAnswered;
		if (code === 'duplicate_question') return m.duplicateQuestion;
		if (code === 'too_many_questions') return cm.thirty;
		return m.refused;
	}

	// --- 질문 목록 어댑터: 서버 응답을 `QuestionRows`의 결과로 옮긴다 ---
	/** `mode`: 거절 글을 한 일에 맞춘다. 추가는 "지금은 질문을 추가할 수 없어요.", 저장·옮기기는 공개·멈춤 글(flows 10 문구 18–20) */
	function failOf(code: string, mode: 'add' | 'edit' | 'other'): ContributeFail {
		switch (code) {
			// 그사이 시즌이 공개·닫힘·지남: 한 일이 무엇이든 "지금은 바꿀 수 없어요. 화면을 다시 열어 주세요."(flows 10 경계)
			case 'season_revealed':
				return mode === 'add' ? 'closed' : mode === 'edit' ? 'revealed' : 'refused';
			case 'season_closed':
				return mode === 'add' ? 'closed' : mode === 'edit' ? 'stopped' : 'refused';
			case 'season_past':
				return 'refused';
			case 'duplicate_question':
				return 'duplicate';
			case 'too_many_questions':
				return 'too_many';
			case 'question_locked':
				return 'locked';
			case 'last_question':
				return 'last_question';
			case 'question_holds_last_visible_answer':
				return 'holds_last_answer';
			case 'invalid_question_text':
				return 'invalid_text';
			case 'question_text_blocked':
				return 'blocked';
			default:
				return 'refused';
		}
	}

	/** 요청 하나. 성공이면 시즌을 바꾼다. 거절은 코드를 줄 쪽 말로, 시즌이 바뀐 거절이면 다시 받는다 */
	async function call(req: () => Promise<ManageResult>, mode: 'add' | 'edit' | 'other' = 'other'): Promise<ContributeResult> {
		if (busy) return { ok: false, kind: 'failed' };
		busy = true;
		const res = await req();
		busy = false;
		nowMs = Date.now();
		if (res.kind === 'ok') {
			s = res.season;
			return { ok: true };
		}
		if (res.kind === 'unauthorized') {
			onunauthorized();
			return { ok: false, kind: 'unauthorized' };
		}
		if (res.kind === 'refused') {
			if (['season_revealed', 'season_closed', 'season_past', 'question_locked'].includes(res.code)) void reload();
			return { ok: false, kind: failOf(res.code, mode) };
		}
		return { ok: false, kind: 'failed' };
	}

	async function listAdd(zone: ZoneWire, text: string): Promise<ContributeResult> {
		const before = new Set(s.questions.map((q) => q.id));
		const res = await call(() => addQuestion(s.id, { text, zone }, account), 'add');
		if (!res.ok) return res;
		return { ok: true, questionId: s.questions.find((q) => !before.has(q.id))?.id };
	}

	/** 바뀐 키만 보낸다: `{text}`, `{zone}`, `{text, zone}` 가운데 하나 */
	function listSave(id: string, patch: { text?: string; zone?: ZoneWire }): Promise<ContributeResult> {
		const { text, zone } = patch;
		if (text !== undefined && zone !== undefined) return call(() => patchQuestion(s.id, id, { text, zone }, account), 'edit');
		if (text !== undefined) return call(() => patchQuestion(s.id, id, { text }, account), 'edit');
		if (zone !== undefined) return call(() => patchQuestion(s.id, id, { zone }, account), 'edit');
		return Promise.resolve({ ok: true });
	}

	/** 구역 안 toIndex번(0부터)으로. 서버는 그 구역의 보이는 질문 가운데 1부터 센다. 글·구역은 보내지 않는다 */
	const listMove = (id: string, toIndex: number): Promise<ContributeResult> =>
		call(() => patchQuestion(s.id, id, { zone_index: toIndex + 1 }, account), 'edit');

	/** 보관: 열린 시즌이면 "되돌리기" 토스트, 닫힌·지난 시즌이면 글만 */
	async function listArchive(id: string): Promise<ContributeResult> {
		const res = await call(() => patchQuestion(s.id, id, { archived: true }, account));
		if (!res.ok) return res;
		archivedId = canUnarchive ? id : null;
		undoKey += 1;
		undoToast = { text: m.archived, key: undoKey, undo: canUnarchive };
		return res;
	}

	async function listDelete(id: string): Promise<ContributeResult> {
		const res = await call(() => deleteQuestion(s.id, id, account));
		if (res.ok) showNotice(m.deletedQuestion);
		return res;
	}

	/** "보관한 질문" 묶음의 "다시 보이기"(열린 시즌만) */
	async function unarchive(q: OwnedQuestion) {
		const res = await call(() => patchQuestion(s.id, q.id, { archived: false }, account));
		showNotice(res.ok ? m.unarchived : res.kind === 'too_many' ? m.archiveThirty : res.kind === 'failed' ? commonMessages.serverLine : m.refused);
	}

	async function undoArchive() {
		const id = archivedId;
		if (!id || busy) return;
		dropUndo();
		const res = await call(() => patchQuestion(s.id, id, { archived: false }, account));
		if (res.ok) list?.focusRowById(id);
		else showNotice(res.kind === 'too_many' ? m.archiveThirty : res.kind === 'failed' ? commonMessages.serverLine : m.refused);
	}

	const questionRows = $derived(
		visible.map((q): ListRow => {
			const textOk = questionEditable(s, q, nowMs) && q.addedByNickname === null;
			return {
				id: q.id,
				text: q.text,
				zone: q.zone ?? 'present',
				note: q.addedByNickname ? contributeMessages.by(q.addedByNickname) : null,
				kind: 'owner',
				textEditable: textOk,
				zoneEditable: rules.addQuestions,
				lockReason: textOk
					? null
					: revealed
						? m.lockedRevealed
						: s.closed
							? m.lockedClosed
							: q.addedByNickname
								? m.lockedAdded
								: m.lockedAnswered,
				action: q.hasAnswers ? 'archive' : 'delete',
				actions: ['archive', 'delete'],
				archiveNote: s.closed || passed ? m.archiveLineClosed : m.archiveLine,
				deleteLine: q.hasAnswers ? m.deleteQuestionLine : m.deleteQuestionLineEmpty,
				movable: rules.addQuestions
			};
		})
	);
	const listHint = $derived(
		!rules.addQuestions ? m.listHintClosed : finePointer() ? m.listHintMouse : m.listHintTouch
	);

	// --- 닫기·다시 열기·지우기(10-C) ---
	async function confirmClose() {
		if (busy) return;
		busy = true;
		const res = await closeSeason(s.id, account);
		busy = false;
		if (res.kind === 'ok') {
			sheet = null;
			showNotice(m.closed, { next: true });
			onclosed();
		} else if (res.kind === 'unauthorized') onunauthorized();
		else error = res.kind === 'refused' ? m.refused : failLine(res);
	}

	async function reopen() {
		if (busy) return;
		busy = true;
		const res = await reopenSeason(s.id, account);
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
		const res = await deleteSeason(s.id, account);
		busy = false;
		if (res.kind === 'deleted') {
			sheet = null;
			showNotice(m.deleted, { next: true });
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
		<BackHead label={m.info} onclick={() => (list ? list.leave(leaveQuestions) : leaveQuestions())} disabled={list?.isBusy() ?? false} sticky
			><h1>{m.questionsTitle}</h1></BackHead
		>
		<main class="body" class:toasting={undoToast !== null}>
			<p class="note">{listHint}</p>
			<QuestionRows
				bind:this={list}
				rows={questionRows}
				open={rules.addQuestions}
				canAdd={rules.addQuestions}
				draft={listDraft}
				onadd={listAdd}
				onsave={listSave}
				ondelete={listDelete}
				onarchive={listArchive}
				onmove={listMove}
				guardLast={() => visible.length <= 1}
				onlast={() => open({ kind: 'last' })}
				onfail={showNotice}
				busyOutside={busy}
				labels={{ addRow: cm.addQuestion, addRowName: cm.addRowName, add: cm.add, full: cm.thirty }}
			/>
			{#if archived.length > 0}
				<section class="zone" aria-labelledby="mz-archived">
					<h2 class="label" id="mz-archived">{m.archivedLabel}</h2>
					<ul class="qs">
						{#each archived as q (q.id)}
							<li class="arch">
								<span class="qt">{q.text}</span>
								{#if canUnarchive && visible.length < QUESTION_MAX}
									<button type="button" class="btn line sm" disabled={busy} onclick={() => unarchive(q)}
										>{m.unarchive}</button
									>
								{/if}
							</li>
						{/each}
					</ul>
					{#if canUnarchive && visible.length >= QUESTION_MAX}<p class="note">{m.archiveThirty}</p>{/if}
				</section>
			{/if}
		</main>
	{/if}
</div>

<ActionToast
	text={undoToast?.text ?? null}
	key={undoToast?.key}
	action={undoToast?.undo ? { label: cm.undo, onclick: undoArchive } : undefined}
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
{:else if sheet?.kind === 'last'}
	<Sheet size="fit" focusTitle title={m.lastTitle} onclose={close}>
		<div class="sb">
			<p class="lead">{m.lastLine}</p>
			<div class="pair">
				<button type="button" class="btn line" onclick={toDeleteSeason}>{m.toDeleteSeason}</button>
				<button type="button" class="btn line" onclick={close}>{m.keep}</button>
			</div>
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
	.bottom {
		display: flex;
		justify-content: center;
		padding-top: 8px;
	}
	.pair {
		display: flex;
		gap: 8px;
	}
	.pair .btn {
		flex: 1;
		min-width: 0;
		height: auto;
		min-height: 48px;
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.qs {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 10px;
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
