<!--
  지우기 확인 창(action-menu-1216.md "지우기 확인", #483): 화면 가운데 작은 창. 제목 "이 답을 지울까요?" + 한 줄(부르는 쪽이 고른다) + 왼쪽 "그대로 두기", 오른쪽 빨강 "지우기".
  실패하면 창에 머물고 버튼 위에 한 문장. 보내는 중에는 두 번 보내지 않는다. 틀은 ui/ConfirmWindow.
-->
<script lang="ts">
	import ConfirmWindow from '#lib/ui/ConfirmWindow.svelte';
	import { messages } from './messages';

	type Props = {
		line: string;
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
	let { line, extra = null, busy, sending = false, failure, onconfirm, onclose, opener }: Props = $props();
</script>

<ConfirmWindow
	title={messages.deleteTitle}
	{line}
	confirm={messages.deleteConfirm}
	keep={messages.deleteKeep}
	tone="danger"
	{extra}
	{busy}
	{sending}
	busyLabel={messages.deleting}
	{failure}
	{onconfirm}
	{onclose}
	{opener}
/>
