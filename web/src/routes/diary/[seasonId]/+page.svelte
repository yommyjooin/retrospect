<!--
  다이어리 시즌 안 화면(web-client.md 1-2 `/diary/[seasonId]`, flows 11 "다이어리 두 단계" 주소, #480). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  `seasonId`는 `GET /me/diary`의 `DiarySeason.id`다(초대 코드를 쓰지 않는다). 조립만 한다: 세션 확인 → 시즌 안 화면(features/diary `SeasonPage`) + 아래 탭(지금 탭은 다이어리).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../../session-here';
	import { SessionGate } from '../../session-gate.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import { SeasonPage, diary, diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../app-tabs';

	// 시즌 안 화면은 늦게 받는 덩어리라 온 길을 여기서 알린다: 시즌 목록 화면에서 눌러 왔으면 ←가 기록을 되돌린다
	afterNavigate(({ from }) => {
		diary.setFromList(from?.route.id === '/diary');
		// 마당에서 돌아왔다: 시즌 안 화면이 이 시즌을 다시 받는다(#544)
		if (from?.route.id === '/i/[code]') diary.refreshOnReturn = true;
	});

	// 세션 확인의 끝 셋(#609): 로그인함 → 시즌 안, 401 → 웹 첫 주소, 확인 실패 → "처음 불러오기 실패" 줄 + 다시 시도하기
	// 받아 둔 로그인이 있으면 처음부터 그린다(돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544)
	const gate = new SessionGate({ initialReady: auth.status === 'in' });
	// 같은 라우트에서 시즌 id만 바뀌면 새 id로 다시 연 화면으로 본다(#625). 값이 그대로면 효과가 다시 돌지 않는다
	const seasonId = $derived(page.params.seasonId ?? '');
	// 이 화면이 보낸 요청의 401: 상태는 로그아웃. 이동은 아직 이 화면일 때만(#612). id가 바뀔 때마다 새로 잡는다
	let here = stayingHere();
	$effect(() => {
		void seasonId;
		untrack(() => {
			here = stayingHere();
			void gate.run();
		});
	});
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
	<SeasonPage {seasonId} onunauthorized={unauthorized} />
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
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
