<!--
  나만 보기 확인 시트(flow-02-before.md 4-3, flows 3절 "나만 보기와 다시 남기기"). 모양은 흐름 01 로그인 시트(한 높이 시트).
  - 제목 "이 답을 나만 볼까요?", 설명 한 문장(공개 전 문장, 공개 후는 revealed로 12-06 9차 40 문장, #201), 주 "나만 보기", 보조 "그대로 두기", 닫기.
  - "그대로 두기"·닫기는 아무것도 바꾸지 않고 글쓰기로 돌아간다(onclose).
  - 보내는 중에는 "나만 보기"가 눌린 모양으로 남고 두 번 보내지 않는다(busy). 실패는 여는 쪽이 글쓰기 띠로 알린다(#168 PM 판단).
  - "내리기"·"보관"은 쓰지 않는다(12-04).
-->
<script lang="ts">
	import PixelDots from '#lib/ui/PixelDots.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';

	type Props = {
		busy: boolean;
		/** 답 요청이 나가 응답을 기다리는 중(#454): 닫기 ×·"그대로 두기"·가림막·Esc가 아무 일도 하지 않는다 */
		sending?: boolean;
		onconfirm: () => void;
		onclose: () => void;
		/** 공개 후(#201 6-4): 공개 후 설명 문장 */
		revealed?: boolean;
		/** 보낸 일이 실패했을 때 버튼 위 한 문장(다이어리 5-10 모양, #281). 글쓰기 띠로 알리는 마당은 넘기지 않는다 */
		failure?: string | null;
	};

	let { busy, sending = false, onconfirm, onclose: close, revealed = false, failure = null }: Props = $props();

	/** 닫는 길(×·그대로 두기·가림막·Esc)은 이 하나다. 보내는 중에는 아무 일도 없다 */
	function onclose() {
		if (sending) return;
		close();
	}

	function confirm() {
		if (busy) return;
		onconfirm();
	}
</script>

<Sheet title={messages.privateTitle} size="fit" {onclose} closeDisabled={sending}>
	<div class="fit">
		<p class="lead">{revealed ? messages.privateDescAfter : messages.privateDesc}</p>
		{#if failure}<p class="fail" role="alert">{failure}</p>{/if}
		<button type="button" class="btn primary" class:pressed={busy} aria-busy={busy || undefined} aria-disabled={busy} onclick={confirm}
			>{#if busy}{messages.makingPrivate}<PixelDots small />{:else}{messages.privateConfirm}{/if}</button
		>
		<button type="button" class="btn line" aria-disabled={sending || undefined} onclick={onclose}>{messages.privateKeep}</button>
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
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
</style>
