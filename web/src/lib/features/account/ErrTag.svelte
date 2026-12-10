<!--
  오류·알림 꼬리표(flow-12-account-delete.html `.errtag`): 종이 바탕 + 2px 먹 테두리, 테마 바탕 위에서도 읽힌다(system.md 1-4).
  기본은 경고 그림 + --err 글. calm은 먹 글 400 + 봉투 그림(확인 503, O-7). 이 화면에서만 쓴다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = { calm?: boolean; id?: string; children: Snippet };
	let { calm = false, id, children }: Props = $props();
</script>

<p {id} class="errtag" class:calm role="alert">
	{#if calm}
		<svg width="24" height="16" viewBox="0 0 12 8" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
			<path d="M0 0h1v1h-1zM1 0h1v1h-1zM2 0h1v1h-1zM3 0h1v1h-1zM4 0h1v1h-1zM5 0h1v1h-1zM6 0h1v1h-1zM7 0h1v1h-1zM8 0h1v1h-1zM9 0h1v1h-1zM10 0h1v1h-1zM11 0h1v1h-1zM0 1h1v1h-1zM1 1h1v1h-1zM10 1h1v1h-1zM11 1h1v1h-1zM0 2h1v1h-1zM2 2h1v1h-1zM9 2h1v1h-1zM11 2h1v1h-1zM0 3h1v1h-1zM3 3h1v1h-1zM8 3h1v1h-1zM11 3h1v1h-1zM0 4h1v1h-1zM4 4h1v1h-1zM7 4h1v1h-1zM11 4h1v1h-1zM0 5h1v1h-1zM11 5h1v1h-1zM0 6h1v1h-1zM11 6h1v1h-1zM0 7h1v1h-1zM1 7h1v1h-1zM2 7h1v1h-1zM3 7h1v1h-1zM4 7h1v1h-1zM5 7h1v1h-1zM6 7h1v1h-1zM7 7h1v1h-1zM8 7h1v1h-1zM9 7h1v1h-1zM10 7h1v1h-1zM11 7h1v1h-1z" class="ink" />
			<path d="M2 1h1v1h-1zM3 1h1v1h-1zM4 1h1v1h-1zM5 1h1v1h-1zM6 1h1v1h-1zM7 1h1v1h-1zM8 1h1v1h-1zM9 1h1v1h-1zM1 2h1v1h-1zM3 2h1v1h-1zM4 2h1v1h-1zM5 2h1v1h-1zM6 2h1v1h-1zM7 2h1v1h-1zM8 2h1v1h-1zM10 2h1v1h-1zM1 3h1v1h-1zM2 3h1v1h-1zM4 3h1v1h-1zM5 3h1v1h-1zM6 3h1v1h-1zM7 3h1v1h-1zM9 3h1v1h-1zM10 3h1v1h-1zM1 4h1v1h-1zM2 4h1v1h-1zM3 4h1v1h-1zM8 4h1v1h-1zM9 4h1v1h-1zM10 4h1v1h-1zM1 5h1v1h-1zM2 5h1v1h-1zM3 5h1v1h-1zM4 5h1v1h-1zM7 5h1v1h-1zM8 5h1v1h-1zM9 5h1v1h-1zM10 5h1v1h-1zM1 6h1v1h-1zM2 6h1v1h-1zM3 6h1v1h-1zM4 6h1v1h-1zM5 6h1v1h-1zM6 6h1v1h-1zM7 6h1v1h-1zM8 6h1v1h-1zM9 6h1v1h-1zM10 6h1v1h-1z" class="paper" />
			<path d="M5 4h1v1h-1zM6 4h1v1h-1zM5 5h1v1h-1zM6 5h1v1h-1z" class="red" />
		</svg>
	{:else}
		<svg width="14" height="14" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
			<path d="M3 0h1v1h-1zM2 1h1v1h-1zM3 1h1v1h-1zM4 1h1v1h-1zM2 2h1v1h-1zM4 2h1v1h-1zM1 3h1v1h-1zM2 3h1v1h-1zM4 3h1v1h-1zM5 3h1v1h-1zM1 4h1v1h-1zM2 4h1v1h-1zM3 4h1v1h-1zM4 4h1v1h-1zM5 4h1v1h-1zM0 5h1v1h-1zM1 5h1v1h-1zM2 5h1v1h-1zM4 5h1v1h-1zM5 5h1v1h-1zM6 5h1v1h-1zM0 6h1v1h-1zM1 6h1v1h-1zM2 6h1v1h-1zM3 6h1v1h-1zM4 6h1v1h-1zM5 6h1v1h-1zM6 6h1v1h-1z" class="red" />
			<path d="M3 2h1v1h-1zM3 3h1v1h-1zM3 5h1v1h-1z" class="paper" />
		</svg>
	{/if}
	<span>{@render children()}</span>
</p>

<style>
	.errtag {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		/* 14px는 시안 .errtag margin-top. 화면 gap 20px 안에서 맞춘다 */
		margin-top: calc(14px - var(--gap, 20px));
		padding: 10px 12px;
		background: var(--paper);
		color: var(--err);
		border: 2px solid var(--ink);
		/* 시안 .errtag 값 10px(토큰 없음) */
		border-radius: 10px;
		font: var(--t-error);
	}
	.errtag.calm {
		color: var(--ink);
		font-weight: 400;
	}
	svg {
		flex: none;
		margin-top: 5px;
	}
	.ink {
		fill: var(--ink);
	}
	.paper {
		fill: var(--paper);
	}
	.red {
		fill: var(--red);
	}
</style>
