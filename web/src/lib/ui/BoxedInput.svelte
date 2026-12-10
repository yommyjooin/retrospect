<!--
  칸 묶음 입력(system.md 8-1 "초대 코드", flows 1-B "코드 칸 규칙" 12-06 12차, 시안 flow-01-entry.html `.codew`).
  화면은 칸 여러 개와 묶음 사이 고정 "-"이고, 실제 입력은 칸 위에 겹친 투명한 <input> 하나다.
  기능을 모른다: format(raw) → 값, pastePiece(붙여넣은 글) → 값에 넣을 조각을 속성으로 받는다.
  - 칸과 "-"는 aria-hidden이다. 스크린리더는 라벨과 실제 입력 값만 읽는다.
  - 커서는 늘 값 끝이다(가운데 칸을 눌러도 끝, flows 1-B 추천). 그래서 지우기는 끝 글자부터다.
  - maxlength를 두지 않는다. 붙여넣기는 format이 자른다.
  - 칸 아래 자리 하나: error(role="alert") 또는 wait(role="status", 기다림 꼬리표). 있는 쪽이 aria-describedby다.
  placeholder는 받지 않는다.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	type Props = Omit<
		HTMLInputAttributes,
		| 'placeholder'
		| 'value'
		| 'id'
		| 'maxlength'
		| 'oninput'
		| 'onpaste'
		| 'onfocus'
		| 'onclick'
		| 'onkeydown'
		| 'oncompositionstart'
		| 'oncompositionend'
	> & {
		label: string;
		/** 칸 묶음 크기. [4, 4]면 4칸 + "-" + 4칸 */
		groups: readonly number[];
		format: (raw: string) => string;
		/** 붙여넣은 글에서 값으로 읽을 조각. 없으면 글 전체 */
		pastePiece?: (text: string) => string;
		value?: string;
		error?: string;
		wait?: string;
	};

	let {
		label,
		groups,
		format,
		pastePiece = (t: string) => t,
		value = $bindable(''),
		error = '',
		wait = '',
		...rest
	}: Props = $props();

	const uid = $props.id();
	const inputId = `${uid}-input`;
	const errorId = `${uid}-error`;
	const waitId = `${uid}-wait`;

	const attrs = $derived(
		Object.fromEntries(Object.entries(rest).filter(([k]) => k !== 'placeholder' && k !== 'maxlength')) as typeof rest
	);
	const total = $derived(groups.reduce((a, b) => a + b, 0));
	/** 묶음별 칸 번호 */
	const boxes = $derived(
		groups.map((n, g) => {
			const start = groups.slice(0, g).reduce((a, b) => a + b, 0);
			return Array.from({ length: n }, (_, i) => start + i);
		})
	);
	const describedby = $derived(error ? errorId : wait ? waitId : undefined);

	let composing = false;
	let focused = $state(false);

	function toEnd(el: HTMLInputElement) {
		if (document.activeElement !== el) return;
		const end = el.value.length;
		if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
	}

	function apply(el: HTMLInputElement, raw: string) {
		const next = format(raw);
		if (el.value !== next) el.value = next;
		value = next;
		toEnd(el);
	}

	function oninput(e: Event & { currentTarget: HTMLInputElement }) {
		if (composing || (e instanceof InputEvent && e.isComposing)) return;
		const el = e.currentTarget;
		// 붙여넣기 이벤트 없이 링크 글이 들어온 경우(일부 기기의 붙여넣기 메뉴)도 같은 조각 규칙
		apply(el, pastePiece(el.value));
	}

	function onpaste(e: ClipboardEvent & { currentTarget: HTMLInputElement }) {
		const text = e.clipboardData?.getData('text/plain');
		if (text === undefined) return;
		e.preventDefault();
		const el = e.currentTarget;
		apply(el, el.value + pastePiece(text));
	}

	function oncompositionstart() {
		composing = true;
	}

	function oncompositionend(e: CompositionEvent & { currentTarget: HTMLInputElement }) {
		composing = false;
		apply(e.currentTarget, e.currentTarget.value);
	}

	function onfocus(e: FocusEvent & { currentTarget: HTMLInputElement }) {
		focused = true;
		const el = e.currentTarget;
		toEnd(el);
		// 누른 포커스는 브라우저가 누른 자리에 커서를 다시 둔다. 그 뒤에도 끝으로 옮긴다
		requestAnimationFrame(() => toEnd(el));
	}

	// 키가 글을 바꾸기 전에 커서를 끝에 둔다(지우기는 끝 글자, 치기는 끝에 붙음)
	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
		toEnd(e.currentTarget);
	}

	function onclick(e: MouseEvent & { currentTarget: HTMLInputElement }) {
		toEnd(e.currentTarget);
	}

</script>

<div class="field">
	<label for={inputId}>{label}</label>
	<div class="wrap" class:focused>
		<input
			{...attrs}
			id={inputId}
			class="real"
			{value}
			aria-invalid={error ? 'true' : undefined}
			aria-describedby={describedby}
			{oninput}
			{onpaste}
			{oncompositionstart}
			{oncompositionend}
			{onfocus}
			onblur={() => (focused = false)}
			{onclick}
			{onkeydown}
		/>
		<div class="boxes" class:invalid={!!error} aria-hidden="true">
			{#each boxes as group, g (g)}
				{#if g > 0}<i class="dash">-</i>{/if}
				{#each group as i (i)}
					<span class="box" class:cur={i === Math.min(value.length, total - 1)}>{value.charAt(i)}</span>
				{/each}
			{/each}
		</div>
	</div>
	<p id={errorId} class="error" role="alert">{error}</p>
	{#if wait && !error}<p id={waitId} class="wait" role="status">{wait}</p>{/if}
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
		width: 100%;
	}
	/* 시안 .codein: 칸 위에 겹친 투명한 입력. 16px 이상이라 iOS가 확대하지 않는다 */
	.real {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		opacity: 0;
		border: 0;
		background: transparent;
		color: transparent;
		caret-color: transparent;
		font-size: var(--fs-3);
		cursor: text;
		z-index: 1;
	}
	.boxes {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.box {
		flex: 1;
		min-width: 0;
		height: var(--btn-h);
		display: grid;
		place-items: center;
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--line);
		border-radius: 10px;
		font: 700 var(--fs-5) / var(--lh-one) var(--f-body);
		font-variant-numeric: tabular-nums;
		box-shadow: 0 3px 0 var(--ink);
	}
	.focused .box.cur {
		border-width: 3px;
		box-shadow: 0 0 0 3px var(--cta);
	}
	.invalid .box {
		background: #ffe8e6;
	}
	.dash {
		flex: none;
		width: 18px;
		text-align: center;
		font: 700 var(--fs-5) / var(--lh-one) var(--f-body);
		font-style: normal;
		color: var(--tx);
	}
	.error {
		min-height: 1lh;
		font: var(--t-error);
		color: var(--err);
	}
	.error:empty + .wait {
		margin-top: calc(-1lh - 8px);
	}
	.wait {
		font: var(--t-error);
		font-weight: 400;
		color: var(--tx);
	}
</style>
