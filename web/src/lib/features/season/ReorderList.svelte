<!--
  질문 한 구역의 순서 목록(#674, flows 5 "끌기는 구역 안에서만", flows 10 질문 다듬기). 만들기 2단계와 시즌 관리가 같이 쓴다.
  줄 = 부르는 쪽이 그린 질문 카드(snippet). 편집 모드(`editing`)에서만 오른쪽 ≡ 손잡이(48×48, 카드 밖)가 있고, 항목이 둘 이상이고 `enabled`일 때만이다.
  ≡ 동작은 아지트 말풍선 쓰기 시트와 같다(대표 12-17): 눌러서 들기(aria-pressed) → 놓을 줄을 누르면 그 자리, 같은 ≡를 다시 누르거나 Esc면 취소,
  ≡를 누른 채 끌기(터치는 400ms 길게 눌러도 든다), ↑↓ 한 칸(초점은 그 ≡에 남는다). 구역 밖으로는 놓이지 않는다(이 목록이 구역 하나다).
  차례를 정하는 건 부르는 쪽이다: `onmove(key, toIndex)`가 true를 돌려주면 옮긴 것이고 알림을 남긴다. false면 화면은 부르는 쪽의 목록 그대로다.
  끌기는 포인터 이벤트만 쓴다(라이브러리 없음).
  편집 모드(#675 5절): 평소 줄은 부르는 쪽이 그린 [글 ›] 버튼 하나다(손잡이 없음). `editing`이면 줄이 [−][글][≡]이 된다.
  − 는 줄 왼쪽 48×48(보이는 24 검은 원), 글은 버튼이 아니라 글이고(들린 줄이 있으면 그 자리에 놓는다), ≡ 는 오른쪽(구역 둘 이상일 때만).
  − 를 누르면 들기를 먼저 풀고 `onremove`를 부른다. 뺀 뒤 포커스·토스트는 부르는 쪽이 한다(− 는 `data-minus`로 찾는다).
-->
<script lang="ts" generics="T">
	import { tick, type Snippet } from 'svelte';
	import { createMessages as m } from './owner-messages';

	type Props = {
		items: readonly T[];
		keyOf: (item: T) => string | number;
		/** 손잡이 이름에 쓰는 질문 글 */
		labelOf: (item: T) => string;
		/** key를 구역 안 toIndex번(0부터)으로 옮긴다. 옮겼으면 true */
		onmove: (key: string | number, toIndex: number) => boolean | Promise<boolean>;
		/** false면 손잡이가 없다(공개 후·닫힘) */
		enabled?: boolean;
		/** 편집 모드: 줄이 [−][글][≡]이 된다. 평소에는 손잡이도 − 도 없다 */
		editing?: boolean;
		/** − 의 읽는 이름("{글} 빼기"). 없으면 − 가 없다 */
		removeName?: (item: T) => string;
		onremove?: (item: T) => void;
		/** 저장 중에는 손잡이를 못 누른다 */
		busy?: boolean;
		card: Snippet<[T]>;
	};
	let { items, keyOf, labelOf, onmove, enabled = true, editing = false, removeName, onremove, busy = false, card }: Props = $props();

	let lifted = $state<string | number | null>(null);
	let notice = $state('');
	let pending = $state(false);
	let listEl: HTMLUListElement | undefined = $state();
	const grips: Record<string, HTMLButtonElement | undefined> = {};
	const rowEls: Record<string, HTMLLIElement | undefined> = {};
	const idOf = (k: string | number) => String(k);

	const show = $derived(editing && enabled && items.length > 1);
	const locked = $derived(busy || pending);

	async function moveTo(key: string | number, to: number, focusGrip: boolean) {
		const from = items.findIndex((x) => keyOf(x) === key);
		if (from < 0 || to < 0 || to >= items.length || from === to || locked) return;
		pending = true;
		const moving = items.find((x) => keyOf(x) === key);
		const ok = await onmove(key, to);
		pending = false;
		if (ok && moving !== undefined) notice = m.moved(labelOf(moving), from + 1, to + 1);
		if (focusGrip) {
			await tick();
			grips[idOf(key)]?.focus();
		}
	}

	function onGripKey(key: string | number, e: KeyboardEvent) {
		suppressUntil = 0;
		if (e.key === 'Escape' && lifted !== null) {
			lifted = null;
			return;
		}
		if (locked || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
		e.preventDefault();
		const at = items.findIndex((x) => keyOf(x) === key);
		void moveTo(key, at + (e.key === 'ArrowUp' ? -1 : 1), true);
	}

	// 편집 모드가 끝나면 들린 줄도 놓는다
	$effect(() => {
		if (!editing) lifted = null;
	});

	function toggle(key: string | number) {
		if (locked) return;
		if (lifted === key) lifted = null;
		else {
			lifted = key;
			notice = '';
		}
	}

	/** 들린 줄을 누르면 그 줄 자리에 놓는다(고치기 시트를 열지 않는다) */
	function onRowClickCapture(key: string | number, e: MouseEvent) {
		if (lifted === null || !show) return;
		if (e.target instanceof Element && e.target.closest('.grip, .minus')) return;
		e.preventDefault();
		e.stopPropagation();
		const moving = lifted;
		lifted = null;
		if (moving === key) return;
		void moveTo(
			moving,
			items.findIndex((x) => keyOf(x) === key),
			true
		);
	}

	// --- 끌기·길게 누르기 ---
	type Drag = { key: string | number; dy: number; target: number; from: number };
	let drag = $state<Drag | null>(null);
	let dropped = $state<string | number | null>(null);
	let droppedTimer: ReturnType<typeof setTimeout> | undefined;
	const LONG_PRESS_MS = 400;
	const MOVE_SLOP = 8;
	/** 끌기·길게 누르기 뒤에 따라오는 click을 누르기로 세지 않는다 */
	let suppressUntil = 0;

	function onGripDown(key: string | number, e: PointerEvent) {
		if (locked || e.button !== 0) return;
		suppressUntil = 0;
		const pointerId = e.pointerId;
		const startY = e.clientY;
		const startX = e.clientX;
		const from = items.findIndex((x) => keyOf(x) === key);
		const spans = items.map((x) => {
			const rect = rowEls[idOf(keyOf(x))]?.getBoundingClientRect();
			return rect ? rect.top + rect.height / 2 : 0;
		});
		const own = spans[from] ?? 0;
		let moved = false;
		let longPressed = false;
		let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
			timer = undefined;
			if (!moved) {
				lifted = key;
				notice = '';
				longPressed = true;
			}
		}, LONG_PRESS_MS);
		const clear = () => {
			clearTimeout(timer);
			timer = undefined;
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onCancel);
		};
		const onMove = (ev: PointerEvent) => {
			if (ev.pointerId !== pointerId) return;
			const dy = ev.clientY - startY;
			if (!moved) {
				if (Math.hypot(ev.clientX - startX, dy) < MOVE_SLOP) return;
				moved = true;
				clearTimeout(timer);
				lifted = null;
			}
			const target = spans.filter((mid, k) => k !== from && mid < own + dy).length;
			drag = { key, dy, target, from };
			if (ev.cancelable) ev.preventDefault();
		};
		const finish = (ev: PointerEvent, cancel: boolean) => {
			if (ev.pointerId !== pointerId) return;
			clear();
			const d = drag;
			drag = null;
			// 길게 눌러 든 뒤 떼면 따라오는 click이 들기를 풀지 않게 한다(누른 시간과 상관없이 뗀 때 정한다)
			if (longPressed) suppressUntil = Date.now() + 600;
			if (!moved || d === null) return;
			suppressUntil = Date.now() + 600;
			if (cancel || d.target === d.from) return;
			clearTimeout(droppedTimer);
			dropped = key;
			droppedTimer = setTimeout(() => (dropped = null), 1000);
			void moveTo(key, d.target, true);
		};
		const onUp = (ev: PointerEvent) => finish(ev, false);
		const onCancel = (ev: PointerEvent) => finish(ev, true);
		window.addEventListener('pointermove', onMove, { passive: false });
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onCancel);
	}

	function onGripClick(key: string | number) {
		if (Date.now() < suppressUntil) {
			suppressUntil = 0;
			return;
		}
		toggle(key);
	}

	function onWindowKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && lifted !== null) lifted = null;
	}

	/** 이 구역 밖을 누르면 들기를 푼다. 다른 구역의 질문 카드를 눌렀으면 들기만 풀고 그 카드의 동작(고치기 시트)은 막는다 */
	function onWindowClick(e: MouseEvent) {
		if (lifted === null || !listEl || !(e.target instanceof Element) || listEl.contains(e.target)) return;
		lifted = null;
		// − 를 누른 거라면 들기만 풀고 − 의 일은 한다(포커스와 키보드 4)
		if (e.target.closest('.reorder') && !e.target.closest('.minus')) {
			e.preventDefault();
			e.stopPropagation();
		}
	}
