<!--
  토스트(system.md 10절, proto-yard.md "토스트는 2초 뒤 저절로 닫힌다"). role="status"라 한 번 읽힌다.
  알림 자리는 늘 있고, 글이 있을 때만 보인다. 기능을 모른다: 글과 닫힘 알림만 다룬다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { markShown } from './toast-shown.svelte';
	type Props = {
		/** 보일 글. null이면 비어 있다. 같은 글을 다시 띄우려면 key를 바꾼다 */
		text: string | null;
		key?: number;
		onhide: () => void;
		/** 보이는 시간(ms) */
		duration?: number;
		/** 보이는 토스트로 세지 않는다(`NoticeToast`가 쓴다: 다른 토스트가 끝나길 기다리는 쪽이라 제가 센 값에 막히지 않게) */
		quiet?: boolean;
	};

	let { text, key = 0, onhide, duration = 2000, quiet = false }: Props = $props();

	$effect(() => {
		if (quiet || text === null) return;
		return untrack(markShown);
	});

	$effect(() => {
		void key;
		if (text === null) return;
		const timer = setTimeout(onhide, duration);
		return () => clearTimeout(timer);
	});
</script>

<div class="toast-zone" role="status" data-live-zone>
	{#if text !== null}<p class="toast">{text}</p>{/if}
</div>

<style>
	.toast-zone {
		position: fixed;
		left: calc(var(--col-x) + var(--pad));
		width: calc(var(--col-w) - 2 * var(--pad));
		bottom: calc(max(var(--kb, 0px), env(safe-area-inset-bottom, 0px)) + 96px);
		display: flex;
		justify-content: center;
		pointer-events: none;
		z-index: 40;
	}
	.toast {
		padding: 10px 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-body-strong);
		box-shadow: var(--shadow);
	}
</style>
