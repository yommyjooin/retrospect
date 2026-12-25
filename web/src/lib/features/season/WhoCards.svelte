<!-- "누가" 고르기(flows 10 4단계, 시안 4-1·C-22): 링크가 있는 사람 / 나만. role=radio 카드 둘 -->
<script lang="ts">
	import type { VisibilityWire } from './manage-wire';
	import { visibilityNames } from './owner-messages';
	import { radioKeydown } from './radio';

	let { value = $bindable(), label }: { value: VisibilityWire; label: string } = $props();
	const order: VisibilityWire[] = ['link', 'private'];
</script>

<div class="who" role="radiogroup" aria-label={label}>
	{#each order as v (v)}
		<button
			type="button"
			role="radio"
			class="card"
			aria-checked={value === v}
			tabindex={value === v ? 0 : -1}
			onclick={() => (value = v)}
			onkeydown={radioKeydown}
		>
			<span class="name">{visibilityNames[v].name}</span>
			<span class="line">{visibilityNames[v].line}</span>
			{#if value === v}<span class="chk" aria-hidden="true">✓</span>{/if}
		</button>
	{/each}
</div>

<style>
	.who {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.card {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
		min-height: 72px;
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
	/* 고른 카드는 이미 한 번 내려앉아 있다. 누르면 그만큼 더 내려앉는다 */
	.card[aria-checked='true']:active:not(:disabled) {
		transform: translateY(calc(var(--btn-press-y, 2px) * 2));
	}
	/* 고른 카드: 바탕 --cta-soft + 눌림 + 체크 원. 바깥 줄은 고른 표시로 쓰지 않는다(#675 2절) */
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
