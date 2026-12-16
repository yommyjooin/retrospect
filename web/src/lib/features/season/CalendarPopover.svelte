<!--
  컴퓨터 달력(#461, flows 10 "날짜·시각 고르기", 시안 pc-picker-more-1216 A-2~A-5). 줄 아래 팝오버, role="dialog" 이름 "날짜".
  한 달 보기(일요일 시작, 다른 달 날짜는 빈 칸). 범위 밖 날짜는 눌러도 아무 일 없고 aria-disabled="true"(포커스도 가지 않는다).
  이전 달·다음 달 버튼은 범위 끝 달에서는 버튼 대신 빈 자리(흐린 버튼 없음). 키보드: 화살표·PageUp/Down·Home/End, Enter·Space로 고름, Esc로 닫음.
  Tab으로 팝오버 밖에 나가면 닫는다(가두지 않는다). 날짜 칸은 Tab 순서에 하나(포커스된 날짜).
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { pickerMessages as p } from './owner-messages';
	import { clampDate, monthWeeks, moveFocus } from './picker';
	import { popover } from './popover';
	import { dayLabel, seoulDate } from './when';

	type Props = {
		/** 지금 고른 시각(ms). 처음 보이는 달과 포커스는 이 날짜 */
		value: number;
		nowMs: number;
		min: string;
		max: string;
		anchor: HTMLElement;
		onpick: (ymd: string) => void;
		/** 값 그대로 닫는다. focusRow: 포커스를 줄로 돌릴지(Esc), 아니면 이미 다른 곳에 있다(바깥 누름·Tab) */
		onclose: (focusRow: boolean) => void;
	};

	let { value, nowMs, min, max, anchor, onpick, onclose }: Props = $props();

	const today = $derived(seoulDate(nowMs));
	// 열 때 한 번 정한다(고르는 중 값이 바뀌어도 달이 흔들리지 않게)
	const start = untrack(() => ({ selected: seoulDate(value), focused: clampDate(seoulDate(value), min, max) }));
	const selected = start.selected;
	let focused = $state(start.focused);
	let view = $state({ y: Number(start.focused.slice(0, 4)), m: Number(start.focused.slice(5, 7)) });
	let root: HTMLElement | undefined = $state();

	const weeks = $derived(monthWeeks(view.y, view.m));
	const ym = (y: number, m: number) => y * 12 + (m - 1);
	const canPrev = $derived(ym(view.y, view.m) > ym(Number(min.slice(0, 4)), Number(min.slice(5, 7))));
	const canNext = $derived(ym(view.y, view.m) < ym(Number(max.slice(0, 4)), Number(max.slice(5, 7))));

	function inRange(ymd: string) {
		return ymd >= min && ymd <= max;
	}

	function setView(ymd: string) {
		view = { y: Number(ymd.slice(0, 4)), m: Number(ymd.slice(5, 7)) };
	}

	async function focusDay(ymd: string) {
		focused = ymd;
		setView(ymd);
		await tick();
		root?.querySelector<HTMLElement>(`[data-ymd="${ymd}"]`)?.focus();
	}

	function step(delta: number) {
		const next = view.m + delta;
		const y = view.y + Math.floor((next - 1) / 12);
		const m = ((((next - 1) % 12) + 12) % 12) + 1;
		view = { y, m };
		// 포커스를 받을 날짜가 보이는 달에 있게(Tab으로 들어올 수 있게). 포커스는 옮기지 않는다
		const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
		const day = Math.min(Number(focused.slice(8, 10)), last);
		focused = clampDate(`${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, min, max);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			onclose(true);
			return;
		}
		const target = e.target as HTMLElement;
		const from = target.dataset.ymd;
		if (!from) return;
		const next = moveFocus(from, e.key, min, max);
		if (next === null) return;
		e.preventDefault();
		void focusDay(next);
	}

	function onfocusout(e: FocusEvent) {
		const to = e.relatedTarget;
		if (to instanceof Node && root && !root.contains(to)) onclose(false);
	}

	onMount(() => {
		root?.querySelector<HTMLElement>(`[data-ymd="${focused}"]`)?.focus({ preventScroll: true });
	});
</script>

<div
	bind:this={root}
	class="pop cal"
	role="dialog"
	aria-label={p.calendarName}
	tabindex="-1"
	{onkeydown}
	{onfocusout}
	use:popover={{ anchor, onclose: () => onclose(false) }}
	popover="manual"
>
	<div class="head">
		{#if canPrev}
			<button type="button" class="nav" aria-label={p.prevMonth} onclick={() => step(-1)}><span aria-hidden="true">‹</span></button>
		{:else}
			<span class="nav-gap" aria-hidden="true"></span>
		{/if}
		<span class="title" aria-live="polite">{p.monthTitle(view.y, view.m)}</span>
		{#if canNext}
			<button type="button" class="nav" aria-label={p.nextMonth} onclick={() => step(1)}><span aria-hidden="true">›</span></button>
		{:else}
			<span class="nav-gap" aria-hidden="true"></span>
		{/if}
	</div>
	<div class="week" aria-hidden="true">
		{#each p.weekdays as w (w)}<span>{w}</span>{/each}
	</div>
	{#each weeks as week, i (i)}
		<div class="row">
			{#each week as cell, j (j)}
				{#if cell === null}
					<span class="blank"></span>
				{:else}
					{@const ok = inRange(cell.ymd)}
					{@const label = p.dayName(dayLabel(Date.parse(`${cell.ymd}T12:00:00+09:00`), nowMs), cell.ymd === today)}
					<!-- svelte-ignore a11y_role_supports_aria_props_implicit -->
					<button
						type="button"
						class="day"
						class:sel={cell.ymd === selected}
						class:off={!ok}
						data-ymd={cell.ymd}
						aria-label={label}
						aria-selected={cell.ymd === selected ? 'true' : undefined}
						aria-current={cell.ymd === today ? 'date' : undefined}
						aria-disabled={ok ? undefined : 'true'}
						tabindex={ok && cell.ymd === focused ? 0 : -1}
						onclick={() => ok && onpick(cell.ymd)}
					>
						<span class="n">{cell.day}</span>
						{#if cell.ymd === today}<span class="tag">{p.today}</span>{/if}
					</button>
				{/if}
			{/each}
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
		overflow: visible;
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
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		height: 48px;
	}
	.title {
		font: var(--t-row);
	}
	.nav,
	.nav-gap {
		width: 48px;
		height: 48px;
		flex: none;
	}
	.nav {
		border: 0;
		background: none;
		border-radius: 10px;
		font: var(--t-row);
		color: var(--ink);
		cursor: pointer;
	}
	.nav:hover {
		background: var(--cta-soft, #ffe9d2);
	}
	.week,
	.row {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}
	.week {
		height: 32px;
		align-items: center;
		text-align: center;
		font: var(--t-label);
		color: var(--sub);
	}
	.blank {
		height: 48px;
	}
	.day {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		height: 48px;
		min-width: 0;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 10px;
		background: none;
		color: var(--ink);
		font: var(--t-body);
		cursor: pointer;
	}
	.day:hover:not(.off):not(.sel) {
		background: var(--cta-soft, #ffe9d2);
	}
	.day:focus-visible {
		outline: 3px dashed var(--link);
		outline-offset: 1px;
	}
	.day.sel {
		background: var(--cta);
		border-color: var(--ink);
		color: var(--cta-ink);
		font-weight: 700;
	}
	.day.off {
		color: var(--meta);
		cursor: default;
	}
	.tag {
		font-size: 13px;
		line-height: 1;
	}
	.n {
		line-height: 1.1;
	}
</style>
