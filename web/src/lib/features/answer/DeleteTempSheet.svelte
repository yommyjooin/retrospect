<!--
  임시 저장된 글 지우기 확인 시트(#458 Q3-458b, flows 3절 "임시 저장된 글" [지우기], 문구 13, design/current/my-answer-479.md 7절).
  - 제목 "임시 저장된 글을 지울까요?", 보조 줄 "지운 글은 다시 볼 수 없어요. 전에 남긴 답은 바뀌지 않아요.", 주 "그대로 두기"(처음 포커스), 보조 "지우기"(글자만 --err).
  - 닫기 ×·가림막·Esc·뒤로는 "그대로 두기"와 같다(onkeep). 서버에 아무것도 보내지 않는다(기기 안의 일).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';

	type Props = {
		/** "지우기" */
		ondelete: () => void;
		/** "그대로 두기"·닫기 ×·가림막·Esc·뒤로 */
		onkeep: () => void;
	};

	let { ondelete, onkeep }: Props = $props();

	let keepBtn = $state<HTMLButtonElement>();
	$effect(() => {
		const el = keepBtn;
		if (!el) return;
		void tick().then(() => el.focus());
	});
</script>

<Sheet title={messages.deleteTitle} size="fit" onclose={onkeep}>
	<div class="fit">
		<p class="lead">{messages.deleteSub}</p>
		<button type="button" class="btn primary" bind:this={keepBtn} onclick={onkeep}>{messages.deleteKeep}</button>
		<button type="button" class="btn line warn" onclick={ondelete}>{messages.deleteConfirm}</button>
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
		font: var(--t-body);
		color: var(--tx-sub);
		margin-bottom: 8px;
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
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
	/* 되돌릴 수 없는 일: 보조 버튼 글자만 위험 색(시안 7절 5-3). 꽉 찬 빨강은 쓰지 않는다 */
	.btn.warn {
		color: var(--err);
	}
</style>
