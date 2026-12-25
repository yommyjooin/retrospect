<!--
  시즌 안 화면을 처음 필요할 때 받아 온다(`SeasonPage`와 ⋯ 메뉴가 한 덩어리로 늦게 온다).
  이유: 아래 탭을 쓰는 다른 화면(시즌 탭·더보기)이 이 기능의 index.ts를 import하므로, 바로 import하면 시즌 안 화면 코드(⋯ 메뉴 포함)가 그 화면 묶음에도 든다.
  시즌 목록 화면이 열릴 때 미리 받아 두어(`lazy.ts` `warmSeasonPage`) 시즌 줄을 누른 뒤 기다리지 않게 한다.
-->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import ScreenDots from '#lib/ui/ScreenDots.svelte';
	import { loadSeasonPage, receivedSeasonPage } from './lazy';
	import { messages } from './messages';
	import type SeasonPageType from './SeasonPage.svelte';

	let props: ComponentProps<typeof SeasonPageType> = $props();
	const received = receivedSeasonPage();
	const loaded = loadSeasonPage();
</script>

{#if received}
	{@const SeasonPage = received.default}
	<SeasonPage {...props} />
{:else}
	{#await loaded}
		<!-- 덩어리를 받는 동안도 같은 점: 페이지 기다림에서 이어 받는다(#714) -->
		<ScreenDots delay={400} />
	{:then m}
		{@const SeasonPage = m.default}
		<SeasonPage {...props} />
	{:catch}
		<Offline
			title={messages.loadFailedTitle}
			reason="no_response"
			line={messages.loadFailedLine}
			onretry={() => location.reload()}
		/>
	{/await}
{/if}
