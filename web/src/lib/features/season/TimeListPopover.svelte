<!--
  컴퓨터 시각 목록(#461, flows 10 "시각 목록의 동작", 시안 pc-picker-more-1216 A-6~A-8). 줄 아래 팝오버, role="listbox" 이름 "시각".
  00:00–23:30 30분 간격 48줄(Q10-461a), 지금 값이 격자에 없으면 시간 순서 자리에 한 줄 더. 범위 밖 줄은 aria-disabled="true"(눌러도 아무 일 없고 포커스도 가지 않는다).
  열면 고른 줄이 가운데에 보이고 포커스가 간다. ↑↓·Home·End, Enter·Space로 고름, Esc로 닫음, Tab으로 나가면 닫는다.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { pickerMessages as p } from './owner-messages';
	import { timeSlots } from './picker';
	import { popover } from './popover';
	import { seoulDate, seoulTime, timeLabel } from './when';

	type Props = {
		value: number;
		/** 이 시각보다 앞선 줄은 범위 밖(만들기: 지금, 관리 공개일: 지금 + 1시간) */
		minAt?: number;
		maxAt?: number;
		anchor: HTMLElement;
		onpick: (time: string) => void;
		onclose: (focusRow: boolean) => void;
	};

	let { value, minAt, maxAt, anchor, onpick, onclose }: Props = $props();

	const slots = $derived(timeSlots(value, seoulDate(value)));
	const current = $derived(seoulTime(value));
	let root: HTMLElement | undefined = $state();

	function enabled(at: number) {
		return !(minAt !== undefined && at < minAt) && !(maxAt !== undefined && at > maxAt);
	}

	function options(): HTMLElement[] {
		return Array.from(root?.querySelectorAll<HTMLElement>('[role="option"]') ?? []);
	}

	function focusOption(el: HTMLElement | undefined) {
		if (!el) return;
		el.focus({ preventScroll: true });
		if (root) {
			root.scrollTop = Math.max(0, el.offsetTop - (root.clientHeight - el.offsetHeight) / 2);
		}
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onclose(true);
			return;
		}
		const open = options().filter((el) => el.getAttribute('aria-disabled') !== 'true');
		const at = open.indexOf(e.target as HTMLElement);
		let next: HTMLElement | undefined;
		if (e.key === 'ArrowDown') next = open[Math.min(open.length - 1, at + 1)];
		else if (e.key === 'ArrowUp') next = open[Math.max(0, at - 1)];
		else if (e.key === 'Home') next = open[0];
		else if (e.key === 'End') next = open[open.length - 1];
		else if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			const time = (e.target as HTMLElement).dataset.time;
			if (time && at >= 0) onpick(time);
			return;
		} else return;
		e.preventDefault();
		focusOption(next);
	}

	function onfocusout(e: FocusEvent) {
		const to = e.relatedTarget;
		if (to instanceof Node && root && !root.contains(to)) onclose(false);
	}

	onMount(() => {
		focusOption(root?.querySelector<HTMLElement>('[aria-selected="true"]') ?? undefined);
	});
</script>

<div
	bind:this={root}
	class="pop list"
	role="listbox"
	aria-label={p.timeListName}
	tabindex="-1"
	{onfocusout}
	use:popover={{ anchor, onclose: () => onclose(false) }}
	popover="manual"
>
	{#each slots as slot (slot.time)}
		{@const ok = enabled(slot.at)}
		<div
			role="option"
			class="opt"
			class:sel={slot.time === current}
			class:off={!ok}
			data-time={slot.time}
			aria-selected={slot.time === current}
			aria-disabled={ok ? undefined : 'true'}
			tabindex={ok && slot.time === current ? 0 : -1}
			onclick={() => ok && onpick(slot.time)}
			{onkeydown}
		>
			{timeLabel(slot.at)}
		</div>
	{/each}
</div>

<style>
	.pop {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 4px;
		box-sizing: border-box;
		max-height: 296px;
		overflow-y: auto;
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--ink);
		border-radius: var(--r);
		box-shadow: 0 3px 0 var(--ink);
		outline: none;
	}
	@media (prefers-reduced-motion: no-preference) {
		.pop {
			animation: rise 0.12s ease-out;
		}
	}
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	.list {
		position: fixed;
	}
	.opt {
		display: flex;
		align-items: center;
		height: 48px;
		padding: 0 12px;
		border: 2px solid transparent;
		border-radius: 10px;
		font: var(--t-body);
		cursor: pointer;
	}
	.opt:hover:not(.off):not(.sel) {
		background: var(--cta-soft, #ffe9d2);
	}
	.opt:focus-visible {
		outline: 3px dashed var(--link);
		outline-offset: 1px;
	}
	.opt.sel {
		background: var(--cta);
		border-color: var(--ink);
		color: var(--cta-ink);
		font-weight: 700;
	}
	.opt.off {
		color: var(--meta);
		cursor: default;
	}
</style>
