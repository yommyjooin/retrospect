<!--
  닉네임 바꾸기(web-client.md 1-2 `/more/nickname`, flows 12 "닉네임 바꾸기 흐름", #283). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  조립만 한다: 세션 확인 → 바꾸기 화면(features/account). 돌아가는 곳은 더보기다.
  더보기에서 왔으면 화면과 확인 시트의 기록을 한 번에 닫는다. 주소로 바로 왔으면 시트를 먼저 닫고 기록을 더보기로 바꿔 넣는다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { NicknameChange } from '#lib/features/account/index.js';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';

	let ready = $state(false);
	let fromMore = $state(false);
	let replaceAfterSheet = $state<'/' | '/more' | null>(null);

	afterNavigate((nav) => {
		if (nav.from?.url.pathname !== nav.to?.url.pathname) {
			fromMore = nav.from?.url.pathname === resolve('/more') && !page.state.sheet;
		}
	});

	$effect(() => {
		let active = true;
		void (async () => {
			await checkSession();
			if (!active) return;
			if (auth.status !== 'in') {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			ready = true;
		})();
		return () => {
			active = false;
		};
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

	function unauthorized() {
		markLoggedOut();
		if (fromMore) leave();
		else replaceScreen('/');
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.nicknameChange)}</title>
</svelte:head>

{#if ready}
	<NicknameChange onleave={leave} onunauthorized={unauthorized} />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
