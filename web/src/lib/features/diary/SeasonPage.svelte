<!--
  다이어리 시즌 안 화면(flows 11절 "다이어리 두 단계"·"시즌 안 화면 공통" #568). `/diary/{시즌 id}`. 그 시즌의 내 답만.
  - 머리: `SeasonHead`(← 줄 + 꽉 찬 띠: 시즌 이름 + 공개일 줄, 끝에 꼬리표 "답 받기 멈춤"/"지운 시즌"). 공개일 줄 맨 오른쪽 끝에 그 시즌 마당으로 가는 글자 링크 "마당 보기"(#544, 12-17 대표 결정 "공개일과 같은 줄의 맨 오른쪽"이 Q11-480d A를 바꿈. ← 머리 줄에는 두지 않는다).
    `invite_code`가 문자열이면 `<a href="/i/{code}">`, null(지운 시즌)이면 길이 없다(빈 자리도 없다). 누르기 전에는 /invites/* 요청이 없다(preload 끔).
  - 답 목록: `features/answer` `AnswerList`(목록 카드 + 한 장 화면 + 답마다 한마디, #568). ⋯ 메뉴는 목록 카드와 한 장 모두.
  - 불러오기: 시즌 목록 화면에서 눌러 왔으면 받은 것(`store.svelte.ts`)을 그대로 쓴다. 주소로 바로 열면 처음부터 limit 50으로 받아 그 시즌 id를 찾고 찾으면 멈춘다.
    내 다이어리에 없는 시즌(틀린 id, 남의 시즌, 내 답을 모두 지운 시즌)이면 같은 토스트와 함께 시즌 목록 화면으로 바꾼다(기록을 남기지 않음).
  - 동작: ⋯ → 작은 메뉴(`AnswerMenu`) → 고치기(같은 종이 글쓰기) / 나만 보기(가운데 확인 창) / 다시 남기기(확인 없음) / 지우기(가운데 확인 창).
    마지막 보이는 답(공개 전후)의 나만 보기·지우기는 창 없이 토스트(화면이 센다). 서버 거절(409·404)은 토스트 + 이 시즌을 다시 받기.
    연 채 시즌이 닫혀 409 season_closed도 같다("이 시즌은 답 받기를 멈췄어요.", #360). 연 채 질문이 보관·지워져 409 question_archived·question_deleted도 같다("이 질문은 이제 없어요.", #385).
    글쓰기에서 받으면 글쓰기와 글을 남기고 문장만 보인다. 닫힌 시즌의 답은 고치기 줄이 없다(#426). 글쓰기를 연 사이 시즌이 닫히면 토스트 + 같은 글쓰기가 읽기 전용(서버 본문)으로 바뀐다.
    일반 실패는 창에 머문다(다시 남기기는 토스트).
    지우기 확인 창의 한 줄은 공용 `DeleteJudge`(#525, 마당 내 답 읽기와 같다): 공개 후 한마디가 있으면 한마디 문장, 한마디 판정이 끝나야 보낸다(실패면 창에 머문다).
  - 그 시즌의 마지막 답을 지우면 토스트 뒤 시즌 목록 화면으로 간다(그 줄은 없다).
  남의 답·닉네임·개수를 받지도 그리지도 않는다. 이 화면은 초대 코드 요청을 하지 않는다(코드는 /me/diary 응답에 있다). 아래 탭은 부르는 쪽(routes)이 둔다.
-->
<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { beforeNavigate, goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { AnswerList, PaperWriter, answerKey, answerMessages, answerSends, discardSent, drafts, type ListAnswer, type Send } from '#lib/features/answer/index.js';
	import { loginTicket, markLoggedOut } from '#lib/features/auth/index.js';
	import { SeasonHead, keepsakeLine } from '#lib/features/azit/index.js';
	import { bindAccount } from '#lib/features/auth/index.js';
	import { yardLinkClick } from '#lib/features/yard/index.js';
	import ScreenDots from '#lib/ui/ScreenDots.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import Offline from '#lib/ui/Offline.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { finishNotice, lendNotice, notice as carried, showNotice } from '#lib/ui/notice/notice.svelte.js';
	import AnswerMenu from './AnswerMenu.svelte';
	import DeleteWindow from './DeleteWindow.svelte';
	import { DeleteJudge } from './delete-judge.svelte';
	import PrivateWindow from './PrivateWindow.svelte';
	import { deleteDiaryAnswer, patchDiaryAnswer, type ActionResult } from './api';
	import { messages } from './messages';
	import {
		findAnswer,
		isLastVisible,
		isQuestionGone,
		refusalText,
		rowLabelsOf,
		rowsOf,
		seasonTag,
		showsPrivateTag,
		type Found,
		questionStateTag,
		type Row
	} from './model';
	import { diary } from './store.svelte';

	/** 세션이 끝났다(401): 부르는 쪽이 웹 첫 주소로 보낸다 */
	let { seasonId, onunauthorized }: { seasonId: string; onunauthorized: () => void } = $props();
	// 이 화면을 연 계정(#755). 답 고치기·지우기는 이 계정으로만 보낸다
	const account = bindAccount();

	/** 쓰던 글 저장 자리(drafts의 code 칸). 마당의 초대 코드와 겹치지 않는 이름 */
	const DRAFT_CODE = 'diary';

	/** 다른 화면의 쓰기 뒤 낡은 시즌은 새로 받을 때까지 그리지 않는다(불러오는 중, 03 "늦은 결과"): 옛 본문을 보이거나 고치게 하지 않는다 */
	const season = $derived(diary.outdated(seasonId) ? undefined : diary.season(seasonId));
	// --- 토스트 ---
	let toast = $state<{ text: string; key: number; lent?: number } | null>(null);
	let toastKey = 0;
	/** 이 화면이 아직 있다. 떠난 뒤 온 응답은 이동하지 않고 토스트만 한다: 응답이 온 때 있는 화면이 한 번 보인다(`showNotice`, #454) */
	let alive = true;
	onDestroy(() => (alive = false));
	function say(text: string) {
		// 떠났거나 앞 토스트가 아직 보이면 온 차례로 담는다: 앞 토스트가 스스로 사라지는 끝남 신호에 이어서 보인다(`ui/notice`, #454)
		if (!alive || toast !== null) {
			showNotice(text);
			return;
		}
		toastKey += 1;
		toast = { text, key: toastKey };
	}
	/** 시즌 목록 화면으로 넘기는 토스트(`handOff`)를 이 화면이 먼저 받지 않게 한다 */
	let handingOff = false;
	function handOff(text: string) {
		handingOff = true;
		showNotice(text);
		toList(false);
	}
	// 다른 화면(떠난 시즌 안 화면의 늦은 응답 등)이 남긴 토스트
	$effect(() => {
		// 자기 토스트가 비었을 때 하나씩 받는다(앞 글이 스스로 사라지는 끝남 신호에 이어서, #454)
		if (handingOff || toast !== null || carried.text === null) return;
		const l = lendNotice();
		if (l) {
			toastKey += 1;
			toast = { text: l.text, key: toastKey, lent: l.lent };
		}
	});

	// --- 목록으로 ---
	// 시즌 목록 화면으로 가는 길이면 목록이 받은 것을 그대로 쓴다(바뀐 것이 있을 때만 다시 받는다). 메뉴만 닫는 뒤로 가기는 세지 않는다
	beforeNavigate(({ to, type }) => {
		if (type === 'popstate' && diary.menuOpen) return;
		diary.reuse = to?.route.id === '/diary';
	});

	/** 시즌 목록 화면으로 간다. 시즌 목록에서 왔으면 기록을 되돌리고, 아니면(주소로 바로 엶) 목록 주소로 바꾼다 */
	function toList(replace: boolean) {
		diary.reuse = true;
		// 한 장 화면이 열려 있으면 기록이 하나 더 쌓여 있다(#568)
		if (diary.fromList && !replace) history.go(page.state.answerPage !== undefined ? -2 : -1);
		else void goto(resolve('/diary'), { replaceState: true });
	}

	/** 이 시즌이 내 다이어리에 없다: 시즌 목록 화면 + 토스트(방금 띄운 문장이 있으면 그 문장) */
	function gone() {
		closeOverlay();
		if (!alive) return; // 떠난 화면은 옮기지 않는다(#454)
		handingOff = true;
		// 빌린 글이면 목록에 그대로 남아 있어 시즌 목록 화면이 이어 보인다(다시 담지 않는다)
		if (toast?.lent === undefined) showNotice(toast?.text ?? messages.seasonMissing);
		toast = null;
		toList(true);
	}

	// --- 불러오기 ---
	async function boot(id: string) {
		if (diary.season(id)) return;
		diary.refreshOnReturn = false; // 처음 받는 것이 곧 다시 받는 것이다
		const r = await diary.fetchSeason(id);
		if (r === 'login') onunauthorized();
		else if (r === 'missing') gone();
	}
	$effect(() => {
		const id = seasonId;
		untrack(() => void boot(id));
	});

	// 받아 둔 이 시즌이 낡았다(연 때, 또는 열어 둔 채 다른 화면의 성공을 들음): 다시 받는다. 받지 못하면 저장소가 실패 모양으로 둔다(효과는 다시 돌지 않는다)
	$effect(() => {
		if (diary.season(seasonId) && diary.outdated(seasonId)) untrack(() => void reload());
	});

	// 마당에서 돌아왔다(#544): 받아 둔 시즌이 있으면 화면을 그대로 두고 서버에서 다시 받는다(보던 자리를 잃지 않게). 시즌이 없어졌으면 목록으로(gone)
	$effect(() => {
		if (!diary.refreshOnReturn || !season) return;
		untrack(() => {
			diary.refreshOnReturn = false;
			void reload();
		});
	});

	/** 서버가 받지 않은 뒤 이 시즌을 다시 받는다(처음부터 limit 50, 찾으면 멈춘다) */
	async function reload() {
		const r = await diary.fetchSeason(seasonId);
		if (!alive) return;
		if (r === 'login') onunauthorized();
		else if (r === 'missing') gone();
	}

	// --- 확인 창 ---
	type Overlay = { kind: 'private' | 'delete'; id: string; fromWriter?: boolean };
	let overlay = $state<Overlay | null>(null);
	/** 보내는 요청의 목록(#454). 키는 답 id. 요청 하나가 자기 항목만 바꾸고 지운다: 늦게 누른 요청이 앞 요청의 막음을 덮거나 풀지 않는다 */
	const ledger = answerSends;
	/** 이 화면이 낸 요청의 표(떠났다 돌아온 화면과 나눈다) */
	const me = { patchesDiary: true };
	const keyOf = (id: string | undefined) => (id === undefined ? null : answerKey(id, ''));
	const busyOn = (id: string | undefined) => ledger.busy(keyOf(id));
	const sendingOn = (id: string | undefined) => ledger.sending(keyOf(id));
	const idOfKey = (key: string) => key.slice(2);
	// 앞 화면이 낸 요청이 성공했다(떠났다 돌아온 화면): 그 답의 열린 글쓰기·창을 닫는다. 목록은 전역 저장소가 이미 맞췄다
	let seenDone = answerSends.done?.n ?? 0;
	$effect(() => {
		const d = answerSends.done;
		untrack(() => {
			if (!d || d.n <= seenDone) return;
			seenDone = d.n;
			if (d.owner === me || d.ticket !== loginTicket() || !d.key.startsWith('a:')) return;
			// 마당에서 보낸 요청이 성공했다: 열린 그 답의 것을 닫는다. 목록은 저장소가 낡은 것으로 두고 위 효과가 다시 받는다
			const id = idOfKey(d.key);
			if (overlay?.id === id) closeOverlay();
			if (writerFor(id)) closeWriter();
		});
	});
	// 마당·앞 화면이 낸 요청을 서버가 거절했다: 시즌 모양을 맞추고, 지워진 답의 바뀐 글 없는 글쓰기는 닫는다(#454). 토스트는 낸 화면이 띄운다
	let seenRefused = answerSends.refused?.n ?? 0;
	$effect(() => {
		const r = answerSends.refused;
		untrack(() => {
			if (!r || r.n <= seenRefused) return;
			seenRefused = r.n;
			if (r.owner === me || r.ticket !== loginTicket() || !r.key.startsWith('a:')) return;
			const id = idOfKey(r.key);
			const found = findAnswer(diary.seasons, id);
			if (!found) return;
			if (r.error === 'season_closed') diary.markClosed(found.season.id);
			else if (r.error === 'season_past') diary.markPast(found.season.id);
			else if (r.error === 'not_found') {
				if (overlay?.id === id) closeOverlay();
				if (writerFor(id) && !holdsWork) closeWriter();
				diary.outdate();
			}
		});
	});
	let sheetFailure = $state<string | null>(null);

	const target = $derived<Found | null>(overlay ? findAnswer(diary.seasons, overlay.id) : null);

	// 다시 받은 목록에서 그 답이 없어졌으면 창을 닫는다
	$effect(() => {
		if (overlay && !target) overlay = null;
	});

	/** 확인 창의 기념품 줄(#513): 창을 열 때 `GET /me/azit`로 판정한다. 받지 못하면 줄 없이 창 그대로 */
	let keepsakeExtra = $state<string | null>(null);
	let lineToken = 0;
	/** 지우기 확인 창의 한 줄 판정(#525): 한마디 + 기념품. 마당 내 답 읽기와 같은 함수 */
	const judge = new DeleteJudge();

	function openOverlay(kind: Overlay['kind'], id: string, fromWriter = false) {
		sheetFailure = null;
		keepsakeExtra = null;
		overlay = { kind, id, fromWriter };
		const mine = (lineToken += 1);
		if (kind === 'delete') {
			judge.start(id, findAnswer(diary.seasons, id)?.season.revealed === true);
			return;
		}
		judge.reset();
		void keepsakeLine(id, kind).then((line) => {
			// 그사이 창을 닫았거나 다른 창을 열었으면 버린다
			if (mine === lineToken) keepsakeExtra = line;
		});
	}
	function closeOverlay() {
		lineToken += 1;
		judge.reset();
		overlay = null;
		sheetFailure = null;
		keepsakeExtra = null;
	}
	const openerOf = (id: string) => () => document.querySelector<HTMLElement>(`[data-answer-id="${id}"]`);

	// --- 종이 글쓰기(고치기) ---
	type WriterInit = { found: Found; body: string };
	let writer = $state<WriterInit | null>(null);
	let failedBand = $state(false);
	/** 실패 띠의 글(응답을 받지 못한 때 "…확인하지 못했어요"). `null`이면 글쓰기 모양별 지금 문장 */
	let failedText = $state<string | null>(null);
	const writerOpen = $derived(page.state.writer !== undefined && writer !== null);
	/** 글쓰기가 열린 동안 새로 그려진 뒤 화면(다시 받기 실패 화면)은 `inertBehind`가 지난 뒤라 여기서 막는다. 먼저 있던 화면은 글쓰기가 막는다 */
	function behindWriter(node: HTMLElement) {
		if (!untrack(() => writerOpen)) return;
		node.inert = true;
		$effect(() => {
			if (!writerOpen) node.inert = false;
		});
	}
	/** 열린 글쓰기의 답이 보내는 중(또는 기다리는 중)이다. 다른 답의 글쓰기는 글을 받고 ×도 된다 */
	const writerBusy = $derived(writerOpen && busyOn(writer?.found.answer.id));
	const writerSending = $derived(writerOpen && sendingOn(writer?.found.answer.id));
	const writerKind = $derived.by(() => {
		const k = writerBusy ? ledger.kind(keyOf(writer?.found.answer.id)) : null;
		return k === null || k === 'delete' ? null : (k as 'edit' | 'save_private' | 'make_private' | 'leave_again');
	});
	/** 그 답의 글쓰기가 이 화면에 지금 열려 있다. 화면을 떠났거나 다른 답의 글쓰기가 열려 있으면 아니다 */
	const writerFor = (id: string) => alive && writerOpen && writer?.found.answer.id === id;
	// 글쓰기가 닫혔는데 초점이 문서 바탕으로 떨어졌다(열었던 메뉴 줄이 사라졌다): 그 답의 ⋯로 돌려준다(#293)
	let wasWriterOpen = false;
	let lastWriterAnswer = '';
	$effect(() => {
		const open = writerOpen;
		const id = writer?.found.answer.id ?? '';
		untrack(() => {
			if (open) lastWriterAnswer = id;
			if (wasWriterOpen && !open) {
				const target = lastWriterAnswer;
				void tick().then(() => {
					const a = document.activeElement;
					if (a === null || a === document.body)
						document.querySelector<HTMLElement>(`[data-answer-id="${target}"].dm-more`)?.focus({ preventScroll: true });
				});
			}
			wasWriterOpen = open;
		});
	});

	// 글쓰기 위 확인 창은 글쓰기가 닫히면(뒤로 가기 포함) 같이 닫는다
	$effect(() => {
		if (!writerOpen && overlay?.fromWriter) closeOverlay();
	});

	// 글쓰기에서 질문이 없어졌다는 거절(409 question_archived·question_deleted)을 받았다: 글쓰기를 닫을 때 한 번 다시 받는다(#397)
	let refusedInWriter = false;
	$effect(() => {
		if (!writerOpen && refusedInWriter) {
			refusedInWriter = false;
			void reload();
		}
	});

	async function openWriter(found: Found) {
		const draft = await (await drafts()).load({ code: DRAFT_CODE, questionId: found.answer.questionId });
		if (!alive) return;
		// 이미 닫힌·지난 시즌은 서버의 내 답으로 연다(남은 고치던 글은 채우지 않는다)
		const locked = found.season.isClosed || found.season.isPast;
		writer = { found, body: locked ? found.answer.body : (draft?.body ?? found.answer.body) };
		typed = writer.body;
		ownRefused = false;
		failedBand = false;
		void pushState('', { writer: { questionId: found.answer.questionId } });
	}

	function closeWriter() {
		if (page.state.writer !== undefined) history.back();
	}

	function writerFound(): Found | null {
		return writer ? findAnswer(diary.seasons, writer.found.answer.id) : null;
	}

	/** 글쓰기의 시즌이 닫혔다: 읽기 전용(#426). 연 사이 닫히면 다시 받은 뒤 참이 된다 */
	const seasonClosed = $derived(writer ? (writerFound()?.season.isClosed ?? writer.found.season.isClosed) : false);
	/** 입력칸 글. 바뀐 글이 있는 글쓰기는 다른 답의 거절·새 값으로 읽기 전용이 되지 않는다. 자기 저장의 거절(`ownRefused`)에서만 된다(flows 03, #454) */
	let typed = $state('');
	let ownRefused = $state(false);
	const holdsWork = $derived(writer !== null && !ownRefused && typed !== writer.found.answer.body);
	const writerClosed = $derived(seasonClosed && !holdsWork);

	/** 글쓰기의 시즌이 지난 시즌이다(#293): 읽기 전용. 연 사이 지나면 거절·다시 받기 뒤에 참이 된다 */
	const writerPast = $derived((writer ? (writerFound()?.season.isPast ?? writer.found.season.isPast) : false) && !holdsWork);

	// --- 요청 결과 ---
	/**
	 * 서버가 받지 않는 요청(그 답 `id`의 것): 그 답의 열린 것을 닫고 토스트 + 이 시즌 다시 받기(분기표 3).
	 * 다른 답의 글쓰기·창은 건드리지 않는다. 화면을 떠났으면 옮기거나 닫지 않고 토스트만 한다(#454)
	 */
	function refused(code: Parameters<typeof refusalText>[0], id: string, sentWriter: WriterInit | null = writer) {
		// 다시 연 같은 답의 글쓰기에 바뀐 글이 있으면 앞 요청의 거절은 그 글쓰기의 것이 아니다(#454). 자기 "저장"의 거절에서 바뀐다
		const reopenedWithWork =
			writer !== sentWriter && holdsWork && (code === 'season_past' || code === 'season_closed' || code === 'not_found');
		const here = writerFor(id) && !reopenedWithWork;
		const windowHere = alive && overlay?.id === id;
		if (!alive) {
			// 시즌이 닫히거나 지난 시즌이 된 것은 받아 둔 값에 맞춰 둔다(화면은 옮기지 않는다)
			const sid = findAnswer(diary.seasons, id)?.season.id ?? seasonId;
			if (code === 'season_closed') diary.markClosed(sid);
			if (code === 'season_past') diary.markPast(sid);
			if (code === 'not_found') diary.outdate();
			say(code === 'season_closed' ? answerMessages.seasonClosedWhileWriting : refusalText(code));
			return;
		}
		// 글쓰기에서 질문이 없어졌다: 글쓰기와 글을 남기고 문장만 보인다(flows 3). 확인 창에서 온 것은 아래대로
		if (isQuestionGone(code) && here && !windowHere) {
			refusedInWriter = true;
			say(refusalText(code));
			return;
		}
		// 글쓰기를 연 사이 시즌이 닫힘: 글쓰기는 닫지 않고 읽기 전용으로 바꾼다(#426, 서버 본문, 쓰던 글은 기기에 남는다)
		if (code === 'season_closed' && here && (!windowHere || overlay?.fromWriter)) {
			if (windowHere) closeOverlay();
			ownRefused = true;
			// 다시 받지 못해도 그 시즌은 바로 닫힘으로 둔다(글쓰기가 고칠 수 있는 채로 남지 않게)
			diary.markClosed(writer?.found.season.id ?? seasonId);
			say(answerMessages.seasonClosedWhileWriting);
			void reload();
			return;
		}
		// 글쓰기를 연 사이 지난 시즌이 됨(#293): 같은 모양. 쓰던 글은 기기에 남고 다시 보내지 않는다
		if (code === 'season_past' && here && (!windowHere || overlay?.fromWriter)) {
			if (windowHere) closeOverlay();
			ownRefused = true;
			diary.markPast(writer?.found.season.id ?? seasonId);
			say(answerMessages.pastOnEdit);
			void reload();
			return;
		}
		// 글쓰기 아래 확인 창에서 마지막 보이는 답·혼자 시즌 거절: 확인 창만 닫고 글쓰기에 머문다(글 그대로, #425 C-414b)
		if ((code === 'last_visible_answer' || code === 'solo_season') && windowHere && overlay?.fromWriter && here) {
			closeOverlay();
			say(refusalText(code));
			void reload();
			return;
		}
		if (windowHere) closeOverlay();
		if (here) closeWriter();
		// 다른 답의 거절: 시즌의 모양은 다시 받지 못해도 바로 둔다
		const sid = findAnswer(diary.seasons, id)?.season.id ?? seasonId;
		if (code === 'season_closed') diary.markClosed(sid);
		if (code === 'season_past') diary.markPast(sid);
		say(refusalText(code));
		void reload();
	}

	/**
	 * 요청 하나의 결과를 다룬다(`h`: 그 요청의 항목. 마당과 같은 순서, #454):
	 * ① 누른 때와 로그인 표가 다르면 앞 계정의 응답이다: 아무것도 하지 않는다 ② 화면을 떠났으면 옮기지 않고 토스트만 ③ 그 답의 글쓰기·창이 열려 있으면 그 자리에, 아니면 토스트
	 */
	function settle(
		res: ActionResult,
		h: Send,
		ok: (r: Extract<ActionResult, { kind: 'done' }>) => void,
		failed: (unsure: boolean) => void,
		sentWriter: WriterInit | null = writer
	) {
		// 계정 거절 뒤 확인이 로그인 전으로 끝난 401(`checked`)은 표가 이미 바뀌었어도 이 화면의 401 줄로 간다(#755)
		if (!h.sameLogin() && !(res.kind === 'login' && res.checked === true)) return;
		if (res.kind === 'done') {
			ok(res);
			h.succeeded(); // 떠났다 돌아온 화면이 그 답의 열린 글쓰기를 닫게 알린다
		} else if (res.kind === 'login') {
			if (alive) onunauthorized();
			else {
				// 떠난 화면은 옮기지 않는다: 세션이 끝난 것만 적고 누른 일의 실패 문장을 그 뒤에 담는다(로그아웃 전에 담은 글은 버려지므로, #454)
				markLoggedOut();
				failed(false);
			}
		} else if (res.kind === 'refused') {
			h.refused(res.code);
			refused(res.code, idOfKey(h.key), sentWriter);
		}
		else failed(res.unsure);
	}

	/** 답 하나를 고치는 요청을 보낸다. 항목은 응답이 오면 바로 지운다(성공 뒤 글쓰기가 닫히는 것은 `wroteDone`) */
	async function run(id: string, p: Parameters<typeof patchDiaryAnswer>[1], before: string, kind: string) {
		const sentWriter = writer;
		const h = ledger.begin(keyOf(id)!, kind, me);
		h.leave();
		try {
			const res = await patchDiaryAnswer(id, p, before, account, () => h.arrived());
			return { res, h, sentWriter };
		} finally {
			h.end(); // 예외가 나도 항목을 끝낸다
		}
	}

	// --- 메뉴의 줄 ---
	/** 그 답의 요청이 나가 있는 동안 막는 줄(메뉴의 "고치기"는 글쓰기를 여는 것이라 막지 않는다) */
	const WRITES: readonly Row[] = ['private', 'delete', 'leave_again'];
	function pick(answerId: string, row: Row) {
		const t = findAnswer(diary.seasons, answerId);
		if (!t) return;
		const { season: s, answer } = t;
		// 그 답의 요청이 나가 있는 동안 다른 쓰기는 창도 열지 않는다(#454). 고치기는 글쓰기를 다시 연다(보내는 중 모양)
		if (WRITES.includes(row) && busyOn(answer.id)) return;
		if (row === 'edit') {
			void openWriter(t);
		} else if (row === 'private' || row === 'delete') {
			if (isLastVisible(s, answer)) say(messages.lastVisible);
			else openOverlay(row, answer.id);
		} else void leaveAgain(t);
	}

	/** 다시 남기기: 확인 없이 바로 보낸다. 실패하면 토스트 */
	async function leaveAgain(t: Found) {
		if (busyOn(t.answer.id)) return;
		const { res, h } = await run(t.answer.id, { is_private: false }, t.answer.body, 'leave_again');
		settle(
			res,
			h,
			(r) => {
				diary.patch(t.answer.id, { body: r.body, isPrivate: r.isPrivate });
				say(answerMessages.leftAgain);
			},
			(unsure) => say(unsure ? answerMessages.unsureSave : messages.leaveAgainFailed)
		);
	}

	async function confirmPrivate() {
		const t = target;
		if (!t || busyOn(t.answer.id)) return;
		const fromWriter = overlay?.fromWriter === true;
		sheetFailure = null;
		const { res, h, sentWriter } = await run(t.answer.id, { is_private: true }, t.answer.body, 'make_private');
		// 응답 전에 창이 닫혔을 수 있다(뒤로, #454): 이 창이 그 답의 창으로 아직 열려 있을 때만 창을 닫고 글쓰기를 닫는다
		const windowOpen = () => alive && overlay?.kind === 'private' && overlay.id === t.answer.id;
		settle(
			res,
			h,
			(r) => {
				diary.patch(t.answer.id, { body: r.body, isPrivate: r.isPrivate });
				if (windowOpen()) closeOverlay();
				if (fromWriter && writerFor(t.answer.id)) closeWriter();
				say(answerMessages.madePrivate);
			},
			(unsure) => {
				const line = unsure ? messages.privateUnsure : messages.privateFailed;
				if (windowOpen()) sheetFailure = line;
				else say(line);
			},
			sentWriter
		);
	}

	async function confirmDelete() {
		const t = target;
		if (!t || busyOn(t.answer.id)) return;
		sheetFailure = null;
		const sentWriter = writer;
		const h = ledger.begin(keyOf(t.answer.id)!, 'delete', me);
		// 누른 때 묶인 계정(#755). 한마디 판정을 기다린 뒤에 바뀐 묶음이 아니다
		const pressedAccount = account;
		let res: Awaited<ReturnType<typeof deleteDiaryAnswer>>;
		try {
			// 한마디 판정이 끝나야 보낸다(#525 Q3-525b B). 실패면 창에 머문다
			const ready = await judge.ready();
			if (ready.kind === 'stale') return;
			if (ready.kind === 'login') {
				if (!alive) return;
				closeOverlay();
				onunauthorized();
				return;
			}
			if (ready.kind === 'stay') {
				if (alive && overlay?.kind === 'delete' && overlay.id === t.answer.id) sheetFailure = ready.failure;
				return;
			}
			h.leave();
			res = await deleteDiaryAnswer(t.answer.id, pressedAccount, () => h.arrived());
		} finally {
			h.end(); // 어느 길로 끝나도(예외 포함) 자기 항목을 끝낸다
		}
		const windowOpen = () => alive && overlay?.kind === 'delete' && overlay.id === t.answer.id;
		settle(
			res,
			h,
			() => {
				const last = t.season.answers.length === 1;
				diary.remove(t.answer.id);
				if (windowOpen()) closeOverlay();
				// 그 시즌의 마지막 답이면 시즌 줄이 없어진다: 토스트와 함께 시즌 목록 화면으로. 떠난 화면은 옮기지 않고 토스트만(#454)
				if (last && alive) handOff(messages.deleted);
				else say(messages.deleted);
			},
			(unsure) => {
				const line = unsure ? messages.deleteUnsure : messages.deleteFailed;
				if (windowOpen()) sheetFailure = line;
				else say(line);
			},
			sentWriter
		);
	}

	// --- 글쓰기 머리·아래 줄 ---
	/** 고치기 모양: 혼자 시즌은 나만 보는 상태여도 표시 없이 보이는 답이라 같은 "남기기" 모양이고 전환 링크가 없다(#281 정함) */
	const writerMode = $derived(
		writer && !writer.found.season.isSolo && writer.found.answer.isPrivate ? ('private' as const) : ('edit' as const)
	);

	/** 글쓰기에서 보낸 일이 끝났다: 쓰던 글을 지우고 값을 넣고 시즌 안 화면으로 돌아와 토스트 */
	async function wroteDone(found: Found, r: { body: string; isPrivate: boolean }, text: string) {
		await discardSent({ code: DRAFT_CODE, questionId: found.answer.questionId }, r.body, found.answer.id);
		diary.patch(found.answer.id, r);
		// 응답 전에 뒤로 나갔다면(그 사이 다른 답의 글쓰기를 열었을 수 있다) 열린 글쓰기를 닫지 않는다(#454)
		if (writerFor(found.answer.id)) closeWriter();
		say(text);
	}

	async function hang(body: string) {
		const w = writer;
		if (!w || busyOn(w.found.answer.id)) return;
		failedBand = false;
		failedText = null;
		const { found } = w;
		const done = writerMode === 'private' ? answerMessages.savedPrivate : answerMessages.releft;
		const { res, h, sentWriter } = await run(found.answer.id, { body }, found.answer.body, writerMode === 'private' ? 'save_private' : 'edit');
		settle(res, h, (r) => void wroteDone(found, r, done), (unsure) => writerFailed(found.answer.id, unsure), sentWriter);
	}

	async function leaveAgainFromWriter(body: string) {
		const w = writer;
		if (!w || busyOn(w.found.answer.id)) return;
		failedBand = false;
		failedText = null;
		const { found } = w;
		// 지난 시즌은 본문을 고칠 수 없다(409 season_past): 본문 없이 {is_private: false}만 보낸다. 보이는 글은 서버의 내 답이다(#293)
		const { res, h, sentWriter } = await run(found.answer.id, writerPast ? { is_private: false } : { body, is_private: false }, found.answer.body, 'leave_again');
		settle(res, h, (r) => void wroteDone(found, r, answerMessages.leftAgain), (unsure) => writerFailed(found.answer.id, unsure), sentWriter);
	}

	/** 글쓰기에서 보낸 일이 하지 못했다: 그 글쓰기가 열려 있으면 띠, 뒤로 나갔거나 다른 답의 글쓰기를 열었으면 토스트(#454). 열린 다른 글쓰기는 건드리지 않는다 */
	function writerFailed(id: string, unsure: boolean) {
		const line = unsure ? answerMessages.unsureSave : answerMessages.failedSave;
		if (writerFor(id)) {
			failedText = unsure ? line : null;
			failedBand = true;
		} else say(line);
	}

	/** 글쓰기 아래 "나만 보기로 바꾸기": 마지막 보이는 답이면 토스트, 아니면 확인 창 */
	function privateFromWriter() {
		const f = writerFound();
		if (!f || busyOn(f.answer.id)) return;
		if (isLastVisible(f.season, f.answer)) say(messages.lastVisible);
		else openOverlay('private', f.answer.id, true);
	}

	const tag = $derived(season ? seasonTag(season) : null);
	const day = $derived(season ? dayLabel(season.revealAt) : '');

	/** 목록 카드·한 장 화면에 넘기는 모양. 한마디를 부르는 답은 공개 후, 지운 시즌이 아님, 보이는 질문의 답(flows 11 "한마디를 부르는 답") */
	const items = $derived<ListAnswer[]>(
		season
			? season.answers.map((a) => {
					const chip = questionStateTag(a);
					return {
						id: a.id,
						questionText: a.questionText,
						body: a.body,
						createdAt: a.createdAt,
						isPrivate: a.isPrivate,
						tags: [...(showsPrivateTag(season, a) ? [messages.privateTag] : []), ...(chip ? [chip] : [])],
						commentable: season.revealed && !season.isDeleted && a.questionState === 'visible',
						isMine: true,
						authorNickname: ''
					};
				})
			: []
	);
</script>

{#snippet cardMenu(a: ListAnswer)}
	{@const f = season ? findAnswer([season], a.id) : null}
	{#if f}
		<AnswerMenu answerId={a.id} rows={rowsOf(f.season, f.answer)} labels={rowLabelsOf(f.season)} blocked={(row: Row) => WRITES.includes(row) && busyOn(a.id)} onpick={(row: Row) => pick(a.id, row)} />
	{/if}
{/snippet}

{#snippet tags()}
	{#if tag === 'deleted'}<span class="status-chip">{messages.deletedSeason}</span>
	{:else if tag === 'closed'}<span class="status-chip">{messages.closedSeason}</span>{/if}
{/snippet}

{#snippet dayEnd()}
	{#if season?.inviteCode}
		<a
			class="yard"
			href={resolve('/i/[code]', { code: season.inviteCode })}
			data-sveltekit-preload-data="off"
			data-sveltekit-preload-code="off"
			aria-label={messages.toMadangLabel(season.title)}
			onclick={(e) => yardLinkClick(e, season?.inviteCode ?? '', { kind: 'diary' })}>{messages.toMadang}</a
		>
	{/if}
{/snippet}

{#snippet pageHead()}
	<span class="hn">{season?.title ?? ''}</span>
{/snippet}

{#snippet beforeNote()}
	{#if season && !season.revealed && !season.isDeleted}
		<p class="note">{season.isSolo ? messages.beforeNoteSolo(day) : messages.beforeNote(day)}</p>
	{/if}
{/snippet}

{#if !season && diary.status === 'failed'}
	<div {@attach behindWriter}>
		<Offline
			title={messages.loadFailedTitle}
			reason={diary.failure}
			line={messages.loadFailedLine}
			onretry={() => void (diary.season(seasonId) ? reload() : boot(seasonId))}
		/>
	</div>
{:else}
	<div class="screen surface-paper paper-screen" {@attach behindWriter}>
		<SeasonHead
			backLabel={messages.backToList}
			onback={() => toList(false)}
			title={season?.title ?? null}
			day={season ? (season.revealed ? messages.revealDone(day) : messages.revealPlanned(day)) : ''}
			{tags}
			dayEnd={season?.inviteCode ? dayEnd : undefined}
			bandMin={90}
		/>
		{#if season}
			<main>
				<AnswerList {items} {pageHead} menu={cardMenu} note={beforeNote} />
			</main>
		{:else}
			<ScreenDots delay={400} />
		{/if}
	</div>
{/if}

{#if overlay && target}
	{#if overlay.kind === 'private'}
		<PrivateWindow
			extra={keepsakeExtra}
			busy={busyOn(overlay.id)}
			sending={sendingOn(overlay.id)}
			revealed={target.season.revealed}
			failure={sheetFailure}
			onconfirm={() => void confirmPrivate()}
			onclose={closeOverlay}
			opener={overlay.fromWriter ? undefined : openerOf(overlay.id)}
		/>
	{:else}
		<DeleteWindow
			line={judge.line}
			extra={judge.extra}
			busy={busyOn(overlay.id)}
			sending={sendingOn(overlay.id)}
			failure={sheetFailure}
			onconfirm={() => void confirmDelete()}
			onclose={closeOverlay}
			opener={openerOf(overlay.id)}
		/>
	{/if}
{/if}

{#if writerOpen && writer}
	{#key `${writer.found.answer.id}:${writerClosed}`}
		<PaperWriter
			code={DRAFT_CODE}
			seasonTitle={writer.found.season.title}
			question={{
				id: writer.found.answer.questionId,
				position: 0,
				text: writer.found.answer.questionText,
				phase: writer.found.answer.phase
			}}
			initialBody={writerClosed || writerPast ? (writerFound()?.answer.body ?? writer.found.answer.body) : writer.body}
			baseAnswerId={writer.found.answer.id}
			mode={writerMode}
			failed={failedBand}
			failedText={failedText}
			busy={writerBusy}
			sending={writerSending}
			busyKind={writerKind}
			noSwitch={writer.found.season.isSolo}
			closed={writerClosed}
			past={writerPast}
			onclose={closeWriter}
			onbody={(body: string) => (typed = body)}
			onhang={(body: string) => void hang(body)}
			onprivate={privateFromWriter}
			onleaveagain={(body: string) => void leaveAgainFromWriter(body)}
			onnotice={say}
		/>
	{/key}
{/if}

<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => {
		if (toast?.lent !== undefined) finishNotice(toast.lent);
		toast = null;
	}} />

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	main {
		padding: 14px var(--pad) 0;
	}
	.hn {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* 공개일 줄 맨 오른쪽 마당 길(#544). 색은 화면 바탕이 정한 --tx-link(.surface-theme에서 --on-bg). 누름 영역 48px는 두고 줄 높이만 24px: 박스를 줄 윗면(시즌 이름 아래 2px 틈 안)에 맞추고 아래로 내민다. 시즌 이름과 겹치지 않는다(yard-link 인수 테스트) */
	.yard {
		display: inline-flex;
		align-items: flex-start;
		min-height: 48px;
		padding: 0 12px;
		font: var(--t-button-s);
		line-height: 24px;
		color: var(--tx-link);
		text-decoration: underline;
		text-underline-offset: 3px;
		white-space: nowrap;
		flex: none;
		margin-right: -12px;
		margin-block: -2px -22px;
	}
	/* 공개 전 안내 한 줄(목록 맨 위) */
	.note {
		margin-bottom: 12px;
		font: var(--t-note);
		color: var(--tx-sub);
	}
</style>
