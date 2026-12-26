<!--
  확인 창(design/current/action-menu-1216.md "지우기 확인", #483): 화면 가운데 작은 창. 제목 + 한 줄 + 버튼 둘이 가로로.
  왼쪽 "그대로 두기"(보조), 오른쪽 동작(주 또는 위험). 폭 = 칸 − 40, 아래에 붙지 않는다. role="alertdialog", 열린 동안 뒤 화면 inert.
  - Esc·가림막·"그대로 두기"는 onclose로 알리기만 한다. 보내는 중(busy)에는 동작 버튼이 눌린 모양으로 남고 두 번 보내지 않는다.
  - 실패는 버튼 위 굵은 한 문장(role="alert"). 창에 머문다.
  - `extra`가 있으면 기존 줄 아래에 한 줄을 더한다(#513). 버튼은 그대로다.
  - 열면 "그대로 두기"에 포커스(안전한 쪽), 닫히면 opener()가 돌려주는 요소로 돌려준다. 기능을 모른다.
-->
<script lang="ts">
	import PixelDots from './PixelDots.svelte';
	type Props = {
		title: string;
		line: string;
		/** 기존 줄 아래에 덧붙이는 한 줄(기념품이 빠지는 지우기, #513). 없으면 그리지 않는다 */
		extra?: string | null;
		/** 오른쪽 동작 버튼 글 */
		confirm: string;
		/** 왼쪽 "그대로 두기" 글 */
		keep: string;
		/** 동작 버튼 모양: 주 버튼(나만 보기) 또는 위험(지우기, system.md 5-1) */
		tone: 'primary' | 'danger';
		busy?: boolean;
		/** 답 요청이 나가 응답을 기다리는 중: "그대로 두기"·가림막·Esc가 아무 일도 하지 않는다(#454). 보내기 전 기다림은 아니다 */
		sending?: boolean;
		/** 보내는 중 동작 단추 글(예: "지우는 중…"). 뒤에 점이 붙는다 */
		busyLabel?: string;
		failure?: string | null;
		onconfirm: () => void;
		onclose: () => void;
		/** 닫힌 뒤 포커스를 돌려줄 요소(없으면 열릴 때 포커스가 있던 요소) */
		opener?: () => HTMLElement | null;
	};

	let { title, line, extra = null, confirm, keep, tone, busy = false, sending = false, busyLabel, failure = null, onconfirm, onclose: close, opener }: Props = $props();

	/** 닫는 길("그대로 두기"·가림막·Esc)은 모두 이 하나다. 보내는 중에는 아무 일도 없다 */
	function onclose() {
		if (sending) return;
		close();
	}

	const uid = $props.id();
	let root: HTMLElement;
	let keepButton: HTMLButtonElement;

	// 열기·닫기: 뒤 화면 inert, 포커스(Sheet와 같은 방식)
	$effect(() => {
		const prev = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
		const inerted: HTMLElement[] = [];
		for (let node: HTMLElement | null = root; node && node !== document.body; node = node.parentElement) {
			const parent: HTMLElement | null = node.parentElement;
			if (!parent) break;
			for (const sibling of parent.children) {
				if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
					sibling.inert = true;
					inerted.push(sibling);
				}
			}
		}
		keepButton.focus();
		return () => {
			for (const el of inerted) el.inert = false;
			const back = opener?.() ?? prev;
			if (back?.isConnected) back.focus();
		};
	});

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && !e.defaultPrevented) {
			e.preventDefault();
			onclose();
		}
	}
</script>

<svelte:window {onkeydown} />

<div class="cw-root" bind:this={root}>
	<div class="scrim" aria-hidden="true" onclick={onclose}></div>
	<div
		class="cw surface-paper"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="{uid}-t"
		aria-describedby={extra ? `${uid}-d ${uid}-x` : `${uid}-d`}
	>
		<h2 id="{uid}-t">{title}</h2>
		<p id="{uid}-d" class="line">{line}</p>
		{#if extra}<p id="{uid}-x" class="line">{extra}</p>{/if}
		{#if failure}<p class="fail" role="alert">{failure}</p>{/if}
		<div class="btns">
			<button type="button" class="btn keep" bind:this={keepButton} aria-disabled={sending || undefined} onclick={onclose}>{keep}</button>
			<button
				type="button"
				class="btn act {tone}"
				class:pressed={busy}
				aria-busy={busy || undefined}
				aria-disabled={busy}
				onclick={() => !busy && onconfirm()}>{#if busy && busyLabel}{busyLabel}<PixelDots small />{:else}{confirm}{/if}</button
			>
		</div>
	</div>
</div>

<style>
	.cw-root {
		position: fixed;
		inset: 0;
		z-index: 30;
	}
	.scrim {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.45);
		animation: fade-in 160ms ease-out;
	}
	.cw {
		position: fixed;
		top: 50%;
		left: calc(var(--col-x) + 20px);
		width: calc(var(--col-w) - 40px);
		max-width: 400px;
		/* 가운데: 칸이 400px보다 넓어도 칸의 가운데에 선다 */
		margin-left: max(0px, calc((var(--col-w) - 40px - 400px) / 2));
		transform: translateY(-50%);
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 20px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		box-shadow: var(--shadow);
		/* 창 안 단추 쌍은 48(system.md 5-1) */
		--btn-h: var(--btn-h-in);
		animation: pop-in 160ms ease-out;
	}
	h2 {
		font: var(--t-title);
		color: var(--tx);
	}
	.line {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.fail {
		font: var(--t-body-strong);
		color: var(--ink);
	}
	.btns {
		display: flex;
		gap: 10px;
		margin-top: 8px;
	}
	.btn {
		flex: 1;
		min-width: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: var(--btn-h);
		padding: 0 8px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.btn.keep {
		background: var(--paper);
		color: var(--ink);
	}
	.btn.act.primary {
		background: var(--cta);
		border-color: var(--line);
		color: var(--cta-ink);
	}
	.btn.act.danger {
		background: var(--err);
		border-color: var(--err);
		color: #fff;
	}
	.btn.act.pressed {
		opacity: 0.8;
	}
	@keyframes fade-in {
		from {
			opacity: 0;
		}
	}
	@keyframes pop-in {
		from {
			opacity: 0;
			transform: translateY(-46%);
		}
	}
</style>
