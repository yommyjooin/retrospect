<!--
  다이어리 시즌 안 화면(web-client.md 1-2 `/diary/[seasonId]`, flows 11 "다이어리 두 단계" 주소, #480). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  `seasonId`는 `GET /me/diary`의 `DiarySeason.id`다(초대 코드를 쓰지 않는다). 조립만 한다: 세션 확인 → 시즌 안 화면(features/diary `SeasonPage`) + 아래 탭(지금 탭은 다이어리).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { SeasonPage, diary, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../app-tabs';

	let ready = $state(false);

	$effect(() => {
		void (async () => {
			await checkSession();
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
