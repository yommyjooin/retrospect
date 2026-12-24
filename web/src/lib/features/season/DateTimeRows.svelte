<!--
  날짜·시각 줄(system.md 8-3, flow-04-season.md 3-1·C-7·C-10). 빠른 고르기 칩·달력 시트·"까지 n밤"은 없다(12-06 11차). 날짜 min·max는 서울 날짜.
  값은 서울 날짜·시각을 시각(ms)으로 바꿔 bind한다. 오류는 줄 아래 한 문장(role=alert).
  터치 기기(#746): 줄마다 투명한 진짜 <input type=date|time>이 줄 전체를 덮는다. 손가락이 칸을 바로 누르고 기기 선택기가 열린다.
  showPicker()는 부르지 않는다(iOS 사파리 미지원, webkit.org/b/261703). 줄 안의 글은 눈으로만 보고(aria-hidden), 이름은 칸의 aria-label("날짜"·"시각")이다.
  초점 고리는 투명한 칸이 아니라 줄에 안쪽으로 그린다. 비우면(재설정) 앞의 값을 유지하고 칸의 value를 되돌린다. 글자는 16px 이상(원칙 검사).
  컴퓨터(`(hover: hover) and (pointer: fine)`, 부품을 열 때 한 번 판단, #461)는 직접 그린 달력(날짜 줄)과 시각 목록(시각 줄)을
  줄 아래에 연다(button 줄). 한 번에 하나만 열린다. 범위는 부르는 쪽이 준다: 날짜 min·max, 시각 minAt·maxAt.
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

	/** 터치 칸이 바뀜. 비우면(아이폰 재설정) 앞의 값을 두고 칸의 value를 직접 되돌린다(상태가 그대로면 Svelte가 다시 쓰지 않는다) */
	function read(kind: 'date' | 'time', el: HTMLInputElement) {
		if (!el.value) {
			el.value = kind === 'date' ? seoulDate(value) : seoulTime(value);
			return;
		}
		const next =
			kind === 'date' ? seoulInstant(el.value, seoulTime(value)) : seoulInstant(seoulDate(value), el.value);
		if (Number.isFinite(next) && next !== value) {
			value = next;
			onchange?.();
		}
	}
</script>

<div class="irows" bind:this={rowsEl}>
	{#if fine}
		<button
			bind:this={dateRowEl}
			type="button"
			class="irw"
			class:open={shown === 'date'}
			aria-haspopup="dialog"
			aria-expanded={shown === 'date'}
			aria-describedby={error ? errorId : undefined}
			onclick={() => toggle('date')}
		>
			<span class="key">{m.dateKey}</span>
			<span class="val">{dayLabel(value, nowMs)}</span>
		</button>
		<button
			bind:this={timeRowEl}
			type="button"
			class="irw"
			class:open={shown === 'time'}
			aria-haspopup="listbox"
			aria-expanded={shown === 'time'}
			aria-describedby={error ? errorId : undefined}
			data-error-focus={error ? '' : undefined}
			onclick={() => toggle('time')}
		>
			<span class="key">{m.timeKey}</span>
			<span class="val">{timeLabel(value)}</span>
		</button>
	{:else}
		<div class="irw touch">
			<span class="key" aria-hidden="true">{m.dateKey}</span>
			<span class="val" aria-hidden="true">{dayLabel(value, nowMs)}</span>
			<input
				bind:this={dateInput}
				type="date"
				class="dev"
				aria-label={m.dateKey}
				aria-describedby={error ? errorId : undefined}
				{min}
				{max}
				value={seoulDate(value)}
				oninput={(e) => read('date', e.currentTarget)}
				onchange={(e) => read('date', e.currentTarget)}
			/>
		</div>
		<div class="irw touch">
			<span class="key" aria-hidden="true">{m.timeKey}</span>
			<span class="val" aria-hidden="true">{timeLabel(value)}</span>
			<input
				bind:this={timeInput}
				type="time"
				class="dev"
				aria-label={m.timeKey}
				aria-describedby={error ? errorId : undefined}
				data-error-focus={error ? '' : undefined}
				value={seoulTime(value)}
				oninput={(e) => read('time', e.currentTarget)}
				onchange={(e) => read('time', e.currentTarget)}
			/>
		</div>
	{/if}
</div>
<p id={errorId} class="error" role="alert">{error}</p>
{#if !fine}
	<!-- 크기 0 자리표시: 전의 숨은 칸 묶음이 부모 gap에 만들던 간격을 그대로 둔다(화면 모양 유지, #746) -->
	<div class="gapkeep" aria-hidden="true"></div>
{/if}
{#if fine && rowsEl}
	{#if shown === 'date'}
		<CalendarPopover {value} {nowMs} {min} {max} anchor={rowsEl} onpick={pickDate} onclose={(focusRow: boolean) => close('date', focusRow)} />
	{:else if shown === 'time'}
		<TimeListPopover {value} {minAt} {maxAt} anchor={rowsEl} onpick={pickTime} onclose={(focusRow: boolean) => close('time', focusRow)} />
	{/if}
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
	.gapkeep {
		height: 0;
	}
	.irw.touch {
		position: relative;
	}
	/* 투명한 진짜 칸이 줄 전체를 덮는다. 투명은 opacity로(pointer-events·크기 0 아님) */
	.dev {
		position: absolute;
		inset: 0;
		box-sizing: border-box;
		width: 100%;
		height: 100%;
		min-width: 100%;
		min-height: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 0;
		-webkit-appearance: none;
		appearance: none;
		background: transparent;
		color: transparent;
		font-size: 16px;
		opacity: 0;
		cursor: pointer;
	}
	/* 크롬 계열 터치 화면: 칸 어디를 눌러도 열린다 */
	.dev::-webkit-calendar-picker-indicator {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
		cursor: pointer;
	}
	.dev:focus {
		outline: none;
	}
	/* 초점 고리: 투명한 칸이 아니라 줄에, 묶음이 overflow hidden이라 안쪽으로 */
	.irw.touch:focus-within {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}
</style>
