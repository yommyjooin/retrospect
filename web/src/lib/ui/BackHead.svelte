<!--
  화면 머리 줄(#290): 왼쪽 머리 ←(BackButton) + 이어지는 글(children) + 오른쪽 자리(end).
  onclick이 없으면 ← 자리만 비운다(시즌 만들기 1단계). 제목은 이 줄 아래 ScreenHead가 그린다(system.md 9-1).
  sticky: 스크롤해도 위에 붙는 줄(종이 바탕). 좌우 여백은 --pad로 둔다(← 그림이 여백선에 서도록 BackButton이 -12px 당긴다).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import BackButton from './BackButton.svelte';

	type Props = {
		label: string;
		onclick?: () => void;
		/** ← 를 끈다(보내는 중, 얼굴 바꾸기 #487) */
		disabled?: boolean;
		sticky?: boolean;
		children?: Snippet;
		/** 줄 오른쪽 끝. 끝 버튼은 오른쪽을 -12px 당겨 둔다(← 와 같은 방식) */
		end?: Snippet;
	};

	let { label, onclick, disabled = false, sticky = false, children, end }: Props = $props();
</script>

<header class="bh" class:sticky>
	{#if onclick}
		<BackButton {label} {onclick} {disabled} />
	{:else}
		<span class="gap" aria-hidden="true"></span>
	{/if}
	{@render children?.()}
	{#if end}<div class="end">{@render end()}</div>{/if}
</header>

<style>
	.bh {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 56px;
	}
	.bh.sticky {
		position: sticky;
		top: 0;
		z-index: 4;
		padding: 0 var(--pad);
		background: var(--paper);
	}
	.gap {
		flex: none;
		width: 48px;
		margin-left: -12px;
	}
	.end {
		margin-left: auto;
		margin-right: -12px;
		display: flex;
	}
</style>
