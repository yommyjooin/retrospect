<!--
  시즌 탭(web-client.md 1-2 `/seasons`, flows 14, 이슈 #260). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(401·세션 없음).
  데이터·화면은 features/season SeasonTab. 이 파일은 조립만 한다:
  - "새 시즌 만들기" → /seasons/new
  - "코드로 들어가기" → 같은 주소의 shallow 상태 code(App.PageState.code). 기존 코드 화면(CodeEntry)을 ←(onback)와 함께 그린다.
    ←는 history.back()이라 시즌 탭으로 돌아온다(목록·빈 상태는 그대로 남아 있다). 코드 화면이 열려 있는 동안 아래 탭은 숨긴다.
  - 아래 탭 목록은 ../app-tabs.ts 한 곳.
  - 로그인한 사람의 웹 첫 주소 `/`는 여기로 replace로 온다(#261). 로그인 끝 토스트("로그인했어요")는 여기서 그린다.
  - 다른 탭에서 세션이 끝나면(auth.status가 in이 아니게 됨) 토스트 없이 `/`로 replace한다. 열린 코드 화면과 입력 중인 코드는 버려진다(#261).
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../session-here';
	import { CodeEntry, SeasonTab } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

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

	// 세션 확인이 끝나 보인 뒤에 로그인이 풀리면(다른 탭 로그아웃·계정 삭제) 웹 첫 주소 화면으로
	$effect(() => {
		if (ready && auth.status !== 'in') void goto(resolve('/'), { replaceState: true, state: {} });
	});

	const codeOpen = $derived(page.state.code !== undefined);

	/** ←: 링크 오류 화면이 바로 연 코드 화면은 기록을 바꿔 넣어 시즌 탭으로(앞 기록이 링크 오류 화면), 그 밖에는 한 칸 뒤로 */
	function closeCode() {
		if (page.state.code === 'link-error') void replaceState('', {});
		else history.back();
	}

	function unauthorized() {
		markLoggedOut();
	}
</script>

<svelte:head>
	<title>{pageTitle(codeOpen ? screenNames.home : screenNames.seasons)}</title>
</svelte:head>

{#if ready}
	{#if codeOpen}
		<CodeEntry onback={closeCode} />
	{/if}
	<div hidden={codeOpen}>
		<SeasonTab
			oncreate={() => void goto(resolve('/seasons/new'))}
			oncode={() => void pushState('', { code: true })}
			onunauthorized={unauthorized}
		/>
		<TabBar items={APP_TABS} current="/seasons" />
	</div>
{:else}
	<Loading background={SKY} />
{/if}
<NoticeToast />
