<!--
  입력 마스크 칸(web-client-parts.md 3-1·3-2). 기능을 모른다: format(raw) → 화면 값을 속성으로 받는다.
  - 칠 때·붙여넣을 때: 같은 format을 거친다. 커서는 고치기 전 커서 앞 "세는 글자" 수를 지킨다(caretAfter).
  - 지우기: 저절로 넣은 글자(세지 않는 글자) 바로 뒤에서 지우면 그 앞의 세는 글자를 지운다(beforeinput).
  - 한글 IME: compositionstart부터 compositionend까지는 고치지 않고, 끝나면 한 번 format한다.
  placeholder는 받지 않는다. maxlength 등 나머지 속성은 <input>으로 넘긴다.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { caretAfter, countBefore } from './caret';

	type Props = Omit<
		HTMLInputAttributes,
		'placeholder' | 'value' | 'oninput' | 'onbeforeinput' | 'oncompositionstart' | 'oncompositionend'
	> & {
		format: (raw: string) => string;
		isCounted: (ch: string) => boolean;
		value?: string;
	};

	let { format, isCounted, value = $bindable(''), ...rest }: Props = $props();

	const attrs = $derived(
		Object.fromEntries(Object.entries(rest).filter(([k]) => k !== 'placeholder')) as typeof rest
	);

	let composing = false;

	function apply(el: HTMLInputElement, counted: number) {
		const next = format(el.value);
		if (el.value !== next) el.value = next;
		value = next;
		if (document.activeElement === el) {
			const at = caretAfter(next, counted, isCounted);
			el.setSelectionRange(at, at);
		}
	}

	function oninput(e: Event & { currentTarget: HTMLInputElement }) {
		if (composing || (e instanceof InputEvent && e.isComposing)) return;
		const el = e.currentTarget;
		apply(el, countBefore(el.value, el.selectionStart ?? el.value.length, isCounted));
	}

	function onbeforeinput(e: InputEvent & { currentTarget: HTMLInputElement }) {
		if (composing || e.inputType !== 'deleteContentBackward') return;
		const el = e.currentTarget;
		const at = el.selectionStart;
		if (at === null || at !== el.selectionEnd || at === 0) return;
		if (isCounted(el.value.charAt(at - 1))) return;
		// 커서 바로 앞이 저절로 넣은 글자다. 그 앞의 세는 글자를 지운다.
		let i = at - 1;
		while (i >= 0 && !isCounted(el.value.charAt(i))) i -= 1;
		e.preventDefault();
		if (i < 0) return;
		const counted = countBefore(el.value, at, isCounted) - 1;
		el.value = el.value.slice(0, i) + el.value.slice(i + 1);
		apply(el, counted);
	}

	function oncompositionstart() {
		composing = true;
	}

	function oncompositionend(e: CompositionEvent & { currentTarget: HTMLInputElement }) {
		composing = false;
		const el = e.currentTarget;
		apply(el, countBefore(el.value, el.selectionStart ?? el.value.length, isCounted));
	}
</script>

<input
	{...attrs}
	class="input"
	{value}
	{oninput}
	{onbeforeinput}
	{oncompositionstart}
	{oncompositionend}
/>

<style>
	.input {
		width: 100%;
		min-height: var(--input-h);
		padding: 0 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-input);
	}
</style>
