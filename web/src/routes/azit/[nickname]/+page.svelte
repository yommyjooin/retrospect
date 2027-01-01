<!--
  남의 아지트 방 화면(web-client.md 1-2 `/azit/[nickname]`, flows 11 "남의 아지트", #501). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  내 닉네임과 같은 주소면 서버를 부르지 않고 내 아지트 탭 `/azit`로 보낸다(#489). 아지트 탭 설정이 꺼져 있으면(대비책) `/diary`로 보낸다.
  조립만 한다: 세션 확인 → 방 화면(features/azit `AzitRoom`) + 아래 탭(지금 탭 없음: 남의 방은 내 탭이 아니다).
-->
<script lang="ts">
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../../session-here';
	import { SessionGate } from '../../session-gate.svelte';
	import { AzitRoom, AZIT_TAB_ON } from '#lib/features/azit/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../app-tabs';

	/** 앱 안에서 눌러 왔는가(←가 기록을 되돌린다). 주소로 바로 열었으면 시즌 탭으로 */
	let fromApp = false;
	afterNavigate(({ from }) => (fromApp = from !== null));

	const nickname = $derived(page.params.nickname ?? '');

	// 세션 확인의 끝 셋(#609): 로그인함 → 방, 401 → 웹 첫 주소, 확인 실패 → 방 그림 + "불러오기 실패" 줄 + 다시 시도하기
	const gate = new SessionGate({
		onIn: async () => {
			if (auth.nickname === nickname) {
				await goto(resolve(AZIT_TAB_ON ? '/azit' : '/diary'), { replaceState: true });
				return false;
			}
		}
	});
	let here = stayingHere();
	$effect(() => {
		void nickname;
		untrack(() => {
			here = stayingHere();
			void gate.run();
		});
	});

	function back() {
		if (fromApp) history.back();
		else void goto(resolve('/seasons'), { replaceState: true });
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
	{#key nickname}
		<AzitRoom {nickname} {back} onunauthorized={unauthorized} blocked={{ retry: () => void gate.run(true) }} />
	{/key}
	<TabBar items={APP_TABS} current="" />
{:else if gate.ready}
	{#key nickname}
		<AzitRoom {nickname} {back} onunauthorized={unauthorized} />
	{/key}
	<TabBar items={APP_TABS} current="" />
{:else}
	<Loading dots={400} background="var(--bg)" />
{/if}
<NoticeToast />
