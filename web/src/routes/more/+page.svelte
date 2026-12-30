<!--
  더보기(web-client.md 1-2 `/more`, flows 12 "항목", #283). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(`/more/delete`와 같다).
  조립만 한다: 세션 확인 → 더보기 화면(features/account) + 아래 탭(지금 탭은 더보기). 탭 목록은 ../app-tabs.ts 한 곳.
-->
<script lang="ts">
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { deleteMessages, MoreScreen } from '#lib/features/account/index.js';
	import { auth } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { AccountKey, SessionGate } from '../session-gate.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import { diaryMessages } from '#lib/features/diary/index.js';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

	// 세션 확인의 끝 셋(#609): 로그인함 → 더보기, 401 → 웹 첫 주소, 확인 실패 → 다이어리 "처음 불러오기 실패"와 같은 한 줄 + 다시 시도하기(항목을 그리지 않는다)
	const gate = new SessionGate({ onSwitch: 'stay' });
	// 다른 계정이 확인되면 더보기를 지금 계정으로 새로 만든다(그 화면이 연 계정에 묶인 쓰기도 새로 묶인다, #755)
	const accountKey = new AccountKey();
	let loggingOut = $state(false);

	$effect(() => {
		void untrack(() => gate.run());
	});

	// 더보기를 연 채 다른 요청이 401을 받았다(닉네임 다시 읽기 등): 웹 첫 주소로. 로그아웃 중이면 MoreScreen이 시트 기록을 되돌린 뒤 loggedOut()으로 간다(#631)
	$effect(() => {
		if (gate.ready && !loggingOut && auth.status !== 'in') void goto(resolve('/'), { replaceState: true });
	});

	function loggedOut() {
		showNotice(deleteMessages.logout.done, { next: true });
		void goto(resolve('/'), { replaceState: true });
	}

</script>

<svelte:head>
	<title>{pageTitle(screenNames.more)}</title>
</svelte:head>

{#if gate.ready}
	{#key accountKey.value}
		<MoreScreen
			bind:loggingOut
			onloggedout={loggedOut}
			onchange={() => void goto(resolve('/more/profile'))}
		/>
	{/key}
	<TabBar items={APP_TABS} current="/more" />
{:else if gate.failed}
	<Offline
		title={diaryMessages.loadFailedTitle}
		reason="no_response"
		line={diaryMessages.loadFailedLine}
		onretry={() => void gate.run(true)}
	/>
	<TabBar items={APP_TABS} current="/more" />
{:else}
	<Loading dots={1000} background="var(--paper)" />
{/if}
<!-- 계정이 바뀌어 처리하지 못했다는 토스트(W-755a)가 이 화면에서 보인다(#755) -->
<NoticeToast />
