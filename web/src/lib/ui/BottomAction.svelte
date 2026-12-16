<!--
  아래 고정 주 버튼 줄(web-client-ui.md 2-3, system.md 8-4). 키보드 위 12px.
  bottom = max(키보드 높이 --kb, 안전 영역) + 12px. 키보드가 있으면 안전 영역은 키보드 뒤라 --kb가 크다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	let { children }: { children: Snippet } = $props();
</script>

<div class="bottom-action">{@render children()}</div>

<style>
	.bottom-action {
		position: fixed;
		left: calc(var(--col-x) + var(--pad));
		width: calc(var(--col-w) - 2 * var(--pad));
		bottom: calc(max(var(--kb, 0px), env(safe-area-inset-bottom, 0px)) + 12px);
		display: flex;
		flex-direction: column;
		gap: 8px;
		z-index: 5;
	}
</style>
