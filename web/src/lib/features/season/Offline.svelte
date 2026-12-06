<!--
  처음 불러올 때 연결이 끊김(flow-01-entry.md 1-3, 12-05 "링크 화면은 둘로"). 제목 + 한 줄 + 주 "다시 시도하기".
  링크 오류와 다른 화면이다(끊김을 링크 오류로 보이지 않는다).
-->
<script lang="ts">
	import { commonMessages } from '#lib/ui/messages.js';

	let { onretry }: { onretry: () => void } = $props();
</script>

<main class="screen">
	<h1>{commonMessages.offlineTitle}</h1>
	<p>{commonMessages.offlineLine}</p>
	<button type="button" class="btn" onclick={onretry}>{commonMessages.retry}</button>
</main>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 16px;
		padding: var(--pad);
		background: var(--bg);
		--tx: var(--on-bg);
		--tx-sub: var(--on-bg-sub);
	}
	h1 {
		font: var(--t-screen);
		color: var(--tx);
	}
	p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		box-shadow: var(--shadow);
		cursor: pointer;
	}
</style>
