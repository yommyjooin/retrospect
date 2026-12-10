<!--
  웹 첫 주소(web-client.md 1-2 `/`): 로그인 전 "코드로 들어가기" 칸 + "새 시즌 만들기"(12-05 Q0-5). 로그인 뒤 시즌 목록은 다음 이슈.
  "새 시즌 만들기"(#171): 로그인했고 닉네임이 있으면 /seasons/new. 아니면 만들기용 로그인 시트(한 줄 12-06 8차 11)를 열고, 끝나면 /seasons/new.
  시트는 기록 하나다(pushState로 열고 history.back()으로 닫는다). /seasons/new가 보낸 시트는 그 기록을 바꿔 넣은 것이라 닫을 때 상태만 지운다.
  카카오(#30, flows 4절 "돌아갈 곳" 시즌 만들기 줄): 시트의 카카오 버튼은 동작 'create', 시작한 곳 '/'로 떠난다. 돌아온 주소가 넘긴 결과
  (takeKakaoCreateHandoff)로 잇는다: 로그인 + 닉네임 있음 → /seasons/new, 닉네임 전 → 만들기용 닉네임 짓기, 취소 → 시트(문장 없음), 실패 → 시트 + 카카오 실패 문장.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, LoginSheet, takeKakaoCreateHandoff } from '#lib/features/auth/index.js';
	import { CodeEntry } from '#lib/features/season/index.js';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';

	let pushed = false;
	let kakaoFailed = $state(false);
	const kakaoFor = { action: { kind: 'create' as const }, from: resolve('/') };

	// 카카오에서 돌아옴(시즌 만들기 동작)
	$effect(() => {
		const o = takeKakaoCreateHandoff();
		if (!o) return;
		if (o.kind === 'in' && o.nickname) {
			void goto(resolve('/seasons/new'), { replaceState: true });
			return;
		}
		kakaoFailed = o.kind === 'failed';
		pushed = true;
		void pushState('', { login: { start: o.kind === 'in' ? 'nickname' : 'intro', purpose: 'create' } });
	});

	async function newSeason() {
		await checkSession();
		if (auth.status === 'in' && auth.nickname !== null) {
			await goto(resolve('/seasons/new'));
			return;
		}
		pushed = true;
		void pushState('', { login: { start: auth.status === 'in' ? 'nickname' : 'intro', purpose: 'create' } });
	}

	function close() {
		kakaoFailed = false;
		if (pushed) {
			pushed = false;
			history.back();
		} else void replaceState('', {});
	}

	function done() {
		pushed = false;
		void goto(resolve('/seasons/new'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.home)}</title>
</svelte:head>

<CodeEntry oncreate={newSeason} />
<!-- 시즌을 지운 뒤·계정을 지운 뒤 토스트(#171) -->
<NoticeToast />
{#if page.state.login?.purpose === 'create'}
	<LoginSheet
		start={page.state.login.start}
		purpose="create"
		onclose={close}
		ondone={done}
		kakao={kakaoFor}
		{kakaoFailed}
	/>
{/if}
