<!--
  다이어리 시즌 목록 화면(web-client.md 1-2 `/diary`, flows 11 "다이어리 두 단계", #480). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(`/more/delete`와 같다, 가정 2).
  조립만 한다: 세션 확인 → 시즌 목록 화면(features/diary `DiaryList`) + 아래 탭. 규칙은 features/diary에 있다. 시즌 안 화면은 `./[seasonId]`.
  아래 탭 순서는 다이어리·시즌·더보기(정함 12-10 #207 5), 지금 탭은 다이어리. 탭 목록은 ../app-tabs.ts 한 곳(시즌 → `/seasons`, 더보기 → `/more`).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../session-here';
	import { AccountKey, SessionGate } from '../session-gate.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import { DiaryList, diary, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

	// 세션 확인의 끝 셋(#609): 로그인함 → 목록, 401 → 웹 첫 주소, 확인 실패 → "처음 불러오기 실패" 줄 + 다시 시도하기
	// 이미 로그인한 채 다른 탭에서 돌아왔으면 처음부터 그린다(목록 캐시, #714). 세션 확인은 그대로 돈다
	const accountKey = new AccountKey();
	const gate = new SessionGate({ initialReady: auth.status === 'in', onSwitch: 'stay' });
	$effect(() => {
		void untrack(() => gate.run());
	});

	// 이 화면이 보낸 요청의 401: 상태는 로그아웃. 이동은 아직 이 화면일 때만(#612)
	const here = stayingHere();
	function unauthorized() {
		diary.reset();
		markLoggedOut();
		if (here()) void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.diary)}</title>
</svelte:head>

{#if gate.ready}
	<!-- 다른 계정으로 바뀐 것을 알면 지금 계정으로 다시 받는다(#755 QA 4) -->
	{#key accountKey.value}
		<DiaryList onunauthorized={unauthorized} />
	{/key}
	<TabBar items={APP_TABS} current="/diary" />
{:else if gate.failed}
	<Offline
		title={diaryMessages.loadFailedTitle}
		reason="no_response"
		line={diaryMessages.loadFailedLine}
		onretry={() => void gate.run(true)}
	/>
	<TabBar items={APP_TABS} current="/diary" />
{:else}
	<Loading dots={1000} background="var(--paper)" />
{/if}
