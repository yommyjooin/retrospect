<!-- 화면 머리(web-client-ui.md 3-1, system.md 9-1): 제목(h1)과 한 줄(0개 또는 1개)만. -->
<script lang="ts">
	let { title, line }: { title: string; line?: string } = $props();
</script>

<header class="head">
	<h1>{title}</h1>
	{#if line}<p>{line}</p>{/if}
</header>

<style>
	.head {
		display: flex;
		flex-direction: column;
		gap: 8px;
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
