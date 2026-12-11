<!--
  다이어리(web-client.md 1-2 `/diary`, flows 11 "다이어리"). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(`/more/delete`와 같다, 가정 2).
  조립만 한다: 세션 확인 → 다이어리 화면(features/diary) + 아래 탭. 규칙은 features/diary에 있다.
  아래 탭 순서는 다이어리·시즌·더보기(정함 12-10 #207 5), 지금 탭은 다이어리. 시즌·더보기 탭의 자리 화면은 #260 몫이라
  지금은 가장 가까운 화면으로 잇는다(시즌 → `/`, 더보기 → 계정 삭제 `/more/delete`).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { DiaryScreen, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';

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
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}

	const tabs = [
		{ href: '/diary', label: diaryMessages.tabDiary },
		{ href: '/', label: diaryMessages.tabSeasons },
		{ href: '/more/delete', label: diaryMessages.tabMore }
	];
</script>

<svelte:head>
	<title>{pageTitle(screenNames.diary)}</title>
</svelte:head>

{#if ready}
	<DiaryScreen onunauthorized={unauthorized} />
	<TabBar items={tabs} current="/diary" />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
