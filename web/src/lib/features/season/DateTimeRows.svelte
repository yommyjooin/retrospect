<!--
  날짜·시각 줄(system.md 8-3, flow-04-season.md 3-1·C-7·C-10). 줄을 누르면 기기 선택기만 연다(숨은 <input type=date|time> + showPicker).
  빠른 고르기 칩·달력 시트·"까지 n밤"은 없다(12-06 11차). 날짜 min·max는 서울 날짜.
  값은 서울 날짜·시각을 시각(ms)으로 바꿔 bind한다. 오류는 줄 아래 한 문장(role=alert).
  숨은 칸은 크기 0이라 누르는 것으로 세지 않고, 글자는 16px 이상이다(원칙 검사).
  컴퓨터(`(hover: hover) and (pointer: fine)`, 부품을 열 때 한 번 판단, #461)는 기기 선택기 대신 직접 그린 달력(날짜 줄)과 시각 목록(시각 줄)을
  줄 아래에 연다(`showPicker()`를 부르지 않는다). 한 번에 하나만 열린다. 범위는 부르는 쪽이 준다: 날짜 min·max, 시각 minAt·maxAt.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import CalendarPopover from './CalendarPopover.svelte';
	import { createMessages as m } from './owner-messages';
	import { isFinePointer } from './picker';
	import TimeListPopover from './TimeListPopover.svelte';
	import { dayLabel, seoulDate, seoulInstant, seoulTime, timeLabel } from './when';

	type Props = {
		value: number;
		nowMs: number;
		min: string;
		max: string;
		/** 컴퓨터 시각 목록: 이 시각보다 앞·뒤 줄은 범위 밖. 없으면 날짜 범위만 */
		minAt?: number;
		maxAt?: number;
		error?: string;
		onchange?: () => void;
	};

	let { value = $bindable(), nowMs, min, max, minAt, maxAt, error = '', onchange }: Props = $props();

	const uid = $props.id();
	const errorId = `${uid}-error`;
	let dateInput = $state<HTMLInputElement>();
	let timeInput = $state<HTMLInputElement>();

	/** 컴퓨터인가: 이 부품이 열릴 때 한 번 정한다(열린 사이 마우스를 꽂아도 바꾸지 않는다) */
	const fine = isFinePointer();
	let shown = $state<'date' | 'time' | null>(null);
	let rowsEl = $state<HTMLElement>();
	let dateRowEl = $state<HTMLButtonElement>();
	let timeRowEl = $state<HTMLButtonElement>();

	function toggle(kind: 'date' | 'time') {
		shown = shown === kind ? null : kind;
	}

	async function close(kind: 'date' | 'time', focusRow: boolean) {
		if (shown !== kind) return;
		shown = null;
		if (focusRow) {
			await tick();
			(kind === 'date' ? dateRowEl : timeRowEl)?.focus();
		}
	}

	function pickDate(ymd: string) {
		const next = seoulInstant(ymd, seoulTime(value));
		if (Number.isFinite(next)) {
			value = next;
			onchange?.();
		}
		void close('date', true);
	}

	function pickTime(time: string) {
		const next = seoulInstant(seoulDate(value), time);
		if (Number.isFinite(next)) {
			value = next;
			onchange?.();
		}
		void close('time', true);
	}

	function open(el: HTMLInputElement | undefined) {
		if (!el) return;
		try {
			el.showPicker();
		} catch {
			el.focus();
			el.click();
		}
	}

	function read() {
		const date = dateInput?.value ?? '';
		const time = timeInput?.value ?? '';
		const next = seoulInstant(date || seoulDate(value), time || seoulTime(value));
		if (Number.isFinite(next)) {
			value = next;
			onchange?.();
		}
	}
</script>

<div class="irows" bind:this={rowsEl}>
	<button
		bind:this={dateRowEl}
		type="button"
		class="irw"
		class:open={shown === 'date'}
		aria-haspopup={fine ? 'dialog' : undefined}
		aria-expanded={fine ? shown === 'date' : undefined}
		aria-describedby={error ? errorId : undefined}
		onclick={() => (fine ? toggle('date') : open(dateInput))}
	>
		<span class="key">{m.dateKey}</span>
		<span class="val">{dayLabel(value, nowMs)}</span>
	</button>
	<button
		bind:this={timeRowEl}
		type="button"
		class="irw"
		class:open={shown === 'time'}
		aria-haspopup={fine ? 'listbox' : undefined}
		aria-expanded={fine ? shown === 'time' : undefined}
		aria-describedby={error ? errorId : undefined}
		data-error-focus={error ? '' : undefined}
		onclick={() => (fine ? toggle('time') : open(timeInput))}
	>
		<span class="key">{m.timeKey}</span>
		<span class="val">{timeLabel(value)}</span>
	</button>
</div>
<p id={errorId} class="error" role="alert">{error}</p>
{#if fine && rowsEl}
	{#if shown === 'date'}
		<CalendarPopover {value} {nowMs} {min} {max} anchor={rowsEl} onpick={pickDate} onclose={(focusRow: boolean) => close('date', focusRow)} />
	{:else if shown === 'time'}
		<TimeListPopover {value} {minAt} {maxAt} anchor={rowsEl} onpick={pickTime} onclose={(focusRow: boolean) => close('time', focusRow)} />
	{/if}
{/if}
{#if !fine}
<div class="pickers">
	<input
		bind:this={dateInput}
		type="date"
		tabindex="-1"
		aria-label={m.dateKey}
		{min}
		{max}
		value={seoulDate(value)}
		oninput={read}
		onchange={read}
	/>
	<input
		bind:this={timeInput}
		type="time"
		tabindex="-1"
		aria-label={m.timeKey}
		value={seoulTime(value)}
		oninput={read}
		onchange={read}
	/>
</div>
{/if}

<style>
	.irows {
		display: flex;
		flex-direction: column;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		overflow: hidden;
	}
	.irw {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--row-h);
		padding: 0 14px;
		border: 0;
		background: none;
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.irw + .irw {
		border-top: 1px solid var(--hair);
	}
	.key {
		flex: none;
		width: 88px;
		font: var(--t-label);
		color: var(--tx);
	}
	.val {
		flex: 1;
		font: var(--t-row);
	}
	.val::after {
		content: ' ›';
		display: inline-block;
		color: var(--sub);
		transition: transform 0.12s;
	}
	.irw.open {
		background: var(--cta-soft);
	}
	.irw.open .val::after {
		transform: rotate(90deg);
	}
	@media (prefers-reduced-motion: reduce) {
		.val::after {
			transition: none;
		}
	}
	.error {
		min-height: 1lh;
		font: var(--t-error);
		color: var(--err);
	}
	.error:empty {
		min-height: 0;
	}
	.pickers {
		position: relative;
		height: 0;
		overflow: visible;
	}
	.pickers input {
		position: absolute;
		left: 0;
		top: 0;
		width: 0;
		height: 0;
		padding: 0;
		border: 0;
		opacity: 0;
		font-size: 16px;
		pointer-events: none;
	}
</style>
