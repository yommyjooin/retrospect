<!--
  한마디 지우기 확인 시트(#481, #511). 넘겨보기(AnswerFlip)와 남의 아지트 시즌 안 화면(SeasonView)이 같이 쓴다.
  `c.deleting`이 있을 때만 그린다. 지우기가 실패하면 시트 안에 한 문장(role=alert), 서버 404(이미 지움)는 목록에서 빼고 닫는다(CardComments).
  Esc 처리는 쓰는 화면이 한다(넘겨보기는 아래 시트의 Esc 닫기와 겹치지 않게 막는다). 시트 자체의 닫기는 Sheet가 한다.
-->
<script lang="ts">
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import type { CardComments } from './comments.svelte';
	import { messages } from './messages';

	let { c }: { c: CardComments } = $props();
</script>

{#if c.deleting}
	<Sheet size="fit" title={messages.deleteCommentTitle} onclose={() => c.cancelDelete()} closeDisabled={c.deleteBusy}>
		<div class="dsheet">
			<p class="dlead">{messages.deleteCommentDesc}</p>
			{#if c.deleteError}<p class="dfail" role="alert">{c.deleteError}</p>{/if}
			<button
				type="button"
				class="btn primary"
				class:pressed={c.deleteBusy}
				aria-disabled={c.deleteBusy}
				onclick={() => c.confirmDelete()}>{messages.commentDelete}</button
			>
			<button type="button" class="btn line" onclick={() => c.cancelDelete()}>{messages.privateKeep}</button>
		</div>
	</Sheet>
{/if}

<style>
	.dsheet {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-bottom: 24px;
	}
	.dlead {
		font: var(--t-body);
		color: var(--tx-sub);
		margin-bottom: 8px;
	}
	.dfail {
		font: var(--t-body-strong);
		color: var(--ink);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		margin-top: 4px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
</style>
