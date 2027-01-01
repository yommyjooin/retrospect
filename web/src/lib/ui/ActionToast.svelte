<!--
  글자 버튼이 붙는 토스트(#283 되돌리기·다시 시도하기, system.md 10절). `Toast`와 같은 자리·모양에 버튼 하나가 더 있다. 기능을 모른다.
  - role="status"라 글이 한 번 읽힌다. 알림 자리는 늘 있고, 글이 있을 때만 보인다.
  - 보이는 시간(duration)은 버튼에 포커스가 있거나 포인터가 올라 있는 동안 멈춘다(WCAG 2.2.1, flows 12 "되돌리기 토스트" 경계). 떠나면 남은 시간만큼 이어 센다.
  - 버튼을 누르면 `action.onclick`만 부른다. 토스트를 닫는 일은 부르는 쪽이 한다(text를 null로).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { markShown } from './toast-shown.svelte';

	type Props = {
		/** 보일 글. null이면 비어 있다. 같은 글을 다시 띄우려면 key를 바꾼다 */
		text: string | null;
		key?: number;
		/** 글자 버튼. 없으면 `Toast`와 같다 */
		action?: { label: string; onclick: () => void };
		onhide: () => void;
		/** 보이는 시간(ms). 기본은 `Toast`와 같다 */
		duration?: number;
	};

	let { text, key = 0, action, onhide, duration = 2000 }: Props = $props();

	$effect(() => {
		if (text === null) return;
		return untrack(markShown);
	});

	let remaining = 0;
	let startedAt = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let hovering = false;
	let focused = false;

	function run() {
		if (timer !== undefined) return;
		startedAt = Date.now();
		timer = setTimeout(onhide, remaining);
	}

	function hold() {
		if (timer === undefined) return;
		clearTimeout(timer);
		timer = undefined;
		remaining = Math.max(0, remaining - (Date.now() - startedAt));
	}

	function sync() {
		if (hovering || focused) hold();
		else run();
	}

	$effect(() => {
		void key;
		if (text === null) return;
		hovering = false;
		focused = false;
		remaining = untrack(() => duration);
		run();
		return () => {
			clearTimeout(timer);
			timer = undefined;
		};
	});
</script>

<div class="toast-zone" role="status" data-live-zone>
	{#if text !== null}
		<!-- 멈춤 판단만 한다(포인터·포커스). 누르는 일은 안의 버튼이 한다 -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="toast"
			onpointerenter={() => {
				hovering = true;
				sync();
			}}
			onpointerleave={() => {
				hovering = false;
				sync();
			}}
			onfocusin={() => {
				focused = true;
				sync();
			}}
			onfocusout={() => {
				focused = false;
				sync();
			}}
		>
			<p>{text}</p>
			{#if action}
				<button type="button" class="act" onclick={action.onclick}>{action.label}</button>
			{/if}
		</div>
	{/if}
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
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 4px 0 16px;
		min-height: 48px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-body-strong);
		box-shadow: var(--shadow);
		pointer-events: auto;
	}
	.toast p {
		padding: 10px 0;
	}
	.act {
		flex: none;
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		border: 0;
		background: none;
		color: var(--link, var(--ink));
		font: var(--t-button-s);
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}
</style>
