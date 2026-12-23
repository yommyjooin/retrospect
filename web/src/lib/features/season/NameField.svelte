<!--
  시즌 이름 칸(#675 4절, flows 10 "시즌 이름 칸"). 입력 + 칸 안 오른쪽 지우기 ×(값이 있을 때만) + 칸 아래 한 줄(오류는 왼쪽, "n/40"은 오른쪽).
  - 글자 수는 코드 포인트로 센다(서버 title 1–40자와 같다). `maxlength`는 UTF-16이라 쓰지 않고, 입력·붙여넣기를 앞 40 코드 포인트에서 자른다.
  - 31–40자에서만 "n/40"을 보인다. 읽기 프로그램이 글자마다 읽지 않게 aria-live 없이 칸의 설명(aria-describedby)에 든다.
  - 칸에 포커스가 들어오면 커서는 글 끝(글을 고르지 않는다). × 는 값을 비우고 포커스를 칸에 둔다. 확인은 없다.
  - 자리표시자·안내 문구는 없다(system.md 9-3). 시즌 이름이 손댄 이름인지는 부르는 쪽이 `ontouch`로 안다.
-->
<script lang="ts">
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { charCount, clampText } from './create';
	import { createMessages as m } from './owner-messages';

	type Props = {
		label: string;
		value: string;
		error?: string;
		max: number;
		/** 사람이 칸에 입력(글자·지우기·붙여넣기·×)을 했다 */
		ontouch?: () => void;
		/** 값이 바뀌었다(오류를 걷는 쪽이 쓴다). 바뀐 값을 준다 */
		onedit?: (value: string) => void;
		enterkeyhint?: 'done';
	};

	let { label, value = $bindable(), error = '', max, ontouch, onedit, enterkeyhint }: Props = $props();

	const uid = $props.id();
	const inputId = `${uid}-input`;
	const errorId = `${uid}-error`;
	const countId = `${uid}-count`;
	let input = $state<HTMLInputElement>();

	const count = $derived(charCount(value));
	/** 31자부터 보인다. 칸이 40자보다 짧게 잘리기 전부터 알리려는 수(대표 12-22) */
	const showCount = $derived(count > max - 10);
	const describedby = $derived([error ? errorId : '', showCount ? countId : ''].filter(Boolean).join(' ') || undefined);

	let composing = false;

	function settle(el: HTMLInputElement) {
		const clamped = clampText(el.value, max);
		if (clamped !== el.value) {
			const caret = Math.min(el.selectionStart ?? clamped.length, clamped.length);
			el.value = clamped;
			el.setSelectionRange(caret, caret);
		}
		value = el.value;
	}

	function oninput(e: Event & { currentTarget: HTMLInputElement }) {
		ontouch?.();
		if (composing) value = e.currentTarget.value;
		else settle(e.currentTarget);
		onedit?.(value);
	}

	/** 글자를 넣기 전에 막는다: 남은 자리(코드 포인트)보다 길게 넣으면 들어갈 만큼만 넣는다. 꽉 찼으면 아무것도 들어가지 않는다(커서가 어디에 있어도) */
	function onbeforeinput(e: InputEvent & { currentTarget: HTMLInputElement }) {
		if (e.isComposing || !['insertText', 'insertFromPaste', 'insertFromDrop'].includes(e.inputType)) return;
		const data = e.data ?? '';
		const el = e.currentTarget;
		const start = el.selectionStart ?? el.value.length;
		const end = el.selectionEnd ?? start;
		const room = Math.max(0, max - charCount(el.value.slice(0, start)) - charCount(el.value.slice(end)));
		if (charCount(data) <= room) return;
		e.preventDefault();
		const part = [...data].slice(0, room).join('');
		if (part === '') return;
		el.setRangeText(part, start, end, 'end');
		value = el.value;
		ontouch?.();
		onedit?.(value);
	}

	function clear() {
		value = '';
		if (input) input.value = '';
		ontouch?.();
		onedit?.('');
		input?.focus();
	}

	// 칸을 눌러 포커스가 들어오면 커서를 글 끝에 둔다. 누른 자리로 커서를 옮기는 브라우저 동작이 뒤에 오므로 누름이 끝난 click에서 둔다.
	// 코드로 준 포커스(`focus()`·글 채우기)는 건드리지 않는다: 그때 글이 골라져 있으면 그대로 둔다
	let fresh = false;
	/** Tab 키로 들어오는 포커스인가: Tab 누름이 처리되는 동안만 켠다(코드로 준 포커스와 가른다) */
	let viaTab = false;
	function onWindowKeydown(e: KeyboardEvent) {
		if (e.key !== 'Tab') return;
		viaTab = true;
		setTimeout(() => (viaTab = false), 0);
	}
	function toEnd(el: HTMLInputElement) {
		const n = el.value.length;
		el.setSelectionRange(n, n);
	}
</script>

<svelte:window onkeydowncapture={onWindowKeydown} />

<div class="field">
	<label for={inputId}>{label}</label>
	<div class="wrap">
		<input
			bind:this={input}
			id={inputId}
			class="input"
			type="text"
			autocomplete="off"
			{enterkeyhint}
			{value}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedby}
			{onbeforeinput}
			{oninput}
			oncompositionstart={() => (composing = true)}
			oncompositionend={(e) => {
				composing = false;
				settle(e.currentTarget);
			}}
			onfocus={(e) => {
				if (!viaTab) return;
				const el = e.currentTarget;
				toEnd(el);
				// 브라우저가 Tab 포커스에 글을 고르는 동작이 이 이벤트 뒤에 올 수 있다
				setTimeout(() => document.activeElement === el && toEnd(el), 0);
			}}
			onpointerdown={(e) => (fresh = document.activeElement !== e.currentTarget)}
			onclick={(e) => {
				if (fresh) toEnd(e.currentTarget);
				fresh = false;
			}}
			onblur={() => (fresh = false)}
		/>
		{#if value !== ''}
			<button
				type="button"
				class="clear"
				aria-label={m.clearTitle}
				onmousedown={(e) => e.preventDefault()}
				onclick={clear}
			>
				<PixelIcon glyph="close" />
			</button>
		{/if}
	</div>
	<div class="under">
		<InlineNote id={errorId} text={error} />
		{#if showCount}<span class="count" id={countId}>{count}/{max}</span>{/if}
	</div>
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	label {
		font: var(--t-label);
		color: var(--tx);
	}
	.wrap {
		position: relative;
	}
	.input {
		width: 100%;
		min-height: var(--input-h);
		padding: 0 56px 0 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-input);
	}
	.input[aria-invalid='true'] {
		border-color: var(--err);
	}
	.clear {
		position: absolute;
		top: 50%;
		right: 4px;
		width: 48px;
		height: 48px;
		margin-top: -24px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--sub);
		cursor: pointer;
	}
	.under {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.count {
		flex: none;
		margin-left: auto;
		font: var(--t-meta);
		color: var(--meta);
	}
</style>
