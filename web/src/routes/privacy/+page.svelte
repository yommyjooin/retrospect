<!--
  개인정보 처리방침(#120, flows 12절·4절 `privacy-120.md`). 누구나 연다: 로그인·세션·API와 상관없이, 서버를 부르지 않는다(세션 확인을 기다리지 않는다).
  본문은 docs/legal/privacy-policy.md 하나가 원본이다. 빌드가 읽어 HTML로 만든 것(`virtual:privacy-policy`, web/privacy-policy.config.js)을 그린다.
  이 파일은 {@html}이 원본(우리 파일뿐)과 빌드가 escape한 글만 받는다는 전제로 쓴다. 이 화면이 열릴 때만 본문을 받는다(화면 파일에 함께 묶인다).
  머리 ←는 계정 삭제와 같은 장치(#338): 더보기·웹 첫 주소에서 앱 안 이동으로 들어왔으면 기록을 되돌리고, 새로고침·주소 붙여 넣기·앱 밖에서 왔으면 `/`로 바꿔 넣는다(기록을 쌓지 않는다).
  아래 탭은 없다.
-->
<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { effectiveDate, html, title } from 'virtual:privacy-policy';
	import { privacyMessages } from '#lib/features/auth/index.js';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';

	/** 웹 첫 주소나 더보기에서 앱 안 이동으로 들어왔다. 새로고침·주소로 바로 열기·다른 사이트에서 옴은 아니다 */
	let fromHere = false;
	afterNavigate((nav) => {
		const from = nav.from?.url.pathname;
		fromHere = nav.type === 'link' && (from === '/' || from === '/more');
	});

	function back() {
		if (fromHere) history.back();
		else void goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.privacy)}</title>
</svelte:head>

<main class="screen surface-paper paper-screen">
	<BackHead label={privacyMessages.back} onclick={back} sticky>
		<span class="name">{screenNames.privacy}</span>
	</BackHead>
	<article class="policy">
		<h1>{title}</h1>
		<p class="date">시행일 {effectiveDate}</p>
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- 원본은 레포의 docs/legal/privacy-policy.md뿐이고, 빌드가 글자를 escape했다 -->
		{@html html}
	</article>
</main>

<style>
	.screen {
		min-height: 100dvh;
		padding: 0 0 48px;
		background: var(--paper);
		color: var(--tx);
		overflow-wrap: break-word;
	}
	.name {
		font: var(--t-label);
		color: var(--tx);
	}
	.policy {
		padding: 8px var(--pad) 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.policy :global(h1) {
		font: var(--t-screen);
		color: var(--tx);
		text-shadow: var(--title-shadow);
	}
	.date {
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.policy :global(h2) {
		margin-top: 20px;
		font: var(--t-title);
		color: var(--ink);
	}
	.policy :global(h3) {
		margin-top: 8px;
		font: var(--t-row);
		color: var(--ink);
	}
	.policy :global(h4) {
		font: var(--t-label);
		color: var(--ink);
	}
	.policy :global(p),
	.policy :global(li) {
		font: var(--t-body);
		color: var(--tx);
		word-break: keep-all;
	}
	.policy :global(strong) {
		font-weight: 700;
	}
	.policy :global(ul) {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-left: 20px;
		list-style: disc;
	}
	.policy :global(li > ul) {
		margin-top: 6px;
		list-style: circle;
	}
	.policy :global(hr) {
		width: 100%;
		border: 0;
		border-top: 1px solid var(--hair);
	}
	.policy :global(code) {
		font-family: ui-monospace, monospace;
		font-size: 0.9em;
		overflow-wrap: anywhere;
	}
	.policy :global(a) {
		color: var(--tx-link);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	/* 표만 옆으로 민다. 화면 전체는 밀리지 않는다. 스크롤 상자는 키보드가 닿으므로 초점 테두리를 보인다 */
	.policy :global(.table) {
		max-width: 100%;
		overflow-x: auto;
		border: 2px solid var(--ink);
		border-radius: var(--r);
	}
	.policy :global(.table:focus-visible) {
		outline: 3px solid var(--cta);
		outline-offset: 2px;
	}
	.policy :global(table) {
		border-collapse: collapse;
		width: 100%;
	}
	/* 칸이 넷 이상인 표: 칸마다 읽을 폭을 지키고, 모자라면 표가 옆으로 길어진다. 긴 칸은 20em까지 넓어진다 */
	.policy :global(table.wide) {
		width: max-content;
		min-width: 100%;
	}
	.policy :global(th),
	.policy :global(td) {
		min-width: 6em;
		max-width: 20em;
		padding: 8px 10px;
		border-top: 1px solid var(--hair);
		text-align: left;
		vertical-align: top;
		font: var(--t-note);
		word-break: keep-all;
	}
	.policy :global(table:not(.wide) th),
	.policy :global(table:not(.wide) td) {
		min-width: 4em;
		max-width: none;
	}
	/* 긴 주소·메일·코드만 꺾는다 */
	.policy :global(td a),
	.policy :global(td code) {
		overflow-wrap: anywhere;
	}
	.policy :global(thead th) {
		border-top: 0;
		font: var(--t-label);
		background: var(--paper2);
	}
</style>
