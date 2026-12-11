<!--
  지우기 확인 시트(diary-more.md 5-5·5-6·5-10). 제목 "이 답을 지울까요?" + 한 줄(부르는 쪽이 고른다) + 꽉 찬 빨강 "지우기" + "그대로 두기".
  실패하면 시트에 머물고 버튼 위에 한 문장(오류색 없음). 보내는 중에는 두 번 보내지 않는다.
-->
<script lang="ts">
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';

	type Props = { line: string; busy: boolean; failure: string | null; onconfirm: () => void; onclose: () => void };
	let { line, busy, failure, onconfirm, onclose }: Props = $props();
</script>

<Sheet title={messages.deleteTitle} {onclose}>
	<div class="fit">
		<p class="lead">{line}</p>
		{#if failure}<p class="fail" role="alert">{failure}</p>{/if}
		<button type="button" class="btn danger" class:pressed={busy} aria-disabled={busy} onclick={() => !busy && onconfirm()}
			>{messages.deleteConfirm}</button
		>
		<button type="button" class="btn line" onclick={onclose}>{messages.deleteKeep}</button>
	</div>
</Sheet>

<style>
	.fit {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-bottom: 24px;
	}
	.lead {
		margin-bottom: 8px;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.fail {
		font: var(--t-body-strong);
		color: var(--ink);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.danger {
		background: var(--err);
		border-color: var(--err);
		color: #fff;
	}
	.btn.danger.pressed {
		opacity: 0.8;
	}
</style>
