<!-- 화면 머리(web-client-ui.md 3-1, system.md 9-1): 제목(h1)과 한 줄(0개 또는 1개)만. -->
<script lang="ts">
	import { onMount } from 'svelte';

	/** focusOnMount: 화면이 열리면 제목에 포커스를 둔다(스크린리더가 화면 이름부터 읽는다, 얼굴 바꾸기 #487) */
	/** heading: 제목 요소. 부르는 쪽이 초점을 제목으로 옮길 때(돌아갈 단추가 없어졌을 때) 묶어 쓴다 */
	let {
		title,
		line,
		focusOnMount = false,
		heading = $bindable()
	}: { title: string; line?: string; focusOnMount?: boolean; heading?: HTMLHeadingElement } = $props();

	onMount(() => {
		if (focusOnMount) heading?.focus({ preventScroll: true });
	});
</script>

<header class="head">
	<h1 bind:this={heading} tabindex="-1">{title}</h1>
	{#if line}<p>{line}</p>{/if}
</header>

<style>
	.head {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h1:focus {
		outline: none;
	}
	h1 {
		font: var(--t-screen);
		color: var(--tx);
		text-shadow: var(--title-shadow);
	}
	p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
</style>
