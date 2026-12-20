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
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../../../session-here';
	import { SeasonView, azitRoomPath } from '#lib/features/azit/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../../../app-tabs';

	// 받아 둔 로그인이 있으면 처음부터 그린다(마당에서 돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544)
	let ready = $state(auth.status === 'in' && auth.nickname !== page.params.nickname);
	let fromApp = false;
	afterNavigate(({ from }) => (fromApp = from !== null));

	const nickname = $derived(page.params.nickname ?? '');
	const code = $derived(page.params.code ?? '');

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
				await goto(resolve('/diary'), { replaceState: true });
				return;
			}
			ready = true;
		})();
	});

	/** 앞 화면(방)으로. 주소로 바로 열었으면 그 사람의 방으로 간다 */
	function back() {
		if (fromApp) history.back();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- azitRoomPath가 resolve로 만든 주소(#512)
		else void goto(azitRoomPath(nickname), { replaceState: true });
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
	{#key `${nickname}/${code}`}
		<SeasonView {nickname} {code} {back} onunauthorized={unauthorized} />
	{/key}
	<TabBar items={APP_TABS} current="" />
{:else}
	<Loading label="" background="var(--paper)" />
{/if}