</script>

<svelte:window onkeydown={onWindowKey} onclickcapture={onWindowClick} />

<ul class="reorder" bind:this={listEl}>
	{#each items as item, i (keyOf(item))}
		{@const key = keyOf(item)}
		<li
			bind:this={rowEls[idOf(key)]}
			class="row"
			class:lifting={drag?.key === key && drag.dy !== 0}
			class:slot={drag !== null && drag.key !== key}
			class:above={drag !== null && drag.target < drag.from && drag.target === i && drag.key !== key}
			class:below={drag !== null && drag.target > drag.from && drag.target === i && drag.key !== key}
			class:dropped={dropped === key}
			style:transform={drag?.key === key ? `translateY(${drag.dy}px)` : undefined}
			onclickcapture={(e) => onRowClickCapture(key, e)}
		>
			{#if editing}
				{#if removeName}
					<button
						type="button"
						class="minus"
						data-minus={idOf(key)}
						aria-label={removeName(item)}
						aria-disabled={locked}
						onclick={() => {
							if (locked) return;
							lifted = null;
							onremove?.(item);
						}}><span class="dot" aria-hidden="true"></span></button
					>
				{/if}
				<div class="card etext"><span class="et">{labelOf(item)}</span></div>
			{:else}
				<div class="card">{@render card(item)}</div>
			{/if}
			{#if show}
				<button
					bind:this={grips[idOf(key)]}
					type="button"
					class="grip"
					class:on={lifted === key}
					aria-label={m.handleName(labelOf(item), lifted === key)}
					aria-pressed={lifted === key}
					aria-disabled={locked}
					onclick={() => onGripClick(key)}
					onpointerdown={(e) => onGripDown(key, e)}
					onkeydown={(e) => onGripKey(key, e)}><span aria-hidden="true">≡</span></button
				>
			{:else if editing && enabled}
				<span class="spacer" aria-hidden="true"></span>
			{/if}
		</li>
	{/each}
</ul>
{#if lifted !== null}<p class="hint">{m.liftedHint}</p>{/if}
<p class="hint" role="status">{notice}</p>

<style>
	.reorder {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 4px;
		border-radius: var(--r);
		-webkit-touch-callout: none;
	}
	.card {
		flex: 1;
		min-width: 0;
		display: flex;
	}
	.card > :global(*) {
		flex: 1;
		min-width: 0;
	}
	.minus {
		flex: none;
		width: 48px;
		height: 48px;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.dot {
		position: relative;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		background: var(--ink);
	}
	.dot::after {
		content: '';
		position: absolute;
		left: 6px;
		right: 6px;
		top: 11px;
		height: 2px;
		background: #fff;
	}
	.minus:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: -3px;
	}
	.etext {
		align-items: center;
		min-height: 56px;
		padding: 10px 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: #fff;
		box-shadow: 0 3px 0 var(--ink);
	}
	.et {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--t-body);
		color: var(--ink);
	}
	.spacer {
		flex: none;
		width: 48px;
	}
	.grip {
		touch-action: none;
		user-select: none;
		flex: none;
		width: 48px;
		height: 48px;
		padding: 0;
		border: 2px solid transparent;
		border-radius: var(--r);
		background: none;
		color: var(--ink);
		font: 700 22px / 1 var(--f-body);
		cursor: grab;
	}
	.grip.on {
		border-color: var(--line);
		background: #fff3c2;
	}
	.grip:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: -3px;
	}
	.row.lifting {
		z-index: 2;
		background: var(--paper);
		box-shadow: 0 8px 0 rgb(20 20 20 / 0.35);
		outline: 3px solid #f5c842;
	}
	.row.slot {
		background: #fff9e0;
	}
	.row.dropped {
		outline: 3px solid #f5c842;
	}
	.row.above::before,
	.row.below::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		height: 4px;
		border-radius: 2px;
		background: #f5c842;
	}
	.row.above::before {
		top: -8px;
	}
	.row.below::after {
		bottom: -8px;
	}
	@media (prefers-reduced-motion: no-preference) {
		.row.lifting {
			rotate: -1.5deg;
		}
	}
	.hint {
		margin: 8px 0 0;
		font: var(--t-meta);
		color: var(--meta);
	}
	.hint:empty {
		display: none;
	}
</style>
