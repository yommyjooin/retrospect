<!--
  바꿔 남기기 확인 시트(#458 Q3-458b, 12-17 대표 "2로 하고", flows 3절 "바꿔 남기기 확인 시트", 문구 14·15, design/current/my-answer-479.md 7절).
  - 불러온 고치기([불러와 고치기]로 연 고치기)에서 본문을 보내기 전에 뜬다. 전에 남긴 답이 이 글로 바뀐다는 것을 묻는다.
  - 제목(12-22 #691, 머리 알약이 "저장"): 보이는 답 "전에 남긴 답이 이 글로 바뀌어요. 저장할까요?" / 나만 보는 답 "전에 저장한 나만 보는 답이 이 글로 바뀌어요. 저장할까요?" /
    나만 보는 답의 아래 줄 "다시 남기기" 길은 누른 링크와 같은 동사("…남길까요?", 버튼 "남기기"). 보조 줄 "바뀌기 전의 답은 다시 볼 수 없어요."
  - 주 버튼(강조) "이어서 하기", 보조 버튼 "저장"("다시 남기기" 길은 "남기기"). 열리면 "이어서 하기"에 포커스. 위험 색 없음(시안 7절).
  - 높이는 내용 맞춤(`size="fit"`, system.md 6절).
  - 닫기 ×·가림막·Esc·뒤로는 "이어서 하기"와 같다(onkeep): 아무것도 보내지 않는다.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import PixelDots from '#lib/ui/PixelDots.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';

	type Props = {
		/** 어느 길인가(제목·버튼 글자만 다르다): 보이는 답 고치기 / 나만 보는 답 고치기 / 나만 보는 답의 "다시 남기기" */
		variant: 'save' | 'private' | 'leave_again';
		busy: boolean;
		/** 답 요청이 나가 응답을 기다리는 중(#454): "이어서 하기"·닫기 ×·가림막·Esc가 아무 일도 하지 않는다 */
		sending?: boolean;
		/** "남기기"·"저장" */
		onconfirm: () => void;
		/** "이어서 하기"·닫기 ×·가림막·Esc·뒤로 */
		onkeep: () => void;
	};

	let { variant, busy, sending = false, onconfirm, onkeep: keepSheet }: Props = $props();

	/** 머무는 길(이어서 하기·×·가림막·Esc)은 이 하나다. 보내는 중에는 아무 일도 없다 */
	function onkeep() {
		if (sending) return;
		keepSheet();
	}

	let keepBtn = $state<HTMLButtonElement>();
	// Sheet는 열면 닫기 ×에 포커스를 둔다. 주 버튼이 그 뒤에 받는다
	$effect(() => {
		const el = keepBtn;
		if (!el) return;
		void tick().then(() => el.focus());
	});

	function confirm() {
		if (busy) return;
		onconfirm();
	}
</script>

<Sheet
	title={variant === 'private'
		? messages.replaceTitlePrivate
		: variant === 'leave_again'
			? messages.replaceTitleLeaveAgain
			: messages.replaceTitle}
	size="fit"
	onclose={onkeep}
	closeDisabled={sending}
>
	<div class="fit">
		<p class="lead">{messages.replaceSub}</p>
		<button type="button" class="btn primary" bind:this={keepBtn} aria-disabled={sending || undefined} onclick={onkeep}>{messages.discardKeep}</button>
		<button type="button" class="btn line" class:pressed={busy} aria-busy={busy || undefined} aria-disabled={busy} onclick={confirm}
			>{#if busy}{variant === 'leave_again' ? messages.leaving : messages.saving}<PixelDots small />{:else}{variant === 'leave_again' ? messages.replaceLeave : messages.replaceSave}{/if}</button
		>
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
	.btn.pressed {
		transform: translateY(2px);
	}
</style>
