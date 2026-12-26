<!--
  다이어리 답 동작 메뉴(#483, design/current/action-menu-1216.md 안 ① 다듬은 안 M-1–M-7, 열기·포커스 #700): ⋯ 옆에 붙는 작은 메뉴.
  표준 메뉴 버튼 동작(WAI-ARIA 메뉴 버튼 패턴, 대표 12-22 "표준방식으로 바꿔")을 직접 쓴다. Bits UI는 안 쓴다: 이유는 `docs/engineering/frontend.md`.
  - 열기: ⋯는 평범한 button이다. click에서 열고 닫는다(토글). ↓·↑ keydown에서도 연다. 누름(pointerdown·up)은 다루지 않는다.
    포인터가 만든 click(`virtual-click.ts` 기준으로 누름 없는 click이 아님)이면 포커스는 메뉴 상자(`role="menu"`)·줄 강조 없음. 누름 없는 click(React Aria `isVirtualClick` 원문 기준, `virtual-click.ts`: Enter·Space·화면 읽기)·↓·↑이면 첫 줄 포커스·강조(`data-highlighted`).
  - 메뉴 밖 누름: 열려 있는 동안 문서 캡처 pointerdown의 대상이 메뉴·⋯ 밖이면 그때 닫고(포커스는 ⋯), 그 누름의 pointerdown을 막아 아래 요소의 동작을 없앤다(compat 마우스 이벤트·포커스 이동이 안 온다).
    뒤따르는 click은 그 누름 한 번 몫만 캡처에서 막는다(`swallowClick`, 다음 pointerdown·keydown에서 풀림, 시간 짐작 없음). 덮개 요소는 없다.
  - 줄: 평범한 click. 같은 줄에서 누르고 뗀 것만 click이 온다. 눌림 모양만 pointer 이벤트로 그린다. 키는 ↓↑(처음 누르면 첫 줄)·Home·End·Esc·Tab(닫고 ⋯ 둘레 다음·이전 요소로)·Enter·Space.
  - 메뉴는 body로 옮겨 그린다(위치는 ⋯ 기준: 아래 우선, 아래 자리가 (메뉴 + 탭 줄)보다 작으면 위, 화면 좌우 10px 안). 뒤로 가기도 메뉴만 닫는다.
  줄은 부르는 쪽이 정한다(model.ts rowsOf). 남의 답·개수는 모른다.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { diary } from './store.svelte';
	import { messages } from './messages';
	import { rowLabel, type Row } from './model';
	import { isVirtualClick } from './virtual-click';

	type Props = {
		answerId: string;
		rows: readonly Row[];
		onpick: (row: Row) => void;
		/** 답 화면(#691, system.md 6-0): 폭은 내용 맞춤(최소 128, 최대 min(240, 화면 폭 − 40)), 줄 높이 48. 다이어리 목록은 폭 232 고정이다. 줄 높이는 모든 ⋯ 메뉴가 48(system.md 6-0) */
		fit?: boolean;
		/** 이 시즌에서 글자가 다른 줄(model.ts `rowLabelsOf`, 지난 시즌의 다시 남기기, #293) */
		labels?: Partial<Record<Row, string>>;
		/** 답 요청이 나가 응답을 기다리는 중(#454): ⋯를 눌러도 메뉴가 열리지 않는다. 포커스는 그대로 */
		disabled?: boolean;
		/** 막힌 줄(#454): 그 답의 요청이 나가 있는 동안 나만 보기·지우기·다시 남기기. 보내는 중처럼 `aria-disabled`이고 눌러도 메뉴만 닫힌다 */
		blocked?: (row: Row) => boolean;
	};
	let { answerId, rows, onpick, fit = false, labels = {}, disabled = false, blocked = () => false }: Props = $props();

	let open = $state(false);
	let trigger = $state<HTMLButtonElement | null>(null);
	let menu = $state<HTMLElement | null>(null);
	/** 키보드로 고른(포커스가 있는) 줄. 포인터로 열면 없다 */
	let current = $state<Row | null>(null);
	/** 지금 눌려 있는 줄(눌림 모양). 줄 밖에서 떼면 사라진다 */
	let pressed = $state<Row | null>(null);
	/** 위치(고정 좌표). 열 때 한 번 정한다 */
	let pos = $state({ top: 0, left: 0 });
	let placed = $state(false);

	/** 아래 탭 줄(64px)과 화면 가장자리 10px을 피해 자리를 잡는다 */
	const PADDING = { top: 10, left: 10, right: 10, bottom: 74 };
	const GAP = 6;
	const WIDTH = 232;

	$effect(() => {
		diary.menuOpen = open;
		return () => {
			diary.menuOpen = false;
		};
	});

	// 기기 뒤로 가기: 메뉴만 닫고 화면에 머문다(M-6)
	beforeNavigate((nav) => {
		if (open && nav.type === 'popstate') {
			nav.cancel();
			close(true);
		}
	});

	// 열려 있는 동안만: 메뉴 밖 누름의 시작에서 닫는다. 메뉴·⋯ 안의 누름은 메뉴 밖이 아니다
	$effect(() => {
		if (!open) return;
		const ctl = new AbortController();
		const opts = { capture: true, signal: ctl.signal };
		window.addEventListener(
			'pointerdown',
			(e) => {
				const t = e.target;
				if (t instanceof Node && (menu?.contains(t) || trigger?.contains(t))) return;
				// 아래 요소가 이 누름으로 동작하지 않게 한다: compat 마우스 이벤트·포커스 이동을 막고, 뒤따르는 click은 한 번 막는다
				e.preventDefault();
				e.stopPropagation();
				swallowClick();
				// 둥근 모서리 바깥 한 점도 메뉴 상자 안이다(눌러도 닫지 않는다)
				const r = menu?.getBoundingClientRect();
				const inBox = r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
				if (!inBox) close(true);
			},
			opts
		);
		window.addEventListener('wheel', (e) => {
			if (!(e.target instanceof Node && menu?.contains(e.target))) close(true);
		}, { ...opts, passive: true });
		return () => ctl.abort();
	});

	/** 메뉴 밖 누름 한 번이 만든 click 하나를 막는다. click이 안 오는 누름(끌기)이면 다음 pointerdown·keydown에서 풀린다 */
	function swallowClick() {
		const ctl = new AbortController();
		const opts = { capture: true, signal: ctl.signal };
		window.addEventListener(
			'click',
			(e) => {
				// 누름 없는 click(키보드·화면 읽기)은 먹지 않는다. 그 click은 다른 누름의 것이 아니다
				if (!isPointerClick(e)) return;
				e.stopImmediatePropagation();
				e.preventDefault();
				ctl.abort();
			},
			opts
		);
		window.addEventListener('pointerdown', () => ctl.abort(), opts);
		window.addEventListener('pointercancel', () => ctl.abort(), opts);
		window.addEventListener('keydown', () => ctl.abort(), opts);
	}

	// ── 열기·닫기 ──────────────────────────────────────────
	/** 포인터가 만든 click인가: 누름 없는 click(`virtual-click.ts`, React Aria `isVirtualClick` 원문)이 아니면 포인터 click이다 */
	const isPointerClick = (e: MouseEvent) => !isVirtualClick(e);
	function onTriggerClick(e: MouseEvent) {
		if (open) close(true);
		else void openMenu(!isPointerClick(e));
	}
	function onTriggerKey(e: KeyboardEvent) {
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) {
			e.preventDefault();
			void openMenu(true);
		}
	}

	async function openMenu(byKeyboard: boolean) {
		if (disabled) return;
		pressed = null;
		current = null;
		placed = false;
		open = true;
		await tick();
		if (!menu || !trigger) return;
		place(menu, trigger);
		placed = true;
		// 보이는 뒤에야 포커스가 간다(숨긴 요소는 포커스를 받지 않는다)
		await tick();
		const first = rows[0];
		if (byKeyboard && first) focusRow(first);
		else menu?.focus({ preventScroll: true });
	}

	function place(m: HTMLElement, t: HTMLElement) {
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const tr = t.getBoundingClientRect();
		// 내용 맞춤은 그려 놓은 폭을 그대로 쓴다(숨긴 채 그려져 있다)
		const w = fit ? m.offsetWidth : Math.min(WIDTH, vw - PADDING.left - PADDING.right);
		const h = m.offsetHeight;
		const roomBelow = vh - PADDING.bottom - (tr.bottom + GAP);
		const roomAbove = tr.top - GAP - PADDING.top;
		const down = roomBelow >= h || (roomAbove < h && roomBelow >= roomAbove);
		let top = down ? tr.bottom + GAP : tr.top - GAP - h;
		top = Math.max(PADDING.top, Math.min(top, vh - PADDING.bottom - h));
		let left = tr.right - w;
		// 답 화면(내용 맞춤)은 ⋯ 오른쪽 끝에 맞춘 채 화면 안에만 둔다(system.md 6-0). 목록은 가장자리 10을 비운다
		left = Math.max(PADDING.left, Math.min(left, vw - (fit ? 0 : PADDING.right) - w));
		pos = { top, left };
	}
	/** 열린 채 회전·크기가 바뀌면 ⋯를 따라 자리를 다시 잡는다 */
	function replace() {
		if (open && menu && trigger) place(menu, trigger);
	}

	function close(returnFocus: boolean) {
		if (!open) return;
		open = false;
		current = null;
		pressed = null;
		if (returnFocus) trigger?.focus({ preventScroll: true });
	}

	// ── 줄 ────────────────────────────────────────────────
	function rowEls(): HTMLElement[] {
		return menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
	}
	function focusRow(row: Row) {
		const el = rowEls()[rows.indexOf(row)];
		if (!el) return;
		current = row;
		el.focus({ preventScroll: true });
	}
	function select(row: Row) {
		// 줄을 골라 고치기·확인 창이 포커스를 가져간다: 그때는 ⋯로 포커스를 돌려주지 않는다
		// 막힌 줄은 메뉴만 닫고(포커스는 ⋯로) 아무 일도 하지 않는다(#454)
		const stopped = blocked(row);
		close(row === 'leave_again' || stopped);
		if (!stopped) onpick(row);
	}
	/** 눌림 모양: 줄 위에 눌려 있는 동안만. 줄 밖으로 가거나 떼면 사라진다(동작은 click 한 길) */
	function rowMove(e: PointerEvent, row: Row, el: HTMLElement) {
		if (pressed === null) return;
		const r = el.getBoundingClientRect();
		const on = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
		pressed = on ? row : null;
	}

	function onMenuKey(e: KeyboardEvent) {
		const list = [...rows];
		const i = current === null ? -1 : list.indexOf(current);
		let target: number;
		if (e.key === 'ArrowDown') target = i < 0 ? 0 : Math.min(i + 1, list.length - 1);
		else if (e.key === 'ArrowUp') target = i < 0 ? 0 : Math.max(i - 1, 0);
		else if (e.key === 'Home') target = 0;
		else if (e.key === 'End') target = list.length - 1;
		else if (e.key === 'Escape') {
			e.preventDefault();
			e.stopPropagation();
			close(true);
			return;
		} else if (e.key === 'Tab') {
			// Tab·Shift+Tab은 메뉴를 닫고 ⋯ 기준 다음·이전 요소로 간다(⋯로 돌려주지 않는다). 메뉴가 body 끝에 있어
			// 브라우저 기본 이동은 쓰지 않고(WebKit 마당 글쓰기에서 어긋남) ⋯ 둘레의 탭 차례를 직접 짚는다
			e.preventDefault();
			const next = tabNeighbor(e.shiftKey ? -1 : 1);
			close(next === null);
			next?.focus();
			return;
		} else if (e.key === 'Enter' || e.key === ' ') {
			// 고른 줄이 없으면 아무 일도 없다
			e.preventDefault();
			if (current !== null) select(current);
			return;
		} else return;
		e.preventDefault();
		const row = list[target];
		if (row) focusRow(row);
	}

	/** ⋯의 탭 차례 앞(-1)·뒤(1) 요소. 글쓰기 시트 같은 모달 안이면 그 안에서만 찾는다. 없으면 null(⋯에 둔다) */
	function tabNeighbor(dir: 1 | -1): HTMLElement | null {
		if (!trigger) return null;
		const scope = trigger.closest<HTMLElement>('[aria-modal="true"], [role="dialog"]') ?? document.body;
		const all = Array.from(
			scope.querySelectorAll<HTMLElement>(
				'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])'
			)
		).filter(
			(el) =>
				!el.closest('.dm-layer') &&
				!el.matches(':disabled') &&
				!el.closest('[inert]') &&
				el.tabIndex >= 0 &&
				el.checkVisibility()
		);
		const i = all.indexOf(trigger);
		return i < 0 ? null : (all[i + dir] ?? null);
	}
	function onRowFocus(row: Row) {
		current = row;
	}
	function onRowBlur(row: Row) {
		if (current === row) current = null;
	}

	/** 메뉴를 body로 옮긴다(위로 겹친 조상의 자르기·변형에 갇히지 않게) */
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		return { destroy: () => node.remove() };
	}
	/** 마우스·터치가 메뉴 안에서 포커스를 옮기지 못하게 한다(포인터로 엶의 포커스는 메뉴 상자) */
	function keepFocus(e: MouseEvent) {
		e.preventDefault();
	}
