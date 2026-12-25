<!--
  고르기 카드 묶음(role=radio, 세로로 쌓임). "고른 선택지 표시"(flows 10 #675 2절): 고른 카드는 바탕 --cta-soft + 눌림 + 체크 원, 바깥 줄을 고른 표시로 쓰지 않는다.
  WhoCards와 같은 모양을 값 종류와 상관없이 쓰게 뺀 부품이다(질문 추가 때 고르기, #737). 기능을 모른다.
-->
<script lang="ts" generics="T extends string">
	import { radioKeydown } from './radio';

	type Props = {
		value: T;
		label: string;
		options: readonly { value: T; name: string; line?: string }[];
		onchange?: (v: T) => void;
	};

	let { value = $bindable(), label, options, onchange }: Props = $props();
</script>

<div class="cards" role="radiogroup" aria-label={label}>
	{#each options as o (o.value)}
		<button
			type="button"
			role="radio"
			class="card"
			aria-checked={value === o.value}
			tabindex={value === o.value ? 0 : -1}
			onclick={() => {
				value = o.value;
				onchange?.(o.value);
			}}
			onkeydown={radioKeydown}
		>
			<span class="name">{o.name}</span>
			{#if o.line}<span class="line">{o.line}</span>{/if}
			{#if value === o.value}<span class="chk" aria-hidden="true">✓</span>{/if}
		</button>
	{/each}
</div>

<style>
	.cards {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: center;
		gap: 4px;
		min-height: 64px;
		padding: 14px 52px 14px 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.card:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.card[aria-checked='true']:active:not(:disabled) {
		transform: translateY(calc(var(--btn-press-y, 2px) * 2));
	}
	.card:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 4px;
	}
	.card[aria-checked='true'] {
		background: var(--cta-soft);
		transform: translateY(var(--btn-press-y, 2px));
	}
	.name {
		font: var(--t-row);
	}
	.line {
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.chk {
		position: absolute;
		right: 14px;
		top: 50%;
		width: 30px;
		height: 30px;
		margin-top: -15px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 50%;
		background: var(--ink);
		color: #fff;
		font: var(--t-button-s);
	}
</style>
