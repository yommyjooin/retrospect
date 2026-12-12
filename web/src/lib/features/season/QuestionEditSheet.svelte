<!--
  질문 더하기·고치기 시트(flow-04-season.md 2-4·2-5·3-4·C-9·C-12·C-13, flows 5).
  구역 고르기(있으면) + 질문 칸(textarea, 200자, 자리표시자 없음, Enter는 키보드 닫기) + 주 버튼 + 아래 동작(빼기·보관·지우기).
  글을 고칠 수 없으면 칸 대신 한 줄 까닭 + 질문 상자(C-13). 빈 칸으로 누르면 칸 아래 "질문을 적어 주세요."
  시트가 아래에서 올라오는 동안(220ms) 구역 고르기는 자리만 두고 멈춘 뒤에 놓는다. 움직이는 고르기를 누르지 않게
  (질문 시트 #89 결정과 같은 방식, web-client-parts.md 1절 "결정").
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { clampText, QUESTION_TEXT_MAX } from './create';
	import type { ZoneWire } from './manage-wire';
	import { createMessages as m } from './owner-messages';
	import ZonePicker from './ZonePicker.svelte';

	type Props = {
		title: string;
		/** 제목 아래 한 줄 */
		line?: string;
		text: string;
		/** null이면 구역을 고르지 않는다(공개일 질문, 고칠 수 없는 질문) */
		zone: ZoneWire | null;
		zoneLabel?: string;
		/** false면 글 칸 대신 질문 상자(lockedLine 한 줄과 함께) */
		editable?: boolean;
		lockedLine?: string;
		/** 주 버튼 이름. 없으면 주 버튼이 없다 */
		submit?: string;
		busy?: boolean;
		/** 서버 거절 한 문장(칸 아래) */
		error?: string;
		onsubmit?: (text: string, zone: ZoneWire | null) => void;
		onclose: () => void;
		actions?: Snippet;
	};

	let {
		title,
		line,
		text,
		zone,
		zoneLabel = m.zoneLabel,
		editable = true,
		lockedLine,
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
	let picked = $state<ZoneWire>((() => zone ?? 'present')());
	let empty = $state(false);

	let root = $state<HTMLElement>();
	let settled = $state(false);
	$effect(() => {
		const sheet = root?.closest<HTMLElement>('[role="dialog"]');
		if (!sheet) return;
		let live = true;
		void Promise.all(sheet.getAnimations().map((a) => a.finished))
			.catch(() => undefined)
			.then(() => {
				if (live) settled = true;
			});
		return () => {
			live = false;
		};
	});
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
		if (editable && value.trim() === '') {
			empty = true;
			return;
		}
		onsubmit(editable ? value.trim() : text, zone === null ? null : picked);
	}
</script>

<Sheet {title} {onclose}>
	<div class="qsheet surface-paper" bind:this={root}>
		{#if line}<p class="lead">{line}</p>{/if}
		{#if zone !== null}
			{#if settled}
				<ZonePicker bind:value={picked} label={zoneLabel} />
			{:else}
				<div class="zone-space" aria-hidden="true"></div>
			{/if}
		{/if}
		{#if editable}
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
		{:else}
			{#if lockedLine}<p class="lead">{lockedLine}</p>{/if}
			<p class="qbox">{text}</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		{/if}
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
	/* 구역 고르기 자리(라벨 + 48px 줄) */
	.zone-space {
		height: calc(var(--fs-2) * var(--lh-ui) + 8px + 48px);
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
	.qbox {
		overflow-wrap: anywhere;
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		font: var(--t-body);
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
