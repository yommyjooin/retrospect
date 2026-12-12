<!--
  닉네임 바꾸기(web-client.md 1-2 `/more/nickname`, flows 12 "닉네임 바꾸기 흐름", #283). 로그인한 사람만. 로그인 전이면 웹 첫 주소로.
  조립만 한다: 세션 확인 → 바꾸기 화면(features/account). 돌아가는 곳은 더보기다.
  ←·불러오기 실패는 더보기에서 온 길이면 기록을 한 칸 되돌리고(기록에 더보기가 두 번 남지 않는다), 아니면 기록에서 더보기로 바꿔 넣는다.
  200 뒤·짓기 전은 시트 기록이 쌓여 있어 더보기로 바꿔 넣는다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { NicknameChange } from '#lib/features/account/index.js';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { diaryMessages } from '#lib/features/diary/index.js';
	import Loading from '#lib/ui/Loading.svelte';

	let ready = $state(false);
	let fromMore = false;

	afterNavigate((nav) => {
		fromMore = nav.from?.url.pathname === resolve('/more');
	});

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

	function back() {
		if (fromMore) history.back();
		else void goto(resolve('/more'), { replaceState: true });
	}

	function leave() {
		void goto(resolve('/more'), { replaceState: true });
	}

	function unauthorized() {
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.nicknameChange)}</title>
</svelte:head>

{#if ready}
	<NicknameChange onclose={back} onleave={leave} onloadfailed={back} onunauthorized={unauthorized} />
{:else}
	<Loading label={diaryMessages.loading} background="var(--paper)" />
{/if}
