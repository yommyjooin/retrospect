<!--
  더보기(web-client.md 1-2 `/more`, flows 12 "항목", #283). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(`/more/delete`와 같다).
  조립만 한다: 세션 확인 → 더보기 화면(features/account) + 아래 탭(지금 탭은 더보기). 탭 목록은 ../app-tabs.ts 한 곳.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { deleteMessages, MoreScreen } from '#lib/features/account/index.js';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { diaryMessages } from '#lib/features/diary/index.js';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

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

	// 더보기를 연 채 다른 요청이 401을 받았다(닉네임 다시 읽기 등): 웹 첫 주소로
	$effect(() => {
		if (ready && auth.status !== 'in') void goto(resolve('/'), { replaceState: true });
	});

	function loggedOut() {
		showNotice(deleteMessages.logout.done);
		void goto(resolve('/'), { replaceState: true });
	}

	function unauthorized() {
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.more)}</title>
</svelte:head>

{#if ready}
	<MoreScreen
		onunauthorized={unauthorized}
		onloggedout={loggedOut}
		onchange={() => void goto(resolve('/more/nickname'))}
		onchangeface={() => void goto(resolve('/more/face'))}
	/>
	<TabBar items={APP_TABS} current="/more" />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
