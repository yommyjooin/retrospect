<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { auth, carryNoticeToNewDocument, loginTicket, guardNavigation, needsLogin, noteNavigation, noteScreenChange, screenViewed, takeCarriedNotice } from '#lib/features/auth/index.js';
	import { bindNoticeLogin, discardStaleNotices, pendingNotices, showCarriedNotice } from '#lib/ui/notice/notice.svelte.js';
	import '#lib/ui/global.css';
	import { watchKeyboard } from '#lib/ui/viewport.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// 토스트 담기는 로그인 표를 기억한다: 로그인이 바뀌면 그 전에 담은 글을 버린다(`ui/notice`, #454). 바뀐 뒤에 담은 글은 남는다
	bindNoticeLogin(loginTicket);
	$effect(() => {
		void loginTicket();
		untrack(discardStaleNotices);
	});

	// 키보드 높이 --kb를 <html>에 적는다(web-client-ui.md 2-2). 앱 시작 때 한 번.
	$effect(() => watchKeyboard());

	// 다른 탭의 로그아웃·계정 삭제(#598, web-client-auth.md 2-2 "늦은 세션 확인" 11): 로그인이 필요한 화면은
	// 진행 중인 세션 확인을 기다리지 않고 웹 첫 주소로 바꿔 넣는다. 토스트·시트 없음. 이 탭의 로그아웃과 요청의 401은 이 길이 아니다.
	// 초대 마당(`/i/[code]`)은 로그인 없이 보는 화면이라 주소를 바꾸지 않는다.
	let seenTabLogouts = auth.tabLogouts;
	$effect(() => {
		const n = auth.tabLogouts;
		if (n === seenTabLogouts) return;
		seenTabLogouts = n;
		if (needsLogin(page.url.pathname)) void goto(resolve('/'), { replaceState: true, state: {} });
	});

	// 방문 분석 비콘이 실린 문서는 목록(`/`, `/privacy`) 밖으로 클라이언트 이동하지 않고 문서를 새로 연다(#671, #787).
	// 비콘이 탭을 숨길 때 그 순간의 주소를 보내기 때문이다. 새 문서에서도 보일 토스트는 이 탭에 맡겨 둔다.
	beforeNavigate((nav) =>
		guardNavigation(nav, (url) => {
			carryNoticeToNewDocument(pendingNotices(), url);
			location.assign(url);
		})
	);
	for (const carried of takeCarriedNotice()) showCarriedNotice(carried);

	// 화면 보기(#193, web-client-auth.md 6절): 경로 틀만, 한 화면에 한 번. 시트(shallow 기록)·replaceState는 새 화면이 아니다
	// (afterNavigate가 돌지 않는다). 실제 주소·쿼리·해시는 보내지 않는다.
	afterNavigate(({ from, to }) => {
		// 떠난 화면이 보낸 쓰기의 401을 가린다(web-client-auth.md 2-2 15). 시트(shallow 기록)는 새 화면이 아니다
		if (to !== null && from !== null && from.url.pathname !== to.url.pathname) noteScreenChange();
		if (to !== null) noteNavigation(to.url.pathname);
		if (to !== null) screenViewed(to.route.id, to.url.pathname);
	});
</script>

<!-- 가운데 한 칸(system.md 10-1, #457). 창 기준 고정 요소는 이 칸에 갇히지 않고 --col-x·--col-w를 읽는다. -->
<div class="col">
	{@render children()}
</div>

<style>
	.col {
		width: var(--col-w);
		min-height: 100dvh;
		margin-inline: auto;
	}
</style>
