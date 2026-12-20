<!--
  내 아지트 탭(web-client.md 1-2 `/azit`, flows 11 "아래 탭과 주소"·"12/25 아지트 탭 화면", 이슈 #489). 로그인한 사람만. 로그인 전이면 웹 첫 주소로(401·세션 없음).
  조립만 한다: 설정 확인 → 세션 확인 → 방 화면(features/azit `MyAzit`) + 아래 탭(지금 탭은 아지트).
  - 설정 `AZIT_TAB_ON`이 꺼져 있으면(대비책) 이 주소는 웹 첫 주소로 간다(로그인했으면 거기서 시즌 탭으로). `GET /me/azit`도 부르지 않는다.
  - 첫 책장 장면: 이 기기에 `seen:furniture-bookshelf`가 없으면 장면을 띄우고 키를 적는다(적지 못하면 띄우지 않는다). 장면 동안 아래 탭을 그리지 않는다.
  - 빈 방 버튼: "초대 코드로 들어가기"는 시즌 탭과 같은 길(같은 주소의 shallow 상태 code + CodeEntry), "새 시즌 만들기"는 /seasons/new.
  - 아래 탭 목록은 ../app-tabs.ts 한 곳.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, checkSession, markLoggedOut } from '#lib/features/auth/index.js';
	import { stayingHere } from '../session-here';
	import { ArrivalScene, AZIT_TAB_ON, MyAzit, claimShelfScene } from '#lib/features/azit/index.js';
	import { CodeEntry } from '#lib/features/season/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

	let ready = $state(false);
	/** 같은 탭을 다시 누를 때마다 올라가 목록 영역을 맨 위로 되돌린다 */
	let topSignal = $state(0);
	/** 첫 책장 장면이 떠 있다 */
	let shelf = $state(false);

	$effect(() => {
		void (async () => {
			if (!AZIT_TAB_ON) {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			const here = stayingHere();
			await checkSession();
			if (!here()) return;
			if (auth.status !== 'in') {
				await goto(resolve('/'), { replaceState: true });
				return;
			}
			shelf = await claimShelfScene();
			ready = true;
		})();
	});

	// 세션 확인이 끝나 보인 뒤에 로그인이 풀리면(다른 탭 로그아웃·계정 삭제) 웹 첫 주소 화면으로
	$effect(() => {
		if (ready && auth.status !== 'in') void goto(resolve('/'), { replaceState: true, state: {} });
	});

	const codeOpen = $derived(page.state.code !== undefined);

	function closeCode() {
		if (page.state.code === 'link-error') void replaceState('', {});
		else history.back();
	}

	function unauthorized() {
		markLoggedOut();
	}
</script>

<svelte:head>
	<title>{pageTitle(screenNames.azit)}</title>
</svelte:head>

{#if ready}
	{#if codeOpen}
		<CodeEntry onback={closeCode} />
	{/if}
	<div hidden={codeOpen}>
		{#if !shelf}<h1 class="sr-only">{screenNames.azit}</h1>{/if}
		<MyAzit
			{topSignal}
			oncreate={() => void goto(resolve('/seasons/new'))}
			oncode={() => void pushState('', { code: true })}
			onunauthorized={unauthorized}
		/>
		{#if !shelf}<TabBar items={APP_TABS} current="/azit" onsame={() => (topSignal += 1)} />{/if}
	</div>
	{#if shelf}
		<ArrivalScene kind="shelf" onplace={() => (shelf = false)} />
	{/if}
{:else}
	<Loading background="var(--bg)" />
{/if}
