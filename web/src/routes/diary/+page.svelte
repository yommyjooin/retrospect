<!--
  다이어리 시즌 목록 화면(web-client.md 1-2 `/diary`, flows 11 "다이어리 두 단계", #480). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(`/more/delete`와 같다, 가정 2).
  조립만 한다: 세션 확인 → 시즌 목록 화면(features/diary `DiaryList`) + 아래 탭. 규칙은 features/diary에 있다. 시즌 안 화면은 `./[seasonId]`.
  아래 탭 순서는 다이어리·시즌·더보기(정함 12-10 #207 5), 지금 탭은 다이어리. 탭 목록은 ../app-tabs.ts 한 곳(시즌 → `/seasons`, 더보기 → `/more`).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../session-here';
	import { DiaryList, diary, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

	let ready = $state(false);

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
	<DiaryList onunauthorized={unauthorized} />
	<TabBar items={APP_TABS} current="/diary" />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
