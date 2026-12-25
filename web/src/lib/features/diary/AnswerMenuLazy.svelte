<!--
  답 동작 메뉴(`AnswerMenu`)를 처음 필요할 때 받아 온다(#525). 마당 내 답 읽기가 이 메뉴를 쓴다.
  이유: 아래 탭을 쓰는 다른 화면이 이 기능의 index.ts를 import하므로, 바로 import하면 메뉴 코드가 그 화면 묶음에도 든다(#700 전에는 Bits UI 약 40KB gzip이 들었다. 지금 메뉴는 직접 만든 것이라 작지만 묶음을 나눈 채 둔다)(`SeasonPageLazy.svelte`와 같은 이유).
  받는 동안은 자리를 비워 둔다(머리 칸 폭은 다른 버튼이 정한다). 못 받으면 메뉴 없이 그대로 둔다(내 답 읽기·고치기는 그대로 된다).
-->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type AnswerMenuType from './AnswerMenu.svelte';

	let props: ComponentProps<typeof AnswerMenuType> = $props();
	const loaded = import('./AnswerMenu.svelte');
</script>

{#await loaded then m}
	{@const AnswerMenu = m.default}
	<AnswerMenu {...props} />
{:catch}
	<span></span>
{/await}
