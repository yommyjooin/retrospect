<!--
  다이어리 답 동작 메뉴(#483, design/current/action-menu-1216.md 안 ① 다듬은 안 M-1–M-7, 열기·포커스 #700): ⋯ 옆에 붙는 작은 메뉴.
  직접 만든 menu다(2026-12-22 #700, Bits UI DropdownMenu에서 바꿈). 이유: 명세가 "손을 뗄 때 연다·미끄러져 떼면 열지 않는다·포인터로 열면 메뉴 상자에 포커스·열린 그 누르기는 닫지 않는다"인데,
  Bits UI는 눌릴 때·click에 열고 열 때 첫 줄에 포커스하며 덮개가 합성 click을 받아 닫는다. 이 네 가지를 Bits UI 안에서 뒤집는 것보다 이 규칙을 직접 쓰는 쪽이 짧고 시험이 안정한다.
  - 열기: 손가락·마우스·펜은 누르기가 끝날 때(⋯ 안에서 뗄 때) 연다. 포인터로 엶 = 포커스는 메뉴 상자(`role="menu"`), 줄 강조 없음.
    키보드(Enter·Space·↓·↑)로 엶 = 첫 줄에 포커스·강조(`data-highlighted`).
  - 닫기: 투명 덮개가 바깥 누르기를 삼킨다. 덮개는 "덮개 위에서 시작한 누르기"만 센다(손을 뗀 뒤 따라오는 합성 click은 세지 않는다). 뒤로 가기·Esc도 닫는다. 닫으면 포커스는 ⋯.
  - 줄: 같은 줄에서 누르고 뗀 click만 고른다. 미끄러져 뗀 것은 동작 없음. 키보드는 ↓↑(처음 누르면 첫 줄)·Home·End·Enter·Space.
  - 메뉴는 body로 옮겨 그린다(위치는 ⋯ 기준: 아래 우선, 아래 자리가 (메뉴 + 탭 줄)보다 작으면 위, 화면 좌우 10px 안).
  줄은 부르는 쪽이 정한다(model.ts rowsOf). 남의 답·개수는 모른다.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { diary } from './store.svelte';
	import { messages } from './messages';
	import { rowLabel, type Row } from './model';

	type Props = { answerId: string; rows: readonly Row[]; onpick: (row: Row) => void };
	let { answerId, rows, onpick }: Props = $props();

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

	// 부품이 사라지면 문서 리스너도 걷는다
	$effect(() => release);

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

	// ── 열기 ──────────────────────────────────────────────
	// 시간 짐작 없이 "누름 한 번" 단위로 본다.
	// - armed: ⋯ 위에서 시작한 누름이 아직 끝나지 않았다. 누름이 새로 시작할 때마다 다시 정한다.
	// - eatClick: ⋯ 안에서 끝난 누름은 이미 pointerup에서 처리했다. 그 누름이 만든 click(손을 뗀 뒤 따라오는 합성 click) 하나를 버린다. 표시가 새지 않게 걸려 있는 동안만 문서 캡처 리스너(다음 pointerdown·keydown·⋯ 밖으로 간 click)가 푼다.
	//   click이 안 오는 누름(iOS 길게 누름)이면 다음 누름의 시작이나 키 입력에서 풀린다. 포인터 없이 온 click(키보드·화면 읽기)은 표시가 없어 늘 처리한다.
	let armed = false;
	let eatClick = false;
	let eatWatch: AbortController | null = null;

	/** 버림 표시를 걸고, 그 누름 밖으로 새지 않게 문서 캡처 리스너를 건다. 풀리면 리스너도 걷는다 */
	function startEat() {
		release();
		eatClick = true;
		const ctl = new AbortController();
		eatWatch = ctl;
		const opts = { capture: true, signal: ctl.signal };
		// 다음 누름의 시작·키 입력, 또는 ⋯ 밖으로 간 click(열린 덮개로 간 합성 click)에서 푼다
		window.addEventListener('pointerdown', release, opts);
		window.addEventListener('keydown', release, opts);
		window.addEventListener(
			'click',
			(e) => {
				if (!(e.target instanceof Node && trigger?.contains(e.target))) release();
			},
			opts
		);
	}
	function release() {
		eatClick = false;
		eatWatch?.abort();
		eatWatch = null;
	}

	function inside(e: PointerEvent, el: HTMLElement): boolean {
		const r = el.getBoundingClientRect();
		return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
	}
	function onTriggerDown(e: PointerEvent) {
		release();
		armed = !(e.pointerType === 'mouse' && e.button !== 0);
	}
	function onTriggerUp(e: PointerEvent) {
		if (!armed || !trigger) return;
		armed = false;
		if (!inside(e, trigger)) return;
		startEat();
		void openMenu(false);
	}
	function onTriggerCancel() {
		armed = false;
		release();
	}
	function onTriggerClick() {
		if (eatClick) {
			release();
			return;
		}
		if (open) close(true);
		else void openMenu(true);
	}
	function onTriggerKey(e: KeyboardEvent) {
		release();
		if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open) {
			e.preventDefault();
			void openMenu(true);
		}
	}

	async function openMenu(byKeyboard: boolean) {
		if (open) return;
		pressed = null;
		pressRow = null;
		scrimPress = null;
		current = null;
		placed = false;
		open = true;
		await tick();
		if (!menu || !trigger) return;
		place(menu, trigger);
		placed = true;
		// 보이는 뒤에야 포커스가 간다(숨긴 요소는 포커스를 받지 않는다)
		await tick();
		if (!menu) return;
		if (byKeyboard) {
			const first = rows[0];
			if (first) focusRow(first);
			else menu.focus({ preventScroll: true });
		} else {
			menu.focus({ preventScroll: true });
		}
	}

	function place(m: HTMLElement, t: HTMLElement) {
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const tr = t.getBoundingClientRect();
		const w = Math.min(WIDTH, vw - PADDING.left - PADDING.right);
		const h = m.offsetHeight;
		const roomBelow = vh - PADDING.bottom - (tr.bottom + GAP);
		const roomAbove = tr.top - GAP - PADDING.top;
		const down = roomBelow >= h || (roomAbove < h && roomBelow >= roomAbove);
		let top = down ? tr.bottom + GAP : tr.top - GAP - h;
		top = Math.max(PADDING.top, Math.min(top, vh - PADDING.bottom - h));
		let left = tr.right - w;
		left = Math.max(PADDING.left, Math.min(left, vw - PADDING.right - w));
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
		scrimPress = null;
		if (returnFocus) trigger?.focus({ preventScroll: true });
	}

	// ── 덮개: 덮개 위에서 시작해 제자리에서 끝난 누름(탭) 하나만 닫는다 ─────
	// 누름이 시작될 때마다 앞 기록을 덮어쓴다(남는 표시 없음). 탭이 끝나면 `tapped`로 적고, 그 누름의 click에서 닫는다.
	// 닫는 일을 pointerup이 아니라 그 click에서 하는 이유: 덮개가 그 click을 받아야 덮개 밑 화면(아래 탭 등)이 그 click을 받지 않는다(M-4 "그 자리의 동작은 하지 않는다").
	// 열 때 따라오는 합성 click(포인터 기록 없음, detail > 0)은 무시한다. 포인터 없이 온 click(detail 0: 키보드·화면 읽기)만 바로 닫는다.
	/** 끌기로 보는 거리(px). 손가락·마우스가 이보다 움직이면 탭이 아니다 */
	const TAP_SLOP = 10;
	let scrimPress: { id: number; x: number; y: number; tapped: boolean } | null = null;
	function scrimPointerDown(e: PointerEvent) {
		scrimPress = { id: e.pointerId, x: e.clientX, y: e.clientY, tapped: false };
	}
	function scrimPointerUp(e: PointerEvent) {
		const p = scrimPress;
		if (!p || p.id !== e.pointerId) return;
		if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > TAP_SLOP) scrimPress = null;
		else p.tapped = true;
	}
	function scrimClick(e: MouseEvent) {
		const tapped = scrimPress?.tapped === true;
		scrimPress = null;
		if (tapped || e.detail === 0) close(true);
	}

	// ── 줄 ────────────────────────────────────────────────
	let pressRow: Row | null = null;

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
		close(row === 'leave_again');
		onpick(row);
	}
	function rowDown(row: Row) {
		pressRow = row;
		pressed = row;
	}
	function rowMove(e: PointerEvent, row: Row, el: HTMLElement) {
		if (pressed === null) return;
		pressed = inside(e, el) ? row : null;
	}
	function rowUp() {
		pressed = null;
	}
	function rowLeave(e: PointerEvent) {
		// 마우스는 줄 밖으로 나가면 눌림이 풀린다(터치는 rowMove가 자리로 본다)
		if (e.pointerType === 'mouse') pressed = null;
	}
	function rowClick(e: MouseEvent, row: Row) {
		// 같은 줄에서 누르고 뗀 click만 고른다. 포인터 없이 온 click(화면 읽기)은 그 줄을 고른다
		if (pressRow !== null && pressRow !== row) return;
		pressRow = null;
		e.preventDefault();
		select(row);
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
			// 고른 줄이 없으면 아무 일도 없다. 있으면 그 줄의 click이 아니라 여기서 고른다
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

<button
	bind:this={trigger}
	type="button"
	class="dm-more"
	aria-label={messages.actions}
	aria-haspopup="menu"
	aria-expanded={open}
	data-state={open ? 'open' : 'closed'}
	data-answer-id={answerId}
	onpointerdown={onTriggerDown}
	onpointerup={onTriggerUp}
	onpointercancel={onTriggerCancel}
	onclick={onTriggerClick}
	onkeydown={onTriggerKey}
	oncontextmenu={(e) => e.preventDefault()}
>
	<PixelIcon glyph="more" />
</button>

<svelte:window onpointerup={rowUp} onpointercancel={rowUp} onresize={replace} />

{#if open}
	<div use:portal class="dm-layer">
		<!-- 투명 덮개: 메뉴 밖 어디를 눌러도 닫히고, 눌린 자리의 동작은 하지 않는다 -->
		<div
			class="dm-scrim"
			aria-hidden="true"
			onpointerdown={scrimPointerDown}
			onpointerup={scrimPointerUp}
			onpointercancel={() => (scrimPress = null)}
			onmousedown={keepFocus}
			onwheel={() => close(true)}
			onclick={scrimClick}
		></div>
		<div
			bind:this={menu}
			class="dm-content"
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
					data-highlighted={current === row ? '' : undefined}
					onpointerdown={() => rowDown(row)}
					onpointermove={(e) => rowMove(e, row, e.currentTarget)}
					onpointerup={rowUp}
					onpointerleave={rowLeave}
					onpointercancel={rowUp}
					onclick={(e) => rowClick(e, row)}
					onfocus={() => onRowFocus(row)}
					onblur={() => onRowBlur(row)}
				>
					{rowLabel[row]}
				</div>
			{/each}
		</div>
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
		outline: 3px solid var(--cta);
		outline-offset: -3px;
	}
	/* 메뉴는 body로 옮겨 그려서 이 부품 밖 DOM이다. 덮개·메뉴·줄은 :global 없이 쓸 수 없다 */
	:global(.dm-scrim) {
		position: fixed;
		inset: 0;
		z-index: 30;
		/* 덮개 위 끌기가 뒤 화면을 밀지 않는다 */
		touch-action: none;
	}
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
		min-height: 52px;
		padding: 0 12px;
		border-radius: 8px;
		font: var(--t-row);
		cursor: pointer;
		user-select: none;
		-webkit-touch-callout: none;
		outline: none;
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
		outline: 3px solid var(--cta);
		outline-offset: -3px;
	}
	:global(.dm-item.dm-danger) {
		color: var(--err);
	}
</style>
