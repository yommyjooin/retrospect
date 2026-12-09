<!--
  날짜·시각 줄(system.md 8-3, flow-04-season.md 3-1·C-7·C-10). 줄을 누르면 기기 선택기만 연다(숨은 <input type=date|time> + showPicker).
  빠른 고르기 칩·달력 시트·"까지 n밤"은 없다(12-06 11차). 날짜 min·max는 서울 날짜.
  값은 서울 날짜·시각을 시각(ms)으로 바꿔 bind한다. 오류는 줄 아래 한 문장(role=alert).
  숨은 칸은 크기 0이라 누르는 것으로 세지 않고, 글자는 16px 이상이다(원칙 검사).
-->
<script lang="ts">
	import { createMessages as m } from './owner-messages';
	import { dayLabel, seoulDate, seoulInstant, seoulTime, timeLabel } from './when';

	type Props = {
		value: number;
		nowMs: number;
		min: string;
		max: string;
		error?: string;
		onchange?: () => void;
	};

	let { value = $bindable(), nowMs, min, max, error = '', onchange }: Props = $props();

	const uid = $props.id();
	const errorId = `${uid}-error`;
	let dateInput = $state<HTMLInputElement>();
	let timeInput = $state<HTMLInputElement>();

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

<div class="irows">
	<button
		type="button"
		class="irw"
		aria-describedby={error ? errorId : undefined}
		onclick={() => open(dateInput)}
	>
		<span class="key">{m.dateKey}</span>
		<span class="val">{dayLabel(value, nowMs)}</span>
	</button>
	<button
		type="button"
		class="irw"
		aria-describedby={error ? errorId : undefined}
		onclick={() => open(timeInput)}
	>
		<span class="key">{m.timeKey}</span>
		<span class="val">{timeLabel(value)}</span>
	</button>
</div>
<p id={errorId} class="error" role="alert">{error}</p>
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
		color: var(--sub);
	}
	.val {
		flex: 1;
		font: var(--t-row);
	}
	.val::after {
		content: ' ›';
		color: var(--sub);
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
