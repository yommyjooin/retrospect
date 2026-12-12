<!--
  시즌 탭(web-client.md 1-2 `/seasons`, flows 14, 이슈 #260). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(401·세션 없음).
  데이터·화면은 features/season SeasonTab. 이 파일은 조립만 한다:
  - "새 시즌 만들기" → /seasons/new
  - "코드로 들어가기" → 같은 주소의 shallow 상태 code(App.PageState.code). 기존 코드 화면(CodeEntry)을 ←(onback)와 함께 그린다.
    ←는 history.back()이라 시즌 탭으로 돌아온다(목록·빈 상태는 그대로 남아 있다). 코드 화면이 열려 있는 동안 아래 탭은 숨긴다.
  - 아래 탭 목록은 ../app-tabs.ts 한 곳.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { CodeEntry, SeasonTab } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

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

	const codeOpen = $derived(page.state.code !== undefined);

	async function unauthorized() {
		markLoggedOut();
		await goto(resolve('/'), { replaceState: true });
	}
</script>

<svelte:head>
	<title>{pageTitle(codeOpen ? screenNames.home : screenNames.seasons)}</title>
</svelte:head>

{#if ready}
	{#if codeOpen}
		<CodeEntry onback={() => history.back()} />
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
