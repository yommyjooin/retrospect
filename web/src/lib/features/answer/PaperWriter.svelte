<!--
  종이 글쓰기(flows 3절, proto-yard.md "종이 글쓰기", flow-01-entry.md 3-3·6-2, web-client-ui.md 2-3 PaperWriter).
  - 머리: 왼쪽 닫기, 가운데 시즌 이름, 오른쪽은 모양이 정한다: 새 답 쓰기 "남기기", 고치기(바뀐 글 있음)·다이어리 고치기 "저장"(#691), 내 답 읽기·바뀐 글 없는 고치기 ⋯(`menu` 자리). 닫을 때 묻지 않는다(확인은 여는 쪽).
  - 내 답 읽기(reading, #479): 입력칸은 읽기 전용, 포커스는 닫기 ×("닫기"). 글 칸을 눌러 고친다(#691, 아래 "글 칸을 누름").
    입력칸에 닿는 것이 곧 고치기(바뀐 글 없음)다. 여기서 글이 처음 바뀌면 여는 쪽이 고치기(바뀐 글 있음, reading=false)로 바꾼다(onbody).
  - 글 칸을 누름: 짧은 한 번(click)이 입력칸을 연다. 끌어 스크롤(click이 안 온다)·길게 눌러 고르기·마우스로 끌어 고르기(누름이 끝날 때 고른 글이 있음)는 연 것이 아니다.
    pointerdown 때 고른 글이 있었던 누름도 고르기만 풀린다. 시간을 재는 타이머는 없다(표준 pointer 이벤트·click·입력칸 selectionStart/End).
    Tab으로 입력칸에 닿으면(포인터가 아닌 포커스) 고치기이고 커서는 글 끝이다. 포커스가 나가면(바뀐 글 없음) 내 답 읽기로 돌아간다.
  - #458 띠(already): 새 답 쓰기 위 안내 띠 + "남긴 답 보기"(role=status, 분홍 아님).
  - 입력칸에 저절로 포커스(새 답 쓰기·고치기). 자리표시자 속성은 없다. 빈 종이 위 흐린 글(web-client-ui.md 3-1 예외)은 입력칸 밖 글이다.
  - 2000자에서 더 써지지 않는다. 남은 글자 수는 보이지 않는다(12-04 Q3-1).
  - 쓰던 글: 바뀌면 0.5초 뒤, 화면이 숨으면 바로 기기에 저장(drafts). 남기기·로그인은 여는 쪽이 한다(onhang).
  - Esc는 닫기 ×와 같다(#448, 보내는 중 동작은 ❓Q3-448a 결정 전이라 × 그대로). 한글 조합 중에는 닫지 않는다.
  - 지난 시즌(past, #293): 닫힌 시즌과 같은 읽기 모양(본문 고칠 수 없음, 아래 줄 "지난 시즌이라 고칠 수 없어요"). 나만 보는 답의 "함께한 사람에게도 보이기"는 된다(닫힌 시즌만 안 됨). 판단은 `lock.ts` 한 곳.
  - 닫힌 시즌(closed, #426): 입력칸 읽기 전용(여는 쪽이 서버 본문을 준다), 닫기 "닫기", 아래 줄 "답 받기를 멈춘 시즌이라 고칠 수 없어요". 누르면 고르기만(고쳐지지 않고 연필이 없다).
  - 흐름 02(#168) 모양 셋(mode):
    - new: 아래 줄 "{닉네임}로 남겨요". "나만 보기로 바꾸기" 없음(3-1).
    - edit: 내 답이 채워져 열림, 아래 줄 오른쪽 끝 글자 링크 "나만 보기로 바꾸기"(4-1) → onprivate.
    - private: 아래 줄 "나만 보는 답이에요 · 다시 남기기" 한 덩어리(링크는 글 바로 뒤, 48px).
    빈 채로 남기기·저장·다시 남기기는 토스트만 띄우고 머문다(공개 후 #201: 새 답 아래 줄 뒤 반 "바로 함께 읽어요", 공개일 질문은 위에 "공개일 질문")(3-5, 4-6 빈 채로 저장, 빈 채로 다시 남기기는 #168 frontend-dev: 남기기와 같은 토스트).
  - 보내는 중(busy, #691 6): 알약이 눌린 채 남고(새 답은 "남기기", 그 밖은 "저장 중") 입력칸이 글을 받지 않는다(읽기 전용, 새 답도 #742). 코드가 포커스를 옮기지 않는다.
-->
<script lang="ts">
	import { flushSync, tick, untrack, type Snippet } from 'svelte';
	import { auth } from '#lib/features/auth/index.js';
	import type { SeasonQuestion } from '#lib/features/season/index.js';
	import { inertBehind } from '#lib/ui/inert.js';
	import PixelDots from '#lib/ui/PixelDots.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { drafts } from './drafts';
	import { ANSWER_MAX, clampAnswer, isBlankAnswer, writerEscCloses, type WriterMode } from './hang';
	import { bodyLocked, canShareAgain, lockNote } from './lock';
	import { messages } from './messages';
	import { withRo } from './particle';

	type Props = {
		code: string;
		seasonTitle: string;
		question: SeasonQuestion;
		/** 열 때 채울 글(쓰던 글 > 내 답 > 빈 칸, 여는 쪽이 고른다) */
		initialBody: string;
		/** 내 답 고치기면 그 답 id */
		baseAnswerId: string | null;
		/** 새 답 / 내 답 고치기 / 나만 보는 답 */
		mode: WriterMode;
		/** 남기기·저장 실패 띠 */
		failed: boolean;
		/** 남기는 중: 머리 알약이 눌린 모양을 지키고 두 번 보내지 않는다. 입력칸도 글을 받지 않는다(새 답 포함, #742) */
		busy: boolean;
		/** 답 요청이 서버로 나가 응답을 기다리는 중이다(보내기 전 기다림은 아니다, #454). 닫기 ×·Esc·글 칸 밖 누름이 아무 일도 하지 않는다 */
		sending?: boolean;
		/** 누른 일(단추 글을 정한다). 없으면 모양으로 안다 */
		busyKind?: 'leave' | 'edit' | 'save_private' | 'make_private' | 'leave_again' | null;
		/** 실패 띠의 글. 안 주면 모양별 지금 문장(#454: 응답을 받지 못한 때와 나만 보기는 여는 쪽이 문장을 준다) */
		failedText?: string | null;
		/** 입력칸이 글을 받지 않는다(보내는 중인 글쓰기만, #742). 안 주면 새 답이 아닌 모양만 보내는 동안 받지 않는다 */
		locked?: boolean;
		onclose: () => void;
		/** 머리 알약(새 답 "남기기", 고칠 때 "저장") */
		onhang: (body: string) => void;
		/** "나만 보기로 바꾸기"(edit) */
		onprivate: () => void;
		/** "다시 남기기"(private) */
		onleaveagain: (body: string) => void;
		/** 토스트로 알릴 글(빈 채로 남기기) */
		onnotice: (text: string) => void;
		/** 공개 후(#201 6-1): 새 답 아래 줄 뒤 반 "바로 함께 읽어요" */
		revealed?: boolean;
		/** 나만 보기로 바꾸기 링크를 두지 않는다(혼자 시즌의 다이어리 답 고치기, #281) */
		noSwitch?: boolean;
		/** 닫힌 시즌(#426, 대표 12-15 Q-426a): 본문을 고칠 수 없다. 입력칸은 읽기 전용(서버 본문), 머리 버튼·"다시 남기기" 없음. 보이는 답은 "나만 보기로 바꾸기"만 된다 */
		closed?: boolean;
		/** 지난 시즌(#293, 서버 stage): 본문은 고칠 수 없다(닫힌 시즌과 같은 읽기 모양). 나만 보는 답 "함께한 사람에게도 보이기"는 된다(닫힌 시즌만 안 됨) */
		past?: boolean;
		/** 내 답 읽기(#479, 바뀐 글 없음): 포커스는 닫기 ×, 머리 ⋯. 글 칸을 눌러야 입력칸이 열린다(#691) */
		reading?: boolean;
		/** 내 답 읽기를 글 칸에 들어온 채로 연다(열 때만 읽는다, #714): 읽기 시트의 내 답 카드. 포커스가 입력칸에 있고 바뀐 글은 없다 */
		startEditing?: boolean;
		/** 내 답 읽기에서 이어진 고치기(바뀐 글 있음, #479·#691): 머리 알약 "저장", 닫기 이름 7a, 고치던 글은 따로 저장한다. 다이어리는 false */
		editFromRead?: boolean;
		/** 입력칸 글이 바뀔 때마다(바뀐 글 비교와 읽기 ↔ 고치기 바꾸기는 여는 쪽이 한다) */
		onbody?: (body: string) => void;
		/** 확인 시트가 닫혀 포커스를 입력칸으로 돌린다(값이 바뀔 때마다) */
		refocus?: number;
		/** #458: 이미 남긴 답이 있어 못 남겼다. 띠 + "남긴 답 보기" */
		already?: boolean;
		onseeexisting?: () => void;
		/** 내 답 읽기 × 임시 저장된 글이 있다(#458 Q3-458b): 글 칸 아래 임시 저장 줄 */
		temp?: boolean;
		ontempload?: () => void;
		ontempdelete?: () => void;
		/** 불러온 고치기(#458): 고치던 글 저장분에 불러옴 표시를 함께 적는다(새로고침 뒤에도 남기기가 확인 시트를 거친다) */
		loaded?: boolean;
		/** 머리 오른쪽 ⋯ 자리(#525, #691): 내 답 읽기(바뀐 글 없는 고치기 포함)에서만 그린다. 메뉴·확인 창은 여는 쪽이 정한다(다이어리 부품 `AnswerMenu`) */
		menu?: Snippet;
	};

	let {
		code,
		seasonTitle,
		question,
		initialBody,
		baseAnswerId,
		mode,
		failed,
		busy,
		sending = false,
		busyKind = null,
		failedText = null,
		locked,
		onclose,
		onhang,
		onprivate,
		onleaveagain,
		onnotice,
		revealed = false,
		noSwitch = false,
		closed = false,
		past = false,
		reading = false,
		startEditing = false,
		editFromRead = false,
		onbody,
		refocus = 0,
		already = false,
		onseeexisting,
		temp = false,
		ontempload,
		ontempdelete,
		loaded = false,
		menu
	}: Props = $props();

	/**
	 * 내 답 읽기에서 글 칸에 들어와 있다(포커스가 입력칸에 있고 바뀐 글 없음, #691). 입력칸이 열려 있다.
	 * 바뀐 글이 생기면 여는 쪽이 reading을 false로 바꾼다(그때는 이 값과 상관없이 입력칸이 열려 있다).
	 */
	/** 본문을 고칠 수 없다: 닫힌 시즌 또는 지난 시즌(판단은 `lock.ts` 한 곳). 아래 `locked`(속성)는 다른 뜻이다: 보내는 중 */
	const bodyFixed = $derived(bodyLocked({ closed, past }));
	let editing = $state(untrack(() => startEditing && reading && !bodyLocked({ closed, past })));
	/** 입력칸이 글을 받는다: 닫힌 시즌·지난 시즌은 안 받는다. 내 답 읽기는 글 칸에 들어왔을 때만. 보내는 동안은 어느 모양이든 안 받는다(#742: 누른 때의 글을 보내므로 그 뒤 이어 쓴 글을 잃지 않게). 보내는 중이 아닌 다른 글쓰기(앞 글쓰기의 응답을 기다리는 새 글쓰기)는 `locked`로 받는다 */
	const editable = $derived(!bodyFixed && (reading ? editing : !(locked ?? (busy && mode !== 'new'))));
	const readOnly = $derived(!editable);
	/** 연필·읽기 모양(눌러서 고칠 수 있다): 고칠 수 있는 내 답을 읽는 중 */
	const canTap = $derived(reading && !bodyFixed && !editing && !busy);

	const uid = $props.id();
	const hintId = `${uid}-edit-hint`;

	let body = $state(untrack(() => initialBody));
	let area = $state<HTMLTextAreaElement>();

	let root = $state<HTMLElement>();
	let closeBtn = $state<HTMLButtonElement>();

	// 열린 동안 뒤 화면(마당·질문 시트·다이어리·아래 탭 막대)은 inert로 둔다(system.md 6절). 
	// 토스트 영역(.toast-zone)은 inert 밖이라 "남겼어요" 같은 알림이 읽힌다(#437). 포커스를 안으로 옮기기 전에 연 요소를 잡는다.
	$effect(() => {
		if (!root) return;
		return inertBehind(root, { keep: '.toast-zone' });
	});

	/** 입력칸에 포커스를 두고 커서를 글 끝으로 */
	function focusEnd() {
		if (!area) return;
		area.focus();
		const end = area.value.length;
		area.setSelectionRange(end, end);
	}

	// 열면 포커스를 안으로(system.md 6·8절). 읽기(닫힌 시즌·내 답 읽기)는 입력칸이 아니라 닫기 버튼에 둔다(키보드가 열리지 않는다, #479). 한 번만 한다
	$effect(() => {
		untrack(() => {
			if (bodyFixed || (reading && !editing)) closeBtn?.focus();
			else focusEnd();
		});
	});

	// 확인 시트가 닫히면 포커스를 돌린다(#479, 계속 고치기·닫기 ×·Esc·뒤로 모두 같다). Sheet가 돌려주는 포커스(닫기 ×)보다 뒤에 한다
	let seenRefocus = untrack(() => refocus);
	$effect(() => {
		if (refocus === seenRefocus) return;
		seenRefocus = refocus;
		// 시트가 사라지며 연 요소(닫기 ×)로 돌려준 포커스를 바로 되돌린다. 한 틱 뒤에 다시 한 번(WebKit은 돌려주는 시점이 늦다)
		// 읽기 모양(임시 저장된 글을 지운 뒤)은 닫기 ×로
		const target = () => (bodyFixed || reading ? closeBtn : area);
		target()?.focus();
		void tick().then(() => {
			if (document.activeElement !== target()) target()?.focus();
		});
		// 눌렀던 버튼이 사라진 시트(지우기 확인 등)는 기록을 돌아간 뒤에 닫힌다: 닫힌 뒤에도 한 번 더 맞춘다
		if (bodyFixed || reading)
			for (const ms of [60, 200]) setTimeout(() => document.activeElement !== target() && target()?.focus(), ms);
	});

	// 열린 채 본문을 고칠 수 없게 됐다(연 사이 닫힘·지난 시즌, 다이어리): 저장 버튼이 사라지므로 포커스를 이 글쓰기의 닫기 ×로 둔다(<body>로 떨어지지 않게, #293)
	let seenFixed = untrack(() => bodyFixed);
	$effect(() => {
		const f = bodyFixed;
		if (f === seenFixed) return;
		seenFixed = f;
		if (f) untrack(() => closeBtn?.focus());
	});

	// 읽기 ↔ 고치기: 입력칸 글을 여는 쪽이 준 글로 다시 채운다(나가기 뒤 서버 본문, 불러와 고치기 때 임시 저장된 글).
	// 바뀐 글이 처음 생겨 고치기로 바뀔 때도 여는 쪽이 방금 입력칸 글을 준다(같은 값).
	let seenReading = untrack(() => reading);
	$effect(() => {
		const r = reading;
		const b = initialBody;
		if (r === seenReading) return;
		seenReading = r;
		untrack(() => {
			body = b;
			if (bodyFixed) return;
			if (r) {
				// 고치기 → 읽기. 입력칸에 포커스가 있으면 글 칸에 들어온 채(기준 글로 되돌림), 없으면 닫기 ×(나가기)
				editing = document.activeElement === area;
				if (!editing) closeBtn?.focus();
			} else {
				// 읽기 → 고치기. 입력칸에 이미 있으면(글을 고쳐서) 커서를 건드리지 않는다. 없으면(불러와 고치기) 글 끝으로
				editing = false;
				if (document.activeElement !== area) focusEnd();
			}
		});
	});

	// --- 글 칸을 누름(#691 1) ---
	/** 포인터로 누른 포커스다(click이 입력칸을 연다). Tab·프로그램 포커스는 false */
	let pointerFocus = false;
	/** 누르기 시작할 때 글 칸에 고른 글이 있었다(그 누름은 고르기만 푼다) */
	let pressedWithSelection = false;
	/** 입력칸을 열면서 포커스를 다시 잡는 동안 blur를 읽기로 돌아가는 것으로 보지 않는다 */
	let reopening = false;

	const hasSelection = () => !!area && area.selectionStart !== area.selectionEnd;

	function onpointerdown() {
		if (!canTap) return;
		pointerFocus = true;
		pressedWithSelection = hasSelection();
	}

	function onclick() {
		if (!canTap || !area) return;
		pointerFocus = false;
		const selecting = pressedWithSelection || hasSelection();
		pressedWithSelection = false;
		// 끌어 고르거나 길게 눌러 고른 글이 있으면 고치기가 아니다. 고른 글이 있던 채 누른 것은 고르기만 풀린 것이다
		if (selecting) return;
		const at: [number, number] = [area.selectionStart, area.selectionEnd];
		flushSync(() => (editing = true));
		// 읽기 전용 입력칸이 이미 포커스를 받은 채라 입력기(키보드)가 열리지 않을 수 있다: 열린 입력칸에 포커스를 다시 준다
		reopening = true;
		area.blur();
		area.focus();
		reopening = false;
		area.setSelectionRange(...at);
	}

	function onfocus() {
		if (!canTap || pointerFocus) return;
		// 포인터가 아닌 포커스(Tab): 이것이 고치기다. 커서는 글 끝
		flushSync(() => (editing = true));
		focusEnd();
	}

	function onblur() {
		if (reopening) return;
		pointerFocus = false;
		// 바뀐 글 없음에서 포커스가 나가면 내 답 읽기로 돌아간다(묻지 않는다). 바뀐 글이 있으면(reading=false) 머문다
		if (reading) editing = false;
	}

	/**
	 * Tab이 글쓰기 밖(뒤 화면)으로 나가지 않게 안에서 돈다. 뒤 화면은 inert지만 inert만으로는 Tab이 문서 밖(브라우저 UI)으로 나가 돌아오지 않는다.
	 * 브라우저 기본 Tab 순서에 기대지 않고 목록에서 다음·앞 요소로 직접 옮긴다(WebKit 기본 설정은 Tab이 버튼을 건너뛴다).
	 * 닫힌 시즌의 읽기 전용 입력칸: WebKit은 편집이 없는 Backspace를 브라우저 뒤로 가기로 보내 글쓰기가 닫히므로 막는다
	 */
	function onkeydown(e: KeyboardEvent) {
		pointerFocus = false;
		if (readOnly && e.key === 'Backspace' && e.target instanceof HTMLTextAreaElement) {
			e.preventDefault();
			return;
		}
		if (e.key === 'Escape') {
			// Esc = 닫기 ×(#448). 한글 조합 중에는 입력기가 받는다. 위에 시트가 열려 있으면(포커스가 글쓰기 밖) 그 시트가 받는다.
			// 같은 Esc를 뒤 시트(Sheet.svelte 창 수준 keydown)가 받지 않게 막는다
			if (!writerEscCloses(e, !!root && root.contains(document.activeElement))) return;
			e.preventDefault();
			e.stopPropagation();
			// 보내는 중에는 아무 일도 없다. 뒤 시트도 이 Esc를 받지 않는다(#454)
			if (sending) return;
			onclose();
			return;
		}
		if (e.key !== 'Tab' || !root) return;
		const items = [...root.querySelectorAll<HTMLElement>('button, textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')].filter(
			(el) => !el.hasAttribute('disabled')
		);
		if (items.length === 0) return;
		e.preventDefault();
		const at = items.indexOf(document.activeElement as HTMLElement);
		const step = e.shiftKey ? -1 : 1;
		const next = at === -1 ? (e.shiftKey ? items.length - 1 : 0) : (at + step + items.length) % items.length;
		items[next]?.focus();
	}

	const line = $derived(
		lockNote({ closed, past }) !== null
			? mode === 'new'
				? past
					? messages.pastNoteNew
					: messages.closedNoteNew
				: lockNote({ closed, past })
			: reading && auth.nickname !== null
				? messages.readByline(auth.nickname)
				: auth.status !== 'in'
			? messages.lineLoggedOut
			: auth.nickname === null
				? messages.lineNoNickname
				: revealed && mode === 'new'
					? `${messages.lineAs(withRo(auth.nickname))} · ${messages.lineAfterReveal}`
					: messages.lineAs(withRo(auth.nickname))
	);

	function oninput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (readOnly) return;
		const el = e.currentTarget;
		const next = clampAnswer(el.value);
		if (next !== el.value) el.value = next;
		body = next;
		// 고치던 글 칸에 적는다: 내 답 읽기에서 처음 바뀐 글도(이 줄이 먼저다. 여는 쪽이 기준 글로 되돌렸다고 알면 그 저장분을 바로 뒤에 지운다)
		void drafts().then((d) =>
			d.edit({
				code,
				questionId: question.id,
				body: next,
				ownerUserId: auth.userId,
				baseAnswerId,
				edit: editFromRead || reading,
				loaded: editFromRead && loaded
			})
		);
		onbody?.(next);
	}

	/** 다시 남기기(링크)를 눌러 보내는 중이다: 링크 글이 "…는 중…"이 된다(#454) */
	const againBusy = $derived(busy && busyKind === 'leave_again');

	/** 빈 글이면 토스트를 띄우고 머문다 */
	function blank(text: string): boolean {
		if (!isBlankAnswer(body)) return false;
		onnotice(text);
		area?.focus();
		return true;
	}

	function hang() {
		if (bodyFixed || busy || blank(mode === 'new' ? messages.empty : messages.emptySave)) return;
		onhang(body);
	}

	function leaveAgain() {
		if (!canShareAgain({ closed }) || busy) return;
		// 내 답 읽기의 "다시 남기기"는 서버 본문 그대로라 빈 글 검사가 없다(본문 없이 보낸다, 03)
		if (!reading && !bodyFixed && blank(messages.empty)) return;
		onleaveagain(body);
	}

	/** 닫기 ×: 보내는 중에는 아무 일도 없다(aria-disabled라 포커스는 그대로, #454) */
	function closeUnlessSending() {
		if (sending) return;
		onclose();
	}

	function toPrivate() {
		if (busy) return;
		onprivate();
	}
</script>

<!-- tabindex 없음: WebKit은 버튼을 눌러도 포커스를 옮기지 않고 가장 가까운 tabindex 조상(대화 상자)에 둬서, 시트가 닫힌 뒤 돌아갈 자리를 버튼이 아닌 대화 상자로 잡는다 -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="writer surface-paper" role="dialog" aria-modal="true" aria-label={question.text} bind:this={root} {onkeydown}>
	<header class="head">
		<button
			type="button"
			class="close"
			bind:this={closeBtn}
			aria-label={bodyFixed || reading
				? messages.closeClosed
				: mode === 'new'
					? messages.closeNew
					: editFromRead
						? messages.closeEditToRead
						: messages.closeEdit}
			class:dim={sending}
			aria-disabled={sending}
			onclick={closeUnlessSending}
		>
			<span aria-hidden="true">×</span>
		</button>
		<p class="title">{seasonTitle}</p>
		{#if reading || bodyFixed}
			{#if menu}{@render menu()}{:else}<span class="hang" aria-hidden="true"></span>{/if}
		{:else}
			<button
				type="button"
				class="hang"
				class:pressed={busy}
				aria-busy={busy}
				aria-disabled={busy}
				onclick={hang}
				><span class="pill"
					>{#if busy}{mode === 'new' ? messages.leaving : messages.saving}<PixelDots small />{:else}{mode === 'new' ? messages.leave : messages.save}{/if}</span
				></button
			>
		{/if}
	</header>
	{#if already}
		<div class="band" role="status">
			<p>{messages.alreadyBand}</p>
			<button type="button" class="blink" onclick={onseeexisting}>{messages.alreadyLink}</button>
		</div>
	{:else if failed}<p class="banner" role="alert">{failedText ?? (mode === 'new' ? messages.failed : messages.failedSave)}</p>{/if}
	{#if question.phase === 'after_reveal'}<p class="rqmark">{messages.revealQuestion}</p>{/if}
	<p class="question" class:after-mark={question.phase === 'after_reveal'}>{question.text}</p>
	<div class="paper">
		<textarea
			bind:this={area}
			value={bodyFixed ? initialBody : body}
			{oninput}
			{onpointerdown}
			{onclick}
			{onfocus}
			{onblur}
			readonly={readOnly}
			class:read={!editable}
			maxlength={ANSWER_MAX}
			aria-label={question.text}
			aria-describedby={reading && !bodyFixed ? hintId : undefined}
		></textarea>
		{#if body === '' && editable}<p class="hint" aria-hidden="true">{messages.paperHint}</p>{/if}
		{#if canTap}
			<!-- 연필: 눌러서 고칠 수 있다는 표시. 장식이다(#691 8). 누름은 아래 글 칸이 받는다 -->
			<span class="pencil" aria-hidden="true"><PixelIcon glyph="pencil" /></span>
		{/if}
	</div>
	{#if reading && !bodyFixed}<p id={hintId} class="sr-only">{messages.editHint}</p>{/if}
	<p class="sr-only" aria-live="polite">{reading && editing && !bodyFixed ? messages.editingNow : ''}</p>
	{#if reading && temp && !bodyFixed}
		<!-- 임시 저장 줄(#458, 시안 7절): 글 본문은 줄에 없다. 남은 날 수·글자 수·날짜·경고색 없음 -->
		<div class="tmp" role="region" aria-label={messages.tempRegion}>
			<p class="tt">{messages.tempTitle}</p>
			<div class="tb">
				<button type="button" class="tload" aria-label={messages.tempLoadLabel} onclick={() => !busy && ontempload?.()}
					>{messages.tempLoad}</button
				>
				<button type="button" class="tlink tdel" aria-label={messages.tempDeleteLabel} onclick={() => !busy && ontempdelete?.()}
					>{messages.tempDelete}</button
				>
			</div>
			<p class="tn">{messages.tempNote}</p>
		</div>
	{/if}
	{#if mode === 'private'}
		<div class="toolbar">
			{#if closed && !past}
				<p class="w">{messages.privateLineAlone}&nbsp;· {messages.closedNote}</p>
			{:else if past}
				<!-- 지난 시즌(#293): 읽기 전용 줄은 따로, 다시 보이기는 닫힌 시즌만 없다 -->
				<p class="w tight">{canShareAgain({ closed }) ? messages.privateLine : messages.privateLineAlone}</p>
				{#if canShareAgain({ closed })}<button type="button" class="tlink near" class:pressed={againBusy} aria-busy={againBusy || undefined} aria-disabled={againBusy || undefined} onclick={leaveAgain}>{againBusy ? messages.showingAgain : messages.shareAgain}{#if againBusy}<PixelDots small />{/if}</button>{/if}
			{:else}
				<p class="w tight">{messages.privateLine}</p>
				<button type="button" class="tlink near" class:pressed={againBusy} aria-busy={againBusy || undefined} aria-disabled={againBusy || undefined} onclick={leaveAgain}>{againBusy ? messages.leavingAgain : messages.leaveAgain}{#if againBusy}<PixelDots small />{/if}</button>
			{/if}
		</div>
		{#if past}<div class="toolbar"><p class="w">{lockNote({ closed, past })}</p></div>{/if}
	{:else}
		<div class="toolbar">
			<p class="w">{line}</p>
			{#if mode === 'edit' && !noSwitch}
				<button type="button" class="tlink" onclick={toPrivate}>{messages.toPrivate}</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.writer {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 10;
		display: flex;
		flex-direction: column;
		padding-bottom: max(var(--kb, 0px), env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
		animation: up 220ms ease-out;
	}
	.head {
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 8px;
		border-bottom: 1px solid var(--hair);
	}
	.close {
		min-width: 48px;
		min-height: 48px;
		border: 0;
		background: none;
		color: var(--ink);
		font: 400 28px / 1 var(--f-body);
		cursor: pointer;
	}
	.title {
		flex: 1;
		text-align: center;
		font: var(--t-title);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	/* 머리 알약(system.md 4절, 12-11): 버튼 요소는 누르는 영역 48 이상, 보이는 알약은 36. 그림자 없음.
	   머리 오른쪽 안쪽 8 + 요소 안쪽 12 = 알약 오른쪽 바깥 여백 20 */
	.hang {
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.pill {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: 999px;
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button-s);
	}
	/* 키보드 초점 고리: 3px 실선 --focus(system.md 8-1). 주 버튼 위에서도 보이게 알약 바깥에 그린다 */
	/* 보내는 중의 닫기 ×: 자리·크기·이름은 그대로, 아이콘만 흐리다(system.md 5-3). 포커스를 잃지 않게 disabled가 아니라 aria-disabled */
	.close.dim {
		cursor: default;
	}
	.close.dim span {
		/* 닫기 ×는 아이콘만 흐리다(system.md 5-3 토큰 --dim) */
		opacity: var(--dim);
	}
	.close:focus-visible,
	.hang:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}
	.hang:active .pill,
	.hang.pressed .pill {
		transform: translateY(2px);
	}
	/* #458: 안내 띠. 오류가 아니라 글을 지켜 둔다는 안내라 분홍이 아니다(시안 4절) */
	.band {
		padding: 10px var(--pad) 2px;
		background: var(--paper2);
		border-bottom: 2px solid var(--ink);
		color: var(--ink);
	}
	.band p {
		font: var(--t-body);
	}
	.blink {
		min-height: 48px;
		margin-left: -4px;
		padding: 0 4px;
		border: 0;
		background: none;
		color: var(--link);
		font: var(--t-button-s);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
	/* 임시 저장 줄(#458, 시안 7절): 입력칸 밖, 글 칸 바로 아래. 종이2 바탕, 위 2px 잉크 선. 강조색 없음 */
	.tmp {
		padding: 10px var(--pad) 8px;
		background: var(--paper2);
		border-top: 2px solid var(--ink);
		color: var(--ink);
	}
	.tt {
		font: var(--t-row);
	}
	.tb {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 4px;
	}
	.tload {
		min-height: 48px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.tdel {
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		color: var(--link);
	}
	.tn {
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.banner {
		padding: 10px var(--pad);
		background: #ffe8e6;
		color: var(--err);
		font: var(--t-error);
	}
	.question {
		padding: 16px var(--pad) 8px;
		font: var(--t-title);
	}
	/* 6-3: 공개일 질문 표시(글자만, 구역 표시 자리) */
	.rqmark {
		padding: 16px var(--pad) 0;
		font: var(--t-label);
		color: var(--meta);
	}
	.question.after-mark {
		padding-top: 4px;
	}
	.paper {
		position: relative;
		flex: 1;
		min-height: 0;
		margin: 0 var(--pad);
	}
	textarea {
		width: 100%;
		height: 100%;
		resize: none;
		border: 0;
		outline: 3px solid transparent;
		outline-offset: 2px;
		caret-color: var(--focus);
		background: repeating-linear-gradient(transparent 0 calc(1.7em - 1px), var(--hair) calc(1.7em - 1px) 1.7em);
		color: var(--ink);
		font: var(--t-read);
	}
	textarea:focus-visible {
		outline-color: var(--focus);
		outline-style: solid;
	}
	/* 고른 글 바탕도 --focus 22%(system.md 8-1, 토큰 --focus-soft) */
	textarea::selection {
		background: var(--focus-soft);
	}
	/* 내 답 읽기·닫힌 시즌: 고리 없음(시안 1절). 글을 고를 수는 있다 */
	textarea.read {
		outline: none;
		cursor: default;
	}
	/* 연필: 눌러서 고칠 수 있다는 장식. 글 칸 오른쪽 아래. 누름은 아래 글 칸이 받는다 */
	.pencil {
		position: absolute;
		right: 4px;
		bottom: 8px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		color: var(--tx-sub);
		pointer-events: none;
	}
	.hint {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
		color: var(--meta);
		font: var(--t-read);
	}
	.toolbar {
		min-height: 48px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 var(--pad);
		margin: 4px 0;
	}
	.w {
		flex: 1;
		padding: 12px 0;
		color: var(--tx-sub);
		font: var(--t-note);
	}
	/* 나만 보는 답: 글은 제 너비만, 링크는 글 바로 뒤(12-06 2차 "한 덩어리") */
	.w.tight {
		flex: none;
	}
	.tlink {
		padding: 0 0 0 8px;
	}
	.tlink.near {
		margin-left: -4px;
		padding: 0;
	}
	/* 아래에서 올라오는 모양을 자르기(clip-path)로 낸다. 글자·버튼 자리는 처음부터 제자리라 여는 동안 재거나 눌러도 같다(#168) */
	@keyframes up {
		from {
			clip-path: inset(100% 0 0 0);
		}
		to {
			clip-path: inset(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.writer {
			animation: none;
		}
	}
</style>
