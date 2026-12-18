<!--
  아지트 말풍선 쓰기 시트(#552, flows 11 "쓰기 시트", design/current/azit-bubble-552.md, 문구 azit-bubble-copy.md 1–4·6절). 내 아지트에서만 연다.
  - 칸 = 부르는 쪽이 준 저장된 목록(`initial`). 비었으면 빈 칸 하나(초점). 칸마다 입력·× 지우기(빈 칸에는 없음)·≡ 옮기기(칸이 둘 이상일 때)·12/20.
  - 20자는 정리한 값의 코드 포인트로 센다. 넘기려 하면 입력이 멈춘다(붙여 넣기는 앞 20자). 넘었다는 글을 띄우지 않는다.
  - 순서: ≡에서 ↑↓ 키로 한 칸, 또는 ≡를 눌러 들고 놓을 칸의 ≡를 누른다(다시 누르면 취소). 끌기는 아직 없다(보고에 적음).
  - 저장: 빈 칸을 뺀 목록 전체를 한 번에 보낸다. 바뀐 것이 없으면 보내지 않고 닫는다. 닫기·Esc는 묻지 않고 버린다. 고친 글을 기기에 남기지 않는다.
  - 저장 중: 단추 "저장 중", 칸·단추 모두 못 누른다. 오류는 시트 안 한 줄에 쓰고 글은 남는다(자동으로 다시 보내지 않는다).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { saveBubbles } from './api';
	import { BUBBLE_LEN, BUBBLE_MAX, bubbleLength, cleanBubble, fitBubble } from './bubble-text';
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
		const fitted = fitBubble(el.value);
		if (fitted !== el.value) el.value = fitted;
		row.text = fitted;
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
		const res = await saveBubbles(cleaned);
		if (res.kind === 'ok') return onsaved(res.bubbles);
		busy = false;
		if (res.kind === 'login') return onunauthorized();
		if (res.kind === 'nickname_required') return onnickname();
		error = res.kind === 'invalid_bubble' ? 'filtered' : 'failed';
	}

	const liftedIndex = $derived(lifted === null ? -1 : rows.findIndex((r) => r.id === lifted));
</script>

<Sheet title={m.bubbleSheetTitle} tall onclose={close} closeDisabled={busy}>
	<p class="sub">{m.bubbleSheetSub}</p>
	<ul class="rows">
		{#each rows as row, i (row.id)}
			{@const len = bubbleLength(row.text)}
			<li class="row">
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
							onclick={() => onGrip(row.id)}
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
		height: 56px;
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
	.grip {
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
	.hint {
		margin: 12px 0 0;
		font: var(--t-meta);
		color: var(--meta);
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
		box-shadow: var(--shadow);
		cursor: pointer;
	}
	.save:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
</style>
