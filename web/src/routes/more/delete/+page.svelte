<!--
  계정 삭제(web-client.md 1-2 `/more/delete`, flows 12 "계정 삭제 흐름"). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(PM 12-07).
  그만두기와 머리 ←는 직전 화면으로(#338 대표 결정 12-15): 더보기에서 앱 안 이동으로 들어왔으면 기록을 되돌려 `/more`에 서고, 주소로 바로 열었거나 카카오에서 돌아왔으면(앞 기록이 카카오 화면) `/more`로 바꿔 넣는다(replace). 끝나면 로그아웃 상태로 웹 첫 주소 + 토스트(12-06 6차).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { DeleteAccount, deleteMessages } from '#lib/features/account/index.js';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../../session-here';
	import { seasonMessages } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';

	let ready = $state(false);

	$effect(() => {
		void (async () => {
			const here = stayingHere();
			await checkSession();
			if (!here()) return;
			if (auth.status !== 'in') {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			ready = true;
		})();
	});

	/** 더보기에서 앱 안 이동으로 들어왔다(직전 화면이 더보기다). 주소로 바로 열기·새로고침·카카오에서 돌아옴은 아니다 */
	let fromMore = false;
	afterNavigate((nav) => {
		fromMore = nav.type === 'link' && nav.from?.url.pathname === '/more';
	});

	function quit() {
		if (fromMore) history.back();
		else void goto(resolve('/more'), { replaceState: true });
	}

	function done() {
		showNotice(deleteMessages.done);
		void goto(resolve('/'), { replaceState: true });
	}

	function unauthorized() {
		markLoggedOut();
		void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.accountDelete)}</title>
</svelte:head>

{#if ready}
	<DeleteAccount onquit={quit} ondone={done} onunauthorized={unauthorized} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
