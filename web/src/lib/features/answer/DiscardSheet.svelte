<!--
  고치기에서 나갈 때 확인 시트(#479, flows 3절 "고치기에서 나가기", design/current/my-answer-479.md 2절, 문구 1·2·PM 판단).
  - 제목 "고친 글을 저장하지 않고 나갈까요?"(12-22 #691), 보조 한 줄 "지금 고친 내용은 사라져요. 전에 남긴 답은 바뀌지 않아요."(12-17 대표), 주 "이어서 하기", 보조 "나가기"(12-24 #737 F5). 위험 색 없음.
  - 머리 닫기 ×는 없다(같은 일을 하는 단추 둘을 두지 않는다). 열리면 "이어서 하기"에 포커스. 가림막·Esc·끌어내림·뒤로는 모두 "이어서 하기"와 같다(onkeep). 틀은 나만 보기 확인 시트와 같다. 높이는 내용 맞춤(`size="fit"`).
  - "나가기"는 서버에 아무것도 보내지 않는다(여는 쪽이 기기 저장분을 지우고 내 답 읽기로 돌린다).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { messages } from './messages';

	type Props = {
		/** "나가기" */
		onstop: () => void;
		/** "이어서 하기"·가림막·Esc·뒤로 */
		onkeep: () => void;
	};

	let { onstop, onkeep }: Props = $props();

	let keepBtn = $state<HTMLButtonElement>();
	// Sheet는 열면 닫기 ×에 포커스를 둔다. 주 버튼이 그 뒤에 받는다(시안 2절)
	$effect(() => {
		const el = keepBtn;
		if (!el) return;
		void tick().then(() => el.focus());
	});
</script>

<Sheet title={messages.discardTitle} size="fit" hideClose onclose={onkeep}>
	<div class="fit">
		<p class="lead">{messages.discardSub}</p>
		<button type="button" class="btn primary" bind:this={keepBtn} onclick={onkeep}>{messages.discardKeep}</button>
		<button type="button" class="btn line" onclick={onstop}>{messages.discardConfirm}</button>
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
</style>
