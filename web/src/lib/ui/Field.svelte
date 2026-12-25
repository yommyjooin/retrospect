<!--
  입력칸(web-client-ui.md 3-1, system.md 8-1·9-3). 글 자리는 label과 error 둘뿐이다. placeholder는 받지 않는다.
  오류가 있으면 aria-invalid="true"(`soft`면 칸 틀림 표시 없이 글만, 서버 일시 실패 안내 #188), 오류 글은 칸 아래 꼬리표(InlineNote: 상자 없이 글 + 경고 아이콘, role="alert")이고 aria-describedby로 칸에 잇는다.
  format·isCounted를 주면 MaskedInput(번호·코드·인증번호 마스크, web-client-parts.md 3절)을 쓴다.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import InlineNote from './InlineNote.svelte';
	import MaskedInput from './MaskedInput.svelte';

	type Props = Omit<HTMLInputAttributes, 'placeholder' | 'value' | 'id'> & {
		label: string;
		error?: string;
		/** 오류 글을 칸 밖(꼬리표)에 그리는 화면용: 칸만 aria-invalid로 두고 이 칸 아래 오류 자리는 비운다 */
		invalid?: boolean;
		/** 칸 밖 꼬리표의 id. 오류 글이 이 칸 안에 없을 때 aria-describedby로 잇는다 */
		describedby?: string;
		value?: string;
		format?: (raw: string) => string;
		isCounted?: (ch: string) => boolean;
		/** 칸이 틀린 게 아닌 안내(칸 아래 alert만, aria-invalid·붉은 테두리 없음) */
		soft?: boolean;
		/** false면 오류가 없을 때 오류 자리를 비워 두지 않는다(칸과 아래 글이 붙는다. 오류가 생기면 아래가 밀린다). 기본 true */
		reserveError?: boolean;
	};

	let {
		label,
		error = '',
		invalid: invalidOutside = false,
		describedby: tagId,
		value = $bindable(''),
		format,
		isCounted,
		soft = false,
		reserveError = true,
		...rest
	}: Props = $props();

	const uid = $props.id();
	const inputId = `${uid}-input`;
	const errorId = `${uid}-error`;

	// 타입이 막아도 자바스크립트에서 넘어올 수 있다. 화면에 자리표시자를 두지 않는다.
	const attrs = $derived(
		Object.fromEntries(Object.entries(rest).filter(([k]) => k !== 'placeholder')) as typeof rest
	);
	const invalid = $derived((error && !soft) || invalidOutside ? 'true' : undefined);
	const describedby = $derived(error ? errorId : tagId);
</script>

<div class="field">
	<label for={inputId}>{label}</label>
	{#if format && isCounted}
		<MaskedInput
			{...attrs}
			id={inputId}
			{format}
			{isCounted}
			bind:value
			aria-invalid={invalid}
			aria-describedby={describedby}
		/>
	{:else}
		<input
			{...attrs}
			id={inputId}
			class="input"
			bind:value
			aria-invalid={invalid}
			aria-describedby={describedby}
		/>
	{/if}
	{#if !invalidOutside && (reserveError || error)}
		<InlineNote id={errorId} text={error} />
	{/if}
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
	.field :global(input[aria-invalid='true']) {
		border-color: var(--err);
	}
</style>
