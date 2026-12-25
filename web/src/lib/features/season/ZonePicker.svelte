<!-- 구역 고르기(지난날 · 오늘 · 다가올 날, 12-04 선택지 1-B 세그먼트). role=radio -->
<script lang="ts">
	import type { ZoneWire } from './manage-wire';
	import { zoneNames } from './owner-messages';
	import { ZONES } from './question-sets';
	import { radioKeydown } from './radio';

	let { value = $bindable(), label }: { value: ZoneWire; label: string } = $props();
	const uid = $props.id();
</script>

<div class="zone">
	<p class="label" id="{uid}-label">{label}</p>
	<div class="sg" role="radiogroup" aria-labelledby="{uid}-label">
		{#each ZONES as z (z)}
			<button
				type="button"
				role="radio"
				aria-checked={value === z}
				tabindex={value === z ? 0 : -1}
				onclick={() => (value = z)}
				onkeydown={radioKeydown}>{zoneNames[z]}</button
			>
		{/each}
	</div>
</div>

<style>
	.zone {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.label {
		font: var(--t-label);
		color: var(--tx);
	}
	.sg {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}
	button {
		min-height: 48px;
		padding: 0 8px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
	button:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	button[aria-checked='true'] {
		background: var(--paper);
		outline: 3px solid var(--ink);
		outline-offset: 2px;
	}
</style>