</script>

<svelte:window onpointerup={() => (pressed = null)} onpointercancel={() => (pressed = null)} onresize={replace} />

<button
	bind:this={trigger}
	type="button"
	class="dm-more"
	aria-label={messages.actions}
	aria-haspopup="menu"
	aria-expanded={open}
	aria-disabled={disabled || undefined}
	data-state={open ? 'open' : 'closed'}
	data-answer-id={answerId}
	onclick={onTriggerClick}
	onkeydown={onTriggerKey}
	oncontextmenu={(e) => e.preventDefault()}
>
	<PixelIcon glyph="more" />
</button>

{#if open}
	<div
		use:portal
		bind:this={menu}
		class="dm-content"
		class:dm-fit={fit}
		role="menu"
		tabindex="-1"
		aria-label={messages.actions}
		style:top="{pos.top}px"
		style:left="{pos.left}px"
		style:visibility={placed ? 'visible' : 'hidden'}
		onkeydown={onMenuKey}
		onmousedown={keepFocus}
	>
		{#each rows as row (row)}
			<!-- svelte-ignore a11y_click_events_have_key_events -->
			<div
				class="dm-item {row === 'delete' ? 'dm-danger' : ''}"
				class:dm-pressed={pressed === row}
				role="menuitem"
				tabindex="-1"
				aria-disabled={blocked(row) || undefined}
				data-highlighted={current === row ? '' : undefined}
				onpointerdown={() => (pressed = row)}
				onpointermove={(e) => rowMove(e, row, e.currentTarget)}
				onpointerleave={(e) => e.pointerType === 'mouse' && (pressed = null)}
				onclick={() => select(row)}
				onfocus={() => onRowFocus(row)}
				onblur={() => onRowBlur(row)}
			>
				{labels[row] ?? rowLabel[row]}
			</div>
		{/each}
	</div>
{/if}

<style>
	.dm-more {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--ink);
		cursor: pointer;
		touch-action: manipulation;
		-webkit-touch-callout: none;
		user-select: none;
	}
	.dm-more[data-state='open'] {
		background: var(--paper2);
	}
	.dm-more:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}
	/* 메뉴는 body로 옮겨 그려서 이 부품 밖 DOM이다. 메뉴·줄은 :global 없이 쓸 수 없다 */
	:global(.dm-content) {
		position: fixed;
		z-index: 31;
		box-sizing: border-box;
		width: min(232px, calc(100vw - 20px));
		padding: 4px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow);
		/* 포인터로 열면 포커스가 메뉴 상자에 있다: 고리를 그리지 않는다(#700) */
		outline: none;
	}
	:global(.dm-item) {
		display: flex;
		align-items: center;
		min-height: 48px;
		padding: 0 12px;
		border-radius: 8px;
		font: var(--t-row);
		cursor: pointer;
		user-select: none;
		-webkit-touch-callout: none;
		outline: none;
	}
	/* 답 화면 메뉴(system.md 6-0): 내용 맞춤 폭, 줄 48 */
	:global(.dm-content.dm-fit) {
		width: max-content;
		min-width: 128px;
		max-width: min(240px, calc(100vw - 40px));
	}
	:global(.dm-fit .dm-item) {
		padding: 0 14px;
	}
	:global(.dm-item + .dm-item) {
		border-top: 1px solid var(--hair);
		border-top-left-radius: 0;
		border-top-right-radius: 0;
	}
	/* 올림 모양: 마우스처럼 올릴 수 있는 기기에서만. 강조(키보드)와 다른 옅은 모양이고 포커스 고리가 없다(Q11-700a A) */
	@media (hover: hover) {
		:global(.dm-item:hover) {
			background: color-mix(in srgb, var(--paper2) 45%, transparent);
		}
	}
	/* 눌림 모양: 줄 위에 눌려 있는 동안만 */
	:global(.dm-item.dm-pressed) {
		background: color-mix(in srgb, var(--paper2) 70%, transparent);
	}
	/* 강조: 키보드로 고른 줄 */
	:global(.dm-item[data-highlighted]) {
		background: var(--paper2);
		outline: 3px solid var(--focus);
		outline-offset: -3px;
	}
	:global(.dm-item.dm-danger) {
		color: var(--err);
	}
</style>
