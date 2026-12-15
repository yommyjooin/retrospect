<!--
  계정 삭제(web-client.md 1-2 `/more/delete`, flows 12 "계정 삭제 흐름"). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(PM 12-07).
  그만두기와 머리 ←는 시즌 탭 `/seasons`로(가는 곳은 #338 대표 질문 중). 끝나면 로그아웃 상태로 웹 첫 주소 + 토스트(12-06 6차).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { DeleteAccount, deleteMessages } from '#lib/features/account/index.js';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { seasonMessages } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';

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
	<DeleteAccount onquit={() => void goto(resolve('/seasons'))} ondone={done} onunauthorized={unauthorized} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
