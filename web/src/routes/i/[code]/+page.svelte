<!--
  초대 링크 → 마당(flows 1-A·2·3·4절, design/current/flow-01-entry.md·flow-02-before.md "흐름과 탭 수", web-client.md 3-3).
  이 페이지는 불러오기와 조립만 한다. 규칙은 features(season: 시즌·시즌 주인, yard: 마당·말풍선·반짝임·초대, answer: 시트·글쓰기·남기기·나만 보기,
  auth: 로그인)에 있다.
  기록(shallow routing, App.PageState): 마당 {} → 질문 시트 {sheet} → 글쓰기 {sheet, writer} → 로그인 시트 {sheet, writer, login}
  또는 나만 보기 확인 {sheet, writer, confirm}. 닫기는 history.back(). 해내면 쌓은 기록을 한 번에 돌아가 마당으로 온다.
  시즌 주인(#171): Yard의 head 자리에 OwnerHead를 끼운다(← | 이름 | 공유 | 관리, 혼자 시즌은 공유 없음). 공유는 초대 시트 {sheet: invite}.
  혼자 시즌은 GET /invites/{code}가 404라 로그인했으면 내 시즌(GET /seasons)에서 찾는다.
  공개 후(흐름 03 ①, #201): 기기 시계가 reveal_at을 지난 링크 시즌은 RevealedYard(얼굴 장식) + ReadSheet(읽기 시트)를 그린다.
  읽는 사람(볼 수 있는 계정)만 답 목록을 모두 받는다(loadSeasonAnswers). 함께하지 않은 사람은 답 목록을 부르지 않는다.
  넘겨보기 {flip}(②, AnswerFlip): 질문별·사람별·한 통씩. 시트에서 열면 읽기 시트를 그대로 둔 채 위에 얹는다(돌아오면 칸이 그대로).
  공개일 연출(③, #282): 읽는 사람이 viewer.reveal_seen이 false인 채 들어오면 마당 앞에 연출(RevealStage)을 끼운다(firstReveal, 기록을 쌓지 않아 뒤로 가기는 들어오기 전 화면).
  연 순간 본 기록(markRevealSeen)을 한 번 보낸다. 끝 장면(RevealEnd)의 "한 통씩 넘겨 읽기" → {flip: mixed}, "나중에" → 마당.
  처음 남긴 직후 연출(#411)은 {reveal} 기록 하나(뒤로 가기 = 마당 + 토스트 "남겼어요", 앞으로 가기로 다시 열지 않음).
  다시 보기는 읽기 시트 맨 아래 버튼 → {sheet, reveal} 기록 하나(뒤로 가기 = 읽기 시트, 본 기록 요청 없음).
  공개 후 읽기 시트의 로그인 링크(#262, flows 1-C): 로그인 전 함께하지 않은 사람의 읽기 시트에서 "그냥 로그인"(purpose 'login', 4-1부터) 로그인 시트를 연다. 기록은 {sheet, login}.
  끝나면 쌓은 기록을 돌아가 요약을 다시 받고, 읽는 사람이 연출을 안 봤으면 연출(토스트 없음), 아니면 토스트 "로그인했어요". 카카오는 시작한 곳이 이 마당(resumeKakaoLogin).
  새로 온 사람(함께하지 않던 사람)은 답을 처음 남긴 직후 요약을 다시 받아 연출을 연다(participants에서 나를 빼고 걸어오게 해 내 사람이 없어 안내·내 불빛 없음). 그때까지 "남겼어요" 토스트는 연출을 닫을 때 띄운다.

  기념품 도착 장면(#489, flows 8 Q8-1, features/azit `ArrivalScene`): 공개 후 그 시즌에서 함께한 사람(요약 is_participant)이 이 기기에 그 해 키(seen:keepsake-tree-{서울 해})가 없을 때 한 번.
  뜨는 때 셋: ① 한 통씩 넘겨 읽기 끝 장 "트리로 가기" ② 마당 머리 ←(시즌 목록으로)로 처음 나갈 때 ③ 공개 후 처음 남긴 직후(공개일 연출이 열리면 연출을 닫을 때, 연출을 가리지 않는다).
  키는 장면이 뜰 때 적고 적지 못하면 띄우지 않는다. 버튼 "이 자리에 두기" → /azit. 아지트 탭 설정이 꺼져 있으면 장면 없이 지금처럼 나간다.

  내 답 읽기·고치기(#479, flows 3절): "내 답"은 글쓰기를 읽기 모양으로 연다({sheet, writer: {view: 'read'}}). 글 칸을 눌러 연 입력칸은 기록을 만들지 않고, 글이 처음 바뀌면 기록 하나를 더 쌓는다(#691)
  ({view: 'edit'}, 뒤로 가기 = 확인 시트). 바뀐 글이 있는 고치기에서 ×·Esc·뒤로는 확인 시트 {confirm: 'discard'}(기록 하나)를 연다.
  이미 답이 있는 질문에 새 답을 남기려다 409 already_answered를 받으면(#458) 새 답 쓰기 그대로 띠 + "남긴 답 보기"를 보이고 PATCH는 보내지 않는다.

  카카오에서 돌아옴(#30, flows 4절 "돌아갈 곳"): 돌아온 주소가 넘긴 결과(takeKakaoHandoff)로 같은 기록(질문 시트 → 글쓰기 → 로그인 시트)을
  다시 쌓는다. 취소면 로그인 시트(문장 없음), 실패면 로그인 시트 + 카카오 실패 문장, 로그인했고 닉네임 전이면 닉네임 짓기, 아니면 쓰던 글(기기 저장)로 글쓰기 머리 버튼 동작(headAction)을 바로 한다.
-->
<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, beforeNavigate, goto, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		AnswerFlip,
		answerMessages,
		answerKey,
		answerSends,
		discardSent,
		type Send,
		doneNotice,
		draftExpired,
		isBlankAnswer,
		isUnsure,
		DiscardSheet,
		ReplaceSheet,
		DeleteTempSheet,
		drafts,
		loadSeasonAnswers,
		ReadSheet,
		type ReadAnswer,
		loadMyAnswers,
		PaperWriter,
		PrivateSheet,
		QuestionSheet,
		ZoneFold,
		RevealEnd,
		sendAnswer,
		upsertAnswer,
		writerModeOf,
		type AnswerAction,
		type AnswerResult,
		bodyLocked,
		type OwnAnswer,
		type WriterMode,
		onDraftsLogin
	} from '#lib/features/answer/index.js';
	import { AnswerMenu, DeleteJudge, DeleteWindow, deleteDiaryAnswer, diaryMessages, refusalText } from '#lib/features/diary/index.js';
	import {
		auth,
		authMessages,
		leavingForFirstAddress,
		setYardLogout,
		checkSession,
		recheckSession,
		awaitRunningCheck,
		isCheckRunning,
		type AuthStatus,
		loginTicket,
		onLogin,
		bindAccount,
		followAccount,
		LoginSheet,
		markLoggedOut,
		takeKakaoHandoff,
		hasKakaoLeaveHandoff,
		hasKakaoLoginDone,
		takeKakaoLoginHandoff
	} from '#lib/features/auth/index.js';
	import { ArrivalScene, claimKeepsakeScene, seoulYear } from '#lib/features/azit/index.js';
	import { onDestroy, onMount, tick, untrack } from 'svelte';
	import Loading from '#lib/ui/Loading.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import { SKY } from '#lib/scene/index.js';
	import {
		findMySeason,
		InviteSheet,
		isRevealedAt,
		OwnerHead,
		ownerYard,
		LinkError,
		loadInvite,
		loadViewer,
		markRevealSeen,
		normalizeInviteCode,
		pastChipText,
		revealDay,
		seasonMessages,
		changeContributed,
		contributeMessages,
		contributeQuestion,
		deadlineLine,
		deleteContributed,
		createListDraft,
		hasTypedText,
		resetListDraft,
		participantRows,
		QuestionList,
		type ContributeResult,
		type ZoneWire,
		type InviteSeason,
		type SeasonViewer,
		type ViewerResult,
		type LoadFailure,
		type SeasonQuestion
	} from '#lib/features/season/index.js';
	import { finishNotice, lendNotice, notice as carried, showNotice } from '#lib/ui/notice/notice.svelte.js';
	import {
		entryBubble,
		inviteBubbleSeen,
		inviteDue,
		inviteText,
		leaveToOrigin,
		noteYardNavigation,
		yardBackLabel,
		yardOrigin,
		type YardFrom,
		RevealedYard,
		EndedCard,
		RevealStage,
		revealedEntryBubble,
		startTour,
		tourPending,
		type CenterBubble,
		type TourKind,
		showsNewAnswerSparkle,
		sparklesMe,
		Yard,
		YardData,
		LetterWait,
		type MailboxLook,
		type MailboxView,
		yardMessages,
		type EntryBubble,
		type EntryChoice,
		type Layer,
		popsAbove,
		popsBelow,
		popsToYard,
		pushed,
		redrawnLength,
		stackOf,
		swapTop,
		Unwind
	} from '#lib/features/yard/index.js';
	import Toast from '#lib/ui/Toast.svelte';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import { commonMessages } from '#lib/ui/messages.js';

	type View = 'loading' | 'link_error' | 'load_failed' | 'yard';
	const SHEET_ID = 'questions';

	let view = $state<View>('loading');
	let failure = $state<LoadFailure>('server');
	let season = $state<InviteSeason | null>(null);
	/**
	 * 로그인한 계정에 따라 받는 값(요약·내 답·남의 답). 값마다 받을 때의 로그인 표가 붙어 있어 표가 다르면 로그인 전 모습으로 읽힌다.
	 * 쓰는 길은 `data`의 메서드뿐이다(#754)
	 */
	const data = new YardData({ loadViewer, loadMyAnswers, loadSeasonAnswers });
	const viewer = $derived(data.viewer);
	const myAnswers = $derived(data.myAnswers);
	/** [질문] 칸 불러오기(내 답 목록과 나만 보기 상태). failed면 시트에 2-6 */
	const answersState = $derived(data.answersState);
	let bubble = $state<EntryBubble>(null);
	/** 둘러보기(#462): 이번 진입에 띄울 판(시트가 닫히면 시작). tourOn: 떠 있다 */
	let tourKind = $state<TourKind | null>(null);
	let tourOn = $state(false);
	let tourStarting = false;
	/** 들어올 때 정한 공개 여부(공개일이 지났거나 지난 시즌, #201) */
	let revealedAtEntry = $state(false);
	/** 공개 후 읽을 수 있는 답(읽는 사람만, loadSeasonAnswers) */
	const readable = $derived(data.readable);
	/** 공개일 연출(③). 읽는 사람이 연출을 아직 보지 않았을 때 들어오면 마당 앞에 낀다(기록 없음). 다시 보기는 page.state.reveal */
	let firstReveal = $state(false);
	/** 새로 온 사람의 첫 연출이 끝날 때까지 미뤄 둔 토스트(시안 6-2C) */
	let heldNotice: string | null = null;
	/** 공개 후 마당 가운데 말풍선(첫 진입 안내) */
	let center = $state<CenterBubble | null>(null);
	/** 지난 시즌(서버 stage, #293). 웹이 날짜를 세지 않는다 */
	const past = $derived(season?.past === true || viewer?.seasonPast === true);
	/** 공개 후 모양으로 그린다(#201). 들어올 때의 값과 지난 시즌(서버 stage)에서 파생한다: 지난 시즌이면 공개된 것이다(#293) */
	const revealed = $derived(revealedAtEntry || past);
	/** 본문을 고칠 수 없다: 닫힌 시즌 또는 지난 시즌(판단은 answer `lock.ts` 한 곳) */
	const bodyIsLocked = $derived(season !== null && bodyLocked({ closed: season.closed, past }));
	/** 읽는 사람: 공개 후 볼 수 있는 계정(함께한 사람·시즌 주인, flows 7 "누가 읽나") */
	const canRead = $derived(revealed && viewer !== null && (viewer.isParticipant || viewer.isOwner));
	/**
	 * 이 마당이 지금 무엇을 그리는가(#293, flows 9 분기표): 그리는 갈래는 이 한 곳에서만 정한다. 질문·답이 드는 부품(읽기 시트·질문 시트·글쓰기·넘겨보기·마당)은
	 * 'yard'일 때만 그리고(브라우저 앞으로 가기의 기록 상태가 남아 있어도 같다), 'ended'에서는 카드와 로그인 시트뿐이다.
	 * 지난 시즌이면: 로그인 안 함 → 카드(요약이 없는 것이 정상). 로그인함 × 요약 없음 → 받는 중(로그인이 바뀐 직후 포함)은 불러오는 중,
	 * 못 받았으면 불러오기 실패(404는 링크 오류). 요약이 있으면 함께한 사람·주인은 마당, 아니면 카드. 카드는 요약을 받은 뒤에만 그린다
	 */
	const shown = $derived.by((): View | 'ended' => {
		if (view !== 'yard' || season === null || !past) return view;
		// 이 탭의 401(계약 13): 열린 글쓰기는 남고 카드는 닫은 뒤다. 다른 탭 로그아웃·계정 바뀜은 글쓰기를 닫아 여기 걸리지 않는다
		if (writerOpen && writerTicket !== 'anon' && data.ticket() === 'anon') return view;
		// 적던 글이 있는 글쓰기가 열려 있으면 카드는 그 글쓰기가 닫힌 뒤에 보인다(flows 09, #454)
		if (writerOpen && holdsWork && writerTicket === data.ticket()) return view;
		// 다시 열린 새 답 글쓰기에 남은 쓰던 글이 있으면 읽기 전용으로 먼저 보이고, 닫은 뒤에 카드다. 글이 없으면 바로 카드(flows 09, #454)
		if (writerOpen && writer?.view === 'new' && writer.body.trim() !== '' && writerTicket === data.ticket()) return view;
		if (page.state.writer !== undefined && page.state.writer.view === undefined && !writerOpen && !noKeptText) return 'loading';
		if (data.ticket() === 'anon') return 'ended';
		if (viewer === null) {
			if (data.stale || data.loading) return 'loading';
			return data.lastSummary === 'not_found' ? 'link_error' : 'load_failed';
		}
		return canRead ? 'yard' : 'ended';
	});
	const endedCard = $derived(shown === 'ended');
	/**
	 * 공개 전 모양으로 열어 둔 마당에서 지난 시즌임을 알게 되면(요약·남기기 거절) 답 목록을 공개 후 것으로 다시 받는다(`refresh`의 revealed, #293).
	 * 요약이 `revealed` 단계로 온 때(지난 시즌 전)의 동작은 그대로다
	 */
	let pastKnown = false;
	$effect(() => {
		const nowPast = past;
		const code = season?.code;
		untrack(() => {
			if (nowPast && !pastKnown && !revealedAtEntry && code !== undefined && view === 'yard' && entering === null && auth.status === 'in') {
				void refreshViewer(code, true);
			}
			pastKnown = nowPast;
		});
	});
	/** 요약을 못 받아 불러오기 실패가 된 까닭 줄(`failure`는 진입 실패의 것) */
	const shownFailure = $derived<LoadFailure>(view === 'load_failed' ? failure : data.lastSummary === 'offline' ? 'no_response' : 'server');
	/** 처음 남긴 직후 연출의 기록이 열려 있다(#411). 앞으로 가기로 다시 온 낡은 기록은 연출을 열지 않는다 */
	let firstRevealLive = $state(false);
	/** 방금 처음 남긴 사람의 연출(#411): 서버 participants에는 이미 내가 있지만 걸어오는 사람에서 나를 뺀다(안내·내 불빛 없음, reveal-spec 6-3). 닫으면 끈다 */
	let revealWithoutMe = $state(false);
	/** 카카오에서 남기기로 돌아와 들어올 때 첫 연출을 미뤘다(#430): 연출은 남긴 뒤에 연다 */
	let revealAfterLeave = false;
	/** 새로고침으로 되살아난 층 가운데 다시 그리지 않는 것이 아직 돌려지지 않았다(아래 "새로고침으로 되살아난 층의 목록") */
	const revivedKeep = untrack(() => redrawnLength(stackOf(page.state)));
	let staleLayers = $state(untrack(() => stackOf(page.state).length > revivedKeep));
	/** 연출이 열려 있다: 처음 보는 연출 또는 다시 보기 */
	const revealOpen = $derived(
		canRead && (firstReveal || (!staleLayers && page.state.reveal === true && (page.state.sheet !== undefined || firstRevealLive)))
	);
	let entered: string | null = null;
	/** 기념품 도착 장면(#489, flows 8 Q8-1)이 떠 있다. year = 기념품 해(그 시즌 공개일의 서울 해) */
	let arrival = $state<{ year: number } | null>(null);
	/** 시트·넘겨보기·글쓰기·확인·로그인·기념품 도착 장면이 마당을 덮고 있다: 뒤 마당의 움직이는 것은 선다(#714) */
	const yardCovered = $derived(
		page.state.sheet !== undefined ||
			page.state.writer !== undefined ||
			page.state.flip !== undefined ||
			page.state.login !== undefined ||
			page.state.confirm !== undefined ||
			page.state.contribute !== undefined ||
			arrival !== null
	);
	/** 공개 후 처음 남긴 직후 연출이 열렸다: 연출을 닫을 때 도착 장면을 띄운다(③, 연출을 가리지 않는다) */
	let arrivalAfterReveal = false;
	/** 시즌 주인이면 그 시즌의 "누가"(#171) */
	/**
	 * 이 마당을 어디서 얻었나(#754). 'invite': 초대 조회가 줬다. 'mine-private'·'mine-link': 초대 조회가 404라 내 시즌 목록에서 찾았다(혼자 시즌, 또는 목록 사이에 링크로 바뀐 시즌).
	 * 'mine-*'는 로그인이 바뀌면 같은 자리에서 다시 찾는다(`reResolveMine`). 링크 시즌은 다시 찾지 않는다
	 */
	let source = $state<'invite' | 'mine-private' | 'mine-link'>('invite');
	/** 이 마당이 혼자 시즌인가. owner는 로그아웃 모습에서 null이 되므로, 초대장 입구는 이 값을 본다(#737) */
	const soloYard = $derived(source === 'mine-private');
	const owner = $derived(viewer?.isOwner ? { visibility: source === 'mine-private' ? ('private' as const) : ('link' as const) } : null);

	// --- 마당의 우체통(#871, flows reading-together-871 10-9·10-10) ---
	const letter = new LetterWait();
	/** 우체통이 여는 질문: 공개 후 × 함께한 사람·시즌 주인 × 첫 공개일 질문의 글이 있다 */
	const letterQuestion = $derived.by(() => {
		if (!canRead || season === null) return null;
		const first = season.questions.filter((q) => q.phase === 'after_reveal').sort((a, b) => a.position - b.position)[0];
		return first?.text ? first : null;
	});
	/** 어느 모습인가(10-9 표, 위에서부터). "내 답"은 이 계정으로 받은 답 목록이나 남기기의 성공 응답으로만 안다. null이면 우체통이 없다 */
	const mailboxLook: MailboxLook | null = $derived.by(() => {
		const q = letterQuestion;
		if (!q || season === null) return null;
		if (myAnswers.some((a) => a.questionId === q.id)) return 'letter';
		if (season.closed || past) return null;
		return data.listed ? 'flag' : 'empty';
	});
	const mailbox: MailboxView | null = $derived(
		mailboxLook === null
			? null
			: {
					look: mailboxLook,
					words: mailboxLook === 'flag' ? yardMessages.mailboxWords : null,
					label:
						mailboxLook === 'flag'
							? yardMessages.mailboxFlag
							: mailboxLook === 'letter'
								? yardMessages.mailboxLetter
								: yardMessages.mailboxEmpty,
					busy: letter.busy,
					onpress: pressLetter
				}
	);

	function pressLetter() {
		const q = letterQuestion;
		if (!q) return;
		// 글쓰기를 닫으면 초점이 돌아올 자리다(누름에 초점을 주지 않는 브라우저가 있다)
		document.querySelector<HTMLElement>('[data-yard-letter]')?.focus({ preventScroll: true });
		cancelLetterToast();
		void letter.press({
			ready: () => data.listed,
			receive: () => receiveAnswers(true),
			refused: () => data.listRefused,
			logout: () => markLoggedOut(),
			failed: () => (retryToast = { text: commonMessages.noResponseLine, key: (retryToast?.key ?? 0) + 1, retry: 'letter' }),
			open: async (alive) => {
				// 기다려 받았더니 닫힌·지난 시즌이고 내 답이 없다: 열지 않는다. 우체통이 없어졌으니 초점은 마당의 첫 단추다
				if (alive() && mailboxLook === null) return focusAfterLetter();
				await openLetter(q, () => alive() && view === 'yard' && !revealOpen && stackDepth(page.state) === 0);
			}
		});
	}

	/** 내 답이 있으면 내 답 읽기, 없으면 새 답 쓰기. 시트 없이 글쓰기 층 하나만 쌓는다 */
	async function openLetter(q: SeasonQuestion, alive: () => boolean) {
		restoreQ = null;
		const own = myAnswers.find((a) => a.questionId === q.id);
		const init = await prepareWriter(q.id, own ? 'read' : 'new', null, alive);
		if (!init || !alive()) return;
		letterSeen = false;
		applyWriter({ ...init, letter: auth.userId ?? '' });
		await pushLayer('writer', (s) => ({ sheet: s.sheet, writer: writerState(q.id, init.view, init.mine?.id) }));
	}

	function cancelLetterToast() {
		if (retryToast?.retry === 'letter') retryToast = null;
	}

	/** 다른 것을 열거나 마당을 떠난다: 기다림이 끝난다. 늦게 받아도 열지 않고 토스트도 없다 */
	function endLetterWait() {
		letter.cancel();
		cancelLetterToast();
	}
	beforeNavigate(endLetterWait);
	onDestroy(endLetterWait);

	/** 우체통에서 연 글쓰기의 기록이 한 번이라도 들어왔다. 그 뒤에 기록이 없어지면 닫힌 것이다 */
	let letterSeen = false;
	let toast = $state<{ text: string; key: number; lent?: number } | null>(null);
	/** 이 화면이 아직 있다. 떠난 뒤 온 응답의 토스트는 있는 화면이 받는다(`showNotice`, #454) */
	let alive = true;
	onDestroy(() => (alive = false));
	function notice(text: string) {
		// 떠났거나 앞 토스트가 아직 보이면 온 차례로 담는다: 앞 토스트가 사라진 뒤 하나씩 보인다(#454, 다이어리 `say`와 같다)
		if (!alive || toast !== null || retryToast !== null) {
			showNotice(text);
			return;
		}
		toast = { text, key: (lastToastKey += 1) };
	}
	let lastToastKey = 0;

	// 다른 화면이 남긴 토스트(시즌 관리에서 닫은 뒤 "시즌을 닫았어요", #171)
	$effect(() => {
		if (toast !== null || retryToast !== null || carried.text === null) return;
		const l = lendNotice();
		if (l) toast = { text: l.text, key: l.lent + 1_000_000, lent: l.lent };
	});

	/** 내 답이 있는 질문 id → 나만 보는 답인가 */
	const mine: ReadonlyMap<string, boolean> = $derived(
		new Map([
			...[...(viewer?.answered ?? [])].map((id): [string, boolean] => [id, false]),
			...myAnswers.map((a): [string, boolean] => [a.questionId, a.isPrivate])
		])
	);
	/** 내 답 본문(질문 id → 서버가 준 본문). 질문 줄 미리보기용(#479). 남의 답은 여기에 없다 */
	const bodies: ReadonlyMap<string, string> = $derived(new Map(myAnswers.map((a): [string, string] => [a.questionId, a.body])));

	// --- 들어오기 ---
	/** 요약과 내 답을 다시 받는다. keep이면(해낸 뒤 새로 받기) 실패해도 지금 값을 둔다. 늦은 응답을 거르는 일은 `data`가 한다 */
	function refreshViewer(code: string, keep = false, join = false): Promise<boolean> {
		return data.refresh(code, { revealed, keep, join });
	}

	type MineResolved =
		| { kind: 'stale' }
		| { kind: 'link_error' }
		| { kind: 'failed'; reason: 'no_response' | 'server' }
		| { kind: 'ok'; ticket: string; source: 'mine-private' | 'mine-link'; season: InviteSeason; base: SeasonViewer; summary: ViewerResult };

	/**
	 * 초대 조회가 404일 때 마당을 정한다(`login-change-754.md` "초대 조회가 404일 때" 표): 내 시즌 목록에서 찾고 시즌 요약을 받는다.
	 * 화면 상태(글쓰기·시트·쓰던 글)는 건드리지 않는다. 받는 중에 `live()`가 거짓이 되거나 로그인이 바뀌면 stale이다
	 */
	async function resolveMine(code: string, live: () => boolean): Promise<MineResolved> {
		const ticket = data.ticket();
		if (ticket === 'anon') return { kind: 'link_error' };
		const found = await findMySeason(code);
		if (!live() || ticket !== data.ticket()) return { kind: 'stale' };
		if (found.kind === 'failed') return { kind: 'failed', reason: found.reason };
		if (found.kind !== 'ok' && found.kind !== 'joined') return { kind: 'link_error' };
		const summary = await loadViewer(code);
		if (!live() || ticket !== data.ticket()) return { kind: 'stale' };
		if (summary.kind === 'unauthorized') {
			markLoggedOut();
			return { kind: 'link_error' };
		}
		if (found.kind === 'joined') {
			// 목록에 답한 시즌으로 있다: 시즌 요약이 200이면 링크 시즌이고 404면 링크 오류 화면이다. 질문 글은 초대 조회가 없어 모른다
			if (summary.kind === 'not_found') return { kind: 'link_error' };
			if (summary.kind !== 'ok') return { kind: 'failed', reason: 'no_response' };
			const j = found.season;
			const joined: InviteSeason = { code: j.code, title: j.title, revealAt: j.revealAt, questions: [], peopleCount: 0, closed: j.closed, past: j.past, ownerNickname: null };
			return { kind: 'ok', ticket, source: 'mine-link', season: joined, base: summary.value, summary };
		}
		const participants = summary.kind === 'ok' && summary.value.isOwner ? summary.value.participants : [];
		const y = ownerYard(found.season, participants);
		// 지난 시즌은 내 시즌 목록의 stage나 요약 응답의 stage 어느 쪽이든 서버가 준 값이다(#293)
		const past = y.season.past || (summary.kind === 'ok' && summary.value.seasonPast);
		return { kind: 'ok', ticket, source: found.season.visibility === 'private' ? 'mine-private' : 'mine-link', season: { ...y.season, past }, base: y.viewer, summary };
	}

	/** 로그인 표가 마지막으로 마당을 정한 때의 표(혼자 시즌) */
	let soloTicket = '';
	/**
	 * 혼자 시즌 마당에서 로그인이 바뀌었다(#754 명세 14~18): 글쓰기·시트·쓰던 글은 두고 마당만 지금 계정으로 다시 정한다.
	 * 찾지 못하면 링크 오류 화면이다. 글쓰기·로그인 시트가 열려 있으면 그것을 닫은 뒤에 보인다(`gone`)
	 */
	let mineRun = 0;
	async function reResolveMine(code: string): Promise<void> {
		const run = ++mineRun;
		const m = await resolveMine(code, () => run === mineRun && source !== 'invite' && season?.code === code);
		if (m.kind === 'stale') return;
		if (m.kind === 'ok') {
			gone = null;
			season = m.season;
			source = m.source;
			soloTicket = m.ticket;
			await data.applySolo(m.season.code, m.ticket, m.summary, m.base, revealed);
			return;
		}
		if (m.kind === 'failed') failure = m.reason;
		gone = { view: m.kind === 'failed' ? 'load_failed' : 'link_error', ticket: data.ticket() };
	}

	/** 마당을 더 보일 수 없다: 열려 있는 글쓰기·로그인 시트가 없으면 바로, 있으면 닫힌 뒤(row 10) 이 화면으로 간다 */
	let gone = $state<{ view: 'link_error' | 'load_failed'; ticket: string } | null>(null);
	$effect(() => {
		if (gone === null || writerOpen || page.state.login !== undefined) return;
		// 정한 때와 로그인이 달라졌으면 그 판단은 낡았다: 지금 계정으로 다시 정하는 중이다
		if (gone.ticket !== loginTicket()) return;
		view = gone.view;
		gone = null;
	});

	$effect(() => {
		const now = loginTicket();
		untrack(() => {
			if (source === 'invite' || entering !== null || view !== 'yard' || season === null || soloTicket === now) return;
			soloTicket = now;
			void reResolveMine(season.code);
		});
	});

	/** 링크 오류 화면에서 로그인이 바뀌었다: 마당으로 바뀌는 것은 진입이다(명세 13) */
	let errorTicket: string | null = null;
	$effect(() => {
		const v = view;
		const now = loginTicket();
		untrack(() => {
			if (v !== 'link_error') errorTicket = null;
			else if (errorTicket === null) errorTicket = now;
			else if (errorTicket !== now) {
				errorTicket = null;
				void enter(page.params.code ?? '');
			}
		});
	});

	/**
	 * 마당을 여는 일의 번호. 새로 열면 올라가고, 앞 번호의 일은 다음 await 뒤에 멈춘다.
	 * `entering`은 세션 확인 뒤 데이터를 받는 중인 주소(받기가 끝나면 null): 그 사이 로그인이 바뀌면 앞 계정의 응답을 기다리지 않고 바로 다시 연다(#754)
	 */
	let enterRun = 0;
	let entering: { raw: string; ticket: string } | null = null;

	async function enter(raw: string): Promise<void> {
		const run = ++enterRun;
		pastSaid = false;
		entering = null; // 세션 확인을 기다리는 동안은 로그인이 바뀌어도 이 열기가 그 확인을 기다린다
		view = 'loading';
		tourKind = null;
		tourOn = false;
		const code = normalizeInviteCode(raw);
		if (code === null) {
			entering = null;
			view = 'link_error';
			return;
		}
		data.reset();
		const invite = loadInvite(code);
		await checkSession();
		if (run !== enterRun) return;
		// 세션 확인이 끝나 로그인을 알았다: 이 열기가 기준으로 삼는 표다. 초대 조회가 아직 멈춰 있어도 로그인이 바뀌면 효과가 다시 연다(문장 21)
		entering = { raw, ticket: data.ticket() };
		const res = await invite;
		if (run !== enterRun) return;
		source = 'invite';
		gone = null;
		if (res.kind === 'not_found') {
			// 혼자 시즌은 주인에게만 열린다(#171): 내 시즌에서 찾는다. 로그인을 안 했으면 목록을 부르지 않는다
			revealedAtEntry = false;
			const m = await resolveMine(code, () => run === enterRun);
			if (run !== enterRun) return;
			// 불러오는 중에 로그인이 바뀌었다: 앞 계정의 응답은 쓰지 않고 처음부터 다시 연다(#754 "열던 중 계정이 바뀜")
			if (m.kind === 'stale') return enter(raw);
			if (m.kind !== 'ok') {
				entering = null;
				if (m.kind === 'failed') failure = m.reason;
				view = m.kind === 'failed' ? 'load_failed' : 'link_error';
				return;
			}
			const ys = m.season;
			// 혼자 시즌도 공개 뒤에는 링크 시즌과 같은 공개 후 마당·읽기 시트·넘겨보기다(flows 0-3 "그 밖", 12-17 #481 Q7-481c B)
			revealedAtEntry = isRevealedAt(ys.revealAt) || ys.past;
			resetFold(ys.code, revealed);
			season = ys;
			source = m.source;
			soloTicket = m.ticket;
			await data.applySolo(ys.code, m.ticket, m.summary, m.base, revealed);
			if (run !== enterRun) return;
			if (m.ticket !== data.ticket()) return enter(raw);
			entering = null;
			entered = ys.code;
			firstReveal = false;
			if (revealed) {
				bubble = null;
				// 지난 시즌 마당에는 첫 진입 안내가 없다(#293)
				center = ys.past ? null : await revealedEntryBubble(ys.code, { canRead, hasAnswer: mine.size > 0 });
				revealAfterLeave = false;
				if (canRead && viewer !== null && !viewer.revealSeen) openFirstReveal(ys.code);
				view = 'yard';
				return;
			}
			center = null;
			setEntryBubble(await entryBubble(ys.code, { isParticipant: true, hasAnswer: mine.size > 0, closed: ys.closed }));
			view = 'yard';
			return;
		}
		if (res.kind === 'failed') {
			entering = null;
			failure = res.reason;
			view = 'load_failed';
			return;
		}
		season = res.value;
		entered = res.value.code;
		revealedAtEntry = isRevealedAt(res.value.revealAt) || res.value.past;
		resetFold(res.value.code, revealed);
		center = null;
		if (raw !== res.value.code) void replaceState(resolve('/i/[code]', { code: res.value.code }), {});
		// 불러오는 중에 로그인이 바뀌었으면 그 응답은 버려졌다(`data`): 지금 계정의 요약으로 다시 받는다. 진입은 그 값으로 끝난다
		for (;;) {
			const ticket = data.ticket();
			await refreshViewer(res.value.code);
			if (run !== enterRun) return;
			if (ticket === data.ticket()) break;
		}
		entering = null;
		firstReveal = false;
		if (revealed) {
			bubble = null;
			// 둘러보기 공개 후 판(#462): 연출이 열리는 진입·닫힌 시즌의 함께하지 않은 사람에게는 없다. 뜨는 진입에는 첫 진입 안내가 없다
			const revealPending = canRead && viewer !== null && !viewer.revealSeen;
			// 함께하지 않은 사람의 처음 진입은 초대 말풍선 하나(공개 후에도, 닫힌 시즌에서도, #717). 뜨는 진입에는 첫 진입 안내·둘러보기가 없다
			if (res.value.past) {
				// 지난 시즌 마당: 첫 진입 안내·초대 말풍선·둘러보기가 없다(#293). 카드는 말풍선이 없다
				center = null;
			} else if (await inviteDue(res.value.code, { isParticipant: canRead, hasAnswer: mine.size > 0 })) {
				center = 'invite';
			} else if (!revealPending && !(res.value.closed && !canRead) && (await tourPending('after'))) {
				center = null;
				tourKind = 'after';
			} else {
				center = await revealedEntryBubble(res.value.code, { canRead, hasAnswer: mine.size > 0 });
			}
			// 읽는 사람이 연출을 본 적이 없으면 연출부터. 연 순간 한 번 본 기록을 보낸다(계약 answers reveal-seen, 실패해도 화면은 그대로)
			revealAfterLeave = false;
			if (canRead && viewer !== null && !viewer.revealSeen) {
				// 남기기에서 카카오로 돌아온 사람은 연출을 남긴 뒤에 본다(번호 로그인 길과 같다, #430)
				if (hasKakaoLeaveHandoff(res.value.code)) revealAfterLeave = true;
				// 읽기 시트 로그인에서 카카오로 돌아온 사람은 resumeKakaoLogin이 기록 하나로 연다(본 기록 한 번, #440)
				else if (hasKakaoLoginDone(resolve('/i/[code]', { code: res.value.code }))) {
					// 건너뛴다
				}
				else openFirstReveal(res.value.code);
			}
			view = 'yard';
			await resumeKakaoLogin(res.value.code);
			await resumeKakao(res.value.code); // 남기기에서 시작한 카카오(#402): 공개 전과 같은 함수
			return;
		}
		setEntryBubble(
			await entryBubble(res.value.code, {
				isParticipant: (viewer?.isParticipant ?? false) || (viewer?.isOwner ?? false),
				hasAnswer: mine.size > 0,
				closed: res.value.closed
			})
		);
		view = 'yard';
		await resumeKakao(res.value.code);
	}

	/** 초대 말풍선 글: 마당 그림을 고르는 `revealed` 하나에서 본문도 정한다(#717) */
	const inviteLines = $derived(
		season
			? inviteText(season, revealed, revealDay(season.revealAt))
			: { speaker: '', lines: [] as readonly string[] }
	);

	/** 진입 말풍선을 정한다. 'tour'는 말풍선이 아니라 둘러보기(공개 전 판) 예약이다 */
	function setEntryBubble(b: EntryChoice) {
		if (b === 'tour') {
			bubble = null;
			tourKind = 'before';
		} else bubble = b;
	}

	/** 마당 위에 시트·글쓰기 같은 기록이 없고 마당만 보일 때 둘러보기를 시작한다. 시작할 때 표시를 적고, 적지 못하면 띄우지 않는다 */
	$effect(() => {
		const kind = tourKind;
		if (kind === null || tourOn || tourStarting || view !== 'yard' || season === null) return;
		const st = page.state;
		if (st.sheet || st.flip || st.writer || st.login || st.confirm || st.reveal || firstReveal || (revealed && revealOpen)) return;
		const code = season.code;
		tourStarting = true;
		void startTour(kind, code).then((ok) => {
			tourStarting = false;
			if (tourKind !== kind || season?.code !== code) return;
			if (ok) tourOn = true;
			else tourKind = null;
		});
	});

	/** 둘러보기가 끝났다. focusTree: 건너뛰기·알겠어요·Esc는 포커스를 트리로 */
	function endTour(focusTree: boolean) {
		tourOn = false;
		tourKind = null;
		if (focusTree) void tick().then(() => document.querySelector<HTMLElement>('.scene .hit.tree')?.focus());
	}

	/** 처음 보는 연출을 연다(기록은 쌓지 않는다). 본 기록은 연 순간 한 번 */
	function openFirstReveal(code: string) {
		firstReveal = true;
		void markRevealSeen(code, account);
	}

	/** 마당 위에 쌓인 기록(시트·질문 목록·넘겨보기·글쓰기·로그인·확인·연출)의 수. 0이면 마당만 보인다. 층 목록(`stack`)이 원본이다(#744) */
	const stackDepth = (s: App.PageState): number => popsToYard(stackOf(s));
	/** 기록을 `n`칸 돌아간다. 없거나 0이면 아무것도 하지 않는다(`history.go(0)`은 문서를 다시 부른다) */
	function goBack(n: number | null, forLogout = false) {
		if (!alive || n === null || n <= 0) return;
		const depth = stackDepth(page.state);
		unwind.request(page.state, depth, depth - n, forLogout);
	}
	/** 마당 위 기록을 되돌리는 이 화면의 한 곳. 버튼의 `history.back()`은 지나지 않는다 */
	const unwind = new Unwind((n) => history.go(-n));
	$effect(() => {
		const state = page.state;
		untrack(() => unwind.arrived(state, stackDepth(state), auth.status === 'in'));
	});
	$effect(() => () => unwind.finish());
	/** 글쓰기 층과 그 위에 쌓인 층(고치기·로그인·확인)을 모두 닫는다: 글쓰기를 연 곳으로 */
	const leaveWriterLayers = () => goBack(popsBelow(stackOf(page.state), 'writer'));

	/**
	 * 쌓인 기록이 모두 돌아가 마당만 보일 때까지 기다린다(#754). 신호는 기록의 변화다(시계로 짐작하지 않는다).
	 * 기록이 곧바로 비지 않고 다른 모양이 되면(사람이 시트를 열거나 닫아 중간에 머묾) 거짓으로 끝나 연출을 열지 않는다: 사람이 연 화면 위에 나중에 연출을 얹지 않는다.
	 * 이 화면이 닫혀도 거짓으로 끝난다
	 */
	let idleWaiters: { low: number; done: (idle: boolean) => void }[] = [];
	/** 마당 위에 기록이 새로 쌓인 횟수(비어 있다가 열림). 사람이 다른 것을 열었는지 본다 */
	let yardOpens = 0;
	let lastDepth = 0;
	function yardIdle(): Promise<boolean> {
		const depth = stackDepth(page.state);
		if (depth === 0) return Promise.resolve(true);
		// 우리가 되돌리는 기록이 아니라 사람이 마당 위에 연 기록이다: 그 사람이 닫을 때 연출을 얹지 않는다(다음 진입에 연다)
		if (!unwind.toYard) return Promise.resolve(false);
		return new Promise((done) => idleWaiters.push({ low: depth, done }));
	}
	$effect(() => {
		const depth = stackDepth(page.state);
		untrack(() => {
			if (depth > 0 && lastDepth === 0) yardOpens += 1;
			lastDepth = depth;
			idleWaiters = idleWaiters.filter((w) => {
				if (depth === 0) w.done(true);
				else if (depth !== w.low) w.done(false);
				else return true;
				return false;
			});
		});
	});
	$effect(() => () => {
		for (const w of idleWaiters) w.done(false);
		idleWaiters = [];
	});

	/** 처음 남긴 직후 연출(#411): 다시 보기와 같게 기록 하나로 연다. 쌓은 기록이 다 돌아간 뒤에 쌓는다. 본 기록은 연 순간 한 번 */
	async function openRevealAfterLeave(code: string, newcomer = false, ticket?: string) {
		if (!(await yardIdle()) || !alive || season?.code !== code) return;
		// 기다리는 사이 로그인이 바뀌었으면 연출도 본 기록도 없다(보낸 계정의 일이다)
		if (ticket !== undefined && ticket !== data.ticket()) return;
		firstRevealLive = true;
		revealWithoutMe = newcomer;
		void pushLayer('reveal', { reveal: true });
		void markRevealSeen(code, account);
	}

	/** 미뤄 둔 토스트가 있으면 지금 띄운다(한 번만) */
	function flushHeldNotice() {
		if (heldNotice === null) return;
		notice(heldNotice);
		heldNotice = null;
	}

	/** 연출 기록이 닫힐 때(끝 장면 버튼·브라우저 뒤로 가기) 미뤄 둔 토스트를 띄운다 */
	let prevRevealState = false;
	$effect(() => {
		const now = page.state.reveal === true;
		if (prevRevealState && !now) {
			firstRevealLive = false;
			revealWithoutMe = false;
			flushHeldNotice();
		}
		prevRevealState = now;
	});

	/** 연출(처음·다시 보기)을 닫는다. 기록이 있으면 돌아가고(토스트는 닫힌 뒤), 없으면 바로 토스트 */
	function closeReveal() {
		if (arrivalAfterReveal) {
			arrivalAfterReveal = false;
			void showArrival();
		}
		if (page.state.reveal) {
			backToYard();
			return;
		}
		firstReveal = false;
		flushHeldNotice();
	}

	/**
	 * 기념품 도착 장면(#489, flows 8 Q8-1·11 도착 장면 표). 그 시즌에서 함께한 사람(요약 `is_participant`)이고 이 기기에 그 해 "장면 봄" 키가 없으면
	 * 키를 적고 장면을 띄운다(적지 못하면 띄우지 않는다). 띄웠으면 true. 설정이 꺼져 있으면(대비책) 늘 false.
	 */
	async function showArrival(ticket?: string): Promise<boolean> {
		if (!alive || arrival !== null || !revealed || season === null || viewer?.isParticipant !== true) return false;
		const year = seoulYear(season.revealAt);
		if (!(await claimKeepsakeScene(year))) return false;
		if (ticket !== undefined && ticket !== data.ticket()) return false;
		arrival = { year };
		return true;
	}

	// --- 마당 ←가 가는 곳(#544, flows 11 "마당 ← (12-17 #544)") ---
	// 다이어리·남의 아지트 시즌 안 화면에서 연 마당이면 그 화면(브라우저 뒤로 가기와 같다, 마당 안 시트 기록은 건너뛴다). 그 밖은 `/`(시즌 탭)
	/** 들어온 곳을 가르는 열쇠: 이 마당의 초대 코드(정규형) */
	const yardKey = () => normalizeInviteCode(page.params.code ?? '') ?? (page.params.code ?? '');
	let origin = $state<YardFrom | null>(null);
	afterNavigate(({ type, shallow }) => {
		// shallow(시트·내 답 읽기·고치기의 keepState·pushState)는 noteYardNavigation이 건너뛴다
		const code = yardKey();
		noteYardNavigation(type, code, page.state.yardFrom, shallow);
		origin = yardOrigin(code);
	});
	const backLabel = $derived(yardBackLabel(origin));
	/** ←를 눌렀고 돌아가는 중이다(두 번 눌러도 한 번) */
	let leaving = false;

	/** 마당 머리 ←: 도착 장면을 아직 보지 않았으면 먼저 장면(②) */
	async function leaveYard() {
		endLetterWait();
		if (leaving) return;
		leaving = true;
		if (await showArrival()) {
			leaving = false;
			return;
		}
		if (leaveToOrigin(yardKey())) {
			// 돌아가는 동안 한 번 더 누르는 것을 막는다(돌아가지 못한 채 남아도 풀린다)
			setTimeout(() => (leaving = false), 1500);
			return;
		}
		leaving = false;
		void goto(resolve('/'));
	}

	/** 장면 버튼 "이 자리에 두기": 내 아지트로 */
	function placeArrival() {
		arrival = null;
		void goto(resolve('/azit'));
	}

	/** 읽기 시트 맨 아래 "공개일 연출 다시 보기": 시트 위에 연출 기록 하나(본 기록은 보내지 않는다) */
	function replay() {
		if (!canRead) return;
		restoreReplay = true;
		void pushLayer('reveal', (s) => ({ ...s, reveal: true }));
	}

	/**
	 * 로그인한 계정의 요약을 받는다(로그인 효과와 토스트의 "다시 시도하기"가 함께 쓴다). 못 받으면: 404는 링크 오류 화면, 끊김·5xx는 토스트 + 다시 시도
	 * (명세 "새 모습을 받는 동안"). 로그인 표가 바뀌었으면 아무것도 하지 않는다. 남기기 실패 띠·토스트가 있으면 겹치지 않는다
	 */
	async function receiveSummary(code: string) {
		const ticket = data.ticket();
		const ok = await data.refresh(code, { revealed, join: true });
		if (ok || ticket !== data.ticket() || season?.code !== code) return;
		if (data.lastSummary === 'not_found') view = 'link_error';
		// 지난 시즌은 `shown`이 불러오기 실패 화면을 그린다(토스트로 겹치지 않는다, #293)
		else if (!past && data.lastSummary === 'offline' && !failedBand && !alreadyBand && toast === null) {
			retryToast = { text: commonMessages.noResponseLine, key: (retryToast?.key ?? 0) + 1, retry: 'summary' };
		}
	}

	/**
	 * 로그인 효과(#754): 로그인했고 마당 값이 지금 계정으로 받은 것이 아니면 요약과 내 답을 받는다. 로그인 시트를 연 채 다른 탭에서 로그인한 때,
	 * 읽기 시트 로그인, 남기기 실패 뒤, 계정 바뀜이 모두 이 하나다. 연출은 열지 않는다(다음 진입에 연다).
	 * 혼자 시즌은 `reResolveMine`이 한다. 열고 있는 중(`entering`)은 열기가 받는다
	 */
	$effect(() => {
		const now = loginTicket();
		// 받는 중인지도 추적한다: 받던 요청이 로그인이 또 바뀌어 버려졌으면(아직 값이 앞 계정 것) 끝나는 때 다시 받는다. 지난 시즌 화면은 요약이 올 때까지 불러오는 중이다(#293)
		const receiving = data.loading;
		if (now === 'anon' || writeHold || !data.stale || receiving) return;
		untrack(() => {
			if (source !== 'invite' || view !== 'yard' || entering !== null || season === null) return;
			void receiveSummary(season.code);
		});
	});

	// 쓰기를 보내는 계정(#755): 글쓰기·고치기·질문 보태기·지우기·연출 본 기록이 이 계정으로 간다. 마당은 머무는 화면이라 계정이 바뀌면 새로 묶는다(그 위의 시트는 그때 닫힌다).
	// 로그인 전에는 비어 있다가 로그인이 확인된 때 한 번 채워진다(쓰던 글을 로그인하고 남기는 길, #754·#757)
	let account = bindAccount();
	$effect(() => onLogin((id) => (account = followAccount(account, id))));

	/**
	 * 다른 탭에서 로그인했다(#754 6·8): 이 탭의 로그인 시트는 닫는다. 이어 보낼 것은 버린다: 저절로 남기지 않는다("남기기"를 다시 누른다).
	 * 글쓰기와 쓰던 글은 그대로다(주인이 다른 글은 5단계가 지운다)
	 */
	$effect(() =>
		onLogin((_userId, from) => {
			if (from !== 'other-tab' || page.state.login === undefined) return;
			pending = null;
			kakaoFailed = false;
			history.back();
		})
	);

	/** 마당을 여는 중에 로그인이 바뀌었다: 앞 계정의 응답을 기다리지 않고 지금 계정으로 다시 연다(#754) */
	$effect(() => {
		const now = loginTicket();
		const e = untrack(() => entering);
		if (e !== null && e.ticket !== now) void untrack(() => enter(e.raw));
	});

	$effect(() => {
		const raw = page.params.code ?? '';
		if (entered !== null && normalizeInviteCode(raw) === entered) return;
		// 주소가 바뀔 때만 다시 연다. 로그인 표를 읽는 `enter` 안의 값은 이 효과의 의존이 아니다(로그인 바뀜은 진입 안에서 다룬다, #754)
		void untrack(() => enter(raw));
	});

	// --- 시즌 주인 머리·초대 시트(#171) ---
	const inviteOpen = $derived(page.state.sheet?.id === 'invite' && !soloYard);

	function openInvite() {
		endLetterWait();
		void pushLayer('sheet', { sheet: { id: 'invite', size: 'base' } });
	}

	function openManage() {
		endLetterWait();
		if (season) void goto(resolve('/i/[code]/manage', { code: season.code }), { state: { manageFromYard: true } });
	}

	/** 공개 후 마당 가운데 말풍선을 닫는다. 초대 말풍선은 이 기기에서 다시 띄우지 않는다 */
	function closeCenter(kind: CenterBubble) {
		center = null;
		if (kind === 'invite' && season) void inviteBubbleSeen(season.code);
	}

	function closeBubble(kind: 'invite' | 'hint') {
		bubble = null;
		if (kind === 'invite' && season) void inviteBubbleSeen(season.code);
	}

	// --- 마당 머리·[함께한 사람] ---
	let focus = $state<{ nickname: string; key: number } | null>(null);
	let meSparkle = $state(0);
	/** 남기고 시트로 돌아왔다(#737 F4): 마당 반짝이 시트에 가려 보이지 않아 시트를 닫을 때 한 번 한다(❓Q3-737a A). 기기에 적지 않는다 */
	let sparkleWaiting = false;
	$effect(() => {
		if (page.state.sheet !== undefined || !sparkleWaiting) return;
		sparkleWaiting = false;
		untrack(() => (meSparkle += 1));
	});
	/** 글쓰기에서 돌아온 시트가 펼치고 초점을 줄 질문(남긴 뒤 #737 F4, 내 답 카드에서 연 글쓰기 #870). 글쓰기를 다시 열면 비운다 */
	let restoreQ = $state<string | null>(null);
	/** 읽기 시트에서 누른 내 답 카드의 답 id(한 질문에 내 답이 둘 이상일 때 그 카드). null이면 그 줄의 첫 내 답 카드 */
	let restoreAnswer = $state<string | null>(null);
	/** "공개일 연출 다시 보기"를 눌렀다: 돌아온 읽기 시트의 초점은 그 단추 */
	let restoreReplay = $state(false);
	/** 읽기 시트가 돌아온 자리를 한 번 되돌렸다. 그 뒤에는 사람이 접고 편 모습이 이긴다 */
	function restored() {
		restoreQ = null;
		restoreAnswer = null;
		restoreReplay = false;
	}
	/** 읽기 시트 [질문]의 펼친 줄. 시트 기록이 있는 동안만 산다: 글쓰기·연출·넘겨보기에 다녀와도 그대로, 새로 열면 모두 접힘 */
	const openRows = new SvelteSet<string>();
	// 시트가 닫히면 한 번 쓴 자리 되돌리기는 끝난다: 다시 열 때 저절로 펴지거나 초점이 가지 않는다(#737 QA 4)
	$effect(() => {
		if (page.state.sheet !== undefined) return;
		untrack(() => {
			restored();
			openRows.clear();
		});
	});
	/**
	 * 구역 머리글 접힘(#737, flows 02 "접기와 펴기"·07 7-4): 이 마당 화면이 열려 있는 동안만 산다. 시트를 닫았다 열어도 그대로이고,
	 * 다른 마당으로 가거나 공개 시각이 지나 읽기 시트로 바뀌면 새로 만든다. 새로 읽으면(다시 불러오면) 모두 펴진다. 기기에는 적지 않는다.
	 */
	let zoneFold = $state.raw(new ZoneFold());
	/** 질문 시트 스크롤 자리(글쓰기를 열면 시트가 내려가 사라지므로 돌아올 때 되돌린다, #737 F4) */
	let questionScroll = $state(0);
	let foldKey = '';
	/** 마당(코드)이나 공개 여부가 바뀌었을 때만 접힘을 새로 만든다 */
	function resetFold(code: string, isRevealed: boolean) {
		const key = `${code}:${isRevealed}`;
		if (key === foldKey) return;
		if (foldKey.split(':')[0] !== code) resetListDraft(listDraft);
		foldKey = key;
		zoneFold = new ZoneFold();
	}

	/** 모든 입구가 초대 시트를 연다(#737 Q0-737a B). 질문 시트 위에서 눌러도 시트를 바꿔 연다 */
	function invite() {
		if (season) openInvite();
	}

	function retryAnswers() {
		void receiveAnswers();
	}

	/** 요약과 답 목록을 다시 받는다(혼자 시즌은 그 길로). join: 이미 받는 중이면 새로 보내지 않고 그 끝을 기다린다(#871 우체통) */
	async function receiveAnswers(join = false): Promise<void> {
		if (!season) return;
		if (join && data.loading) {
			await data.refresh(season.code, { revealed, join: true });
			return;
		}
		data.setLoading();
		if (source !== 'invite' && viewer !== null) {
			const code = season.code;
			const base = viewer;
			const ticket = data.ticket();
			return loadViewer(code).then(async (r) => {
				// 다시 시도 사이에 다른 시즌으로 옮겼거나 로그인이 바뀌었으면 이 응답은 버린다(#447, #754)
				if (source === 'invite' || season?.code !== code || ticket !== data.ticket()) return;
				if (r.kind === 'unauthorized') {
					// 처음 불러올 때 401과 같다(enter): 로그아웃 처리 뒤 링크 오류 화면. 불러오는 중에 남지 않는다
					markLoggedOut();
					view = 'link_error';
				} else await data.applySolo(code, ticket, r, base, revealed);
			});
		}
		await refreshViewer(season.code);
	}

	/** [함께한 사람] 줄: 시트가 닫히고 마당에 그 사람 말풍선 + 반짝(2-5) */
	function showPerson(nickname: string) {
		focus = { nickname, key: (focus?.key ?? 0) + 1 };
		history.back();
	}

	// --- 질문 시트 ---
	let sheetSize = $state<'base' | 'full'>('base');
	let readTab = $state<'questions' | 'people'>('questions');
	/** 로그인 시트가 떠 있고 글쓰기가 없는데 로그인이 꺼졌다: 그 아래 읽기 시트·넘겨보기는 닫고, 로그인 시트를 닫으면 마당이다(PM 12-30) */
	let droppedUnderLogin = $state(false);
	const sheetOpen = $derived(
		!droppedUnderLogin && page.state.sheet?.id === SHEET_ID && !page.state.writer && !page.state.contribute
	);
	$effect(() => {
		const login = page.state.login;
		const status = auth.status;
		untrack(() => {
			if (!droppedUnderLogin) return;
			if (status === 'in') droppedUnderLogin = false;
			else if (login === undefined) {
				droppedUnderLogin = false;
				backToYard();
			}
		});
	});

	function openSheet() {
		endLetterWait();
		restoreContribute = false;
		sheetSize = 'base';
		readTab = 'questions'; // 새로 열면 늘 [질문] 칸. 사람별에서 돌아오는 길은 이 함수를 안 지난다
		void pushLayer('sheet', { sheet: { id: SHEET_ID, size: 'base' } });
	}

	/** 31명 이상 팻말: 읽기 시트를 [함께한 사람] 칸으로 연다(#282) */
	function openPeople() {
		endLetterWait();
		restoreContribute = false;
		sheetSize = 'base';
		readTab = 'people';
		void pushLayer('sheet', { sheet: { id: SHEET_ID, size: 'base' } });
	}

	$effect(() => {
		const s = page.state.sheet;
		if (s?.id === SHEET_ID && !page.state.writer && s.size !== sheetSize) {
			void replaceLayer((s) => ({ ...s, sheet: { id: SHEET_ID, size: sheetSize } }));
		}
	});

	// --- 질문 보태기(참여자 질문 목록, #737) ---
	/** 질문 목록에서 ←로 돌아왔다: 질문 시트가 스크롤 자리와 "질문 보태기" 초점을 되돌린다 */
	let restoreContribute = $state(false);
	/** 질문 목록이 열려 있다. 공개 뒤에는 열지 않는다(공개 후 시트가 이 목록을 대신한다) */
	/** 질문 목록에 쓴 글: 브라우저 뒤로가 목록을 닫아도 남는다(QuestionList `draft`) */
	const listDraft = $state(createListDraft());
	// 질문 목록의 글은 이 계정·이 시즌 것이다: 로그아웃 모습(showLoggedOutLook)·계정 바뀜·다른 시즌에 비운다
	let draftOwner = auth.userId;
	$effect(() => {
		const id = auth.userId;
		untrack(() => {
			// 로그인이 꺼진 것(id 없음)만으로는 비우지 않는다: 그 일은 로그아웃 모습이 정한다. 다른 계정이 되면 비운다
			if (id === null) return;
			if (draftOwner !== null && id !== draftOwner) {
				resetListDraft(listDraft);
				// 로그인이 풀린 채 남겨 둔 목록이 다른 계정의 로그인을 만났다(PM 12-30): 닫는다
				if (page.state.contribute) backToYard();
			}
			draftOwner = id;
		});
	});
	/** 질문을 쓰거나 고치는 칸에 아직 보내지 않은 글이 있다 */
	const listTyped = () =>
		season !== null && lastViewer !== null && hasTypedText(listDraft, participantRows(season.questions, lastViewer.questionMeta));
	/** 로그인이 꺼진 뒤에도 쓰는 칸이 열려 있으면 그 목록을 그대로 그린다(계약 13, PM 12-30). 요약은 그때 비므로 마지막 것을 쓴다 */
	let lastSeen = $state.raw<{ viewer: NonNullable<typeof viewer>; user: string | null } | null>(null);
	$effect(() => {
		const v = viewer;
		if (v !== null) lastSeen = { viewer: v, user: untrack(() => auth.userId) };
	});
	// 다른 계정이 확인되면 앞 계정의 것은 쓰지 않는다. 확인 전(id 없음)에는 둔다
	const lastViewer = $derived(lastSeen !== null && (auth.userId === null || auth.userId === lastSeen.user) ? lastSeen.viewer : null);
	const listViewer = $derived(viewer ?? (listDraft.addZone !== null || listDraft.openId !== null ? lastViewer : null));
	const contributeOpen = $derived(!staleLayers && page.state.contribute === true && !revealed && season !== null && listViewer !== null);
	const contributeRows = $derived(season && listViewer ? participantRows(season.questions, listViewer.questionMeta) : []);
	const contributeLine = $derived.by(() => {
		const line = season && listViewer ? deadlineLine(listViewer.contribute.closesAt, season.revealAt, Date.now()) : null;
		return line ? contributeMessages.closesLine(line) : null;
	});

	function openContribute() {
		restoreContribute = true;
		void pushLayer('contribute', (s) => ({ sheet: s.sheet, contribute: true }));
	}

	/** 요청 뒤 질문 글(초대 응답)과 요약(보태기 값)을 서버 값으로 다시 받는다. 열림 여부는 이 값만 따른다 */
	async function refreshContribute(): Promise<void> {
		const code = season?.code;
		if (!code) return;
		const ticket = data.ticket();
		const [inv, sum] = await Promise.all([loadInvite(code), loadViewer(code)]);
		if (season?.code !== code) return;
		// 초대 조회는 누가 보내도 같은 값이다. 요약은 보낼 때와 로그인 표가 같을 때만 쓴다(#754)
		if (inv.kind === 'ok') season = { ...season, questions: inv.value.questions, revealAt: inv.value.revealAt };
		if (ticket !== data.ticket()) return;
		if (sum.kind === 'ok')
			data.patch(ticket, (b) =>
				b.viewer === null ? {} : { viewer: { ...b.viewer, contribute: sum.value.contribute, questionMeta: sum.value.questionMeta } }
			);
		else if (sum.kind === 'unauthorized') markLoggedOut();
	}

	/** 요청 하나를 보내고, 성공이거나 서버 상태가 바뀌었을 수 있는 거절이면 목록을 다시 받은 뒤 결과를 돌려준다 */
	async function contributeThen(run: (code: string) => Promise<ContributeResult>): Promise<ContributeResult> {
		const code = season?.code;
		if (!code) return { ok: false, kind: 'failed' };
		// 보낼 때와 로그인이 달라졌으면(#754 문장 11) 앞 계정의 응답이니 받지 않는다: 목록을 다시 받지도 않는다(새 로그인의 요약이 받는다). 목록은 로그인이 바뀔 때 이미 비워졌다
		// 이 요청의 401은 `send()`가 이미 로그인 상태를 껐다: 로그인 표가 달라졌어도 결과를 그대로 받는다(#755)
		const sent = await data.write(() => run(code), { succeeded: (r) => r.ok, checkedOut: (r) => !r.ok && r.kind === 'unauthorized' });
		if (sent.kind !== 'done') return { ok: false, kind: 'failed' };
		const res = sent.value;
		// 질문 보태기의 401에는 따로 열 로그인 시트가 없다. 쓰는 칸이 있으면 목록에 "다시 로그인해 주세요."가 서고, 없으면(지우기) 열린 시트를 닫는다(계약 13)
		if (alive && !res.ok && res.kind === 'unauthorized' && !listTyped()) closeForLogout(); // 떠난 화면은 옮기지 않는다
		if (res.ok || ['closed', 'locked', 'gone', 'last_question', 'too_many', 'duplicate'].includes(res.kind)) await refreshContribute();
		return res;
	}

	// --- 종이 글쓰기 ---
	/** 글쓰기 모양: new 새 답 쓰기 / read 내 답 읽기 / edit 내 답 고치기(#479) */
	type WriterView = 'new' | 'read' | 'edit';
	type WriterInit = {
		question: SeasonQuestion;
		body: string;
		mine: OwnAnswer | null;
		mode: WriterMode;
		view: WriterView;
		/** 고치기를 연 때의 글(서버 본문). 바뀐 글인지 비교하는 기준 */
		base: string;
		/** 임시 저장된 글이 있다(#458): 이 질문에 내 답이 있고 그 질문의 새 답 쓰던 글이 남아 있다. 닫힌 시즌에는 보이지 않는다 */
		temp: boolean;
		/** 불러온 고치기(#458 Q3-458b): [불러와 고치기]로 연 고치기. 본문을 보내는 모든 누름이 바꿔 남기기 확인 시트를 거친다 */
		loaded: boolean;
		/** 마당 아래 우체통에서 열었다(#871): 연 계정. 이 글쓰기의 모든 기록이 이어받는다(`writerState`) */
		letter?: string;
	};
	let writer = $state<WriterInit | null>(null);
	/**
	 * 열린 글쓰기에 적던 글이 있다(바뀐 글 있는 고치기 · 새 답 쓰기). 다른 답의 거절·새 요약으로는 이 글쓰기를 읽기 전용으로 바꾸거나 카드로 덮지 않는다(flows 03, #454).
	 * 자기 저장의 거절은 모양을 읽기로 바꾸거나 닫으므로 여기서 빠진다
	 */
	/** 글쓰기를 올릴 때 이미 답을 받지 않는 시즌이었다(닫힌 뒤의 새로고침·앞으로 가기·카카오에서 돌아옴): 지킬 '적던 글'이 아니라 읽기 전용이다 */
	let openedLocked = $state(false);
	const holdsWork = $derived(writer !== null && writer.view !== 'read' && !openedLocked);
	const writerClosed = $derived(season?.closed === true && !holdsWork);
	const writerPast = $derived(past && !holdsWork);
	/** 글쓰기를 올린 때의 로그인 표. 로그인이 바뀌면 적던 글이 있어도 카드를 미루지 않는다(web-client-auth 계약 14) */
	let writerTicket = $state('');
	/** 다시 여는 새 답 글쓰기에 남은 글이 없다: 카드를 기다리게 하지 않는다 */
	let noKeptText = $state(false);
	const writerLocked = $derived(bodyLocked({ closed: writerClosed, past: writerPast }));
	let failedBand = $state(false);
	/** 실패 띠의 글(응답을 받지 못했거나 나만 보기·다시 남기기 같은 누른 일의 문장). `null`이면 글쓰기 모양별 지금 문장(#454) */
	let failedText = $state<string | null>(null);
	/** #458: 이미 남긴 답이 있어 새 답을 남기지 못했다 */
	let alreadyBand = $state(false);
	/**
	 * 보내는 요청의 목록(#454). 요청 하나가 항목 하나를 만들고 자기 항목만 바꾸고 지운다. 키는 글쓰기의 질문 id다(지우기도 그 답의 질문).
	 * 막음은 그 질문의 글쓰기에만 건다: 앞 글쓰기의 응답을 기다리는 사이 연 다른 질문은 글을 받고 ×도 되고 보낼 수도 있다(#742)
	 */
	const ledger = answerSends;
	/** 이 화면이 낸 요청의 표: 떠났다 돌아온 화면이 앞 화면의 요청과 내 요청을 나눈다 */
	const sendOwner = {};
	/** 열린 글쓰기의 항목 키: 답이 있으면 답 id, 새 답이면 질문 id(다이어리와 같은 답을 같은 키로 부른다) */
	const sendKey = $derived(writer === null ? null : answerKey(writer.mine?.id, writer.question.id));
	/** 지금 열린 글쓰기가 보내는 중(또는 보내기 전 기다림)이다 */
	const busyHere = $derived(writer !== null && ledger.busy(sendKey));
	/** 지금 열린 글쓰기의 요청이 서버로 나가 응답·시간 제한을 기다리는 중이다(목록에서 파생, #454). 닫기 ×·Esc·뒤로가 막힌다. 보내기 전 기다림은 아니다 */
	const sendingHere = $derived(writer !== null && ledger.sending(sendKey));
	/** 지금 열린 글쓰기가 하는 일의 종류(지우기는 글자를 바꾸지 않는다) */
	const busyKind = $derived.by(() => {
		const k = writer ? ledger.kind(sendKey) : null;
		return k === null || k === 'delete' ? null : (k as AnswerAction['kind']);
	});
	/** 보내기 전에 기다리는 `act()`의 항목(`waiting`과 같이 취소한다) */
	let waitingSend: Send | null = null;
	// 앞 화면(떠난 마당)이 낸 요청이 성공했다: 지금 화면의 그 답 글쓰기를 닫고 목록을 서버 값으로 맞춘다. 내 요청의 결과는 내 길이 다룬다
	let seenDone = answerSends.done?.n ?? 0;
	$effect(() => {
		const d = answerSends.done;
		untrack(() => {
			if (!d || d.n <= seenDone) return;
			seenDone = d.n;
			if (d.owner === sendOwner || d.ticket !== loginTicket()) return;
			if (season) void refreshViewer(season.code, true);
			if (writerIs(d.key)) {
				replaceNext = null;
				editBase = null;
				if (page.state.sheet !== undefined && !firstReveal) backToSheet();
				else backToYard();
			}
		});
	});
	// 앞 화면이 낸 요청을 서버가 거절했다: 시즌 모양을 맞추고, 지워진 답의 바뀐 글 없는 글쓰기는 닫는다. 바뀐 글이 있으면 둔다(#454). 토스트는 낸 화면이 띄운다
	let seenRefused = answerSends.refused?.n ?? 0;
	$effect(() => {
		const r = answerSends.refused;
		untrack(() => {
			if (!r || r.n <= seenRefused) return;
			seenRefused = r.n;
			if (r.owner === sendOwner || r.ticket !== loginTicket() || !season) return;
			const here =
				myAnswers.some((a) => answerKey(a.id, a.questionId) === r.key) || season.questions.some((q) => answerKey(null, q.id) === r.key);
			if (!here) return;
			if (r.error === 'season_closed') season = { ...season, closed: true };
			else if (r.error === 'season_past') season = { ...season, past: true };
			else if (r.error === 'not_found' && writerIs(r.key) && !holdsWork && writer) {
				void discardEditDraft(writer.question.id);
				leaveWriterLayers();
			}
			void refreshViewer(season.code, true);
		});
	});
	/** 글쓰기를 올릴 때마다 오른다: 요청을 낸 글쓰기와 뒤에 다시 연 글쓰기를 나눈다 */
	let openSerial = 0;
	/** 나만 보기 확인 시트 안 실패 한 문장(03 "빈 상태, 로딩, 오류" 나만 보기 실패). 시트가 닫히면 비운다 */
	let privateFailure = $state<string | null>(null);
	$effect(() => {
		if (page.state.confirm !== 'private') untrack(() => (privateFailure = null));
	});
	/** 확인 시트가 닫혔다: 입력칸으로 포커스를 돌린다(PaperWriter refocus) */
	let refocus = $state(0);
	let refocusCount = 0;
	/** 내 답 고치기(바뀐 글 있음)에서 지킬 글: editBase = 고치기로 바뀔 때의 서버 본문, editText = 지금 입력칸 글. editBase가 null이면 고치는 중이 아니다 */
	let editBase: string | null = null;
	let editText = '';
	/** 고치기 기록을 쌓는 중(goto). 기준 글로 되돌려 읽기로 돌아가는 기록 이동은 이것이 끝난 뒤에 한다 */
	let pushing: Promise<unknown> = Promise.resolve();
	/** 고치기 기록을 쌓는 중이다(그 사이 글이 또 바뀌어도 한 번만 쌓는다) */
	let recording = false;
	/** 고치기 → 읽기로 돌아가려고 기록을 돌아가는 중(돌아오기 전에 모양이 안 어긋나게) */
	let pendingNav = false;
	/** 바뀐 글 있음: 입력칸 글이 기준 글과 다르다. 불러옴 표시가 있으면 글과 상관없이 늘 바뀐 글 있음이다(03 상태 이름) */
	const editDirty = () => editBase !== null && (editText !== editBase || writer?.loaded === true);

	/** 혼자 시즌의 주인이 연 마당: 나만 보기 표시·동작이 없다(flows 03 3절 6, Q0-169g (b), #424). 남은 나만 보는 답도 "남기기"로 본문만 고친다 */
	const solo = $derived(owner?.visibility === 'private');

	/** 글쓰기 기록. 내 답 읽기·고치기는 어느 답인지도 싣는다: 새로고침·앞으로 가기가 같은 답을 연다(한 질문에 내 답이 둘 이상일 때, #870) */
	const writerState = (questionId: string, view: WriterView, answerId: string | undefined) => ({
		questionId,
		...(view === 'new' ? {} : { view, answerId }),
		...(writer?.question.id === questionId && writer.letter !== undefined ? { letter: writer.letter } : {})
	});

	/**
	 * 기록 하나를 쌓거나(replace면 바꿔) 새로고침해도 이 상태로 다시 열리게 한다(persistState, 03 "새로고침").
	 * pushState·replaceState는 기록 상태를 새로고침에 남기지 않는다. 쌓은 아래 기록(시트 등)은 새로고침 뒤에도 브라우저 기록에 남는다.
	 * 기록 상태는 한 틱 늦게 바뀌므로 여러 기록은 하나씩 기다려 쌓는다.
	 */
	const hereUrl = () => resolve('/i/[code]', { code: season?.code ?? page.params.code ?? '' });
	const keepState = (state: App.PageState, replace = false) =>
		goto(hereUrl(), { shallow: true, state, replace, persistState: true });
	/** 층 하나를 쌓는다(기록 한 칸, #744). `state`는 쌓은 뒤의 모습이고 층의 목록은 여기서 붙인다. 모든 층이 새로고침 뒤에도 남는다 */
	const pushLayer = (layer: Layer, make: StateMaker) =>
		queued(() => {
			const cur = page.state;
			return keepState({ ...resolveState(make, cur), stack: pushed(stackOf(cur), layer) });
		});
	/** 맨 위 기록을 바꿔 끼운다. `layer`를 적으면 맨 위 층의 이름도 바뀐다(층 수는 그대로) */
	const replaceLayer = (make: StateMaker, layer?: Layer) => {
		const at = stackDepth(page.state);
		return queued(() => {
			const cur = page.state;
			const now = stackOf(cur);
			// 기다리는 사이 바꾸려던 층이 걷혔다: 남은 아래 칸(마당)에 그 층의 모습을 덮어쓰지 않는다(#454)
			if (now.length < at) return Promise.resolve();
			return keepState({ ...resolveState(make, cur), stack: layer === undefined ? now : swapTop(now, layer) }, true);
		});
	};
	type StateMaker = App.PageState | ((cur: App.PageState) => App.PageState);
	const resolveState = (make: StateMaker, cur: App.PageState): App.PageState => (typeof make === 'function' ? make(cur) : make);
	/**
	 * 층을 쌓는 일은 하나씩 한다(#744): `goto`의 기록 상태는 한 틱 늦게 바뀌므로 앞 일이 끝난 뒤에 `page.state`를 읽어야 목록이 이어진다.
	 * 연달아 쌓는 곳(시트를 열고 글쓰기, 고치기 기록 둘)이 이 줄을 지난다. 목록을 따로 들고 있지 않다
	 */
	let layerQueue: Promise<unknown> = Promise.resolve();
	function queued<T>(job: () => Promise<T>): Promise<T> {
		// 떠난 화면은 기록을 바꾸지 않는다: 늦은 응답이 지금 화면에서 사람을 옮기지 않는다(#454)
		// 되돌리는 중에 쌓으면 그 이동이 새 층을 걷는다: 끝난 뒤에 쌓는다
		const run = layerQueue.then(() => unwind.settled()).then(() => (alive ? job() : (undefined as T)));
		layerQueue = run.catch(() => undefined);
		return run;
	}

	/**
	 * 글쓰기에 채울 것을 정한다(#479 03 "글쓰기 모양별 저장").
	 * - new: 기기에 쓰던 글(새 답 쓰던 글). 이 질문에 내 답이 이미 있어도 그 답을 고치지 않는다(mine null, #458)
	 * - read: 서버 본문만. 기기 저장분을 채우지 않고, 남은 고치던 글은 지운다(탭을 닫았다 다시 연 뒤, Q3-479c A). 닫힌 시즌은 쓰던 글을 건드리지 않는다(#426)
	 * - edit: 고치던 글(새로고침) 또는 서버 본문
	 */
	async function prepareWriter(
		questionId: string,
		view: WriterView,
		answerId: string | null = null,
		alive: () => boolean = () => true
	): Promise<WriterInit | null> {
		const question = season?.questions.find((q) => q.id === questionId);
		if (!season || !question) return null;
		const code = season.code;
		const closed = bodyLocked({ closed: season.closed, past });
		// 한 질문에 내 답이 둘 이상이면 누른 그 답(answerId). 없으면 그 질문의 첫 내 답
		const own = (answerId === null ? undefined : myAnswers.find((a) => a.id === answerId && a.questionId === questionId)) ?? myAnswers.find((a) => a.questionId === questionId) ?? null;
		const mode: WriterMode = solo && own ? 'edit' : writerModeOf(own);
		const store = await drafts();
		// 기기의 글이 이 탭이 아는 계정의 글이 아니다(#755 "글쓰기를 열 때 기기의 글"): 보이지 않고 열지도 않은 채 세션을 먼저 확인한다
		if ((await verifyDeviceText(store, code, questionId, alive)) === 'stop') return null;
		// 로그인 시트를 연 채 새로고침(03 #506): 세션이 없어 서버의 내 답을 모른다. 고치기 저장분으로 불러온 고치기를 다시 연다.
		// 서버 본문·나만 보기 여부는 로그인이 끝난 뒤 받는다(afterLogin). 그 전에는 보내지 않는다(로그인 시트가 위에 있다)
		if (own === null && view === 'edit' && !closed && auth.status !== 'in') {
			const d = await store.load({ code, questionId, edit: true });
			if (d !== null && d.baseAnswerId !== null && !isBlankAnswer(d.body)) {
				const stub: OwnAnswer = {
					kind: 'mine',
					isMine: true,
					id: d.baseAnswerId,
					questionId,
					authorNickname: '',
					// 화면에 그리지 않는 자리: 로그인 뒤 서버의 내 답으로 바뀐다
					authorIcon: {} as OwnAnswer['authorIcon'],
					createdAt: '',
					body: '',
					isPrivate: false
				};
				return { question, body: d.body, mine: stub, mode: 'edit', view: 'edit', base: '', temp: false, loaded: d.loaded === true };
			}
		}
		if (own === null || view === 'new') {
			// 닫힌·지난 시즌에서도 남은 쓰던 글을 보인다(글쓰기는 읽기 전용, 저장분은 바뀌지 않는다). 남기기로 돌아온 길(카카오)은 그 글을 보내 서버 거절을 받는다(#293, #454)
			const draft = await ownDraft(store, { code, questionId });
			return { question, body: draft?.body ?? '', mine: null, mode: 'new', view: 'new', base: '', temp: false, loaded: false };
		}
		// 임시 저장된 글(#458): 새 답 쓰던 글 칸의 글. 30일이 지났으면 지운다(마지막으로 고친 때부터, 03 "지워지는 때")
		let temp = false;
		if (!closed) {
			const t = await store.load({ code, questionId });
			if (t !== null && draftExpired(t)) await store.discard({ code, questionId });
			// 주인이 이 계정이거나 없는 글만(로그인 때 남의 글은 지운다). 재로그인 직후 userId가 아직 없으면 비교하지 않는다
			else
				temp =
					t !== null &&
					!isBlankAnswer(t.body) &&
					(t.ownerUserId === null || auth.userId === null || t.ownerUserId === auth.userId);
		}
		if (closed || view === 'read') {
			// 이 문서에서 쓰거나 보낸 고치던 글은 다시 열어도 둔다: 남은 글을 지우는 것은 새 방문의 규칙이다(Q3-479c, #454)
			const kept = answerSends.unsettled(answerKey(own.id, questionId)) || store.writtenHere({ code, questionId, edit: true });
			if (!closed && !kept) await store.discard({ code, questionId, edit: true });
			return { question, body: own.body, mine: own, mode, view: 'read', base: own.body, temp, loaded: false };
		}
		const draft = await ownDraft(store, { code, questionId, edit: true });
		const mine = draft !== null && draft.baseAnswerId === own.id;
		if (mine) store.markHere({ code, questionId, edit: true });
		const body = mine ? draft.body : own.body;
		return { question, body, mine: own, mode, view: 'edit', base: own.body, temp, loaded: mine && draft.loaded === true };
	}

	/**
	 * 글쓰기를 열기 전에 기기의 글의 주인을 본다(#755). 이 탭이 계정을 아는데(로그인함) 그 질문의 비지 않은 글의 주인이 다른 계정이면 글을 보이지 않고 세션을 확인한다. 확인 전에는 지우지 않는다.
	 * - 다른 계정: 열지 않는다(확인이 이미 "일어난 일" 14를 시작했다). 글은 남는다: 확인된 계정이 주인이면 다음에 열 때 보인다
	 * - 같은 계정: 그 글 없이 연다. 이때 지운다
	 * - 로그아웃(401): 열지 않는다(로그인이 끝난 때의 처리). 글은 남는다
	 * - 확인 실패: 열지 않는다. 토스트 + 다시 시도. 글은 남는다
	 * 이 탭이 계정을 모르는 때는 묻지 않는다(그 기기가 마지막으로 안 계정의 글이 보인다: 알려진 예외, #854)
	 */
	async function verifyDeviceText(
		store: Awaited<ReturnType<typeof drafts>>,
		code: string,
		questionId: string,
		alive: () => boolean
	): Promise<'open' | 'stop'> {
		const known = auth.status === 'in' ? auth.userId : null;
		if (known === null) return 'open';
		const ats = [{ code, questionId }, { code, questionId, edit: true }];
		await Promise.all(ats.map((at) => store.load(at)));
		const others = ats.filter((at) => {
			const id = store.ownerOfDraft(at);
			return typeof id === 'string' && id !== known;
		});
		if (others.length === 0) return 'open';
		const logouts = auth.tabLogouts;
		const end = await awaitRunningCheck(true);
		if (auth.tabLogouts !== logouts) return 'stop';
		if (end === 'failed') {
			// 기다리는 사이 다른 것을 열었으면 토스트도 없다(#871)
			if (!alive()) return 'stop';
			retryToast = { text: commonMessages.noResponseLine, key: (retryToast?.key ?? 0) + 1, retry: 'writer', questionId };
			return 'stop';
		}
		if (end === 'out' || auth.userId !== known) return 'stop';
		for (const at of others) await store.discard(at);
		return 'open';
	}

	/**
	 * 쓰던 글을 불러온다. 주인이 이 계정이 아닌 글은 앞 계정의 글이라 보이지 않고 지운다(#754·#757: 로그인 때 남의 글은 지운다).
	 * 남기면 이어 쓴 글의 주인이 앞 계정으로 남아 보낼 수 없다(#755)
	 */
	async function ownDraft(store: Awaited<ReturnType<typeof drafts>>, at: { code: string; questionId: string; edit?: boolean }) {
		const d = await store.load(at);
		if (d !== null && !isBlankAnswer(d.body) && d.ownerUserId !== null && auth.status === 'in' && auth.userId !== null && d.ownerUserId !== auth.userId) {
			await store.discard(at);
			return null;
		}
		return d;
	}

	/** 준비한 글쓰기를 화면에 올린다. 고치기면 바뀐 글 비교 기준을 잡는다 */
	function applyWriter(init: WriterInit) {
		writer = init;
		openSerial += 1;
		writerTicket = data.ticket();
		openedLocked = bodyIsLocked;
		if (init.view === 'edit') {
			editBase = init.base;
			editText = init.body;
		} else editBase = null;
		failedBand = false;
		alreadyBand = false;
	}

	/** forceNew: 카카오에서 남기기로 돌아온 길은 쓴 글로 새 답을 남기려던 것이다(#458: 내 답이 있어도 읽기·고치기로 열지 않는다) */
	async function openWriter(q: SeasonQuestion, forceNew = false) {
		restoreQ = null;
		const own = myAnswers.find((a) => a.questionId === q.id);
		const init = await prepareWriter(q.id, forceNew || !own ? 'new' : 'read');
		if (!init) return;
		applyWriter(init);
		void pushLayer('writer', (s) => ({ sheet: s.sheet, writer: writerState(q.id, init.view, init.mine?.id) }));
	}

	/** 읽기 시트 펼친 줄의 내 답 카드: 그 답의 내 답 읽기를 연다(#870). 돌아올 자리는 열린 글쓰기에서 정한다(`writerOpen` 아래) */
	async function openMine(a: ReadAnswer) {
		const q = season?.questions.find((x) => x.id === a.questionId);
		if (!q || !season) return;
		const init = await prepareWriter(q.id, 'read', a.id);
		if (!init) return;
		applyWriter(init);
		void pushLayer('writer', (s) => ({ sheet: s.sheet, writer: writerState(q.id, init.view, init.mine?.id) }));
	}

	/**
	 * 글 칸을 눌러 고치다가 글이 바뀌었다(바뀐 글 있음, #691): 내 답 읽기를 고치기로 바꾼다.
	 * 기록은 고치기를 처음 시작할 때 한 번만 쌓는다(뒤로 가기 = 확인 시트). 기준 글로 되돌려도 기록을 돌아가지 않고(`undoEdit`), 다시 바뀌어도 더 쌓지 않는다(#737 F6).
	 * 입력칸 글은 그대로 두고 기준 글만 서버 본문으로 잡는다. 글 칸을 누르는 것만으로는 아무것도 바뀌지 않는다
	 */
	function startEdit(typed: string) {
		if (!writer?.mine || writer.view !== 'read' || writerLocked) return;
		const own = writer.mine;
		writer = { ...writer, view: 'edit', body: typed, base: own.body, loaded: false };
		editBase = own.body;
		editText = typed;
		// 고치기 기록이 이미 있거나 쌓는 중이면 더 쌓지 않는다
		if (page.state.writer?.view === 'edit' || recording) return;
		recording = true;
		pendingNav = true; // page.state는 기록이 쌓인 뒤 바뀐다: 그 사이 어긋남을 모양 맞추기로 오해하지 않게
		const editQid = writer.question.id;
		pushing = pushLayer('edit', (s) => ({ ...s, writer: writerState(editQid, 'edit', own.id) })).finally(() => {
			recording = false;
			pendingNav = false;
		});
	}

	/** 고치다가 기준 글로 되돌렸다(바뀐 글 없음): 모양만 읽기로 바꾼다. 기록은 그대로 둔다(기록 이동도, 확인 시트도 없다) */
	function undoEdit() {
		if (!writer?.mine) return;
		const own = writer.mine;
		editBase = null;
		void discardEditDraft(writer.question.id);
		writer = { ...writer, view: 'read', body: own.body, base: own.body, loaded: false };
	}

	/** 입력칸 글이 바뀔 때마다: 읽기에서 바뀌면 고치기로, 고치다가 기준 글로 되돌리면 읽기 모양으로(불러온 고치기는 늘 바뀐 글 있음) */
	function onBody(typed: string) {
		editText = typed;
		if (!writer?.mine || writer.view === 'new' || writerLocked) return;
		if (writer.view === 'read') {
			if (typed !== writer.base) startEdit(typed);
		} else if (!writer.loaded && typed === editBase) undoEdit();
	}

	/**
	 * 임시 저장 줄의 [불러와 고치기](#458 Q3-458b): 임시 저장된 글로 채운 고치기를 연다(불러온 고치기). 서버에 아무것도 보내지 않는다.
	 * 고치던 글 저장분을 바로 만들어 불러옴 표시를 함께 적는다(새로고침 뒤에도 남기기가 확인 시트를 거친다). 임시 저장된 글 자체는 그대로 둔다
	 */
	async function loadTemp() {
		if (!writer?.mine || writer.view !== 'read' || !writer.temp || !season || writerLocked) return;
		const own = writer.mine;
		const qid = writer.question.id;
		const store = await drafts();
		const t = await store.load({ code: season.code, questionId: qid });
		if (t === null || isBlankAnswer(t.body) || writer?.question.id !== qid || writer.view !== 'read') return;
		// 고치기 기록이 이미 있으면(고치다 되돌린 뒤) 더 쌓지 않는다: 기록 하나 = 닫을 때 돌아갈 깊이 하나
		const stacked = page.state.writer?.view === 'edit' || recording;
		if (!stacked) pendingNav = true;
		writer = { ...writer, view: 'edit', body: t.body, base: own.body, loaded: true };
		editBase = own.body;
		editText = t.body;
		store.edit({ code: season.code, questionId: qid, body: t.body, ownerUserId: auth.userId, baseAnswerId: own.id, edit: true, loaded: true });
		void store.flush();
		if (stacked) return;
		restacking += 1;
		void pushLayer('edit', (s) => ({ ...s, writer: writerState(qid, 'edit', own.id) })).finally(() => (restacking -= 1));
	}

	/** 임시 저장 줄의 [지우기]: 확인 시트(#458). 기기 안의 일이라 서버에 아무것도 보내지 않는다 */
	function askDeleteTemp() {
		deleteAsked = true;
		// 새로고침 뒤에도 내 답 읽기가 다시 열리도록 이 기록도 남긴다. 시트는 다시 열지 않는다(아래 시작 때 확인, #508)
		void pushLayer('confirm', (s) => ({ ...s, confirm: 'deleteTemp' }));
	}
	// --- 내 답 읽기의 답 지우기(#525): 다이어리와 같은 확인 창·같은 한 줄 판정(features/diary) ---
	const judge = new DeleteJudge();
	/** 지우기 확인 창의 실패 문장(창에 머문다) */
	let deleteFailure = $state<string | null>(null);
	/** 이 화면에서 메뉴로 지우기 확인 창을 연 적이 있는가. 새로고침으로 기록만 남았으면 false(창을 다시 열지 않는다) */
	let answerDeleteAsked = $state(false);
	/** 닫을 때마다 올린다: 판정·요청을 기다리는 사이 창이 닫혔는지 안다 */
	let deleteRun = 0;

	/** 메뉴의 "지우기": 마지막 보이는 답이면 토스트만, 아니면 확인 창(기록 하나) */
	function askDeleteAnswer() {
		const own = writer?.mine;
		if (busyHere || !own || !season || writer?.view !== 'read') return;
		if (isLastVisible(own)) {
			notice(diaryMessages.lastVisible);
			return;
		}
		deleteFailure = null;
		answerDeleteAsked = true;
		deleteRun += 1;
		judge.start(own.id, revealed);
		// 새로고침 뒤에도 내 답 읽기가 다시 열리도록 이 기록도 남긴다. 창은 다시 열지 않는다(아래 시작 때 확인)
		void pushLayer('confirm', (s) => ({ ...s, confirm: 'deleteAnswer' }));
	}

	// 확인 창이 닫히면(그대로 두기·Esc·뒤로·지운 뒤·401) 판정과 실패 문장을 비운다
	$effect(() => {
		if (page.state.confirm === 'deleteAnswer') return;
		untrack(() => {
			deleteRun += 1;
			judge.reset();
			deleteFailure = null;
			answerDeleteAsked = false;
		});
	});

	async function confirmDeleteAnswer() {
		const own = writer?.mine;
		if (!own || !season || busyHere) return;
		const code = season.code;
		const qid = own.questionId;
		const key = answerKey(own.id, qid);
		const run = (deleteRun += 1);
		const open = () => alive && run === deleteRun && page.state.confirm === 'deleteAnswer';
		const h = ledger.begin(key, 'delete', sendOwner); // 두 번 눌러도 한 번만 보낸다
		deleteFailure = null;
		// 누른 때 묶인 계정(#755). 한마디 판정을 기다린 뒤에 바뀐 묶음이 아니다
		const pressedAccount = account;
		const ready = await judge.ready();
		if (!open() || ready.kind === 'stale') {
			h.end();
			return;
		}
		if (ready.kind === 'login') {
			h.end();
			await deleteLoggedOut(key);
			return;
		}
		if (ready.kind === 'stay') {
			h.end();
			deleteFailure = ready.failure;
			return;
		}
		writeTicket = data.ticket();
		const sentDelete = await data.write(
			() => {
				h.leave();
				return deleteDiaryAnswer(own.id, pressedAccount, () => h.arrived());
			},
			{ succeeded: (r) => r.kind === 'done', checkedOut: (r) => r.kind === 'login' && r.checked === true }
		);
		writeTicket = null;
		h.end();
		// 보낸 때와 로그인이 달라졌다(#754 12): 마당·로그인은 그대로다. 같은 계정이면 한 번 다시 받는다
		if (sentDelete.kind === 'stale') {
			if (sentDelete.sameAccount) await refreshViewer(code, true);
			return;
		}
		if (sentDelete.kind !== 'done') return;
		const res = sentDelete.value;
		if (res.kind === 'done') h.succeeded(); // 떠났다 돌아온 화면이 그 답의 열린 글쓰기를 닫게 알린다
		else if (res.kind === 'refused') h.refused(res.code);
		// 응답 전에 뒤로 창을 닫았을 수 있다(#454, 창만 닫히고 글쓰기는 보내는 중 모양). 결과는 창이 있으면 창에, 없으면 토스트로 알린다
		const windowOpen = open();
		if (res.kind === 'done') {
			// 확인 창과 글쓰기를 닫고 글쓰기를 연 시트로. 고치기 저장분은 지우고 임시 저장된 글은 남긴다(새 답 쓰던 글로)
			void discardEditDraftOf(qid, own.id);
			forgetMine(own.id);
			closeDeleted(key);
			notice(diaryMessages.deleted);
			await refreshViewer(code, true);
			return;
		}
		if (res.kind === 'login') {
			if (windowOpen) await deleteLoggedOut(key);
			else {
				// 창을 닫았거나 떠난 화면의 401: 다른 쓰기처럼 로그인이 끝난 것을 적는다. 열린 시트는 그 규칙이 닫는다(#454)
				markLoggedOut();
				notice(deleteFailureLine(res));
				closeAfterAnswer();
			}
			return;
		}
		if (res.kind === 'refused') {
			const text = res.code === 'not_found' ? answerMessages.answerGone : refusalText(res.code);
			if (res.code === 'last_visible_answer' || res.code === 'solo_season') {
				// 연 사이 마지막 보이는 답이 됨: 창만 닫고 내 답 읽기에 머문다
				if (windowOpen) goBack(1);
				notice(text);
			} else {
				// 이미 지웠음(다른 기기·다이어리) 같은 거절: 창과 글쓰기를 닫고 고치기 저장분을 지운다
				void discardEditDraftOf(qid, own.id);
				if (res.code === 'not_found') forgetMine(own.id);
				closeDeleted(key);
				notice(text);
			}
			await refreshViewer(code, true);
			return;
		}
		if (windowOpen) deleteFailure = deleteFailureLine(res);
		else notice(deleteFailureLine(res));
	}

	/** 지우기가 하지 못한 때의 한 문장(#454): 응답을 받지 못했으면 "지워졌는지 확인하지 못했어요", 아니면 지금 문장 */
	function deleteFailureLine(res: { kind: string; unsure?: boolean }): string {
		return res.kind === 'failed' && res.unsure === true ? diaryMessages.deleteUnsure : diaryMessages.deleteFailed;
	}

	/** 서버에 없는 답(지웠거나 404): 목록을 다시 받기 전에 화면에서 뺀다. 돌아간 시트가 그 카드를 그리지 않는다 */
	function forgetMine(answerId: string) {
		data.patch(data.ticket(), (b) => ({ myAnswers: b.myAnswers.filter((a) => a.id !== answerId) }));
	}

	/** 지우기 중 401: 창을 닫고 로그인 시트. 이어 보내지 않는다(다시 누르면 창부터, 03 "401 뒤 이어 보내지 않음") */
	async function deleteLoggedOut(key: string) {
		// 지우기에 앞선 판정 읽기(한마디 목록)의 401은 여기서만 안다. 누른 일이라 확인 창·글쓰기는 닫지 않는다(쓰기의 401이면 이미 꺼져 있다)
		markLoggedOut(true);
		pending = null;
		await lostSession(key);
	}

	/** 지워진(지워져 있던) 답의 글쓰기가 지금도 열려 있으면 닫는다. 다른 답의 글쓰기와 그 기준은 건드리지 않는다(#454) */
	function closeDeleted(key: string) {
		if (!writerIs(key)) return;
		editBase = null;
		leaveWriterLayers();
	}

	/** 그 답의 고치던 글만 지운다: 저장 자리는 질문마다 하나라, 같은 질문의 다른 답을 고치던 글일 수 있다 */
	async function discardEditDraftOf(questionId: string, answerId: string) {
		if (!season) return;
		const store = await drafts();
		const at = { code: season.code, questionId, edit: true };
		const d = await store.load(at);
		if (d === null || d.baseAnswerId === null || d.baseAnswerId === answerId) await store.discard(at);
	}

	/** 이 화면에서 [지우기]를 눌러 시트를 연 적이 있는가. 새로고침으로 기록만 남았으면 false(시트를 다시 열지 않는다) */
	let deleteAsked = $state(false);

	async function deleteTemp() {
		if (!writer || !season) return;
		const qid = writer.question.id;
		await (await drafts()).discard({ code: season.code, questionId: qid });
		if (writer?.question.id === qid) writer = { ...writer, temp: false };
		history.back();
		// 눌렀던 [지우기]가 사라졌다: 포커스를 읽기 모양의 닫기 ×로(Sheet가 돌려줄 자리가 없다)
		refocus = ++refocusCount;
	}

	// --- 바꿔 남기기 확인 시트(#458 Q3-458b, 03): 불러온 고치기에서 본문을 보내기 전에 한 번 묻는다 ---
	type ReplaceNext = { kind: 'act'; action: AnswerAction } | { kind: 'private' };
	let replaceNext = $state<ReplaceNext | null>(null);

	function askReplace(next: ReplaceNext) {
		if (busyHere) return;
		replaceNext = next;
		// 새로고침 뒤에도 불러온 고치기가 다시 열리도록 이 기록도 남긴다. 시트는 다시 열지 않는다(아래 시작 때 확인)
		void pushLayer('confirm', (s) => ({ ...s, confirm: 'replace' }));
	}

	/** 시트 "남기기"·"저장": 보낸다. 나만 보기는 이어서 나만 보기 확인 시트(기록 하나를 바꿔 끼운다, 뒤로 가기는 고치기까지) */
	function confirmReplace() {
		const next = replaceNext;
		if (!next || busyHere) return;
		if (next.kind === 'act') void act(next.action);
		else void replaceLayer((s) => ({ ...s, confirm: 'private' }));
	}

	/** 머리 버튼(남기기·저장): 불러온 고치기는 먼저 묻는다 */
	function pressHead(body: string) {
		const action = headAction(body);
		if (!action) return;
		if (writer?.view === 'edit' && writer.loaded) askReplace({ kind: 'act', action });
		else void act(action);
	}

	/** 나만 보는 답의 "다시 남기기" */
	function pressLeaveAgain(body: string) {
		if (!writer?.mine) return;
		const action: AnswerAction =
			// 내 답 읽기의 다시 남기기는 서버 본문 그대로라 본문 없이 보낸다(#479)
			writer.view === 'read'
				? { kind: 'leave_again', answerId: writer.mine.id }
				: { kind: 'leave_again', answerId: writer.mine.id, body };
		if (writer.view === 'edit' && writer.loaded) askReplace({ kind: 'act', action });
		else void act(action);
	}

	const discardEditDraft = async (questionId: string) =>
		season ? (await drafts()).discard({ code: season.code, questionId, edit: true }) : undefined;

	/** 고치기를 마치고 내 답 읽기로(서버 본문). 기록은 pops만큼 돌아간다 */
	function backToRead(pops: number) {
		if (!writer?.mine) return;
		const own = writer.mine;
		editBase = null;
		void discardEditDraft(writer.question.id);
		pendingNav = true;
		writer = { ...writer, view: 'read', body: own.body, base: own.body, loaded: false };
		// 쌓는 중인 고치기 기록이 있으면 그것이 끝난 뒤 돌아간다(빨리 되돌린 글)
		void pushing.then(() => goBack(pops));
	}

	/**
	 * 머리 닫기 ×·Esc(PaperWriter). 고치기(바뀐 글 있음)는 확인 시트. 내 답 읽기·바뀐 글 없는 고치기·새 답은 묻지 않고 글쓰기를 닫는다(Q3-691d A)
	 * (고치기 view는 바뀐 글이 있을 때만 있다. 기준 글로 되돌리면 읽기로 돌아온다)
	 */
	let closingWriter = false;
	// 닫기가 끝났다(글쓰기 기록이 없어졌다): 다음 글쓰기는 다시 닫을 수 있다
	// 글쓰기 기록이 바뀌면(기록 이동이 끝나 page.state가 새로 들어오면) 막음을 푼다. 시간으로 풀지 않는다
	$effect(() => {
		void page.state.writer;
		untrack(() => (closingWriter = false));
	});
	function closeWriter() {
		// 닫는 중에 × 를 또 누르면(두 번 누름) 기록을 한 번 더 돌아 마당 밖으로 나간다: 닫힘이 끝날 때까지 한 번만(#737 QA 7)
		if (closingWriter) return;
		if (writer?.view === 'edit') {
			void pushLayer('confirm', (s) => ({ ...s, confirm: 'discard' }));
			return;
		}
		// 바뀐 글 없음: 묻지 않고 글쓰기를 닫는다. 고치다 되돌린 글은 고치기 기록이 남아 있어 그것까지 돌아간다
		closingWriter = true;
		leaveWriterLayers();
	}

	/** 확인 시트 "나가기": 서버에 보내지 않고, 고치던 글의 기기 저장분을 지우고, 내 답 읽기로(시트와 고치기 기록 둘) */
	function stopEditing() {
		backToRead(popsAbove(stackOf(page.state), 'writer') ?? 0);
	}

	/** 바뀐 글이 있는 고치기에서 브라우저 뒤로가 읽기까지 돌아갔다: 돌아가지 않은 것처럼 고치기에 머물고 확인 시트를 연다(03 "고치기에서 나가기") */
	async function reenterEdit() {
		if (!writer) return;
		pendingNav = true;
		restacking += 1;
		try {
			await restackEdit();
		} finally {
			restacking -= 1;
		}
	}

	async function restackEdit() {
		if (!writer) return;
		// 기록을 다시 쌓는 동안 글쓰기 부품이 다시 만들어진다: 처음 글이 아니라 지금까지 쓴 글로 채운다(#737 QA 1)
		writer = { ...writer, body: editText };
		const qid = writer.question.id;
		const answerId = writer.mine?.id;
		// 기록을 하나씩 쌓는다(`pushLayer`가 앞 기록이 들어온 뒤에 잇는다)
		if (!page.state.writer) await pushLayer('writer', (s) => ({ ...s, writer: writerState(qid, 'read', answerId) }));
		await pushLayer('edit', (s) => ({ ...s, writer: writerState(qid, 'edit', answerId) }));
		// 저장을 보내는 중이면 나가기 확인 시트를 열지 않는다: "저장하지 않고 나갈까요?"는 이미 보낸 글에 틀린 말이다(#454). 고치기에 머문다
		if (!sendingHere) await pushLayer('confirm', (s) => ({ ...s, confirm: 'discard' }));
	}

	/** #458 띠 "남긴 답 보기": 새 답 쓰기를 그 답의 내 답 읽기로 바꾼다. 쓴 글은 채우지 않고 새 답 쓰던 글로 기기에 남는다 */
	async function seeExisting() {
		if (!writer || !season) return;
		const qid = writer.question.id;
		if (!myAnswers.some((a) => a.questionId === qid)) await refreshViewer(season.code, true);
		const init = await prepareWriter(qid, 'read');
		if (!init || init.view !== 'read' || page.state.writer?.questionId !== qid) return;
		pendingNav = true;
		void replaceLayer((s) => ({ ...s, writer: writerState(qid, 'read', init.mine?.id) }));
		applyWriter({ ...init, letter: writer.letter });
	}

	/**
	 * 글쓰기 기록을 다시 쌓는 일이 가는 중인 수(`reenterEdit`·[불러와 고치기]. 첫 고치기는 `recording`). 그동안 기록에 글쓰기 층이 없는 것은 떠남이 아니다:
	 * 쌓기가 끝나면 층이 다시 있다. 효과가 몇 번 도는지와 상관없이 이 값으로 가른다
	 */
	let restacking = 0;
	let hadWriterLayer = false;
	let leftWriter: WriterInit | null = null;
	// 글쓰기 기록과 준비한 글이 어긋나면(새로고침·앞으로 가기·뒤로 가기) 다시 준비한다. 답을 다 받은 뒤(view yard)에만.
	$effect(() => {
		if (view !== 'yard') return;
		const w = page.state.writer;
		// 되돌리는 중의 글쓰기 기록은 떠날 칸이다. 맞추려 들면 기록 바꾸기가 이동 뒤로 밀린 채 준비만 끝없이 되풀이해 popstate가 오지 못한다(#454).
		// 도착하면 기록 상태가 바뀌어 다시 돈다
		if (unwind.pending) return;
		const stateView: WriterView = w?.view ?? 'new';
		if (!pendingNav && untrack(() => writer?.view === 'edit' && editDirty()) && stateView !== 'edit') {
			void untrack(reenterEdit);
			return;
		}
		if (!w) {
			if (restacking > 0 || recording) return;
			// 글쓰기 기록에서 벗어났다: 앞으로 가기로 다시 오면 새로고침처럼 처음부터 준비한다(남은 객체의 옛 글이 저장분을 덮지 않게, #454)
			if (hadWriterLayer) leftWriter = untrack(() => writer);
			hadWriterLayer = false;
			noKeptText = false;
			if (pendingNav) return;
			untrack(() => {
				editBase = null;
				pendingNav = false;
				// 우체통에서 연 글쓰기가 닫혔다: 비워 둔다. 앞으로 가기로 다시 오면 기기의 글과 그 주인부터 다시 본다(#871)
				if (restacking === 0 && !recording && letterSeen) {
					letterSeen = false;
					if (writer?.letter !== undefined) writer = null;
					void focusAfterLetter();
				}
			});
			return;
		}
		// 고치다가 기준 글로 되돌린 글쓰기: 기록은 고치기 그대로이고 모양만 읽기다(기록을 돌아가지 않는다, #737 F6)
		const undone = stateView === 'edit' && writer?.view === 'read';
		hadWriterLayer = true;
		if (leftWriter !== null && untrack(() => writer) === leftWriter) {
			leftWriter = null;
			writer = null;
		}
		if (writer?.question.id === w.questionId && (writer.view === stateView || undone)) {
			if (!recording) pendingNav = false;
			if (w.letter !== undefined) letterSeen = true;
			return;
		}
		if (pendingNav) return;
		const qid = w.questionId;
		// 우체통의 기록을 열지 않고 마당으로 돌아가는 때(#871). 몇 번째 도착인지, 새로고침했는지와 상관없이 기록의 값과 지금 상태로만 정한다
		if (w.letter !== undefined) {
			// 연 계정과 지금 계정이 다르다
			if (untrack(() => auth.userId !== null && w.letter !== '' && w.letter !== auth.userId)) {
				untrack(backToYard);
				return;
			}
			// 새 답 기록인데 그 질문에 내 답이 있다: 이 계정의 새 답 글이 기기에 남아 있을 때만 연다. 남기기가 성공하면 그 글은 지워진다.
			// 답 목록이 없으면 내 답이 없다고 짐작하지 않는다(새 답 쓰기가 열린다)
			if (w.view === undefined && untrack(() => myAnswers.some((a) => a.questionId === qid))) {
				void untrack(() => hasNewDraft(qid)).then((has) => {
					if (page.state.writer !== w) return;
					if (has) reopenWriter(qid, stateView, w.answerId);
					else backToYard();
				});
				return;
			}
		}
		reopenWriter(qid, stateView, w.answerId);
	});

	/** 이 계정(또는 주인 없는)의 빈 글이 아닌 새 답 글이 기기에 있다. 닫힌 시즌은 그 글을 보이지 않으므로 없는 것이다 */
	async function hasNewDraft(questionId: string): Promise<boolean> {
		if (!season || season.closed) return false;
		const d = await (await drafts()).load({ code: season.code, questionId });
		return d !== null && !isBlankAnswer(d.body) && (d.ownerUserId === null || d.ownerUserId === auth.userId);
	}

	/** 기록의 모양대로 글쓰기를 다시 준비해 연다 */
	function reopenWriter(qid: string, stateView: WriterView, answerId: string | undefined) {
		void prepareWriter(qid, stateView, answerId).then((init) => {
			const cur = page.state.writer;
			if (!init) noKeptText = true;
			// 준비하는 사이 되돌리기가 시작됐으면 이 글쓰기는 떠날 칸의 것이다. 글쓰기 층이 남는 이동이면 도착 뒤 효과가 다시 준비한다
			if (!init || cur?.questionId !== qid || pendingNav || unwind.pending) return;
			// 닫힌 시즌이거나 답이 없어져 요청한 모양으로 열 수 없으면 기록의 모양을 맞춘다
			// 새로고침으로 다시 열린 고치기 기록이 바뀐 글 없음이면(고치다 되돌린 뒤) 기록은 그대로 두고 모양만 읽기로 연다
			const opened = cur.letter !== undefined ? { ...init, letter: cur.letter } : init;
			if (init.view === 'edit' && !init.loaded && init.body === init.base) {
				applyWriter({ ...opened, view: 'read' });
				return;
			}
			if (init.view !== (cur.view ?? 'new')) void replaceLayer((s) => ({ ...s, writer: writerState(qid, init.view, init.mine?.id) }));
			if (cur.letter !== undefined) letterSeen = true;
			applyWriter(opened);
		});
	}

	/** 우체통에서 연 글쓰기가 닫혔다: 초점은 우체통, 없어졌으면 마당의 첫 단추. 닫은 쪽이 다른 곳에 두었으면 건드리지 않는다 */
	async function focusAfterLetter() {
		await tick();
		const a = document.activeElement;
		if (a !== null && a !== document.body) return;
		const to = document.querySelector<HTMLElement>('[data-yard-letter]') ?? document.querySelector<HTMLElement>('.branch button:not([disabled])');
		to?.focus({ preventScroll: true });
	}

	// 확인 시트가 닫히면(계속 고치기·닫기 ×·Esc·뒤로) 입력칸으로 포커스(#479)
	// 바꿔 남기기 확인 시트(#458)도 같다. 나만 보기 확인 시트로 바꿔 끼우는 동안은 돌리지 않는다
	let hadDiscard = false;
	$effect(() => {
		const c = page.state.confirm;
		const now = c === 'discard' || c === 'replace';
		if (hadDiscard && !now && c !== 'private') refocus = ++refocusCount;
		hadDiscard = now;
	});

	// 새로고침으로 되살아난 층의 목록(03 "새로고침"): 질문 시트·글쓰기·로그인 시트는 다시 열고, 확인 창·넘겨보기·질문 목록·연출은 닫힌 채 둔다.
	// 확인 창은 아무것도 보내지 않은 채 닫힌다(그 아래 기록이 내 답 읽기·고치기). 이 문서가 연 층이 아니라 되살아난 것뿐이므로(마당을 다 받기 전에는 사람이 아무것도 열 수 없다) 닫을 칸 수는 목록과 `redrawnLength`만으로 정한다.
	// 되돌리기가 끝나기 전에도 다시 그리지 않는 층은 처음부터 그리지 않는다(`staleLayers`): 신호는 기록의 변화(목록이 짧아짐)다
	$effect(() => {
		if (staleLayers && stackDepth(page.state) <= revivedKeep) staleLayers = false;
	});
	let startChecked = false;
	$effect(() => {
		if (view !== 'yard' || startChecked) return;
		startChecked = true;
		untrack(() => {
			const st = stackOf(page.state);
			goBack(st.length - redrawnLength(st));
			if (st.length === redrawnLength(st)) staleLayers = false;
		});
	});
	/** 다시 그리지 않는 층(확인 창)의 값: 되살아난 채 되돌려지기 전에는 없다 */
	const confirmNow = $derived(staleLayers ? undefined : page.state.confirm);

	const writerOpen = $derived(
		page.state.writer !== undefined && writer !== null && writer.question.id === page.state.writer.questionId
	);

	/**
	 * 요청의 응답 뒤에 화면 상태(글쓰기·바뀐 기준·띠·시트·기록)를 바꿔도 되는가(#454): 이 화면이 살아 있고 지금 열린 글쓰기가 그 요청의 답(`key`)이다.
	 * 기록을 바꾸는 길(`goBack`·`backToYard`·`queued`)은 화면이 살아 있는지를 따로 본다
	 */
	const writerIs = (key: string) => alive && writerOpen && sendKey === key;

	// 읽는 사람의 읽기 시트 위에 내 답 글쓰기가 열려 있으면 그 답이 돌아올 자리다. 여는 길(카드, 브라우저 앞으로, 고치기로 되돌림, 새로고침)마다 적지 않고
	// 열린 글쓰기 하나에서 정한다(#870). 글쓰기가 덮은 동안 적고, 다시 그려진 시트가 한 번 쓰고 비운다. 새 답 쓰기(내 답 없음)는 적지 않는다
	$effect(() => {
		if (!canRead || page.state.sheet === undefined || !writerOpen) return;
		const own = writer?.mine;
		if (!own) return;
		restoreQ = own.questionId;
		restoreAnswer = own.id;
	});

	// --- 남기기·고쳐 남기기·저장·다시 남기기·나만 보기 ---
	let pending = $state.raw<AnswerAction | null>(null);
	/** 로그인 시트를 새로 열어야 할 때(또 401) 올린다: 시트가 처음 단계부터 다시 시작한다 */
	let loginKey = $state(0);
	/**
	 * 새로고침으로 되살아난 로그인 시트의 단계(#744): 기록의 `login.start`가 아니라 지금 로그인 상태에서 나온다.
	 * 로그인 안 됨 → 처음, 로그인됐고 닉네임 없음 → 닉네임 짓기, 로그인됐고 닉네임 있음 → 시트를 그리지 않고 그 칸을 돌아간다. 세션을 확인하는 동안은 그리지 않는다.
	 * 이 문서가 연 시트(`openLogin`·`openReadLogin`·`lostSession`)는 해당 없다
	 */
	let loginOpenedHere = $state(false);
	let revivedStart = $state<'intro' | 'nickname' | null>(null);
	let revivedHandled = false;
	let hadLoginLayer = false;
	const loginRevived = $derived(page.state.login !== undefined && !loginOpenedHere);
	$effect(() => {
		const login = page.state.login;
		const status = auth.status;
		const nick = auth.nickname;
		void auth.checkFailed;
		untrack(() => {
			if (login === undefined) {
				if (hadLoginLayer) {
					hadLoginLayer = false;
					loginOpenedHere = false;
					revivedStart = null;
					revivedHandled = false;
				}
				return;
			}
			hadLoginLayer = true;
			if (loginOpenedHere || revivedStart !== null || revivedHandled) return;
			// 세션 확인이 실패로 끝났다(503 등): 로그인 시트를 그릴 수 없으니 되살아난 칸을 한 번 돌아간다. 확인이 도는 동안은 기다린다
			if (status === 'unknown') {
				if (auth.checkFailed) {
					revivedHandled = true;
					history.back();
				}
				return;
			}
			if (status === 'in' && nick !== null) {
				revivedHandled = true;
				history.back();
				return;
			}
			revivedStart = status === 'in' ? 'nickname' : 'intro';
		});
	});

	function openLogin(start: 'intro' | 'nickname') {
		loginOpenedHere = true;
		void pushLayer('login', (s) => ({ ...s, login: { start } }));
	}

	/** 공개 후 읽기 시트의 로그인 링크: 그냥 로그인 시트를 처음(4-1)부터 연다 */
	function openReadLogin(start: 'intro' | 'nickname' = 'intro') {
		loginOpenedHere = true;
		void pushLayer('login', (s) => ({ ...s, login: { start, purpose: 'login' } }));
	}

	/**
	 * 세션 확인 중(`unknown`, 실패 아님)에 로그인이 필요한 동작을 눌렀다(#626): 로그인 시트 전에 도는 확인이 끝나기를 기다린다(새 `GET /auth/me`는 없다).
	 * 그 사이 이 마당의 동작이 보낸 요청이 가는 중으로 친다(확인의 401이 열린 시트를 닫지 않는다, 로그아웃 규칙은 동작이 먼저).
	 * `stay`: 이어 갈 수 있다(로그인함은 `auth.status`, 401은 `out`). `failed`: 기다린 확인이 실패했다. `stop`: 다른 탭 로그아웃·글쓰기 닫음이라 아무것도 하지 않는다
	 */
	async function waitForCheck(needWriter: boolean): Promise<'stay' | 'failed' | 'stop'> {
		const logouts = auth.tabLogouts;
		inFlight += 1;
		let end: Awaited<ReturnType<typeof awaitRunningCheck>>;
		try {
			end = await awaitRunningCheck();
		} finally {
			inFlight -= 1;
		}
		if (auth.tabLogouts !== logouts) return 'stop';
		if (needWriter && !writerOpen) return 'stop';
		return end === 'failed' ? 'failed' : 'stay';
	}

	/** 로그인이 필요한 동작을 눌렀을 때 세션 확인을 기다려야 하나: 확인 중(`unknown`, 실패 아님), 또는 로그인 전 모습에서 다른 탭 로그인의 다시 확인이 도는 중(#626) */
	const mustWaitForCheck = () =>
		(auth.status === 'unknown' && !auth.checkFailed) || (auth.status === 'out' && isCheckRunning());

	/** 읽기 시트의 로그인 링크를 눌렀다. 세션 확인이 실패한 채였으면 시트 전에 다시 확인한다(#609): 로그인함 → 시트 없이 마당을 로그인한 사람으로 다시 받는다(토스트 없음) */
	let retryToast = $state<{ text: string; key: number; retry?: 'summary' | 'writer' | 'letter'; questionId?: string } | null>(null);
	/** 읽기 시트의 로그인 링크가 확인을 기다리는 중(없으면 `null`). 읽기 시트를 닫으면 취소한다: 확인 결과로 로그인 시트를 열지 않는다(flows 1-C, #626) */
	let readWait: AbortController | null = null;
	$effect(() => {
		if (sheetOpen) return;
		untrack(() => {
			readWait?.abort();
			readWait = null;
		});
	});
	async function pressReadLogin() {
		const fromSheet = sheetOpen;
		/** 누른 읽기 시트가 닫혔다(취소 effect보다 먼저 깰 때를 위해 바로도 본다) */
		const closedSince = (press: AbortController) => press.signal.aborted || (fromSheet && !sheetOpen);
		if (mustWaitForCheck() && season) {
			// 세션 확인 중(#626): 도는 확인을 기다린다. 로그인함 → 시트 없이 마당을 다시 받음, 401 → 로그인 시트, 실패 → 토스트 + 다시 시도. 그 사이 시트를 닫으면 로그인함일 때만 마당을 다시 받는다
			if (readWait) return;
			const press = new AbortController();
			readWait = press;
			const code = season.code;
			let end: 'stay' | 'failed' | 'stop';
			try {
				end = await waitForCheck(false);
			} finally {
				if (readWait === press) readWait = null;
			}
			if (end === 'stop') return;
			if (closedSince(press)) {
				if (auth.status === 'in') await refreshViewer(code, true, true);
				return;
			}
			if (end === 'failed') {
				retryToast = { text: commonMessages.noResponseLine, key: (retryToast?.key ?? 0) + 1 };
				return;
			}
			if (auth.status === 'in') {
				await refreshViewer(code, true, true);
				return;
			}
		} else if (auth.status === 'unknown' && auth.checkFailed && season) {
			const code = season.code;
			if (readWait) return;
			const press = new AbortController();
			readWait = press;
			try {
				await recheckSession();
			} finally {
				if (readWait === press) readWait = null;
			}
			if ((auth.status as AuthStatus) === 'in') {
				await refreshViewer(code, true, true);
				return;
			}
			if (closedSince(press)) return;
			if (auth.status === 'unknown') {
				// 다시 확인도 실패: 로그인 시트 없이 토스트 + 다시 시도(1-A "마당을 본 뒤 네트워크 끊김")
				retryToast = { text: commonMessages.noResponseLine, key: (retryToast?.key ?? 0) + 1 };
				return;
			}
		}
		openReadLogin();
	}

	/**
	 * 남기기·저장이 409 season_past로 거절됐다(flows 9 "전환 순간의 경계", #293): 마당이 지난 시즌 모양이 된다. 토스트는 전환 하나에 한 번이다(이미 지난 시즌으로 알았으면 다시 말하지 않는다).
	 * 쓰던 글·고치던 글은 기기에 남고 다시 보내지 않는다. 열려 있는 글쓰기가 새 답이면 마당까지 돌아가고, 내 답 고치기면 서버 본문 읽기 전용으로 둔다.
	 * 함께한 사람이 아니게 되면(나만 보는 답뿐, 함께하지 않은 사람) 쌓은 기록을 돌아가 카드가 보인다
	 */
	/** 지난 시즌이 되었다는 토스트를 이 마당에서 이미 말했다(거절이 여럿 와도 한 번, `enter`가 지운다) */
	let pastSaid = false;
	async function becamePast(sentView: 'new' | 'read' | 'edit', key: string, own_: boolean) {
		if (!season) return;
		const code = season.code;
		// 자기 저장의 거절은 앞에서 같은 문장이 나왔어도 다시 말한다: 말없이 글이 바뀌지 않게(flows 03, #454)
		const first = !pastSaid || own_;
		pastSaid = true;
		season = { ...season, past: true };
		if (first) notice(sentView === 'edit' ? answerMessages.pastOnEdit : answerMessages.pastOnLeave);
		// 떠난 화면이거나 지금 열린 글쓰기가 다른 답의 것이면 글쓰기·기록·보낼 것은 건드리지 않는다(#454)
		if (!own_) {
			if (alive) await refreshViewer(code, true);
			return;
		}
		pending = null;
		const own = writer?.mine ?? null;
		if (writer === null || own === null) {
			backToYard();
			await refreshViewer(code, true);
			return;
		}
		if (page.state.login || page.state.confirm) goBack(1);
		editBase = null;
		writer = { ...writer, view: 'read', body: own.body, base: own.body };
		await refreshViewer(code, true);
		if (endedCard) {
			backToYard();
			return;
		}
		const fresh = myAnswers.find((a) => a.id === own.id);
		if (fresh && writer && writerIs(key)) writer = { ...writer, body: fresh.body, mine: fresh, base: fresh.body };
	}

	/** 로그인을 마친 뒤 마당이 그려질 것: 연출을 안 본 읽는 사람은 연출(토스트 없음), 그 밖은 토스트 "로그인했어요" */
	function landAfterLogin(code: string, guard?: { ticket: string; opens: number }) {
		if (canRead && viewer !== null && !viewer.revealSeen) {
			// 기다리는 사이 사람이 마당 위에 무언가를 열었다(다시 닫았어도): 이번엔 연출도 토스트도 없다. 다음 진입에 연다(명세 33)
			if (guard !== undefined && yardOpens !== guard.opens) return;
			void openRevealAfterLeave(code, false, guard?.ticket);
		} else notice(authMessages.loggedIn);
	}

	/** 로그인 시트의 마무리. 확인을 기다리는 사이 시트를 닫았으면 아무것도 이어서 하지 않는다(#754: 글은 두고 보내지 않는다) */
	function loginDone() {
		if (page.state.login === undefined) return;
		void (readLogin ? afterReadLogin() : afterLogin());
	}

	/** 읽기 시트의 로그인 시트가 끝났다(로그인 + 닉네임 있음): 기록을 돌아가 요약을 다시 받고 계정에 맞는 마당으로 */
	async function afterReadLogin() {
		if (!season) return;
		const code = season.code;
		// 로그인이 끝난 순간의 표와 마당 위 기록 수: 기다림마다 뒤에서 견준다. 달라졌으면 말풍선·연출·토스트·본 기록이 모두 없다(명세 33)
		const guard = { ticket: data.ticket(), opens: yardOpens };
		backToYard();
		await refreshViewer(code, true, true);
		if (guard.ticket !== data.ticket()) return;
		// 요약을 못 받은 때의 화면은 `shown`이 정한다(#293). 여기서는 받은 뒤의 일만
		if (past) {
			// 지난 시즌 마당에는 첫 진입 안내가 없다
			center = null;
			landAfterLogin(code, guard);
			return;
		}
		const bubble = await revealedEntryBubble(code, { canRead, hasAnswer: mine.size > 0 });
		if (guard.ticket !== data.ticket()) return;
		center = bubble;
		landAfterLogin(code, guard);
	}

	/** 카카오에서 돌아옴(읽기 시트의 로그인 링크에서 시작한 그냥 로그인, 04 "돌아갈 곳"). 들어올 때 요약은 이미 받았다 */
	async function resumeKakaoLogin(code: string) {
		const o = takeKakaoLoginHandoff(resolve('/i/[code]', { code }));
		if (!o || o.kind === 'already') return;
		if (o.kind === 'in') {
			if (o.nickname) landAfterLogin(code);
			else openReadLogin('nickname');
			return;
		}
		// 취소(문장 없음)·실패(카카오 실패 문장): 읽기 시트 위에 로그인 시트를 처음부터. 카드(지난 시즌)에는 시트가 없어 카드 위에 로그인 시트만
		kakaoFailed = o.kind === 'failed';
		if (!endedCard) {
			openSheet();
			await tick();
		}
		openReadLogin('intro');
	}

	/**
	 * 카드가 되었다(거절·새 요약·로그인이 바뀜): 열려 있던 시트·넘겨보기·글쓰기·확인의 기록을 닫아 브라우저 뒤로 한 번이면 마당을 연 곳으로 간다(#293, 명세 09).
	 * 로그인 시트가 열려 있으면 기록은 둔다: 시트가 닫힌 뒤 남은 기록을 같은 길로 닫는다. 새 깊이 계산은 없다(`backToYard`)
	 */
	$effect(() => {
		if (shown !== 'ended') return;
		const st = page.state;
		if (st.login !== undefined) return;
		if (stackDepth(st) === 0) return;
		untrack(() => {
			backToYard();
		});
	});

	/** 쌓은 기록(시트·넘겨보기·글쓰기·로그인·확인)을 한 번에 돌아가 마당으로 */
	/** 이미 되돌리는 중이면(카드가 된 효과와 로그아웃이 함께 부른 때) 두 번 되돌려 마당 앞 화면으로 나가지 않는다(`Unwind`) */
	function backToYard(forLogout = false) {
		goBack(stackDepth(page.state), forLogout);
	}

	/** 남긴 뒤(#737 F4): 글쓰기·로그인·확인 기록만 돌아가 연 시트가 그대로 보이게 한다. 시트 기록은 둔다 */
	function backToSheet() {
		// 시트가 없으면(브라우저 뒤로를 여러 번 눌러 마당까지 갔다가 고치기가 다시 쌓은 글쓰기 `reenterEdit`) 글쓰기 층만 닫는다
		const st = stackOf(page.state);
		goBack(popsAbove(st, 'sheet') ?? popsBelow(st, 'writer'));
	}

	/** 글쓰기 머리 버튼: 새 답·고치기는 남기기, 나만 보는 답은 저장(나만 보는 채로) */
	function headAction(body: string, fromLoggedOut = false): AnswerAction | null {
		if (!writer || !season) return null;
		const { mine: own, question } = writer;
		if (own === null || fromLoggedOut) return { kind: 'leave', code: season.code, questionId: question.id, body };
		return own.isPrivate
			? { kind: 'save_private', answerId: own.id, body }
			: { kind: 'edit', answerId: own.id, body };
	}

	/**
	 * 보내기 전에 기다리는 중인 `act()`의 누름(없으면 `null`). 취소는 이 AbortController 하나로 나타낸다.
	 * 기다리는 사이 글쓰기가 닫히거나(다른 질문·같은 질문을 다시 열어도 앞 누름은 나가지 않는다), 앞 계정의 글이라 닫히거나, 다른 탭에서 로그아웃하면 취소한다(flows 1-C "기다리는 동안 글쓰기를 닫음")
	 */
	let waiting: AbortController | null = null;

	/** 기다리는 누름을 취소한다: "남기는 중"과 보낼 것을 비워 새 글쓰기의 남기기가 눌리게 한다. 취소된 누름은 깨어나도 아무 상태도 건드리지 않는다 */
	function cancelWaiting() {
		if (!waiting) return;
		waiting.abort();
		waiting = null;
		waitingSend?.end();
		waitingSend = null;
		pending = null;
	}

	// 글쓰기가 닫히면 기다리는 누름을 취소한다. 닫힘을 바로 아는 자리가 많아(뒤로 가기·Esc·×·다른 질문) 닫힘을 보는 이 한 곳에서 한다
	$effect(() => {
		if (!writerOpen) untrack(cancelWaiting);
	});

	async function act(action: AnswerAction | null) {
		if (!action) return;
		const key = sendKey;
		if (!key || busyHere) return;
		const h = ledger.begin(key, action.kind, sendOwner); // 두 번 눌러도 한 번만 보낸다(flows 3 "남기는 중")
		waitingSend = h;
		pending = action;
		const press = new AbortController();
		waiting = press;
		/**
		 * 이 누름이 취소됐다. 취소는 위 `$effect`가 하지만 이미 끝난 약속을 기다리던 누름은 그 effect보다 먼저 깰 수 있어서 `!writerOpen`도 바로 본다.
		 * 닫힌 글쓰기가 아직 취소되지 않았으면 여기서 취소한다(내 누름일 때만)
		 */
		const gone = () => {
			if (!press.signal.aborted && !writerOpen && waiting === press) cancelWaiting();
			return press.signal.aborted;
		};
		// 보내기 직전(로그인 시트를 열기 전 포함) 쓰던 글을 바로 저장한다(web-client-parts.md 2-3 3). 하지 못해도 글이 남는다
		await (await drafts()).flush();
		// 세션 확인 중(실패 아님)에 눌렀다(#626): 도는 확인을 기다린다(새 확인 없음). 실패는 다른 갈래보다 먼저 적용한다: 띠, 다시 확인을 보내지 않는다
		if (mustWaitForCheck()) {
			const end = await waitForCheck(true);
			if (end === 'stop') {
				// 다른 탭 로그아웃은 `showLoggedOutLook`이 글쓰기·보낼 것을 이미 정리했다. 닫은 글쓰기는 쓴 글만 기기에 남긴다
				if (waiting === press) cancelWaiting();
				return;
			}
			if (gone()) return;
			if (end === 'failed') {
				waiting = null;
		waitingSend = null;
				h.end();
				alreadyBand = false;
				failedText = null;
				failedBand = true;
				return;
			}
			if (auth.status === 'in' && season) {
				await refreshViewer(season.code, true, true);
			}
		} else if (auth.status === 'unknown' && auth.checkFailed) {
			// 세션 확인이 실패한 채 로그인이 필요한 동작을 눌렀다(#609): 로그인 시트 전에 세션을 다시 확인한다. 로그인함 → 요약을 다시 받고 시트 없이 이어 간다
			await recheckSession();
			if ((auth.status as AuthStatus) === 'in' && season) {
				await refreshViewer(season.code, true, true);
			} else if (auth.status === 'unknown' && !gone()) {
				// 다시 확인도 실패: 로그인 시트를 열지 않고 남기기 실패 띠(3절 "네트워크 끊김"). 글은 그대로
				waiting = null;
		waitingSend = null;
				h.end();
				alreadyBand = false;
				failedBand = true;
				return;
			}
		}
		await orphanDecision;
		if (gone()) return;
		// 앞 계정의 글이면 보내지 않는다. `orphan`은 로그인 시트가 닫혀야 `leaveOtherAccount`가 취소하므로 그 전에는 이 값으로 안다
		if (orphan !== null) {
			cancelWaiting();
			return;
		}
		waiting = null;
		waitingSend = null;
		if (auth.status !== 'in' || auth.nickname === null) {
			h.end();
			const start = auth.status !== 'in' ? 'intro' : 'nickname';
			// 확인 시트에서 누른 것이면 로그인 시트가 그 자리를 갈아 끼운다(`lostSession`과 같다): 시트 위에 시트를 쌓지 않는다
			if (page.state.confirm) {
				loginOpenedHere = true;
				void replaceLayer({ ...page.state, confirm: undefined, login: { start } }, 'login');
			} else openLogin(start);
			return;
		}
		await send(h);
	}

	/** 이 시즌에서 보이는 내 답(나만 보는 답이 아닌 답)이 이 답 하나뿐인가. 혼자 시즌은 서버가 정한다(링크 시즌은 주인도 같은 규칙, 12-10 결정 9) */
	function isLastVisible(answer: { id: string; isPrivate: boolean }): boolean {
		if (answer.isPrivate || owner?.visibility === 'private') return false;
		// 보이는 질문의 답만 센다(보관·지운 질문의 답은 보이는 답이 아니다)
		const open = new Set(season?.questions.map((q) => q.id));
		return myAnswers.filter((a) => !a.isPrivate && open.has(a.questionId)).length === 1;
	}

	function openPrivate() {
		if (busyHere) return;
		// 마지막 보이는 답이면 확인 시트 없이 토스트 한 문장(공개 전후 같다, 03 81줄)
		if (writer?.mine && isLastVisible(writer.mine)) {
			notice(answerMessages.lastVisible);
			return;
		}
		// 불러온 고치기는 나만 보기 확인 시트 앞에 바꿔 남기기 확인 시트를 거친다(#458 planner 판단: 두 시트를 차례로)
		if (writer?.view === 'edit' && writer.loaded) {
			askReplace({ kind: 'private' });
			return;
		}
		void pushLayer('confirm', (s) => ({ ...s, confirm: 'private' }));
	}

	/**
	 * 로그인 효과가 마당 값을 받지 않는 때(PM 12-25): 지금 로그인 표로 보낸 쓰기가 가는 중이거나, 로그인 시트가 이어 보낼 것(`pending`)을 쥐고 있다.
	 * 쓰기가 끝나면 그 길이 직접 받고, 보내지 않게 되면(남기기 실패, 시트 닫기) 값이 내려가 효과가 그때 받는다. 새 답 로그인의 요약은 남긴 뒤 한 번이다.
	 * 앞 계정이 보낸 쓰기는 쉬는 이유가 아니다: 그 응답은 버려지니 지금 계정의 요약을 바로 받는다(명세 "응답 규칙")
	 */
	let writeTicket = $state<string | null>(null);
	const writeHold = $derived(
		(writeTicket !== null && writeTicket === loginTicket()) || (pending !== null && page.state.login !== undefined)
	);

	/** 이 마당이 보낸 남기기와 누른 동작의 세션 확인 가운데 끝나지 않은 수. 그사이의 401은 그 동작의 규칙이 먼저다(계약 13) */
	let inFlight = 0;
	let sendSeq = 0;
	async function send(handle?: Send) {
		const key = sendKey;
		if (!key) return;
		const h = handle ?? ledger.begin(key, pending?.kind ?? 'leave', sendOwner);
		h.rebind(); // 로그인 전에 누른 항목은 지금 계정의 항목이 된다
		const id = ++sendSeq;
		writeTicket = data.ticket();
		inFlight += 1;
		try {
			await sendInner(h);
		} finally {
			inFlight -= 1;
			h.end(); // 자기 항목만 지운다
			closeAfterAnswer();
			// 더 새로 시작한 보내기가 있으면 그쪽이 쥔 값을 풀지 않는다
			if (id === sendSeq) {
				writeTicket = null;
			}
		}
	}

	/**
	 * 답 요청이 끝났다(성공·실패·버린 늦은 결과 모두). 그사이 401로 로그인이 꺼졌고 글쓰기가 닫혀 있으면 열린 시트·넘겨보기와 그 기록을 걷는다
	 * (계약 13 ②: 401을 받은 그 요청 자신은 "도는 중"에 세지 않는다). 다른 답 요청이 아직 돌면 시트는 두고, 그릴 수 없게 된 넘겨보기의 기록만 걷는다
	 * (남으면 ×·뒤로의 첫 누름이 헛돈다). 그사이 다시 로그인했으면 새 로그인의 화면이라 손대지 않는다. 로그인 시트와 쓰던 질문 글은 그대로다
	 */
	function closeAfterAnswer() {
		if (!alive || auth.status !== 'out' || writerOpen) return;
		if (page.state.login !== undefined || (contributeOpen && listTyped())) return;
		if (inFlight > 0) {
			goBack(popsBelow(stackOf(page.state), 'flip'), true);
		} else if (page.state.sheet !== undefined || page.state.flip !== undefined) closeForLogout();
	}

	async function sendInner(h: Send) {
		const action = pending;
		if (!action || !writer || !season) return;
		// 보낼 때의 질문·모양을 잡아 둔다: 응답은 몇 초 뒤에 온다. 그사이 다른 질문 글쓰기로 옮겼으면 그쪽을 닫거나 지우지 않는다(#737 QA 2)
		const sentQid = writer.question.id;
		const sentView = writer.view;
		const sentAnswerId = writer.mine?.id;
		const sentSerial = openSerial;
		const sentLoaded = writer.loaded;
		const code = season.code;
		failedBand = false;
		failedText = null;
		privateFailure = null;
		const sentTicket = data.ticket();
		// 누른 때 묶인 계정(#755). 아래 기다림(글 저장소 열기) 뒤가 아니라 지금 잡는다
		const sentAccount = account;
		const store = await drafts();
		const at = { code, questionId: sentQid };
		// 보내기 직전 견주기(안전판, "글의 주인" 표): 글이나 열린 답의 주인이 지금 계정이 아니면 보내지 않는다. 15와 같게 끝난다
		const foreign = (id: string | null | undefined) => typeof id === 'string' && id !== auth.userId;
		const blocked = () =>
			foreign(store.ownerOfDraft(at)) ||
			foreign(store.ownerOfDraft({ ...at, edit: true })) ||
			(writer?.mine != null && writerOwner !== null && writerOwner !== auth.userId);
		// 보낼 때 기기에 있던 임시 저장된 글(불러온 고치기가 남긴 글의 뿌리)
		const tempAtSend = sentLoaded ? ((await store.load({ code, questionId: sentQid }))?.body ?? '') : '';
		const sent = await data.write(
			() => {
				h.leave();
				return sendAnswer(action, sentAccount, () => h.arrived());
			},
			{ blocked, succeeded: (r) => r.kind === 'done', checkedOut: (r) => r.kind === 'login' && r.checked === true }
		);
		// 남기기가 성공하면 보내는 중은 그 글쓰기가 닫히는 순간까지 이어진다: 그사이 "남기기"가 또 가지 않게. 닫은 뒤의 요약·목록 받기는 다음 글을 막지 않는다
		// 자기 항목만 바꾸고 지운다: 다른 글쓰기가 이어 보내는 중이어도 그쪽의 보내는 중을 풀지 않는다
		h.arrived();
		if (!(sent.kind === 'done' && sent.value.kind === 'done')) h.end();
		if (sent.kind === 'blocked') {
			pending = null;
			// 누른 저장이 글의 주인이 다른 계정이라 나가지 않았다: 저장하지 못했다는 토스트(W-755a). 그 글쓰기를 나갔으면 토스트만
			if (alive && sendKey === h.key) orphan = { toast: false, changed: true, keepSheet: true };
			else notice(authMessages.accountChanged);
			return;
		}
		if (sent.kind === 'stale') {
			// 보낸 때와 로그인이 달라졌다(#754 10·11): 토스트·띠·연출·글쓰기 닫기 없음. 다른 계정으로 다시 보내지 않는다. 같은 계정이면 마당을 한 번 다시 받는다
			if (pending === action) pending = null;
			if (sent.sameAccount) await refreshViewer(code, true);
			return;
		}
		if (sent.kind !== 'done') return;
		const res = sent.value;
		if (res.kind === 'done') {
			const stillHere = writerIs(h.key);
			if (pending === action) pending = null;
			// 공개 뒤 처음 남기는 사람(읽는 사람이 아니던 사람)은 남긴 직후 연출을 본다(시안 6-2A)
			const leftQuestionId = sentQid;
			// 남긴 순간 쓰던 글은 지운다(로그인 표와 상관없이: 보낸 계정의 글이다). 글쓰기를 닫기 전에 끝내 요약·목록을 받는 동안 기기에 남지 않게 한다
			// 저장분 정리(#479 03 "글쓰기 모양별 저장"): 고치기는 고치던 글만 지운다. 새 답 쓰던 글은 덮지도 지우지도 않는다. 내 답 읽기의 나만 보기·다시 남기기는 건드리지 않는다
			// 보낸 글과 같은 기기의 글만 지운다: 요청이 가는 사이 같은 자리에 새로 쓴 글은 남는다(#454)
			const sentBody = 'body' in action ? (action.body ?? '') : '';
			if (sentView === 'edit') {
				await discardSent({ code, questionId: sentQid, edit: true }, sentBody, sentAnswerId);
				// 불러온 고치기가 남기면 그 글(임시 저장된 글)은 이제 남긴 답이다. 글 칸을 눌러 연 고치기는 임시 저장된 글을 건드리지 않는다(#458)
				if (sentLoaded) await discardSent({ code, questionId: sentQid }, [sentBody, tempAtSend]); // 불러온 임시 저장된 글: 보낼 때 기기에 있던 글이거나 보낸 글일 때만 지운다(그 뒤 새로 쓴 글은 남긴다)
			} else if (action.kind === 'leave') await discardSent({ code, questionId: sentQid }, sentBody);
			data.patch(sentTicket, (b) => ({ myAnswers: upsertAnswer(b.myAnswers, res.answer) }));
			// 떠났다 돌아온 화면과 받아 둔 다이어리 목록이 듣는다. 이 화면이 열린 채여도 알린다: 그사이 다른 화면이 옛 값을 받았을 수 있다
			h.succeeded();
			// 글 지우기를 기다리는 사이 로그인이 바뀌었다: 보낸 계정의 일은 끝났다. 화면·토스트·연출은 지금 계정의 것이라 건드리지 않는다(#754 10·11)
			if (sentTicket !== data.ticket()) return;
			// 연출을 열지는 서버의 요약이 정한다(#754 3절): 새 답을 남겼고 공개 뒤이고 연출을 봤는지 모르면, 글쓰기는 main처럼 바로 닫고(마당으로)
			// 요약은 닫은 뒤에 받는다. 마당이 그대로 비어 있을 때만 연출을 연다. 사람이 다른 것을 열었거나 요약을 못 받으면 "남겼어요"만 하고 다음 진입에 연다
			const canReadBefore = canRead;
			const needSummary = revealed && action.kind === 'leave' && !firstReveal && viewer?.revealSeen !== true;
			const knownNewcomer = revealed && action.kind === 'leave' && (!canReadBefore || revealAfterLeave);
			revealAfterLeave = false;
			if (!stillHere) {
				// 다른 질문 글쓰기로 옮겨 간 뒤(또는 화면을 떠났다 돌아온 뒤)에 도착한 응답: 지금 화면의 그 답 글쓰기는 닫히게 알리고 답만 반영한다
				h.end();
				notice(doneNotice(action.kind));
				await refreshViewer(code, true);
				return;
			}
			replaceNext = null;
			editBase = null;
			// 공개 뒤 처음 남기는 사람(읽는 사람이 아니던 사람)의 연출은 마당에서 열리니 시트까지 돌아간다. 그 밖은 글쓰기만 닫고 연 시트로(#737 F4)
			// 나만 보기(확인 시트) 성공도 연 시트에 머문다(대표 12-24 Q3-737c B). 공개 뒤 나만 보기로 함께한 사람이 아니게 되면 시트는 그대로 두고
			// 남의 답은 화면에서 거둔다(canRead가 false가 되어 읽기 시트가 남의 답을 그리지 않는다. 서버도 이미 본문을 주지 않는다)
			const toSheet = !knownNewcomer && !needSummary && page.state.sheet !== undefined && !firstReveal;
			if (toSheet) {
				restoreQ = leftQuestionId;
				backToSheet();
			} else backToYard();
			h.end(); // 글쓰기가 닫혔다: 이어지는 요약·목록 받기는 다음 글을 막지 않는다
			const opensAtClose = yardOpens;
			// 토스트는 연출이 열리면 닫을 때, 아니면 지금(요약을 기다리면 결과가 난 뒤 한 번)
			if (!knownNewcomer && !needSummary) {
				if (firstReveal) heldNotice = doneNotice(action.kind);
				else notice(doneNotice(action.kind));
			}
			if (sparklesMe(action.kind)) {
				if (toSheet) sparkleWaiting = true;
				else meSparkle += 1;
			}
			let summaryOk = false;
			if (needSummary) summaryOk = await refreshViewer(code, true);
			else await refreshViewer(season.code, true);
			// 요약을 기다리는 사이 로그인이 바뀌었다: canRead·viewer는 지금 계정의 값이다. 토스트·연출·도착 장면·본 기록 모두 없다
			if (sentTicket !== data.ticket()) return;
			// 받는 사이 화면을 떠났다: 연출·도착 장면 없이 토스트만
			if (!alive) {
				if (needSummary) notice(doneNotice(action.kind));
				return;
			}
			const untouched = yardOpens === opensAtClose;
			const unseenNow = summaryOk && canRead && viewer !== null && !viewer.revealSeen;
			const newcomer = knownNewcomer || (needSummary && unseenNow);
			if (!newcomer) {
				if (needSummary) notice(doneNotice(action.kind));
				return;
			}
			if (!untouched) {
				notice(doneNotice(action.kind));
				return;
			}
			if (canRead && viewer !== null && !viewer.revealSeen) {
				heldNotice = doneNotice(action.kind);
				arrivalAfterReveal = true;
				// 로그인 직전엔 읽는 사람이 아니었어도, 공개 전부터 답이 있던 함께한 사람·주인은 걸어오는 사람 안에 둔다(안내·내 불빛 있음)
				const first = !viewer.isOwner && [...viewer.answered].every((id) => id === leftQuestionId);
				await openRevealAfterLeave(code, first, sentTicket);
			} else {
				notice(doneNotice(action.kind));
				await showArrival(sentTicket);
			}
			return;
		}
		if (res.kind === 'failed') h.refused(res.error);
		// 다시 연 같은 답의 글쓰기에 바뀐 글이 있으면 앞 요청의 거절은 그 글쓰기의 것이 아니다(#454). 자기 "저장"의 거절에서 바뀐다
		const reopenedWithWork =
			res.kind === 'failed' &&
			(res.error === 'season_past' || res.error === 'season_closed' || res.error === 'not_found') &&
			openSerial !== sentSerial &&
			holdsWork;
		const ownWriter = writerIs(h.key) && !reopenedWithWork;
		if (res.kind === 'failed' && res.error === 'season_past') {
			// 어느 글쓰기에서 보낸 요청이든(그 사이 다른 질문 글쓰기로 옮겼어도) 마당이 지난 시즌 모양이 된다(#293)
			await becamePast(sentView, h.key, ownWriter);
			return;
		}
		if (!ownWriter) {
			// 글쓰기를 나갔거나(뒤로) 다른 질문 글쓰기로 옮겨 간 뒤에 온 실패·거절: 지금 글쓰기에 띠·닫기·확인 시트 되돌리기를 하지 않는다(#737 QA 2). 세션이 끊긴 일만 따로 다룬다
			// 글쓰기를 나간 뒤(뒤로)·다른 글쓰기를 연 뒤 온 실패는 토스트로 알린다. 401은 정해진 문장이 없어 누른 일의 실패 문장을 쓰고 로그인 시트를 열지 않는다(#454, #744 3)
			if (res.kind === 'login') {
				await (await drafts()).flush();
				notice(failureLine(action.kind, res));
			} else if (res.kind === 'failed') {
				// 거절은 그 거절의 지금 문장을, 그 밖은 누른 일의 실패 문장을 알린다. 지금 연 글쓰기의 글·모양·띠는 건드리지 않는다(#744 3)
				if (res.error === 'season_closed') {
					if (season) season = { ...season, closed: true };
					notice(answerMessages.seasonClosedWhileWriting);
				} else if (res.error === 'last_visible_answer') notice(answerMessages.lastVisible);
				// 질문이 그 사이 보관·지워졌다(새 답은 `invalid_question`, 03 "질문이 그 사이 보관·지워짐")
				else if (questionIsGone(res.error)) notice(diaryMessages.questionGone);
				else if (res.error === 'already_answered') {
					// 앞 글은 임시 저장된 글이 된다(#458): 그 글에 이 계정을 붙인다. "남긴 답 보기"는 없다
					notice(answerMessages.alreadyBand);
					if (auth.userId !== null) await (await drafts()).adopt({ code, questionId: sentQid }, auth.userId);
				} else if (res.error === 'not_found' && sentView !== 'new') notice(answerMessages.answerGone);
				else notice(failureLine(action.kind, res));
				await refreshViewer(code, true);
			}
			return;
		}
		if (res.kind === 'failed' && res.error === 'season_closed') {
			// 글쓰기를 연 사이 시즌이 닫힘(다른 기기): 토스트 + 읽기 전용(서버 본문). 쓰던 글은 기기에 남고 다시 보내지 않는다(#426, 03 95줄)
			pending = null;
			season = { ...season, closed: true };
			notice(answerMessages.seasonClosedWhileWriting);
			if (!writer.mine) backToYard(); // 새 답은 읽을 본문이 없다: 마당까지 돌아간다
			else {
				if (page.state.login || page.state.confirm) goBack(1);
				// 서버의 내 답을 다시 불러와 읽기 전용으로 보인다(03 95줄). 실패하면 처음 받은 본문을 둔다. 고치던 글은 기기에 남는다
				editBase = null;
				writer = { ...writer, view: 'read', body: writer.mine.body, base: writer.mine.body };
				await refreshViewer(season.code, true);
				const fresh = myAnswers.find((a) => a.id === writer?.mine?.id);
				if (fresh && writer && writerIs(h.key)) writer = { ...writer, body: fresh.body, mine: fresh, base: fresh.body };
			}
			return;
		}
		if (res.kind === 'failed' && res.error === 'last_visible_answer') {
			// 시트를 연 사이 마지막 보이는 답이 됨(다른 기기): 시트를 닫고 토스트, 글쓰기에 머묾(03 82줄). 시트를 이미 뒤로 닫았어도 그 거절의 문장이다(#454)
			if (page.state.confirm) goBack(1);
			notice(answerMessages.lastVisible);
			void refreshViewer(season.code, true);
			return;
		}
		if (res.kind === 'failed' && res.error === 'already_answered') {
			// 이 계정의 그 질문에 답이 이미 있다(#458, 번호·카카오 모두). 새 답 쓰기 그대로 띠 + "남긴 답 보기". 고쳐 남기기(PATCH)를 보내지 않고 쓴 글은 기기에 남는다.
			// 내 답을 다시 받아 질문 줄을 "내 답"으로 바꾼다
			if (page.state.login || page.state.confirm) goBack(1);
			failedBand = false;
			alreadyBand = true;
			// 쓴 글은 이때부터 임시 저장된 글이다: 그 글에 이 계정을 붙인다(Q3-170b 이유 ①). 고친 때는 그대로라 30일을 다시 세지 않는다
			if (auth.userId !== null) await (await drafts()).adopt({ code: season.code, questionId: sentQid }, auth.userId);
			await refreshViewer(season.code, true);
			return;
		}
		if (res.kind === 'failed' && res.error === 'not_found' && writer.mine) {
			// 연 사이 다른 기기에서 이 답을 지웠다(03 경계): 알리고 글쓰기를 닫고 내 답을 다시 받는다. 고치던 글은 지운다
			const qid = writer.question.id;
			editBase = null;
			void discardEditDraft(qid);
			forgetMine(writer.mine.id);
			leaveWriterLayers();
			notice(answerMessages.answerGone);
			await refreshViewer(season.code, true);
			return;
		}
		// 질문이 그 사이 보관·지워졌다(새 답은 `invalid_question`): 그 문장만. 글쓰기와 글은 그대로다(03 "질문이 그 사이 보관·지워짐")
		if (res.kind === 'failed' && questionIsGone(res.error)) {
			if (page.state.login || page.state.confirm) goBack(1);
			failedBand = false;
			alreadyBand = false;
			notice(diaryMessages.questionGone);
			return;
		}
		if (res.kind === 'login' && writer.mine) {
			await lostSession(h.key);
			return;
		}
		if (page.state.confirm === 'private' && !page.state.login) {
			// 나만 보기 확인 시트에서 실패(03 "빈 상태, 로딩, 오류"): 시트에 머문다. 버튼 위에 한 문장이 생기고 시트는 아래 끝을 둔 채 위끝이 올라간다. 다시 하기는 "나만 보기"를 다시 누른다
			privateFailure = failureLine('make_private', res);
			return;
		}
		if (page.state.login || page.state.confirm) {
			// 로그인 시트에서 이어 한 것·바꿔 남기기 확인이 실패: 글쓰기로 돌아가 띠를 띄운다. 이름·로그인을 다시 묻지 않는다(12-05 Q4-7).
			// 나만 보기·저장·다시 남기기 실패도 남기기와 같은 띠(#168 PM 판단, 시안 빈 곳 9)
			goBack(1);
			alreadyBand = false;
			failedText = failureLine(action.kind, res);
			failedBand = true;
			return;
		}
		if (res.kind === 'login') {
			await (await drafts()).flush();
			if (writerIs(h.key)) openLogin('intro');
		} else if (res.kind === 'nickname') {
			await (await drafts()).flush();
			if (writerIs(h.key)) openLogin('nickname');
		} else {
			alreadyBand = false;
			failedText = failureLine(action.kind, res);
			failedBand = true;
		}
	}

	const questionIsGone = (error: string) => error === 'question_archived' || error === 'question_deleted' || error === 'invalid_question';

	/** 누른 일이 하지 못한 때의 한 문장(#454): 응답을 받지 못했으면(끊김·20초) "…확인하지 못했어요", 아니면 지금 문장 */
	function failureLine(kind: AnswerAction['kind'], res: AnswerResult): string {
		const unsure = res.kind === 'failed' && isUnsure(res.error);
		if (kind === 'leave') return unsure ? answerMessages.unsureLeave : answerMessages.failed;
		if (kind === 'make_private') return unsure ? diaryMessages.privateUnsure : diaryMessages.privateFailed;
		return unsure ? answerMessages.unsureSave : answerMessages.failedSave;
	}

	// --- 공개 후: 읽기 시트 닫기·넘겨보기 자리(#201) ---
	/** 읽기 시트를 닫는다. 어떤 닫기에도 말풍선은 없다(12-23 #714, 앞 판의 공개일 질문 말풍선을 없앴다) */
	function closeRead() {
		history.back();
	}

	/** 답 목록을 다시 받는다. 받았으면 true */
	async function reloadAnswers(code: string): Promise<boolean> {
		data.setLoading();
		await refreshViewer(code);
		// refreshViewer가 바꾼 값을 다시 읽는다(위 대입으로 좁힌 타입을 풀려고 넓은 타입으로 받는다)
		const after: string = answersState;
		return after === 'ready';
	}

	/** 넘겨보기를 열 수 있게 답 목록을 갖춘다. 없으면 다시 받고, 그래도 없으면 토스트(flows 7) */
	async function readyToFlip(): Promise<boolean> {
		if (!season || !canRead) return false;
		if (answersState === 'failed' && !(await reloadAnswers(season.code))) {
			notice(answerMessages.openFailed);
			return false;
		}
		return true;
	}

	/** 넘겨보기를 연다(사람별·질문별·한 통씩). 답 목록이 없으면 다시 받고, 그래도 없으면 화면을 바꾸지 않고 토스트(flows 7) */
	async function openFlip(mode: 'person' | 'question' | 'mixed', target: string, start?: string): Promise<boolean> {
		if (!(await readyToFlip())) return false;
		void pushLayer('flip', (s) => ({ ...s, flip: start === undefined ? { mode, target } : { mode, target, start } }));
		return true;
	}

	/** 연출 끝 장면 "한 통씩 넘겨 읽기" */
	let mixedBusy = false;
	async function readMixed() {
		// 열기에 실패하면 끝 장면을 닫지 않고 토스트만(12-10 대표 결정). 다시 누르면 답 목록을 다시 받는다
		if (mixedBusy) return; // 연타해도 다시 받기·pushState는 한 번
		mixedBusy = true;
		try {
			if (!(await readyToFlip())) return;
			// 다시 보기였으면 연출 칸을 넘겨보기로 한 번에 바꿔 끼운다(돌아오면 연출이 아니라 아래 읽기 시트, [sheet, flip]). 기록 이동도 기다림도 없다.
			// 시트 칸을 더 만들지 않는다(같은 시트가 두 칸이면 시트 ×가 두 번 걸린다)
			const flip = { mode: 'mixed' as const, target: '' };
			if (page.state.reveal) {
				flipReplacedReveal = true;
				void replaceLayer((s) => ({ ...s, reveal: undefined, flip }), 'flip');
			} else {
				flipReplacedReveal = false;
				void pushLayer('flip', (s) => ({ ...s, flip }));
			}
			// 한 통씩 끝 장에서 도착 장면이 뜬다(①): 연출을 닫을 때의 장면은 쓰지 않는다
			arrivalAfterReveal = false;
			firstReveal = false;
			flushHeldNotice();
		} finally {
			mixedBusy = false;
		}
	}

	/** 내 빈 장 "질문 보고 쓰기": 읽기 시트의 [질문] 칸으로(12-10 대표 결정). 마당에서 왔으면 이 자리를 읽기 시트로 바꾼다 */
	function writeFromFlip() {
		readTab = 'questions';
		if (page.state.sheet) return history.back();
		sheetSize = 'base';
		void replaceLayer({ sheet: { id: SHEET_ID, size: 'base' } }, 'sheet');
	}

	const flipOpen = $derived(!staleLayers && !droppedUnderLogin && page.state.flip !== undefined && canRead);
	/**
	 * 연출 칸을 넘겨보기로 바꿔 끼운 직후다(`readMixed`): 연출 동안 읽기 시트는 그려지지 않았다. 시트가 넘겨보기와 같은 때 새로 그려지면 `Sheet`가 옆 요소인 넘겨보기를 inert로 막으므로
	 * 넘겨보기가 열려 있는 동안 시트를 그리지 않는다(닫히면 시트가 그려진다). 넘겨보기 기록이 없으면 이 값은 시트를 숨기지 않고, 넘겨보기가 한 번 열렸다 닫히면 꺼진다
	 */
	let flipReplacedReveal = $state(false);
	let sawFlip = false;
	$effect(() => {
		const has = page.state.flip !== undefined;
		untrack(() => {
			if (has) sawFlip = true;
			else if (sawFlip) {
				sawFlip = false;
				flipReplacedReveal = false;
			}
		});
	});
	const readSheetHidden = $derived(flipReplacedReveal && page.state.flip !== undefined);


	// --- 카카오에서 돌아옴 ---
	let kakaoFailed = $state(false);
	const kakaoForLogin = $derived(
		season ? { action: { kind: 'login' as const }, from: resolve('/i/[code]', { code: season.code }) } : null
	);
	const kakaoFor = $derived(
		season && writer
			? {
					action: { kind: 'hang' as const, code: season.code, questionId: writer.question.id },
					from: resolve('/i/[code]', { code: season.code })
				}
			: null
	);

	async function resumeKakao(code: string) {
		let kakaoOther = false;
		const o = takeKakaoHandoff(code);
		if (!o || o.action.kind !== 'hang') return;
		const q = season?.questions.find((x) => x.id === (o.action.kind === 'hang' ? o.action.questionId : ''));
		if (!q) return; // 그 사이 질문이 없어졌다: 마당만
		if (endedCard) {
			// 남기기에서 카카오로 갔다 오는 사이 지난 시즌이 되어 카드가 보인다(#293): 글쓰기는 열지 않고 쓰던 글은 기기에 남는다. 취소·실패면 카드 위에 로그인 시트만,
			// 로그인했으면 닉네임 짓기가 남았을 때만 시트를 열고 아니면 지난 시즌이 되었다는 토스트 한 번
			if (o.kind === 'cancelled' || o.kind === 'failed') {
				kakaoFailed = o.kind === 'failed';
				openReadLogin('intro');
			} else if (o.kind === 'in' && !o.nickname) openReadLogin('nickname');
			else notice(answerMessages.pastOnLeave);
			return;
		}
		// 로그인하면서 앞 계정의 글을 지웠다(#757, 메모리의 사실): 글쓰기를 열지 않고 "로그인했어요"만. 닉네임 짓기가 남았으면 글쓰기를 열고 로그인이 끝날 때(afterLogin) 같은 사실을 본다
		if (o.kind === 'in') {
			const store = await drafts();
			// 새 문서라 메모리가 비었다: 이 길에서만 기기 저장을 읽은 결과를 기다린다(닉네임 짓기가 남았어도 afterLogin이 쓸 사실을 먼저 정해 둔다)
			const other = await store.droppedByLogin({ code, questionId: q.id }, { fromStorage: true }).catch(() => false);
			if (other && o.nickname) {
				await store.discard({ code, questionId: q.id });
				await store.discard({ code, questionId: q.id, edit: true });
				revealAfterLeave = false;
				notice(authMessages.loggedIn);
				return;
			}
			kakaoOther = other;
		}
		openSheet();
		await tick();
		// 쓴 글로 새 답을 남기려던 길이다: 계정에 그 질문의 답이 있어도 읽기·고치기로 열지 않는다(#458)
		await openWriter(q, true);
		await tick();
		if (!writer) return;
		// 로그인 시트가 끝나면(afterLogin) 이 동작을 마저 한다. 번호 로그인 경로와 같게 로그인 전 글쓰기 상태의 남기기(leave)다.
		// 돌아온 뒤 계정의 기존 답(writer.mine)으로 고치기(edit)를 만들면 그 답을 덮어쓴다(#402). 이미 답이 있으면 서버 409가 띠가 된다(#458)
		pending = headAction(writer.body, true);
		// 앞 계정의 글이라서 지운 자리: 닉네임 짓기가 끝나면 글쓰기를 닫는다(`afterLogin`이 이 표를 본다)
		// 로그인 시트(닉네임 짓기)가 열릴 때까지는 글쓰기를 닫지 않는다: 시트가 아직 없는 이 순간에 닫으면 닉네임 짓기가 사라진다(상태로 정한다)
		if (o.kind !== 'in' || !o.nickname) loginOpening = true;
		if (kakaoOther) orphan = { toast: true, keepSheet: false };
		if (o.kind === 'cancelled' || o.kind === 'failed') {
			kakaoFailed = o.kind === 'failed';
			openLogin('intro');
		} else if (!o.nickname) openLogin('nickname');
		else if (writer.body.trim() !== '') {
			// 쓰던 글(기기 저장)로 글쓰기 머리 버튼 동작을 한다. 실패면 글쓰기 + 띠(send의 실패 처리)
			await send();
		}
	}

	/**
	 * 이미 있는 답을 보내다 401(03 #506, 확인된 보냄·글 칸을 눌러 연 고치기 모두): 로그인 시트를 연다. 불러온 고치기는 그 아래 그대로, 글 그대로.
	 * 바꿔 남기기 확인 시트는 로그인 시트로 바꿔 끼운다(다시 열지 않는다). 로그인 시트가 이미 열려 있었으면(또 401) 처음부터 다시 연다
	 */
	async function lostSession(key: string) {
		// 로그인 전 상태는 `send()`가 이미 알렸다. 로그인 시트를 닫고 다시 누르면 보내지 않고 바로 로그인 시트를 연다(03 #506, PM 12-27)
		await (await drafts()).flush();
		if (!writerIs(key)) return;
		replaceNext = null;
		const s = page.state;
		if (s.login) {
			loginKey += 1;
			return;
		}
		if (s.confirm) {
			loginOpenedHere = true;
			void replaceLayer({ ...s, confirm: undefined, login: { start: 'intro' } }, 'login');
		} else openLogin('intro');
	}

	/**
	 * 쓰던 글·열린 답의 주인이 지금 계정이 아니다(#754 12·14·15·16, "글의 주인" 표): 앞 계정의 글을 모두 지우고 보내지 않는다. 글쓰기까지 닫는다.
	 * 마당은 새로 로그인한 계정으로 다시 받는다(03 #506). 토스트는 이 탭에서 로그인했을 때만(12·16), 다른 탭·세션 확인이 알려 준 15·14는 없다
	 */
	async function leaveOtherAccount(opts: { toast: boolean; changed?: boolean; keepSheet: boolean }) {
		orphan = null;
		if (!writer || !season) return;
		const code = season.code;
		const qid = writer.question.id;
		cancelWaiting();
		pending = null;
		replaceNext = null;
		editBase = null;
		writer = null;
		const store = await drafts();
		await store.discard({ code, questionId: qid, edit: true });
		await store.discard({ code, questionId: qid });
		// 다른 탭이 알려 준 15는 연 시트가 남는다(6처럼). 이 탭의 로그인(12·16)은 글쓰기까지 모두 닫는다
		if (opts.keepSheet) backToSheet();
		else backToYard();
		await refreshViewer(code, true, true);
		if (opts.toast) notice(authMessages.loggedIn);
		else if (opts.changed === true) notice(authMessages.accountChanged);
	}

	/**
	 * 글의 주인이 지금 계정이 아니라서 글쓰기를 닫아야 하는 자리(#754). 로그인 알림(`onDraftsLogin`)과 보내기 직전 견주기가 적고, 효과 하나가 로그인 시트가 닫힌 뒤 닫는다.
	 * 시트가 열려 있는 동안은 두고 본다(시트의 마무리가 `afterLogin`이다)
	 */
	let orphan = $state<{ toast: boolean; changed?: boolean; keepSheet: boolean } | null>(null);
	/** 이 글쓰기를 연 때의 계정(없으면 null). 내 답 읽기·고치기의 주인이다: 그 답은 이 계정의 것이다("글의 주인" 표) */
	let writerOwner: string | null = null;
	let writerKey = '';
	$effect(() => {
		// 글쓰기가 바뀌었다(열림, 다른 질문, 다른 답으로 바뀜): 그때의 계정이 주인이다. 닫으면 잊는다
		const key = writer === null ? '' : `${writer.question.id}|${writer.mine?.id ?? ''}`;
		untrack(() => {
			if (key !== writerKey) writerOwner = key === '' ? null : (auth.status === 'in' ? auth.userId : writerOwner);
			writerKey = key;
		});
	});

	/** 로그인 알림에서 정한 글의 주인 판단. `afterLogin`이 이것이 끝나기를 기다린다(순서에 기대지 않는다) */
	let orphanDecision: Promise<void> = Promise.resolve();

	/**
	 * 지금 이 탭이 아는 계정(userId)이 글쓰기의 글 주인이 아니면 true. 저장소의 정리 결과(`droppedByLogin`, 메모리의 사실)와 열린 답의 주인을 본다.
	 * 로그인 전부터 쓴 글(주인 없음)과 같은 계정의 글은 false다
	 */
	async function textIsOtherAccounts(userId: string): Promise<boolean> {
		if (!writer || !season) return false;
		const at = { code: season.code, questionId: writer.question.id };
		const qid = at.questionId;
		const store = await drafts();
		const dropped =
			(await store.droppedByLogin(at).catch(() => false)) || (await store.droppedByLogin({ ...at, edit: true }).catch(() => false));
		if (writer?.question.id !== qid) return false;
		return dropped || (writer.mine !== null && writerOwner !== null && writerOwner !== userId);
	}

	$effect(() =>
		onDraftsLogin(({ userId, from, replaced }) => {
			// 이 탭이 로그인한 줄 알던 계정과 다른 계정이 됐다(14, 알게 된 길과 상관없다, 명세 62줄): 글쓰기까지 모두 닫고 보던 연출도 닫는다. 새로 열지 않는다(다음 진입).
			// 쓰기의 401을 받은 탭은 이미 로그인 전 모습이라 `replaced`가 아니다(15): 닫을 것이 없고 글쓰기는 아래 주인 판단이 가른다
			if (replaced === true) showLoggedOutLook(true);
			if (!writer) return;
			const toast = from === 'this-tab';
			// 누른 동작이 확인을 기다리는 중에 다른 계정으로 확인됐다: 저장하지 못했다는 토스트(W-755a)
			const changed = from === 'check' && (inFlight > 0 || waiting !== null);
			orphanDecision = textIsOtherAccounts(userId).then((other) => {
				if (other) orphan = { toast, changed, keepSheet: from === 'other-tab' };
			});
		})
	);

	/** 글 주인이 다르다고 정해졌다: 로그인 시트가 닫혀 있으면 글쓰기를 닫는다 */
	let loginOpening = false;
	$effect(() => {
		const o = orphan;
		if (page.state.login !== undefined) loginOpening = false;
		if (o === null || page.state.login !== undefined || loginOpening) return;
		untrack(() => void leaveOtherAccount(o));
	});

	/** 로그인 시트가 끝났다(로그인 + 닉네임 있음): 하던 일을 마저 한다. 글의 주인이 다른 계정이면 보내지 않는다 */
	async function afterLogin() {
		const a = pending;
		// 로그인 알림이 정한 글의 주인 판단을 기다린다(알림과 이 호출의 순서에 기대지 않는다)
		await orphanDecision;
		if (orphan !== null) {
			// 시트를 닫으면 글쓰기까지 닫는 효과가 이어서 한다. 보내지 않는다
			pending = null;
			if (page.state.login !== undefined) goBack(1);
			return;
		}
		if (pending !== a) return;
		// 보낼 것이 없다(로그인 시트를 연 채 새로고침): 저절로 보내지 않고 시트만 닫는다
		if (!a) {
			void settleAfterReload();
			return;
		}
		void send();
	}

	/** 로그인 시트를 연 채 새로고침한 뒤 로그인이 끝났다: 서버의 내 답으로 고치기를 맞추고 시트를 닫는다. 그 답이 이 계정에 없으면 다른 계정이다 */
	async function settleAfterReload() {
		if (!writer || !season) {
			history.back();
			return;
		}
		const qid = writer.question.id;
		const stub = writer.mine;
		await refreshViewer(season.code, true, true);
		// 받는 사이 화면을 떠났거나 시트가 닫혔거나 다른 글쓰기가 되었으면 손대지 않는다(#454)
		if (!alive || page.state.login === undefined || writer?.question.id !== qid) return;
		// 새 답(내 답 없음): 글쓰기와 글, 기기 저장분은 그대로 두고 로그인 시트만 닫는다. 저절로 보내지 않는다.
		// 다른 계정의 글인지는 위 `orphan` 하나가 가른다(여기서 다시 판정하지 않는다)
		if (stub === null) {
			history.back();
			return;
		}
		const fresh = myAnswers.find((x) => x.questionId === qid && x.id === stub?.id);
		if (!fresh) {
			await leaveOtherAccount({ toast: true, keepSheet: false });
			return;
		}
		if (writer?.question.id === qid) writer = { ...writer, mine: fresh, mode: writerModeOf(fresh), base: fresh.body };
		editBase = fresh.body;
		history.back();
	}

	/**
	 * 로그인 시트가 닫혔는데 연 단추가 사라져(카드 → 마당) 초점이 문서 바탕에 떨어졌으면 마당의 첫 단추로 둔다(#293). 카드면 `EndedCard`가 제목으로 받는다
	 */
	let loginWasShown = false;
	let focusYardNext = false;
	$effect(() => {
		const now = loginShown;
		const here = shown;
		untrack(() => {
			if (loginWasShown && !now) focusYardNext = true;
			loginWasShown = now;
			if (!focusYardNext || now) return;
			if (here === 'ended') focusYardNext = false;
			if (here !== 'yard') return;
			focusYardNext = false;
			void tick().then(() => {
				const a = document.activeElement;
				if (a === null || a === document.body)
					document.querySelector<HTMLElement>('.branch button:not([disabled])')?.focus({ preventScroll: true });
			});
		});
	});

	/** 로그인 시트를 닫았다(×·Esc·뒤로). 이미 있는 답을 고치던 중이면 보낼 것을 버리고 입력칸으로 포커스(03 #506) */
	function closeLogin() {
		kakaoFailed = false;
		history.back();
	}

	/**
	 * 로그아웃을 따라 같은 주소에서 로그인 전 모습으로 바꾼다(#607, 계약 13): "(나)"·←·관리·내 답을 없애고 열린 시트·넘겨보기·한 장·연출을 닫는다. 토스트 없음.
	 * 다른 탭의 로그아웃·계정 삭제 알림이면(#605, 계약 14) 열린 글쓰기도 닫는다: 쓰던 글은 알림이 이미 지웠고 닫으면 입력이 없어 다시 저장되지 않는다.
	 * 글쓰기가 열려 있거나 남기기가 도는 중이면 어느 요청의 401이든 글쓰기와 그 아래 기록을 둔다(계약 13, 03 "늦은 결과"). 누가 낸 401이든 그 밖에는 열린 시트·넘겨보기를 닫는다.
	 * 질문을 쓰는 칸이 열려 있으면 글쓰기처럼 두고 목록도 닫지 않는다(다른 탭 로그아웃은 닫는다)
	 */
	function showLoggedOutLook(fromOtherTab: boolean) {
		center = null;
		firstReveal = false;
		// 질문 칸에 쓰던 글이 있으면 다른 탭의 로그아웃도 401과 같다: 목록과 글이 남는다
		if (contributeOpen && listTyped()) return;
		resetListDraft(listDraft);
		if (fromOtherTab) return closeForLogout();
		if (page.state.login !== undefined && !writerOpen) {
			droppedUnderLogin = true;
			return;
		}
		// 누른 동작의 401(`outByAction`)은 그 동작이 갈 곳을 정한다(한마디는 `followRequestLogout`, #755). 글쓰기가 열려 있거나 남기기가 도는 중이면 어느 요청의 401이든 그대로 둔다
		if (auth.outByAction || holdsAnswer()) return;
		closeForLogout();
	}

	/** 지킬 답 글이 있다: 글쓰기가 열려 있거나 남기기가 도는 중 */
	const holdsAnswer = () => inFlight > 0 || writerOpen;

	/**
	 * 한마디의 401이 로그인을 껐고 이 마당이 떠 있다(그 요청을 낸 카드가 남아 있는지는 상관없다).
	 * 지킬 답 글·질문 글이 있으면 그대로, 넘겨보기가 열려 있으면 웹 첫 주소(false), 닫았으면 마당의 로그인 전 모습이다(계약 13).
	 * 이 마당에서 보낸 한마디만 여기로 온다. 로그인한 채 보낸 것이라 그때 로그인 시트는 떠 있지 않다
	 */
	function takeCommentLogout(): boolean {
		// 질문 글: 넘겨보기를 닫고 질문 칸에 쓰는 사이 늦은 401이 올 수 있다. 그 글은 남긴다
		if (holdsAnswer() || (contributeOpen && listTyped())) {
			// 글쓰기 없이 답 요청만 돌면 그릴 수 없게 된 넘겨보기의 기록을 걷는다
			closeAfterAnswer();
			return true;
		}
		if (page.state.flip !== undefined) return false;
		closeForLogout();
		return true;
	}
	onMount(() => setYardLogout(takeCommentLogout));

	function closeForLogout() {
		tourOn = false;
		cancelWaiting();
		pending = null;
		replaceNext = null;
		editBase = null;
		writer = null;
		// 같은 로그아웃을 따라 웹 첫 주소로 가는 이동(한마디 401 등)이 시작됐으면 기록 되돌리기로 덮지 않는다
		if (!leavingForFirstAddress()) backToYard(true);
	}

	let seenTabLogouts = auth.tabLogouts;
	let wasLoggedIn = false;
	$effect(() => {
		const status = auth.status;
		const tabLogouts = auth.tabLogouts;
		untrack(() => {
			const fromOtherTab = tabLogouts !== seenTabLogouts;
			seenTabLogouts = tabLogouts;
			if (status === 'in') wasLoggedIn = true;
			else if (status === 'out' && (wasLoggedIn || fromOtherTab)) {
				wasLoggedIn = false;
				showLoggedOutLook(fromOtherTab);
			}
		});
	});

	// 글쓰기와 로그인 시트가 한꺼번에 열리면(로그인 시트를 연 채 새로고침) 글쓰기가 먼저 뒤 화면을 inert로 둬서 로그인 시트가 눌리지 않는다.
	// 글쓰기가 뜬 다음 틱에 로그인 시트를 그린다
	let loginAfterWriter = $state(false);
	$effect(() => {
		if (page.state.login === undefined || !writerOpen) {
			loginAfterWriter = false;
			return;
		}
		let live = true;
		void tick().then(() => {
			if (live) loginAfterWriter = true;
		});
		return () => (live = false);
	});

	/** 로그인 시트가 떠 있다: 글쓰기에서 남기려고 연 것·읽기 시트의 로그인, 그리고 마당이 아닌 갈래(카드·불러오는 중·실패)에서 연 로그인(#293) */
	const loginShown = $derived(
		season !== null &&
			view === 'yard' &&
			page.state.login !== undefined &&
			(!loginRevived || revivedStart !== null) &&
			((writerOpen && loginAfterWriter) || page.state.login.purpose === 'login' || (past && shown !== 'yard'))
	);

	/**
	 * 로그인 시트의 마무리가 글쓰기의 것이 아니다: 읽는 로그인이거나, 마당이 아닌 갈래에서 글쓰기 없이 연 것(#293).
	 * 글쓰기가 있으면 마당이 잠깐 '불러오는 중'이어도(지난 시즌에서 로그인한 직후) 누른 일을 이어 한다(#800, #755)
	 */
	const readLogin = $derived(page.state.login?.purpose === 'login' || (shown !== 'yard' && !writerOpen));

	// 로그인 시트가 닫혔다(×·Esc·뒤로, 보낸 결과 포함): 이미 있는 답을 고치던 중이면 보낼 것을 버리고 입력칸으로 포커스(03 #506)
	let hadLogin = false;
	$effect(() => {
		const now = page.state.login !== undefined;
		if (hadLogin && !now) {
			untrack(() => {
				if (writer?.mine && writer.view === 'edit') {
					pending = null;
								refocus = ++refocusCount;
				}
			});
		}
		hadLogin = now;
	});
</script>

<svelte:window onpopstate={endLetterWait} />

{#snippet ownerHead()}
	<OwnerHead
		title={season?.title ?? ''}
		canShare={owner?.visibility === 'link' && !soloYard && !past}
		onback={() => void leaveYard()}
		{backLabel}
		onshare={openInvite}
		onmanage={openManage}
	/>
{/snippet}

<svelte:head>
	<title>{pageTitle(shown === 'link_error' ? screenNames.linkError : shown === 'load_failed' ? screenNames.yardFailed : screenNames.yard)}</title>
</svelte:head>

<div class="branch">
{#if shown === 'loading'}
	<Loading label={seasonMessages.loading} background={SKY} />
{:else if shown === 'link_error'}
	<LinkError />
{:else if shown === 'load_failed'}
	<Offline title={seasonMessages.loadFailedTitle} reason={shownFailure} onretry={() => void enter(page.params.code ?? '')} />
{:else if season}
	{#if shown === 'ended'}
		<EndedCard
			title={season.title}
			chip={pastChipText(season.revealAt)}
			loggedIn={auth.status === 'in'}
			onseasons={() => void goto(resolve('/seasons'))}
			onlogin={() => void pressReadLogin()}
			covered={loginShown}
		/>
	{:else}
	{#if revealed}
		<!-- 연출이 열려 있는 동안 뒤 마당은 두지 않는다(가려져 있고 별 반짝임만 계속 그린다) -->
		{#if !revealOpen}
		<RevealedYard
			{season}
			{canRead}
			roster={viewer?.participants ?? []}
			loggedIn={auth.status === 'in'}
			bubble={center}
			invite={inviteLines}
			onbubbleclose={closeCenter}
			onTree={openSheet}
			onsign={openPeople}
			onback={() => void leaveYard()}
			{backLabel}
			oninvite={() => void invite()}
			canInvite={!soloYard && !past}
			chip={past ? pastChipText(season.revealAt) : undefined}
			onenter={(nickname: string) => void openFlip('person', nickname)}
			tour={tourOn && tourKind === 'after'}
			covered={yardCovered}
			ontourend={endTour}
			head={owner ? ownerHead : undefined}
			{mailbox}
			onface={endLetterWait}
			{meSparkle}
		/>
		{/if}
	{:else}
	<Yard
		{season}
		participants={viewer?.participants ?? []}
		{bubble}
		invite={inviteLines}
		loggedIn={auth.status === 'in'}
		onbubbleclose={closeBubble}
		onTree={openSheet}
		onback={() => void leaveYard()}
		{backLabel}
		head={owner ? ownerHead : undefined}
		oninvite={() => void invite()}
		canInvite={!soloYard}
		{focus}
		{meSparkle}
		covered={yardCovered}
		tour={tourOn && tourKind === 'before'}
		ontourend={endTour}
		newAnswers={showsNewAnswerSparkle({ loggedIn: auth.status === 'in', hasNewAnswers: viewer?.hasNewAnswers ?? false })}
	/>
	{/if}
	{#if inviteOpen}
		<InviteSheet
			code={season.code}
			title={season.title}
			revealAt={season.revealAt}
			closed={season.closed}
			onclose={() => history.back()}
		/>
	{/if}
	{#if sheetOpen && revealed && !revealOpen && !readSheetHidden}
		<ReadSheet
			questions={season.questions}
			{canRead}
			{mine}
			{bodies}
			{answersState}
			answers={canRead ? readable : []}
			participants={canRead ? (viewer?.participants ?? []) : []}
			canInvite={!soloYard && !past}
			soloCode={owner?.visibility === 'private' ? season.code : null}
			bind:size={sheetSize}
			bind:tab={readTab}
			onclose={closeRead}
			onpick={(q: SeasonQuestion) => void openWriter(q)}
			onmine={(a: ReadAnswer) => void openMine(a)}
			onwrite={(q: SeasonQuestion) => void openWriter(q, true)}
			onretry={retryAnswers}
			onperson={(nickname: string, answerId: string) => void openFlip('person', nickname, answerId)}
			oncard={(a: ReadAnswer) => void openFlip('question', a.questionId, a.id)}
			oninvite={() => void invite()}
			onreplay={replay}
			closed={season.closed}
			{past}
			restore={restoreQ}
			{restoreAnswer}
			{restoreReplay}
			onrestored={restored}
			{openRows}
			fold={zoneFold}
			onlogin={auth.status !== 'in' ? () => void pressReadLogin() : undefined}
		/>
	{:else if sheetOpen && !revealed}
		<QuestionSheet
			questions={season.questions}
			{mine}
			{bodies}
			questionsState={answersState}
			participants={viewer?.participants ?? []}
			canInvite={!soloYard}
			soloCode={owner?.visibility === 'private' ? season.code : null}
			soloRevealed={isRevealedAt(season.revealAt)}
			bind:size={sheetSize}
			onclose={() => history.back()}
			onpick={(q: SeasonQuestion) => void openWriter(q)}
			onretry={retryAnswers}
			onperson={showPerson}
			oninvite={() => void invite()}
			closed={season.closed}
			restore={restoreQ}
			fold={zoneFold}
			bind:scrollTop={questionScroll}
			canContribute={viewer?.contribute.canContribute === true}
			oncontribute={openContribute}
			{restoreContribute}
		/>
	{/if}
	{#if contributeOpen && season && listViewer}
		<QuestionList
			rows={contributeRows}
			open={listViewer.contribute.canContribute}
			signedOut={auth.status !== 'in'}
			topLine={contributeLine}
			draft={listDraft}
			onback={() => history.back()}
			onadd={(zone: ZoneWire, text: string) => contributeThen((code) => contributeQuestion(code, text, zone, account))}
			onsave={(id: string, patch: { text?: string; zone?: ZoneWire }) => contributeThen((code) => changeContributed(code, id, patch, account))}
			ondelete={(id: string) => contributeThen((code) => deleteContributed(code, id, account))}
		/>
	{/if}
	{#if flipOpen && page.state.flip}
		<AnswerFlip
			mode={page.state.flip.mode}
			target={page.state.flip.target}
			start={page.state.flip.start}
			questions={season.questions}
			answers={readable}
			participants={viewer?.participants ?? []}
			revealAt={season.revealAt}
			from={page.state.sheet ? 'list' : 'tree'}
			closed={season.closed}
			{past}
			onclose={() => history.back()}
			onfinish={() => {
				// 한 통씩 넘겨 읽기 끝 장 "트리로 가기"(①): 마당으로 돌아오고 도착 장면
				history.back();
				void showArrival();
			}}
			onwrite={writeFromFlip}
		/>
	{/if}
	{#if revealOpen}
		{@const day = revealDay(season.revealAt)}
		<RevealStage title={season.title} roster={revealWithoutMe ? (viewer?.participants ?? []).filter((p) => !p.isMe) : (viewer?.participants ?? [])}>
			{#snippet end()}
				<RevealEnd {day} onread={readMixed} onlater={closeReveal} />
			{/snippet}
		</RevealStage>
	{/if}
	{#snippet answerMenu()}
		{#if writer?.mine}
			<AnswerMenu answerId={writer.mine.id} rows={['delete']} onpick={askDeleteAnswer} fit disabled={busyHere} />
		{/if}
	{/snippet}
	{#if writerOpen && writer}
		{#key `${writer.question.id}:${writerClosed}:${writerPast}`}
			<PaperWriter
				code={season.code}
				seasonTitle={season.title}
				question={writer.question}
				initialBody={writer.body}
				baseAnswerId={writer.mine?.id ?? null}
				mode={writer.mode}
				failed={failedBand}
				already={alreadyBand}
				onseeexisting={() => void seeExisting()}
				temp={writer.temp}
				loaded={writer.loaded}
				ontempload={() => void loadTemp()}
				ontempdelete={askDeleteTemp}
				busy={busyHere}
				sending={sendingHere}
				busyKind={busyKind}
				failedText={failedText}
				locked={busyHere}
				reading={writer.view === 'read'}
				editFromRead={writer.view === 'edit'}
				onbody={onBody}
				{refocus}
				onclose={closeWriter}
				onhang={pressHead}
				onprivate={openPrivate}
				onleaveagain={pressLeaveAgain}
				onnotice={notice}
				noSwitch={solo}
				{revealed}
				closed={writerClosed}
				past={writerPast}
				menu={writer.view === 'read' && writer.mine ? answerMenu : undefined}
			/>
		{/key}
	{/if}
	{#if confirmNow === 'private' && writerOpen && writer?.mine}
		{@const target = writer.mine}
		{@const editing = writer.view === 'edit'}
		{@const loadedEdit = writer.loaded}
		<PrivateSheet
			busy={busyHere}
			sending={sendingHere}
			{revealed}
			failure={privateFailure}
			onconfirm={() =>
				void act(
					// 바뀐 글이 있는 고치기는 고친 글과 함께 한 요청으로(Q3-12 B, C-479d). 읽기·바뀐 글 없음은 본문 없이
					editing && (editDirty() || loadedEdit)
						? { kind: 'make_private', answerId: target.id, body: editText }
						: { kind: 'make_private', answerId: target.id }
				)}
			onclose={() => history.back()}
		/>
	{/if}
	{#if confirmNow === 'discard' && writerOpen && writer?.view === 'edit'}
		<DiscardSheet onstop={stopEditing} onkeep={() => history.back()} />
	{/if}
	{#if confirmNow === 'replace' && writerOpen && writer?.view === 'edit' && replaceNext}
		<ReplaceSheet
			variant={replaceNext.kind === 'act' && replaceNext.action.kind === 'save_private'
				? 'private'
				: replaceNext.kind === 'act' && replaceNext.action.kind === 'leave_again'
					? 'leave_again'
					: 'save'}
			busy={busyHere}
			sending={sendingHere}
			onconfirm={confirmReplace}
			onkeep={() => history.back()}
		/>
	{/if}
	{#if confirmNow === 'deleteAnswer' && answerDeleteAsked && writerOpen && writer?.view === 'read' && writer.mine}
		{@const target = writer.mine}
		<DeleteWindow
			line={judge.line}
			extra={judge.extra}
			busy={busyHere}
			sending={sendingHere}
			failure={deleteFailure}
			onconfirm={() => void confirmDeleteAnswer()}
			onclose={() => history.back()}
			opener={() => document.querySelector<HTMLElement>(`[data-answer-id="${target.id}"]`)}
		/>
	{/if}
	{#if confirmNow === 'deleteTemp' && deleteAsked && writerOpen && writer?.view === 'read'}
		<DeleteTempSheet ondelete={() => void deleteTemp()} onkeep={() => history.back()} />
	{/if}
	{/if}
{/if}
</div>
<!--
  로그인 시트는 갈래(`shown`) 밖의 이 한 곳에만 둔다(#293): 마당·카드·불러오는 중·실패 화면이 뒤에서 바뀌어도 같은 인스턴스가 이어져 단계(닉네임 짓기 등)를 잃지 않는다.
  시트가 열린 동안 갈래 전체(뒤에 새로 그려진 화면 포함)는 inert다: `Sheet`가 옆 요소인 `.branch`를 스스로 inert로 만들고 닫을 때 풀며 연 단추로 초점을 돌려준다(우리는 inert를 따로 걸지 않는다)
-->
{#if loginShown && page.state.login}
	{#key loginKey}
	<LoginSheet
		start={loginRevived ? (revivedStart ?? page.state.login.start) : page.state.login.start}
		purpose={page.state.login.purpose === 'login' ? 'login' : 'hang'}
		kakao={readLogin ? kakaoForLogin : kakaoFor}
		{kakaoFailed}
		sending={sendingHere}
		onclose={closeLogin}
		ondone={loginDone}
	/>
	{/key}
{/if}
{#if arrival}
	<ArrivalScene kind="keepsake" year={arrival.year} onplace={placeArrival} />
{/if}
<ActionToast
	text={retryToast?.text ?? null}
	key={retryToast?.key}
	action={{
		label: commonMessages.retry,
		onclick: () => {
			// 누르는 순간 닫는다(누른 버튼에 포커스가 남아 시간이 멈추므로 부르는 쪽이 닫는다). 다시 실패하면 새 key로 다시 나온다
			const summary = retryToast?.retry === 'summary';
			const line = retryToast?.retry === 'letter';
			const writerQ = retryToast?.retry === 'writer' ? season?.questions.find((q) => q.id === retryToast?.questionId) : undefined;
			retryToast = null;
			if (line) pressLetter();
			else if (summary && season) void receiveSummary(season.code);
			else if (writerQ) void openWriter(writerQ);
			else void pressReadLogin();
		}
	}}
	onhide={() => (retryToast = null)}
/>
<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => {
		if (toast?.lent !== undefined) finishNotice(toast.lent);
		toast = null;
	}} />

<style>
	/* 갈래 전체를 감싸는 한 곳(로그인 시트가 `Sheet`의 옆 요소 inert로 갈래 전체를 막는다). 배치에는 끼지 않는다 */
	.branch {
		display: contents;
	}
</style>
