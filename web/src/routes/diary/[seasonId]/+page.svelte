<!--
  다이어리 시즌 안 화면(web-client.md 1-2 `/diary/[seasonId]`, flows 11 "다이어리 두 단계" 주소, #480). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  `seasonId`는 `GET /me/diary`의 `DiarySeason.id`다(초대 코드를 쓰지 않는다). 조립만 한다: 세션 확인 → 시즌 안 화면(features/diary `SeasonPage`) + 아래 탭(지금 탭은 다이어리).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../../session-here';
	import { SeasonPage, diary, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../app-tabs';

	// 받아 둔 로그인이 있으면 처음부터 그린다(돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544)
	let ready = $state(auth.status === 'in');

	// 시즌 안 화면은 늦게 받는 덩어리라 온 길을 여기서 알린다: 시즌 목록 화면에서 눌러 왔으면 ←가 기록을 되돌린다
	afterNavigate(({ from }) => {
		diary.setFromList(from?.route.id === '/diary');
		// 마당에서 돌아왔다: 시즌 안 화면이 이 시즌을 다시 받는다(#544)
		if (from?.route.id === '/i/[code]') diary.refreshOnReturn = true;
	});

	$effect(() => {
		void (async () => {
			const here = stayingHere();
			await checkSession();
			if (!here()) return;
			if (auth.status !== 'in') {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			ready = true;
		})();
	});

	function unauthorized() {
		diary.reset();
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.diary)}</title>
</svelte:head>

{#if ready}
	<SeasonPage seasonId={page.params.seasonId ?? ''} onunauthorized={unauthorized} />
	<TabBar items={APP_TABS} current="/diary" />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
