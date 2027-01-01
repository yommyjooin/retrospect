<!--
  나만 보기 확인 창(flows 3절 "나만 보기와 다시 남기기", #483): 지우기 확인과 같은 가운데 작은 창.
  제목 "이 답을 나만 볼까요?", 설명 한 문장(공개 전 / 공개 후 문장), 왼쪽 "그대로 두기", 오른쪽 "나만 보기". 마당의 아래 시트(answer `PrivateSheet`)와 문구가 같다.
-->
<script lang="ts">
	import { answerMessages } from '#lib/features/answer/index.js';
	import ConfirmWindow from '#lib/ui/ConfirmWindow.svelte';

	type Props = {
		revealed: boolean;
		/** 기념품이 빠지는 지우기의 덧붙임 줄(#513). 없으면 그리지 않는다 */
		extra?: string | null;
		busy: boolean;
		/** 답 요청이 나가 응답을 기다리는 중(#454): 닫는 길이 모두 막힌다 */
		sending?: boolean;
		failure: string | null;
		onconfirm: () => void;
		onclose: () => void;
		opener?: () => HTMLElement | null;
	};
	let { revealed, extra = null, busy, sending = false, failure, onconfirm, onclose, opener }: Props = $props();
</script>

<ConfirmWindow
	title={answerMessages.privateTitle}
	line={revealed ? answerMessages.privateDescAfter : answerMessages.privateDesc}
	confirm={answerMessages.privateConfirm}
	keep={answerMessages.privateKeep}
	tone="primary"
	{extra}
	{busy}
	{sending}
	busyLabel={answerMessages.makingPrivate}
	{failure}
	{onconfirm}
	{onclose}
	{opener}
/>
