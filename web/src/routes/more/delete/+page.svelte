<!--
  계정 삭제(web-client.md 1-2 `/more/delete`, flows 12 "계정 삭제 흐름"). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(PM 12-07).
  그만두기와 머리 ←는 직전 화면으로(#338 대표 결정 12-15): 더보기에서 앱 안 이동으로 들어왔으면 기록을 되돌려 `/more`에 서고, 주소로 바로 열었거나 카카오에서 돌아왔으면(앞 기록이 카카오 화면) `/more`로 바꿔 넣는다(replace). 끝나면 로그아웃 상태로 웹 첫 주소 + 토스트(12-06 6차).
-->
<script lang="ts">
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { DeleteAccount, deleteMessages } from '#lib/features/account/index.js';
	import { markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { stayingHere } from '../../session-here';
	import { SessionGate } from '../../session-gate.svelte';
	import { seasonMessages } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';

	// 세션 확인의 끝 셋(#609): 로그인함 → 계정 삭제, 401 → 웹 첫 주소, 확인 실패 → "미리 보기 불러오지 못함" 줄 + 다시 시도하기
	const gate = new SessionGate();
	$effect(() => {
		void untrack(() => gate.run());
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
		showNotice(deleteMessages.done, { next: true });
		void goto(resolve('/'), { replaceState: true });
	}

	// 이 화면이 보낸 요청의 401: 상태는 로그아웃. 이동은 아직 이 화면일 때만(#612)
	const here = stayingHere();
	function unauthorized() {
		markLoggedOut();
		if (here()) void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.accountDelete)}</title>
</svelte:head>

{#if gate.ready}
	<DeleteAccount onquit={quit} ondone={done} onunauthorized={unauthorized} />
{:else if gate.failed}
	<DeleteAccount onquit={quit} ondone={done} onunauthorized={unauthorized} blocked={{ retry: () => void gate.run(true) }} />
{:else}
	<Loading label={seasonMessages.loading} background={SKY} />
{/if}
<NoticeToast />
