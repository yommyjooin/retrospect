<!--
  웹 첫 주소(web-client.md 1-2 `/`, flows 1-C). 세션에 따라 화면이 셋이다(조립만 한다, 규칙은 features):
  - 세션 확인 중(GET /auth/me 응답 전, 최대 20초): 로그인 표시가 있으면(#120, landing-120.md) 점 셋만, 없으면 웹 첫 주소 화면을 바로 보인다.
  - 처음 온 사람(401, 세션 확인 실패 = 응답 없음·5xx·20초 시간 초과, #609: 실패는 20초를 기다리지 않고 바로 이 화면. 로그인 상태는 모름 그대로라 "로그인"을 누르면 시트 전에 다시 확인한다): 웹 첫 주소 화면(Landing). "코드로 들어가기"는 같은 주소의 shallow 상태 code로 코드 화면(←, "새 시즌 만들기" 없음).
    링크 오류 화면의 "코드로 들어가기"는 상태 code(값 link-error)를 넣어 보내 코드 화면이 바로 열린다(그때 ←는 기록을 바꿔 넣는다. 그 밖에는 history.back()).
  - 로그인한 사람(#261): 이 화면은 그리지 않는다. /seasons로 replace한다(기록에 `/`를 남기지 않는다). 그때까지는 바탕만.
    #211의 임시 화면(코드 화면 + "새 시즌 만들기")과 Q1-211b는 없어졌다.
  로그인 시트(번호 로그인은 번호 입력부터, purpose 'login')는 기록 하나다(pushState로 열고 history.back()으로 닫는다). 끝나면 시트를 닫고(history.back) /seasons로 replace + 토스트 "로그인했어요"(토스트는 시즌 탭이 그린다, #261).
  닫는 동안(history.back 처리 전)은 바탕만 그려 뒤로 가기가 끝난 단계를 다시 열지 않게 한다.
  "새 시즌 만들기"(#171): 로그인했고 닉네임이 있으면 /seasons/new. 아니면 만들기용 로그인 시트(한 줄 12-06 8차 11)를 열고, 끝나면 /seasons/new.
  /seasons/new가 보낸 시트는 그 기록을 바꿔 넣은 것이라 닫을 때 상태만 지운다.
  카카오(#30, #211): 돌아온 주소가 넘긴 결과(takeKakaoRootHandoff)로 잇는다. 동작이 login이면(다른 브라우저로 돌아와 기록이 없을 때도):
  로그인 + 닉네임 있음 → /seasons + 토스트, 닉네임 전 → 닉네임 짓기 시트(이 `/` 위에 연다, #261 정함), 취소 → 웹 첫 주소 화면(문장 없음), 실패 → 웹 첫 주소 화면 + 카카오 실패 문장.
  동작이 create면: 로그인 + 닉네임 있음 → /seasons/new, 닉네임 전 → 만들기용 닉네임 짓기, 취소 → 시트(문장 없음), 실패 → 시트 + 카카오 실패 문장.
  다른 탭에서 로그인하면(auth.tabLogins) 열린 로그인 시트를 닫고 /seasons로 간다(토스트 없음).
  닉네임 짓기 ×: 로그인된 채 시트를 닫고 /seasons로(토스트 없음).
-->
<script lang="ts">
	import { pageTitle, SERVICE_NAME, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { AccountExit } from './session-gate.svelte';
	import {
		auth,
		type AuthStatus,
		leaveToNewDocument,
		leavingForAccount,
		loginNoticeText,
		willOpenNewDocument,
		signalFirstAddressShown,
		Landing,
		LoginSheet,
		onLogin,
		readLoginMark,
		recheckSession,
		showLoginNotice,
		takeKakaoRootHandoff
	} from '#lib/features/auth/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import { CodeEntry } from '#lib/features/season/index.js';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { notice } from '#lib/ui/notice/notice.svelte.js';

	/** 시트를 `pushState`로 여는 중이다(`page.state`는 조금 뒤에 바뀐다). 그사이에는 시즌 탭으로 가지 않는다 */
	let opening = $state(false);
	/** 로그인을 마쳐 시트를 닫는 중(history.back 처리 전) */
	let closing = $state(false);

	// 카카오에서 돌아옴(그냥 로그인·시즌 만들기). 화면에 쓰는 값은 처음 그릴 때 정한다
	const handoff = takeKakaoRootHandoff();
	const fromLogin = handoff !== null && handoff.action.kind === 'login';
	let landingKakaoFailed = $state(fromLogin && handoff?.kind === 'failed');
	let createKakaoFailed = $state(!fromLogin && handoff?.kind === 'failed');
	const cameBack = handoff?.kind === 'cancelled' || handoff?.kind === 'failed';

	// 로그인 표시(#120): 세션 확인이 아직이면 화면이 열릴 때 한 번 읽어, 있으면 확인을 기다리고 없으면 첫 화면을 바로 보인다.
	// 이미 로그인 여부를 알면(확인 실패 포함) 보지 않는다. 읽는 동안(null)은 기다린다
	let marked = $state<boolean | null>(auth.status === 'unknown' && !auth.checkFailed ? null : false);
	if (untrack(() => marked) === null) void readLoginMark().then((there) => (marked = there));

	const login = $derived(page.state.login);
	const codeOpen = $derived(page.state.code !== undefined);
	/** 로그인한 줄 모른 채 연 코드 화면: 로그인함을 알아도 머문다(#120). ← 하면 시즌 탭 */
	let codeStays = $state(false);
	const view = $derived(
		closing
			? 'wait'
			: codeOpen && codeStays
				? 'guest-code'
				: auth.status === 'in' || (auth.status === 'unknown' && !auth.checkFailed && marked !== false)
					? 'wait'
					: codeOpen
						? 'guest-code'
						: 'landing'
	);
	$effect(() => {
		if (!codeOpen) codeStays = false;
		else if (view === 'guest-code' && auth.status !== 'in') codeStays = true;
	});
	// 머문 코드 화면에서 로그인했다가 다른 탭이 로그아웃했다: 코드를 버리고 웹 첫 주소 화면으로
	let codeSawLogin = false;
	$effect(() => {
		if (!codeStays) codeSawLogin = false;
		else if (auth.status === 'in') codeSawLogin = true;
		else if (codeSawLogin && auth.status === 'out') void replaceState('', {});
	});

	// 탭 제목(#219, C-234c): 처음 온 사람의 첫 화면은 "로그인", 코드 화면은 "코드로 들어가기". 세션 확인 중에는 껍데기 제목(서비스 이름)을 그대로 둔다
	const title = $derived(
		view === 'wait'
			? SERVICE_NAME
			: pageTitle(view === 'landing' ? screenNames.login : screenNames.home)
	);

	// 화면 이동 알림(#277): 로그인 화면 ↔ 코드 화면이 바뀔 때만 화면 이름을 읽는다. 처음 열 때·시트·로그인 뒤·다른 탭은 알리지 않는다
	let announce = $state('');
	let lastView: typeof view | null = null;
	let announceTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const v = view;
		if (v === 'wait') return;
		const swapped = lastView !== null && lastView !== v;
		lastView = v;
		if (!swapped) return;
		// 줄을 비웠다가 다음 틱에 채운다: 같은 글자도 DOM이 바뀌어 스크린리더가 다시 읽는다
		const text = v === 'landing' ? screenNames.login : screenNames.home;
		// 타이머는 effect cleanup에 묶지 않는다: 같은 화면으로 effect가 다시 돌아도 알림이 지워지지 않게
		clearTimeout(announceTimer);
		announce = '';
		announceTimer = setTimeout(() => (announce = text), 0);
	});

	/**
	 * 이 화면에서 기록을 바꿔 넣으며 가는 이동. 방문 분석 비콘이 실려 있으면 문서를 새로 열고(기록은 바꿔 넣는다) 보이던 토스트를 새 문서에 넘긴다(#787).
	 * 비콘이 없으면 앱 안 이동 그대로다.
	 */
	/** 새 문서로 가며 그 문서에서만 띄울 로그인 토스트(여기서는 띄우지 않는다, #787) */
	let pendingNotice: string | null = null;

	function replaceTo(path: '/seasons' | '/seasons/new') {
		const to = resolve(path);
		const carried = pendingNotice ?? notice.text;
		pendingNotice = null;
		if (leaveToNewDocument(to, true, carried)) return;
		void goto(to, { replaceState: true });
	}

	// 방문 분석 비콘(#787): 로그인하지 않은 것이 확인되고(401, 세션 확인 중·실패 아님) 웹 첫 주소 화면(Landing)이 그려진 뒤에만 싣는다.
	// $effect는 화면을 그린 뒤에 돈다. 확인 실패 때도 로그인 버튼은 보이므로 버튼이 아니라 세션 상태를 본다.
	$effect(() => {
		if (view === 'landing' && auth.status === 'out' && !auth.checkFailed) signalFirstAddressShown();
	});

	/** 로그인한 사람은 /seasons로(replace). 로그인 시트가 열려 있는 동안(닉네임 짓기·끝 처리)과 /seasons/new로 가는 중에는 기다린다 */
	let leaving = false;
	function toSeasonTab() {
		if (leaving) return;
		leaving = true;
		replaceTo('/seasons');
	}
	$effect(() => {
		if (closing && !login) closing = false;
	});

	$effect(() => {
		const o = handoff;
		if (!o || o.kind === 'already') return;
		if (o.action.kind === 'create') {
			if (o.kind === 'in' && o.nickname) {
				leaving = true;
				replaceTo('/seasons/new');
				return;
			}
			openSheet({ start: o.kind === 'in' ? 'nickname' : 'intro', purpose: 'create' });
		} else if (o.kind === 'in') {
			if (o.nickname) showLoginNotice();
			else openSheet({ start: 'nickname', purpose: 'login' });
		}
	});

	// 위 두 effect(handoff)보다 뒤에 둔다: 시즌 만들기 쪽 이동이 먼저 정해져야 한다
	$effect(() => {
		if (auth.status === 'in' && !login && !closing && !opening && !(codeOpen && codeStays)) toSeasonTab();
	});

	// 로그인 시트가 열린 사이(번호 확인 뒤 닉네임·얼굴 짓기) 이 탭이 모르게 다른 계정으로 바뀐 것을 알았다(#755, 처음 짓기가 거절됨):
	// 시트 기록 칸을 돌아가 시즌 탭으로 간다. 칸의 닉네임·얼굴은 앞 계정의 것이라 버려진다
	const accountExit = new AccountExit();
	let sheetAccount: string | null = null;
	$effect(() => {
		const id = auth.status === 'in' ? auth.userId : null;
		if (page.state.login === undefined) {
			sheetAccount = null;
			return;
		}
		if (id === null) return;
		if (sheetAccount === null) sheetAccount = id;
		else if (id !== sheetAccount) {
			sheetAccount = null;
			// 시트를 닫는 길은 하나다: 다른 탭 알림의 `closeSheet()`가 이미 닫는 중이면 그쪽이 맡는다(뒤로 두 번 가지 않는다, #755 QA 2)
			if (!sheetClosing) accountExit.start(page.state.login.pushed === true);
		}
	});

	// 시트가 이미 열린 채 이 화면이 열렸고 그사이 다른 탭의 로그인을 알았다(앞 화면이 로그인 전 모습이 되어 시트를 넘겨주는 동안 새 계정이 확인된 경우, #755):
	// 이 탭은 이미 로그인했다. 로그인이 할 일은 끝났으니 시트를 닫고 시즌 탭으로 간다. 시트가 나타날 때 한 번만 본다(번호 확인을 마치고 시트 안에서 이어 가는 길은 건드리지 않는다)
	let judgedLogin = false;
	$effect(() => {
		const l = page.state.login;
		if (l === undefined) {
			judgedLogin = false;
			return;
		}
		if (judgedLogin) return;
		judgedLogin = true;
		untrack(() => {
			if (auth.status === 'in' && l.start !== 'nickname' && !sheetClosing && !leavingForAccount()) closeSheet();
		});
	});

	// 다른 탭의 로그인을 따라갔다: 열린 로그인 시트는 닫는다(이미 로그인됐다)
	let seenTabLogins = auth.tabLogins;
	$effect(() => {
		const n = auth.tabLogins;
		if (n === seenTabLogins) return;
		seenTabLogins = n;
		if (page.state.login && !leavingForAccount()) closeSheet();
	});

	// 첫 화면이 먼저 보인 사이 세션 확인이 로그인함으로 끝났다(#120): 번호 시트는 닫고 시즌 탭으로. 시트 안에서 로그인한 것('this-tab')은 시트가 이어 간다
	$effect(() =>
		onLogin((_id, from, extra) => {
			const open = page.state.login;
			if (from === 'check' && !extra?.replaced && open?.purpose === 'login' && open.start !== 'nickname' && !leavingForAccount())
				closeSheet();
		})
	);

	/** 칸을 쌓아 시트를 연다. 쌓은 칸인지는 그 칸의 값에 둔다: 뒤로·앞으로 다시 열려도 같게 닫는다 */
	function openSheet(state: NonNullable<App.PageState['login']>) {
		opening = true;
		void pushState('', { login: { ...state, pushed: true } }).finally(() => (opening = false));
	}

	/**
	 * 세션 확인이 실패한 채 "로그인"을 눌렀다(#609): 시트·카카오 전에 세션을 다시 확인한다. 로그인함 → 시트 없이 시즌 탭, 401·다시 실패 → 계속한다.
	 * 이어 가도 되면 true. 확인 실패가 아니면 묻지 않는다
	 */
	async function continueLogin(): Promise<boolean> {
		if (!(auth.status === 'unknown' && auth.checkFailed)) return true;
		await recheckSession();
		if ((auth.status as AuthStatus) === 'in') {
			// 그사이 코드 화면을 열었으면 그 화면에 머문다
			if (page.state.code === undefined) toSeasonTab();
			return false;
		}
		return true;
	}

	async function openPhone() {
		if (!(await continueLogin())) return;
		openSheet({ start: 'phone', purpose: 'login' });
	}

	function openCode() {
		void pushState('', { code: true });
	}

	/** ←: 링크 오류 화면이 바로 연 코드 화면은 앞 기록이 링크 오류 화면이라 기록을 바꿔 넣고, 나머지는 한 칸 뒤로 간다(기록에 첫 화면이 두 번 남지 않는다) */
	function closeCode() {
		if (page.state.code === 'link-error') void replaceState('', {});
		else history.back();
	}

	/** 시트를 닫는 `history.back()`이 가는 중이다. 다른 탭 로그인 알림의 닫기와 로그인 끝의 닫기가 겹치지 않게 한다(#583 계약 6) */
	let sheetClosing = false;
	$effect(() => {
		if (!page.state.login) sheetClosing = false;
	});

	function closeSheet() {
		createKakaoFailed = false;
		if (sheetClosing) return;
		if (page.state.login?.pushed) {
			sheetClosing = true;
			history.back();
		} else void replaceState('', {});
	}

	function done() {
		if (login?.purpose === 'create') {
			leaving = true;
			replaceTo('/seasons/new');
			return;
		}
		// 새 문서로 갈 이동이면 여기서 띄우지 않고 맡기기만 한다(안내는 한 번). 아니면 지금 그대로
		if (willOpenNewDocument(resolve('/seasons'))) pendingNotice = loginNoticeText;
		else showLoginNotice();
		// 다른 탭 로그인 알림이 시트를 이미 닫는 중이거나 닫았다: 또 닫지 않는다
		if (sheetClosing || !page.state.login) return;
		if (page.state.login.pushed) {
			closing = true;
			sheetClosing = true;
			history.back();
		} else void replaceState('', {});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div class="sr-only" aria-live="polite">{announce}</div>
{#if view === 'landing'}
	<Landing
		onphone={() => void openPhone()}
		oncode={openCode}
		beforeLogin={continueLogin}
		kakaoFailed={landingKakaoFailed}
		still={cameBack}
		covered={login !== undefined}
	/>
{:else if view === 'guest-code'}
	<CodeEntry onback={closeCode} />
{:else}
	<!-- 시즌 탭의 목록 기다림과 같은 바탕·점(#120). 로그인 시트 뒤에는 점이 없다 -->
	<Loading background="var(--bg)" dots={login === undefined ? 0 : undefined} />
{/if}
<!-- 로그인한 뒤·시즌을 지운 뒤·계정을 지운 뒤 토스트(#171, #211) -->
<NoticeToast />
<!-- 계정이 바뀌어 나가는 중에는 앞 계정에서 연 시트를 그리지 않는다(#755) -->
{#if login && !accountExit.active}
	<LoginSheet
		start={login.start}
		purpose={login.purpose ?? 'hang'}
		onclose={closeSheet}
		ondone={done}
		kakao={login.purpose === 'create'
			? { action: { kind: 'create' }, from: resolve('/') }
			: { action: { kind: 'login' }, from: resolve('/') }}
		kakaoFailed={createKakaoFailed}
	/>
{/if}

