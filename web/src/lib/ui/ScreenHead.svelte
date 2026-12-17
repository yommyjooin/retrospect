<!-- 화면 머리(web-client-ui.md 3-1, system.md 9-1): 제목(h1)과 한 줄(0개 또는 1개)만. -->
<script lang="ts">
	import { onMount } from 'svelte';

	/** focusOnMount: 화면이 열리면 제목에 포커스를 둔다(스크린리더가 화면 이름부터 읽는다, 얼굴 바꾸기 #487) */
	let { title, line, focusOnMount = false }: { title: string; line?: string; focusOnMount?: boolean } = $props();
	let heading: HTMLHeadingElement | undefined = $state();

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
