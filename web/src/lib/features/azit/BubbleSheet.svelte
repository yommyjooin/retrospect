<!--
  아지트 말풍선 쓰기 시트(#552, flows 11 "쓰기 시트", design/current/azit-bubble-552.md, 문구 azit-bubble-copy.md 1–4·6절). 내 아지트에서만 연다.
  - 칸 = 부르는 쪽이 준 저장된 목록(`initial`). 비었으면 빈 칸 하나(초점). 칸마다 입력·× 지우기(빈 칸에는 없음)·≡ 옮기기(칸이 둘 이상일 때)·12/20.
  - 20자는 정리한 값의 코드 포인트로 센다. 넘기려 하면 입력이 멈춘다(붙여 넣기는 앞 20자). 넘었다는 글을 띄우지 않는다.
  - 순서(대표 12-17): ≡를 눌러 끌기(바로 들린다, 시트 밖에서 놓으면 취소), 칸 바깥 여백을 400ms 길게 눌러 들고 끌기(입력칸·단추 위에서는 시작하지 않는다),
    키보드 ↑↓ 한 칸, 끌지 않는 길: ≡를 눌러 들고 놓을 칸의 ≡를 누른다(다시 누르면 취소). 끌기는 포인터 이벤트만 쓴다(라이브러리 없음).
  - 저장: 빈 칸을 뺀 목록 전체를 한 번에 보낸다. 바뀐 것이 없으면 보내지 않고 닫는다. 닫기·Esc는 묻지 않고 버린다. 고친 글을 기기에 남기지 않는다.
  - 저장 중: 단추 "저장 중", 칸·단추 모두 못 누른다. 오류는 시트 안 한 줄에 쓰고 글은 남는다(자동으로 다시 보내지 않는다).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { bindAccount } from '#lib/features/auth/index.js';
	import { saveBubbles } from './api';
	import { BUBBLE_LEN, BUBBLE_MAX, bubbleLength, cleanBubble, acceptBubbleInput } from './bubble-text';
	import { bubbleNth, messages as m } from './messages';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';

	type Props = {
		/** 저장된 목록(화면이 마지막으로 받은 값) */
		initial: readonly string[];
		onclose: () => void;
		/** 저장 성공: 서버가 정리해 돌려준 목록 */
		onsaved: (bubbles: string[]) => void;
		/** 409 nickname_required: 시트를 닫고 방을 다시 부른다 */
		onnickname: () => void;
		/** 401 */
		onunauthorized: () => void;
	};
	let { initial, onclose, onsaved, onnickname, onunauthorized }: Props = $props();
	// 이 화면·시트를 연 계정(#755). 쓰기는 이 계정으로만 보낸다
	const account = bindAccount();

	type Row = { id: number; text: string };
	let nextId = 0;
	const fresh = (text = ''): Row => ({ id: (nextId += 1), text });
	// 시트가 열리는 순간의 저장된 목록으로 칸을 만든다(이 값은 시트가 사는 동안 바뀌지 않는다)
	// svelte-ignore state_referenced_locally
	const saved = [...initial];
	let rows = $state<Row[]>(saved.length > 0 ? saved.map((t) => fresh(t)) : [fresh()]);
	let busy = $state(false);
	let error = $state<'filtered' | 'failed' | null>(null);
	/** 들어 올린 칸(≡를 눌렀다) */
	let lifted = $state<number | null>(null);
	let notice = $state('');

	const inputs: Record<number, HTMLInputElement | undefined> = {};
	const grips: Record<number, HTMLButtonElement | undefined> = {};

	const nth = (i: number) => bubbleNth[i] ?? '';

	// Sheet이 열 때 닫기 단추에 초점을 두므로, 빈 목록이면 그 뒤에 첫 칸으로 옮긴다
	if (saved.length === 0) {
		const id = rows[0]?.id ?? 0;
		void tick().then(() => inputs[id]?.focus());
	}

	function oninput(row: Row, e: Event & { currentTarget: HTMLInputElement }) {
		const el = e.currentTarget;
		const prev = row.text;
		const next = el.value;
		const type = e instanceof InputEvent ? e.inputType : '';
		// 붙여 넣기·끌어 놓기·한 번에 여러 글자가 들어온 입력은 앞 20자만 남긴다. 글자 하나를 더한 입력은 20자를 넘으면 받지 않는다
		const pasted = type.includes('Paste') || type === 'insertFromDrop' || [...next].length - [...prev].length > 1;
		const accepted = acceptBubbleInput(prev, next, pasted);
		if (accepted !== next) {
			const caret = el.selectionStart ?? next.length;
			el.value = accepted;
			// 받지 않은 입력은 커서를 그 입력 앞에 둔다(가운데 글자 넣기가 끝으로 튀지 않는다)
			const back = accepted === prev ? Math.max(0, caret - (next.length - prev.length)) : accepted.length;
			el.setSelectionRange(back, back);
		}
		row.text = accepted;
		error = null;
	}

	async function add() {
		if (rows.length >= BUBBLE_MAX || busy) return;
		const row = fresh();
		rows.push(row);
		await tick();
		inputs[row.id]?.focus();
	}

	async function remove(id: number) {
		if (busy) return;
		const at = rows.findIndex((r) => r.id === id);
		rows.splice(at, 1);
		if (lifted === id) lifted = null;
		if (rows.length === 0) rows.push(fresh());
		error = null;
		await tick();
		const near = rows[Math.min(at, rows.length - 1)];
		if (near) inputs[near.id]?.focus();
	}

	/** 칸 id를 to번 자리로 옮긴다 */
	async function moveTo(id: number, to: number, focusGrip: boolean) {
		const from = rows.findIndex((r) => r.id === id);
		if (from < 0 || to < 0 || to >= rows.length || from === to) return;
		const [row] = rows.splice(from, 1);
		if (row) rows.splice(to, 0, row);
		notice = m.bubbleMoved(nth(from), nth(to));
		if (focusGrip) {
			await tick();
			grips[id]?.focus();
		}
	}

	function onGripKey(id: number, e: KeyboardEvent) {
		if (busy || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
		e.preventDefault();
		const at = rows.findIndex((r) => r.id === id);
		void moveTo(id, at + (e.key === 'ArrowUp' ? -1 : 1), true);
	}

	function onGrip(id: number) {
		if (busy) return;
		if (lifted === null) {
			lifted = id;
			notice = '';
		} else if (lifted === id) {
			lifted = null;
		} else {
			const target = rows.findIndex((r) => r.id === id);
			const moving = lifted;
			lifted = null;
			void moveTo(moving, target, true);
		}
	}

	// --- 끌기·길게 누르기(포인터) ---
	type Drag = { id: number; dy: number; target: number; from: number };
	let drag = $state<Drag | null>(null);
	/** 방금 옮긴 칸(금색 테두리가 1초 남는다) */
	let dropped = $state<number | null>(null);
	let droppedTimer: ReturnType<typeof setTimeout> | undefined;
	const rowEls: Record<number, HTMLLIElement | undefined> = {};
	const LONG_PRESS_MS = 400;
	const MOVE_SLOP = 8;
	/** 끌기로 끝난 뒤 따라오는 click을 누르기로 세지 않는다 */
	let suppressClick = false;

	/** 포인터로 칸 id를 끌기 시작한다. 이 뒤로 window가 움직임·떼기를 듣는다 */
	function startDrag(id: number, pointerId: number, startY: number, fromGrip: boolean, pending: boolean) {
		const from = rows.findIndex((r) => r.id === id);
		const spans = rows.map((r) => {
			const rect = rowEls[r.id]?.getBoundingClientRect();
			return { id: r.id, mid: rect ? rect.top + rect.height / 2 : 0 };
		});
		const own = spans[from]?.mid ?? 0;
		/** 끌기로 인정하는 움직임(≡에서 누르기만 한 것은 누르기 길로 남긴다) */
		let moved = !pending;
		if (!pending) drag = { id, dy: 0, target: from, from };
		const onMove = (e: PointerEvent) => {
			if (e.pointerId !== pointerId) return;
			const dy = e.clientY - startY;
			if (!moved) {
				if (Math.abs(dy) < 4) return;
				moved = true;
				lifted = null;
			}
			const center = own + dy;
			const target = spans.filter((x, k) => k !== from && x.mid < center).length;
			drag = { id, dy, target, from };
			if (e.cancelable) e.preventDefault();
		};
		const finish = (e: PointerEvent, cancel: boolean) => {
			if (e.pointerId !== pointerId) return;
			window.removeEventListener('pointermove', onMove);
			window.removeEventListener('pointerup', onUp);
			window.removeEventListener('pointercancel', onCancel);
			const d = drag;
			drag = null;
			if (!moved || d === null) return;
			suppressClick = true;
			const dialog = rowEls[id]?.closest('[role=dialog]')?.getBoundingClientRect();
			const inside =
				dialog !== undefined && e.clientX >= dialog.left && e.clientX <= dialog.right && e.clientY >= dialog.top && e.clientY <= dialog.bottom;
			if (cancel || !inside || d.target === d.from) return;
			clearTimeout(droppedTimer);
			dropped = id;
			droppedTimer = setTimeout(() => (dropped = null), 1000);
			void moveTo(id, d.target, fromGrip);
		};
		const onUp = (e: PointerEvent) => finish(e, false);
		const onCancel = (e: PointerEvent) => finish(e, true);
		window.addEventListener('pointermove', onMove, { passive: false });
		window.addEventListener('pointerup', onUp);
		window.addEventListener('pointercancel', onCancel);
	}

	function onGripDown(id: number, e: PointerEvent) {
		if (busy || e.button !== 0) return;
		startDrag(id, e.pointerId, e.clientY, true, true);
	}

	function onGripClick(id: number) {
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		onGrip(id);
	}

	/** 칸 바깥 여백을 400ms 누르면 들린다. 입력칸·단추 위에서는 시작하지 않는다 */
	function onRowDown(id: number, e: PointerEvent & { currentTarget: HTMLLIElement }) {
		if (busy || e.button !== 0 || (e.target instanceof Element && e.target.closest('input, button'))) return;
		const li = e.currentTarget;
		const { pointerId, clientX, clientY } = e;
		const y = clientY;
		const x = clientX;
		const cleanup = () => {
			clearTimeout(timer);
			window.removeEventListener('pointermove', watch);
			window.removeEventListener('pointerup', cleanup);
			window.removeEventListener('pointercancel', cleanup);
		};
		const watch = (ev: PointerEvent) => {
			if (ev.pointerId !== pointerId) return;
			if (Math.hypot(ev.clientX - x, ev.clientY - y) > MOVE_SLOP) cleanup();
		};
		const timer = setTimeout(() => {
			cleanup();
			lifted = null;
			// 들린 채 손가락을 움직여도 화면이 스크롤되지 않게 한다(터치 시작 때 정한 touch-action은 바꿀 수 없어 touchmove를 막는다)
			const stop = (ev: TouchEvent) => ev.cancelable && ev.preventDefault();
			li.addEventListener('touchmove', stop, { passive: false });
			const off = () => {
				li.removeEventListener('touchmove', stop);
				window.removeEventListener('pointerup', off);
				window.removeEventListener('pointercancel', off);
			};
			window.addEventListener('pointerup', off);
			window.addEventListener('pointercancel', off);
			startDrag(id, pointerId, y, false, false);
		}, LONG_PRESS_MS);
		window.addEventListener('pointermove', watch);
		window.addEventListener('pointerup', cleanup);
		window.addEventListener('pointercancel', cleanup);
	}

	function close() {
		if (!busy) onclose();
	}

	const cleaned = $derived(rows.map((r) => cleanBubble(r.text)).filter((t) => t !== ''));
	const unchanged = $derived(cleaned.length === saved.length && cleaned.every((t, i) => t === saved[i]));

	async function save() {
		if (busy) return;
		if (unchanged) return onclose();
		busy = true;
		error = null;
		const res = await saveBubbles(cleaned, account);
		if (res.kind === 'ok') return onsaved(res.bubbles);
		busy = false;
		if (res.kind === 'login') return onunauthorized();
		if (res.kind === 'nickname_required') return onnickname();
		error = res.kind === 'invalid_bubble' ? 'filtered' : 'failed';
	}

	const liftedIndex = $derived(lifted === null ? -1 : rows.findIndex((r) => r.id === lifted));
</script>

<Sheet title={m.bubbleSheetTitle} size="fit" onclose={close} closeDisabled={busy}>
	<p class="sub">{m.bubbleSheetSub}</p>
	<ul class="rows">
		{#each rows as row, i (row.id)}
			{@const len = bubbleLength(row.text)}
			<li
				bind:this={rowEls[row.id]}
				class="row"
				class:lifting={drag?.id === row.id && drag.dy !== 0}
				class:slot={drag !== null && drag.id !== row.id}
				class:above={drag !== null && drag.target < drag.from && drag.target === i && drag.id !== row.id}
				class:below={drag !== null && drag.target > drag.from && drag.target === i && drag.id !== row.id}
				class:dropped={dropped === row.id}
				style:transform={drag?.id === row.id ? `translateY(${drag.dy}px)` : undefined}
				onpointerdown={(e) => onRowDown(row.id, e)}
			>
				<div class="line">
					<div class="box">
						<!-- eslint-disable no-restricted-syntax -- 자리표시자는 빈 칸 글이다(문구 2절 "하고 싶은 말", 대표 확인 12-17). 칸 이름은 aria-label이 따로 맡는다 -->
						<input
							bind:this={inputs[row.id]}
							class="in"
							type="text"
							value={row.text}
							aria-label={m.bubbleFieldName(nth(i))}
							placeholder={m.bubblePlaceholder}
							autocomplete="off"
							disabled={busy}
							oninput={(e) => oninput(row, e)}
						/>
						<!-- eslint-enable no-restricted-syntax -->
						{#if row.text !== ''}
							<button type="button" class="x" aria-label={m.bubbleRemove(nth(i))} disabled={busy} onclick={() => void remove(row.id)}>
								<span class="xg"><PixelIcon glyph="close" /></span>
							</button>
						{/if}
					</div>
					{#if rows.length > 1}
						<button
							bind:this={grips[row.id]}
							type="button"
							class="grip"
							class:on={lifted === row.id}
							aria-label={lifted === row.id ? m.bubbleLifted(nth(i)) : m.bubbleMove(nth(i))}
							aria-pressed={lifted === row.id}
							disabled={busy}
							onclick={() => onGripClick(row.id)}
							onpointerdown={(e) => onGripDown(row.id, e)}
							onkeydown={(e) => onGripKey(row.id, e)}><span aria-hidden="true">≡</span></button
						>
					{/if}
				</div>
				<span class="count" class:full={len >= BUBBLE_LEN} aria-hidden="true">{len}/{BUBBLE_LEN}</span>
			</li>
		{/each}
	</ul>
	{#if rows.length < BUBBLE_MAX}
		<button type="button" class="add" disabled={busy} onclick={() => void add()}>{m.bubbleAdd}</button>
	{/if}
	{#if rows.length > 1}<p class="hint">{m.bubbleOrderHint}</p>{/if}
	{#if liftedIndex >= 0}<p class="hint">{m.bubbleLifted(nth(liftedIndex))}</p>{/if}
	<p class="hint" role="status">{notice}</p>
	{#if error !== null}
		<p class="err" role="alert">{error === 'filtered' ? m.bubbleFiltered : m.bubbleSaveFailed}</p>
	{/if}
	{#snippet foot()}
		<button type="button" class="save" aria-busy={busy} disabled={busy} onclick={() => void save()}>
			{busy ? m.bubbleSaving : m.bubbleSave}
		</button>
	{/snippet}
</Sheet>

<style>
	.sub {
		margin: 0 0 12px;
		font: var(--t-body);
		font-size: var(--fs-2);
		color: var(--sub);
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.line {
		display: flex;
		align-items: flex-start;
		gap: 6px;
	}
	.box {
		position: relative;
		flex: 1;
		min-width: 0;
	}
	.in {
		display: block;
		box-sizing: border-box;
		width: 100%;
		height: var(--input-h);
		padding: 0 54px 0 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		/* 16px 이상: iOS가 초점에서 화면을 키우지 않는다 */
		font: 400 16px / 1.3 var(--f-body);
	}
	.in::placeholder {
		color: var(--meta);
	}
	.in:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 1px;
	}
	.in:disabled {
		color: var(--sub);
	}
	/* × : 칸 안 오른쪽, 누르는 영역 48×48 */
	.x {
		position: absolute;
		top: 4px;
		right: 2px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.xg :global(svg) {
		width: 22px;
		height: 22px;
	}
	.x:focus-visible,
	.grip:focus-visible,
	.add:focus-visible,
	.save:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: -3px;
	}
	/* ≡ : 칸 밖 오른쪽, 48×48 */
	.row {
		position: relative;
		border-radius: var(--r);
		/* 끄는 동안 줄이 손가락을 따라 움직인다 */
		-webkit-touch-callout: none;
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
	.grip {
		touch-action: none;
		flex: none;
		width: 48px;
		height: 48px;
		margin-top: 4px;
		padding: 0;
		border: 2px solid transparent;
		border-radius: var(--r);
		background: none;
		color: var(--ink);
		font: 700 22px / 1 var(--f-body);
		cursor: pointer;
	}
	.grip.on {
		border-color: var(--line);
		background: #fff3c2;
	}
	.count {
		display: block;
		margin: 2px 4px 0;
		font: var(--t-meta);
		color: var(--meta);
		text-align: right;
	}
	.count.full {
		font-weight: 700;
		color: var(--ink);
	}
	.add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: 52px;
		margin-top: 12px;
		border: 2px dashed var(--line);
		border-radius: var(--r);
		background: none;
		color: var(--ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.add:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.hint {
		margin: 12px 0 0;
		font: var(--t-note);
		color: var(--tx-sub);
	}
	.hint:empty {
		display: none;
	}
	.err {
		margin: 12px 0 0;
		font: var(--t-error);
		color: var(--err);
	}
	.save {
		width: 100%;
		min-height: 52px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		cursor: pointer;
	}
	.save:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.save:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
</style>
