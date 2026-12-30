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
	import { auth, markLoggedOut } from '#lib/features/auth/index.js';
	import { untrack } from 'svelte';
	import { AccountKey, SessionGate } from '../session-gate.svelte';
	import { CodeEntry, SeasonTab } from '#lib/features/season/index.js';
	import { SKY } from '#lib/scene/index.js';
	import Loading from '#lib/ui/Loading.svelte';
	import NoticeToast from '#lib/ui/notice/NoticeToast.svelte';
	import TabBar from '#lib/ui/TabBar.svelte';
	import { APP_TABS } from '../app-tabs';

	// 세션 확인의 끝 셋(#609): 로그인함 → 목록, 401 → 웹 첫 주소, 확인 실패 → 목록 받기 실패 모양 + 다시 시도하기
	// 이미 로그인한 채 다른 탭에서 돌아왔으면 처음부터 그린다(목록 캐시: 받아 둔 목록이 점 없이 바로 보인다, #714). 세션 확인은 그대로 돈다
	const accountKey = new AccountKey();
	const gate = new SessionGate({ initialReady: auth.status === 'in', onSwitch: 'stay' });
	$effect(() => {
		void untrack(() => gate.run());
	});

	// 세션 확인이 끝나 보인 뒤에 로그인이 풀리면(다른 탭 로그아웃·계정 삭제) 웹 첫 주소 화면으로
	$effect(() => {
		if (gate.ready && auth.status !== 'in') void goto(resolve('/'), { replaceState: true, state: {} });
	});

	const codeOpen = $derived(page.state.code !== undefined);

	/** ←: 링크 오류 화면이 바로 연 코드 화면은 기록을 바꿔 넣어 시즌 탭으로(앞 기록이 링크 오류 화면), 그 밖에는 한 칸 뒤로 */
	function closeCode() {
		if (page.state.code === 'link-error') void replaceState('', {});
		else history.back();
	}

	// 이 화면이 보낸 요청의 401: 상태만 로그아웃으로 한다. 이동은 지금 화면이 정한다(#612, 위 효과가 이 화면이면 웹 첫 주소로)
	function unauthorized() {
		markLoggedOut();
	}
</script>

<svelte:head>
	<title>{pageTitle(codeOpen ? screenNames.home : screenNames.seasons)}</title>
</svelte:head>

{#if gate.ready || gate.failed}
	{#key gate.failed}
		{#if codeOpen && gate.ready}
			<CodeEntry onback={closeCode} />
		{/if}
		<div hidden={codeOpen && gate.ready}>
			<!-- 다른 계정으로 바뀐 것을 알면 지금 계정으로 다시 받는다(#755 QA 4) -->
			{#key accountKey.value}
				<SeasonTab
					oncreate={() => void goto(resolve('/seasons/new'))}
					oncode={() => void pushState('', { code: true })}
					onunauthorized={unauthorized}
					blocked={gate.failed ? { retry: () => void gate.run(true) } : undefined}
				/>
			{/key}
			<TabBar items={APP_TABS} current="/seasons" />
		</div>
	{/key}
{:else}
	<Loading background={SKY} dots={0} />
{/if}
<NoticeToast />
