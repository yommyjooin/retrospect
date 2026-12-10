<!--
  웹 첫 주소(web-client.md 1-2 `/`, flows 1-C). 세션에 따라 화면이 셋이다(조립만 한다, 규칙은 features):
  - 세션 확인 중(GET /auth/me 응답 전, 최대 20초): 바탕만. 로그인한 사람에게 첫 화면이 한 번도 그려지지 않게 한다. 20초가 넘으면 처음 온 사람.
  - 처음 온 사람(401·응답 없음·5xx·시간 초과): 웹 첫 주소 화면(Landing). "코드로 들어가기"는 같은 주소의 shallow 상태 code로 코드 화면(←, "새 시즌 만들기" 없음).
    링크 오류 화면의 "코드로 들어가기"는 상태 code(값 link-error)를 넣어 보내 코드 화면이 바로 열린다(그때 ←는 기록을 바꿔 넣는다. 그 밖에는 history.back()).
  - 로그인한 사람: 코드로 들어가기 + 보조 "새 시즌 만들기". 시즌 목록으로 보내지 않는다(Q1-211b).
  로그인 시트(번호 로그인은 번호 입력부터, purpose 'login')는 기록 하나다(pushState로 열고 history.back()으로 닫는다). 끝나면 시트를 닫고 토스트 "로그인했어요".
  닫는 동안(history.back 처리 전)은 바탕만 그려 뒤로 가기가 끝난 단계를 다시 열지 않게 한다.
  "새 시즌 만들기"(#171): 로그인했고 닉네임이 있으면 /seasons/new. 아니면 만들기용 로그인 시트(한 줄 12-06 8차 11)를 열고, 끝나면 /seasons/new.
  /seasons/new가 보낸 시트는 그 기록을 바꿔 넣은 것이라 닫을 때 상태만 지운다.
  카카오(#30, #211): 돌아온 주소가 넘긴 결과(takeKakaoRootHandoff)로 잇는다. 동작이 login이면(다른 브라우저로 돌아와 기록이 없을 때도):
  로그인 + 닉네임 있음 → 코드 화면 + 토스트, 닉네임 전 → 닉네임 짓기 시트, 취소 → 웹 첫 주소 화면(문장 없음), 실패 → 웹 첫 주소 화면 + 카카오 실패 문장.
  동작이 create면: 로그인 + 닉네임 있음 → /seasons/new, 닉네임 전 → 만들기용 닉네임 짓기, 취소 → 시트(문장 없음), 실패 → 시트 + 카카오 실패 문장.
  다른 탭에서 로그인하면(auth.tabLogins) 열린 로그인 시트를 닫는다(토스트 없음).
-->
<script lang="ts">
	import { pageTitle, SERVICE_NAME, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		auth,
		Landing,
		LoginSheet,
		SESSION_CHECK_TIMEOUT_MS,
		checkSession,
		showLoginNotice,
		takeKakaoRootHandoff
	} from '#lib/features/auth/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import { CodeEntry } from '#lib/features/season/index.js';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';

	let pushed = false;
	/** 로그인을 마쳐 시트를 닫는 중(history.back 처리 전) */
	let closing = $state(false);
	/** 세션 확인이 20초 안에 끝나지 않았다: 처음 온 사람으로 본다 */
	let timedOut = $state(false);

	// 카카오에서 돌아옴(그냥 로그인·시즌 만들기). 화면에 쓰는 값은 처음 그릴 때 정한다
	const handoff = takeKakaoRootHandoff();
	const fromLogin = handoff !== null && handoff.action.kind === 'login';
	let landingKakaoFailed = $state(fromLogin && handoff?.kind === 'failed');
	let createKakaoFailed = $state(!fromLogin && handoff?.kind === 'failed');

	const login = $derived(page.state.login);
	/** 로그인했던 탭이 로그아웃·계정 삭제로 바뀌면 남은 code 상태를 버린다(웹 첫 주소 화면, 칸 값은 새로 시작) */
	let codeDropped = $state(false);
	const codeOpen = $derived(page.state.code !== undefined && !codeDropped);
	const view = $derived(
		closing || (auth.status === 'unknown' && !timedOut)
			? 'wait'
			: auth.status === 'in'
				? 'signed-in'
				: codeOpen
					? 'guest-code'
					: 'landing'
	);

	// 탭 제목(#219, C-234c): 처음 온 사람의 첫 화면은 "로그인", 코드 화면은 "코드로 들어가기". 세션 확인 중에는 껍데기 제목(서비스 이름)을 그대로 둔다
	const title = $derived(
		view === 'wait'
			? SERVICE_NAME
			: pageTitle(view === 'landing' ? screenNames.login : screenNames.home)
	);

	$effect(() => {
		if (auth.status !== 'unknown') return;
		const timer = setTimeout(() => (timedOut = true), SESSION_CHECK_TIMEOUT_MS);
		return () => clearTimeout(timer);
	});

	// 아래 알림 effect보다 먼저 돌아야 로그아웃 순간에 코드 화면을 거쳐 알림이 나가지 않는다
	let wasIn = false;
	$effect(() => {
		const isIn = auth.status === 'in';
		if (wasIn && !isIn && page.state.code !== undefined) {
			codeDropped = true;
			void replaceState('', {});
		}
		wasIn = isIn;
	});

	// 화면 이동 알림(#277): 로그인 화면 ↔ 코드 화면이 바뀔 때만 화면 이름을 읽는다. 처음 열 때·시트·로그인 뒤·다른 탭은 알리지 않는다
	let announce = $state('');
	let lastView: typeof view | null = null;
	let announceTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const v = view;
		if (v === 'wait') return;
		const swapped = lastView !== null && lastView !== v && lastView !== 'signed-in' && v !== 'signed-in';
		lastView = v;
		if (!swapped) return;
		// 줄을 비웠다가 다음 틱에 채운다: 같은 글자도 DOM이 바뀌어 스크린리더가 다시 읽는다
		const text = v === 'landing' ? screenNames.login : screenNames.home;
		// 타이머는 effect cleanup에 묶지 않는다: 같은 화면으로 effect가 다시 돌아도 알림이 지워지지 않게
		clearTimeout(announceTimer);
		announce = '';
		announceTimer = setTimeout(() => (announce = text), 0);
	});

	$effect(() => {
		if (closing && !login) closing = false;
	});

	$effect(() => {
		const o = handoff;
		if (!o || o.kind === 'already') return;
		if (o.action.kind === 'create') {
			if (o.kind === 'in' && o.nickname) {
				void goto(resolve('/seasons/new'), { replaceState: true });
				return;
			}
			openSheet({ start: o.kind === 'in' ? 'nickname' : 'intro', purpose: 'create' });
		} else if (o.kind === 'in') {
			if (o.nickname) showLoginNotice();
			else openSheet({ start: 'nickname', purpose: 'login' });
		}
	});

	// 다른 탭의 로그인을 따라갔다: 열린 로그인 시트는 닫는다(이미 로그인됐다)
	let seenTabLogins = auth.tabLogins;
	$effect(() => {
		const n = auth.tabLogins;
		if (n === seenTabLogins) return;
		seenTabLogins = n;
		if (page.state.login) closeSheet();
	});

	function openSheet(state: NonNullable<App.PageState['login']>) {
		pushed = true;
		void pushState('', { login: state });
	}

	function openPhone() {
		openSheet({ start: 'phone', purpose: 'login' });
	}

	function openCode() {
		codeDropped = false;
		void pushState('', { code: true });
	}

	/** ←: 링크 오류 화면이 바로 연 코드 화면은 앞 기록이 링크 오류 화면이라 기록을 바꿔 넣고, 나머지는 한 칸 뒤로 간다(기록에 첫 화면이 두 번 남지 않는다) */
	function closeCode() {
		if (page.state.code === 'link-error') void replaceState('', {});
		else history.back();
	}

	async function newSeason() {
		await checkSession();
		if (auth.status === 'in' && auth.nickname !== null) {
			await goto(resolve('/seasons/new'));
			return;
		}
		openSheet({ start: auth.status === 'in' ? 'nickname' : 'intro', purpose: 'create' });
	}

	function closeSheet() {
		createKakaoFailed = false;
		if (pushed) {
			pushed = false;
			history.back();
		} else void replaceState('', {});
	}

	function done() {
		if (login?.purpose === 'create') {
			pushed = false;
			void goto(resolve('/seasons/new'), { replaceState: true });
			return;
		}
		showLoginNotice();
		if (pushed) {
			pushed = false;
			closing = true;
			history.back();
		} else void replaceState('', {});
	}
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<div class="sr-only" aria-live="polite">{announce}</div>
{#if view === 'landing'}
	<Landing onphone={openPhone} oncode={openCode} kakaoFailed={landingKakaoFailed} covered={login !== undefined} />
{:else if view === 'guest-code'}
	<CodeEntry onback={closeCode} />
{:else if view === 'signed-in'}
	<!-- 임시, #261에서 시즌 탭으로 바뀜 -->
	<CodeEntry oncreate={newSeason} />
{:else}
	<Loading background={SKY} />
{/if}
<!-- 로그인한 뒤·시즌을 지운 뒤·계정을 지운 뒤 토스트(#171, #211) -->
<NoticeToast />
{#if login}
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

