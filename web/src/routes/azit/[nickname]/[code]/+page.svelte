<!--
  남의 아지트 시즌 안 화면(web-client.md 1-2 `/azit/[nickname]/[code]`, flows 11 "남의 아지트", #501). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  `code`는 초대 코드 보여 주는 형(`XXXX-XXXX`)이다. 내 닉네임과 같은 주소면 `/diary`로 보낸다(방 화면과 같다).
  조립만 한다: 세션 확인 → 시즌 안 화면(features/azit `SeasonView`) + 아래 탭(지금 탭 없음).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../../../session-here';
	import { SessionGate } from '../../../session-gate.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import { azitMessages } from '#lib/features/azit/index.js';
	import { SeasonView, azitRoomPath } from '#lib/features/azit/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../../app-tabs';

	let fromApp = false;
	afterNavigate(({ from }) => (fromApp = from !== null));

	const nickname = $derived(page.params.nickname ?? '');
	const code = $derived(page.params.code ?? '');

	// 세션 확인의 끝 셋(#609): 로그인함 → 시즌 안, 401 → 웹 첫 주소, 확인 실패 → "불러오기 실패"(`Offline` 모양, 띠 없음) + 다시 시도하기
	// 받아 둔 로그인이 있으면 처음부터 그린다(마당에서 돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544)
	const gate = new SessionGate({
		initialReady: auth.status === 'in' && auth.nickname !== page.params.nickname,
		onIn: async () => {
			if (auth.nickname === nickname) {
				await goto(resolve('/diary'), { replaceState: true });
				return false;
			}
		}
	});
	let here = stayingHere();
	$effect(() => {
		void nickname;
		void code;
		untrack(() => {
			here = stayingHere();
			void gate.run();
		});
	});

	/** 앞 화면(방)으로. 주소로 바로 열었으면 그 사람의 방으로 간다 */
	function back() {
		if (fromApp) history.back();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- azitRoomPath가 resolve로 만든 주소(#512)
		else void goto(azitRoomPath(nickname), { replaceState: true });
	}

	// 이 화면이 보낸 요청의 401: 상태는 로그아웃. 이동은 아직 이 화면일 때만(#612)
	function unauthorized() {
		markLoggedOut();
		if (here()) void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.azit)}</title>
</svelte:head>

{#if gate.failed}
	<Offline
		title={azitMessages.seasonFailedTitle}
		reason="no_response"
		line={azitMessages.failedLine}
		onretry={() => void gate.run(true)}
	/>
	<TabBar items={APP_TABS} current="" />
{:else if gate.ready}
	{#key `${nickname}/${code}`}
		<SeasonView {nickname} {code} {back} onunauthorized={unauthorized} />
	{/key}
	<TabBar items={APP_TABS} current="" />
{:else}
	<Loading dots={1000} background="var(--paper)" />
{/if}

<!-- 늦게 온 응답의 토스트 자리(다이어리에서 보낸 요청이 이 화면에서 끝나도 보인다, #454) -->
<NoticeToast />
