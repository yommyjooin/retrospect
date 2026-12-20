<!--
  남의 아지트 방 화면(web-client.md 1-2 `/azit/[nickname]`, flows 11 "남의 아지트", #501). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  내 닉네임과 같은 주소면 서버를 부르지 않고 내 아지트 탭 `/azit`로 보낸다(#489). 아지트 탭 설정이 꺼져 있으면(대비책) `/diary`로 보낸다.
  조립만 한다: 세션 확인 → 방 화면(features/azit `AzitRoom`) + 아래 탭(지금 탭 없음: 남의 방은 내 탭이 아니다).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../../session-here';
	import { AzitRoom, AZIT_TAB_ON } from '#lib/features/azit/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../app-tabs';

	let ready = $state(false);
	/** 앱 안에서 눌러 왔는가(←가 기록을 되돌린다). 주소로 바로 열었으면 시즌 탭으로 */
	let fromApp = false;
	afterNavigate(({ from }) => (fromApp = from !== null));

	const nickname = $derived(page.params.nickname ?? '');

	$effect(() => {
		const name = nickname;
		void (async () => {
			const here = stayingHere();
			await checkSession();
			if (!here()) return;
			if (auth.status !== 'in') {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			if (auth.nickname === name) {
				await goto(resolve(AZIT_TAB_ON ? '/azit' : '/diary'), { replaceState: true });
				return;
			}
			ready = true;
		})();
	});

	function back() {
		if (fromApp) history.back();
		else void goto(resolve('/seasons'), { replaceState: true });
	}

	function unauthorized() {
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.azit)}</title>
</svelte:head>

{#if ready}
	{#key nickname}
		<AzitRoom {nickname} {back} onunauthorized={unauthorized} />
	{/key}
	<TabBar items={APP_TABS} current="" />
{:else}
	<Loading label="" background="var(--bg)" />
{/if}
