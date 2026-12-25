<!--
  공개일 질문 추가하기·고치기 시트(flow-04-season.md 3-4, flows 10 3단계). 질문 칸(textarea, 200자, 자리표시자 없음, Enter는 키보드 닫기) + 주 버튼 + 아래 동작(빼기).
  빈 칸으로 누르면 칸 아래 "질문을 적어 주세요."
  공개 전 질문(구역이 있는 질문)은 이 시트를 쓰지 않는다: 질문 목록(`QuestionRows`)에서 그 자리에서 고친다(12-24 #737 안 A).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { clampText, QUESTION_TEXT_MAX } from './create';
	import { createMessages as m } from './owner-messages';

	type Props = {
		title: string;
		/** 제목 아래 한 줄 */
		line?: string;
		text: string;
		/** 주 버튼 이름. 없으면 주 버튼이 없다 */
		submit?: string;
		busy?: boolean;
		/** 서버 거절 한 문장(칸 아래) */
		error?: string;
		onsubmit?: (text: string) => void;
		onclose: () => void;
		actions?: Snippet;
	};

	let {
		title,
		line,
		text,
		submit,
		busy = false,
		error = '',
		onsubmit,
		onclose,
		actions
	}: Props = $props();

	const uid = $props.id();
	// 처음 값만 props에서 받는다
	let value = $state((() => text)());
	let empty = $state(false);

	const shownError = $derived(empty ? m.emptyQuestion : error);

	function updateText(input: HTMLTextAreaElement) {
		const draft = input.value;
		const text = draft.trim();
		const limited = clampText(text, QUESTION_TEXT_MAX);
		if (text !== limited) {
			const leadingWhitespace = draft.slice(0, draft.length - draft.trimStart().length);
			input.value = leadingWhitespace + limited;
		}
		value = input.value;
		if (value.trim() !== '') empty = false;
	}

	function oninput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (!(e instanceof InputEvent && e.isComposing)) updateText(e.currentTarget);
	}

	function onkeydown(e: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
		// 질문은 한 문장이라 Enter는 줄바꿈 대신 키보드를 닫는다(시안 2-4)
		if (e.key === 'Enter' && !e.isComposing) {
			e.preventDefault();
			e.currentTarget.blur();
		}
	}

	function go() {
		if (busy || !onsubmit) return;
		if (value.trim() === '') {
			empty = true;
			return;
		}
		onsubmit(value.trim());
	}
</script>

<Sheet {title} {onclose}>
	<div class="qsheet surface-paper">
		{#if line}<p class="lead">{line}</p>{/if}
		<div class="field">
			<label for="{uid}-q">{m.questionLabel}</label>
			<textarea
				id="{uid}-q"
				rows="3"
				{value}
				{oninput}
				oncompositionend={(e) => updateText(e.currentTarget)}
				{onkeydown}
				aria-invalid={shownError ? 'true' : undefined}
				aria-describedby={shownError ? `${uid}-err` : undefined}
			></textarea>
			<p id="{uid}-err" class="error" role="alert">{shownError}</p>
		</div>
		{#if submit}
			<button type="button" class="btn primary" disabled={busy} onclick={go}>{submit}</button>
		{/if}
		{#if actions}{@render actions()}{/if}
	</div>
</Sheet>

<style>
	.qsheet {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	label {
		font: var(--t-label);
		color: var(--tx);
	}
	textarea {
		width: 100%;
		min-height: 96px;
		overflow-wrap: anywhere;
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-input);
		resize: none;
	}
	textarea[aria-invalid='true'] {
		border-color: var(--err);
	}
	.error {
		min-height: 1lh;
		font: var(--t-error);
		color: var(--err);
	}
	.qsheet :global(.btn) {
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
	.qsheet :global(.btn.primary) {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.qsheet :global(.btn.line) {
		min-height: 48px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
	}
	.qsheet :global(.btn.dl) {
		min-height: 48px;
		border: 0;
		background: none;
		color: var(--err);
		font: var(--t-button-s);
		text-decoration: underline;
	}
	.btn:disabled {
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
</style>
