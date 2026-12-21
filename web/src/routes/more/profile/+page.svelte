<!--
  프로필 수정(web-client.md 1-2 `/more/profile`, flows 12 "더보기 프로필과 프로필 수정", #487). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  조립만 한다: 세션 확인 → 프로필 수정 화면(features/account). 돌아가는 곳은 더보기다.
  더보기에서 왔으면 화면과 확인 시트의 기록을 한 번에 닫는다. 주소로 바로 왔으면 시트를 먼저 닫고 기록을 더보기로 바꿔 넣는다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ProfileEdit } from '#lib/features/account/index.js';
	import { markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../../session-here';
	import { SessionGate } from '../../session-gate.svelte';
	import { diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';

	let fromMore = $state(false);
	let replaceAfterSheet = $state<'/' | '/more' | null>(null);

	afterNavigate((nav) => {
		if (nav.from?.url.pathname !== nav.to?.url.pathname) {
			fromMore = nav.from?.url.pathname === resolve('/more') && !page.state.sheet;
		}
	});

	// 세션 확인의 끝 셋(#609): 로그인함 → 프로필 수정, 401 → 웹 첫 주소, 확인 실패 → 더보기로 바꿔 넣는다(더보기가 세션 확인부터 다시 해 자기 오류 상태를 그린다)
	const gate = new SessionGate();
	$effect(() => {
		void untrack(() => gate.run());
	});
	$effect(() => {
		if (gate.failed) void goto(resolve('/more'), { replaceState: true });
	});

	$effect(() => {
		if (replaceAfterSheet === null || page.state.sheet) return;
		const path = replaceAfterSheet;
		replaceAfterSheet = null;
		void goto(resolve(path), { replaceState: true });
	});

	function replaceScreen(path: '/' | '/more') {
		if (page.state.sheet) {
			replaceAfterSheet = path;
			history.back();
		} else {
			void goto(resolve(path), { replaceState: true });
		}
	}

	function leave() {
		if (fromMore) history.go(page.state.sheet ? -2 : -1);
		else replaceScreen('/more');
	}

	// 이 화면이 보낸 요청의 401: 상태는 로그아웃. 이동은 아직 이 화면일 때만(#612)
	const here = stayingHere();
	function unauthorized() {
		markLoggedOut();
		if (!here()) return;
		if (fromMore) leave();
		else replaceScreen('/');
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.profileEdit)}</title>
</svelte:head>

{#if gate.ready}
	<ProfileEdit onleave={leave} onunauthorized={unauthorized} />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
