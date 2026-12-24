<!--
  질문 목록(flows 10 "질문 목록", "참여자 보기", 12-24 #737). 구역마다 줄 + 구역 끝 "＋ 질문 더하기" 줄. 줄을 누르면 그 자리에서 열려 고치고, 왼쪽으로 밀면 "지우기".
  시즌 주인 화면이 같은 부품을 쓸 수 있게 서버·계정을 모른다: 줄(`rows`)의 종류와 요청(`onadd`·`onsave`·`ondelete`)을 부르는 쪽이 넘긴다.
  - 줄 종류: plain(단추가 아니다. 보탠 사람 줄은 보인다), mine(눌러 열고 밀어 지운다), locked(잠긴 내 줄: 단추가 아니고 잠김 한 줄).
  - `open`이 false면 읽기만 한다(보태기 닫힘): 더하기 줄·맨 위 줄·안내가 없고, 내 줄도 plain처럼 글만 보인다. 열려 있던 칸·줄은 쓴 글과 함께 남고 [취소]·[접기]만 된다.
  - 요청은 한 번에 하나(`busy`). 실패하면 쓴 글이 칸에 남고 칸 아래에 한 줄이 선다. 열림 여부를 기기 시계로 정하지 않는다(부르는 쪽이 서버 값을 넘긴다).
  - 쓴 칸·고친 줄이 있는 채 다른 줄·더하기 줄·←를 누르면 확인 시트("고친 내용을 버릴까요?").
  - 밀기는 `SwipeRow`(포인터 이벤트). 길게 눌러 끌기·보관·구역 사이 옮기기는 이 부품에 없다(참여자에게 없는 기능).
-->
<script lang="ts">
	import { tick } from 'svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { clampQuestionText, type ContributeFail, type ContributeResult } from './contribute';
	import { contributeMessages as m } from './contribute-messages';
	import type { ZoneWire } from './manage-wire';
	import { zoneNames } from './owner-messages';
	import { nextTicket, type ListDraft, type ListRow } from './question-list';
	import { ZONES } from './question-sets';
	import SwipeRow from './SwipeRow.svelte';
	import ZonePicker from './ZonePicker.svelte';

	type Props = {
		rows: readonly ListRow[];
		/** 보태기 열림(서버 값) */
		open: boolean;
		/** 맨 위 마감 한 줄. null이면 없다 */
		topLine: string | null;
		/** 열린 줄·쓴 칸의 글(부르는 쪽이 `createListDraft()`로 만들어 들고 있는다) */
		draft: ListDraft;
		onback: () => void;
		/** 더하기: 성공하면 새 질문 id. 요청 뒤 목록을 다시 받는 일까지 부르는 쪽이 끝낸 뒤 돌려준다 */
		onadd: (zone: ZoneWire, text: string) => Promise<ContributeResult>;
		onsave: (id: string, patch: { text?: string; zone?: ZoneWire }) => Promise<ContributeResult>;
		ondelete: (id: string) => Promise<ContributeResult>;
	};

	let { rows, open, topLine, draft, onback, onadd, onsave, ondelete }: Props = $props();

	const uid = $props.id();
	const GLYPH = { past: 'hourglass', present: 'sun', future: 'star' } as const;
	const MAX_VISIBLE = 30;

	// 쓴 글은 부르는 쪽이 들고 있는 `draft`에 둔다: 브라우저 뒤로(아이폰 가장자리 밀기)가 목록을 닫아도 글이 남아 다시 열면 그대로 있다
	// (SvelteKit은 얕은 기록 사이의 뒤로를 막을 수 없다). 글을 말없이 잃지 않는다. 타이머 없음
	const d = $derived(draft);
	let fieldError = $state<{ key: string; text: string } | null>(null);
	/** 목록 맨 위에 서는 한 줄(요청이 거절돼 줄이 바뀐 경우) */
	let note = $state<string | null>(null);
	/** 보내는 중(요청은 한 번에 하나): 목록을 닫았다 다시 열어도 이어지도록 부르는 쪽의 `draft`가 들고 있는다 */
	const busy = $derived(d.sending !== null);
	let revealedId = $state<string | null>(null);
	let confirm = $state<{ id: string; error: string | null } | null>(null);
	let lastSheet = $state(false);
	let discard = $state<{ then: () => void } | null>(null);
	let hotId = $state<string | null>(null);
	let announce = $state('');

	const byZone = $derived(ZONES.map((z) => ({ zone: z, rows: rows.filter((r) => r.zone === z) })));
	const full = $derived(rows.length >= MAX_VISIBLE);
	const openRow = $derived(d.openId === null ? null : (rows.find((r) => r.id === d.openId) ?? null));
	const hasText = (s: string) => s.trim() !== '';

	// 열려 있던 줄이 목록에서 사라졌다(주인이 보관·지움, 다른 기기에서 지움): 줄 상태를 접는다
	$effect(() => {
		if (d.openId !== null && openRow === null) d.openId = null;
	});

	/** 고친 열린 줄 또는 쓴 칸이 있다 */
	const dirty = $derived(
		(openRow !== null && (d.draftText.trim() !== openRow.text || d.draftZone !== openRow.zone)) || (d.addZone !== null && hasText(d.addText))
	);

	/** 버릴 것이 있으면 확인 시트를 먼저 띄우고, 없으면 바로 한다 */
	function guard(then: () => void) {
		if (dirty) discard = { then };
		else then();
	}

	function clearEdit() {
		d.openId = null;
		d.addZone = null;
		d.addText = '';
		fieldError = null;
	}

	async function focusRow(id: string) {
		await tick();
		document.getElementById(`${uid}-r-${id}`)?.focus({ preventScroll: false });
	}

	function openFor(r: ListRow) {
		if (busy || r.kind !== 'mine' || !open) return;
		guard(() => {
			clearEdit();
			revealedId = null;
			d.openId = r.id;
			d.draftText = r.text;
			d.draftZone = r.zone;
			void tick().then(() => document.getElementById(`${uid}-f-${r.id}`)?.focus());
		});
	}

	function fold() {
		if (busy) return;
		const id = d.openId;
		guard(() => {
			clearEdit();
			if (id !== null) void focusRow(id);
		});
	}

	function startAdd(zone: ZoneWire) {
		if (busy || !open) return;
		guard(() => {
			clearEdit();
			revealedId = null;
			d.addZone = zone;
			d.addText = '';
			void tick().then(() => document.getElementById(`${uid}-a-${zone}`)?.focus());
		});
	}

	function cancelAdd() {
		if (busy) return;
		const zone = d.addZone;
		guard(() => {
			clearEdit();
			if (zone !== null) void tick().then(() => document.getElementById(`${uid}-add-${zone}`)?.focus());
		});
	}

	function onBack() {
		if (busy) return;
		guard(onback);
	}

	/** 거절 종류에 따라 어디에 한 줄을 낼지 정한다. 요약을 다시 받는 일은 부르는 쪽이 한다 */
	function fail(key: string, kind: ContributeFail) {
		fieldError = { key, text: m.fail(kind) };
	}

	async function submitAdd() {
		const zone = d.addZone;
		if (busy || zone === null) return;
		const text = d.addText.trim();
		if (text === '') return fail(`add:${zone}`, 'invalid_text');
		const ticket = nextTicket();
		d.sending = ticket;
		fieldError = null;
		note = null;
		const res = await onadd(zone, text);
		// 로그아웃·계정·시즌이 바뀌어 비워졌거나 다른 요청이 이어받았으면 이 응답은 버린다
		if (d.sending !== ticket) return;
		d.sending = null;
		if (!res.ok) return fail(`add:${zone}`, res.kind);
		// 늦은 응답: 그 사이 같은 칸에 다른 글을 쓰고 있으면 그 글은 둔다(보낸 글과 지금 글이 같을 때만 비운다)
		if (d.addZone === zone && d.addText.trim() === text) clearEdit();
		hotId = res.questionId ?? null;
		announce = m.added;
		if (res.questionId) void focusRow(res.questionId);
	}

	async function submitSave() {
		const r = openRow;
		if (busy || r === null) return;
		const text = d.draftText.trim();
		if (text === '') return fail(r.id, 'invalid_text');
		const patch: { text?: string; zone?: ZoneWire } = {};
		if (text !== r.text) patch.text = text;
		if (d.draftZone !== r.zone) patch.zone = d.draftZone;
		if (patch.text === undefined && patch.zone === undefined) {
			clearEdit();
			void focusRow(r.id);
			return;
		}
		const sentZone = d.draftZone;
		const ticket = nextTicket();
		d.sending = ticket;
		fieldError = null;
		note = null;
		const res = await onsave(r.id, patch);
		if (d.sending !== ticket) return;
		d.sending = null;
		if (!res.ok) {
			if (res.kind !== 'gone') return fail(r.id, res.kind);
			// 그 질문이 없어졌다(주인이 보관·지움): 줄이 사라졌으므로 목록 위 한 줄로 알린다
			if (d.openId === r.id) {
				d.openId = null;
				fieldError = null;
			}
			note = m.fail('gone');
			return;
		}
		if (d.openId === r.id && d.draftText.trim() === text && d.draftZone === sentZone) clearEdit();
		void focusRow(r.id);
	}

	function askDelete(id: string) {
		if (busy || !open) return;
		revealedId = null;
		confirm = { id, error: null };
	}

	/** 지운 뒤 포커스: 같은 구역 다음 줄, 없으면 앞 줄, 구역이 비면 그 구역의 더하기 줄 */
	function neighborOf(id: string): { row: string | null; zone: ZoneWire } | null {
		const r = rows.find((x) => x.id === id);
		if (!r) return null;
		const same = rows.filter((x) => x.zone === r.zone);
		const at = same.findIndex((x) => x.id === id);
		const next = same[at + 1] ?? same[at - 1] ?? null;
		return { row: next?.id ?? null, zone: r.zone };
	}

	async function submitDelete() {
		const c = confirm;
		if (busy || c === null) return;
		const near = neighborOf(c.id);
		const ticket = nextTicket();
		d.sending = ticket;
		note = null;
		const res = await ondelete(c.id);
		if (d.sending !== ticket) return;
		d.sending = null;
		if (res.ok) {
			confirm = null;
			// 지운 줄이 열린 줄일 때만 접는다: 더하기 칸에 쓴 글과 다른 줄의 열림은 둔다
			if (d.openId === c.id) {
				d.openId = null;
				fieldError = null;
			}
			await tick();
			if (near?.row) void focusRow(near.row);
			else if (near) document.getElementById(`${uid}-add-${near.zone}`)?.focus();
			return;
		}
		if (res.kind === 'last_question') {
			confirm = null;
			lastSheet = true;
		} else if (res.kind === 'failed' || res.kind === 'unauthorized') {
			confirm = { id: c.id, error: m.fail(res.kind) };
		} else {
			// 답이 생김·이미 없음·보태기 닫힘: 줄이 바뀌었다(부르는 쪽이 목록을 다시 받았다). 한 줄로 알린다
			confirm = null;
			note = m.fail(res.kind);
		}
	}

	/** 밀려 드러난 줄 밖을 누르면 줄이 제자리로 돌아온다(그 줄 안의 누름은 줄 몫) */
	let swallowOutside = false;
	function outsideTap(e: PointerEvent) {
		// 앞 누름이 닫은 줄의 click이 오지 않았어도(스크롤·취소) 다음 누름을 삼키지 않는다
		swallowOutside = false;
		if (revealedId === null) return;
		const sw = e.target instanceof Element ? e.target.closest('.swipe') : null;
		if (sw?.querySelector(`[data-qid="${revealedId}"]`)) return;
		revealedId = null;
		swallowOutside = true;
	}
	/** 줄을 닫은 누름의 click은 아래 단추로 지나가지 않는다 */
	function outsideClick(e: MouseEvent) {
		if (!swallowOutside) return;
		swallowOutside = false;
		// 키보드·화면 읽기 프로그램의 click(detail 0)은 누름이 아니다: 막지 않는다
		if (e.detail === 0) return;
		e.preventDefault();
		e.stopPropagation();
	}

	function onRowKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && !e.defaultPrevented) {
			e.preventDefault();
			fold();
		}
	}
</script>

<div class="list surface-paper">
	<BackHead label={m.back} onclick={onBack} sticky disabled={busy} />
	<div class="body">
		<ScreenHead title={m.title} focusOnMount />
		{#if open}
			{#if topLine}<p class="top">{topLine}</p>{/if}
			<p class="hint">{m.hint}</p>
		{/if}
		{#if note}<p class="note" role="alert">{note}</p>{/if}

		{#each byZone as g (g.zone)}
			<h2 class="zh" id="{uid}-z-{g.zone}">
				<PixelIcon glyph={GLYPH[g.zone]} />
				<span>{zoneNames[g.zone]}</span>
			</h2>
			<ul class="rows" aria-labelledby="{uid}-z-{g.zone}">
				{#each g.rows as r (r.id)}
					<li class:hot={hotId === r.id}>
						{#if d.openId === r.id}
							{@const live = open && r.kind === 'mine'}
							<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
							<div class="card openrow" role="group" aria-label={m.openRowName(r.text)} onkeydown={onRowKey}>
								<label class="lbl" for="{uid}-f-{r.id}">{m.questionLabel}</label>
								<textarea
									id="{uid}-f-{r.id}"
									rows="3"
									value={d.draftText}
									readonly={!live}
									aria-invalid={fieldError?.key === r.id ? 'true' : undefined}
									aria-describedby={fieldError?.key === r.id ? `${uid}-e-${r.id}` : undefined}
									oninput={(e) => {
										d.draftText = clampQuestionText(e.currentTarget.value);
										if (d.draftText !== e.currentTarget.value) e.currentTarget.value = d.draftText;
									}}
								></textarea>
								{#if live}<ZonePicker bind:value={d.draftZone} label={m.zoneLabel} />{/if}
								{#if fieldError?.key === r.id}<p class="error" id="{uid}-e-{r.id}" role="alert">{fieldError.text}</p>{/if}
								<!-- Tab 순서는 저장 → 접기 → 지우기, 보이는 자리는 지우기 · 접기 저장(CSS order) -->
								<div class="acts">
									<span class="right">
										{#if live}
											<button type="button" class="pill go" disabled={busy} onclick={submitSave}>{m.save}</button>
										{/if}
										<button type="button" class="link" disabled={busy} onclick={fold}>{m.fold}</button>
									</span>
									{#if live}
										<button type="button" class="link err del" disabled={busy} onclick={() => askDelete(r.id)}>{m.del}</button>
									{/if}
								</div>
							</div>
						{:else if open && r.kind === 'mine'}
							<SwipeRow
								enabled={!busy}
								revealed={revealedId === r.id}
								onreveal={(on) => (revealedId = on ? r.id : revealedId === r.id ? null : revealedId)}
								onaction={() => askDelete(r.id)}
								actionLabel={m.del}
								actionName="{r.text} {m.del}"
							>
								<button type="button" class="card main" id="{uid}-r-{r.id}" data-qid={r.id} aria-label={m.openRowName(r.text)} onclick={() => openFor(r)}>
									<span class="tx">{r.text}</span>
									{#if r.note}<span class="by">{r.note}</span>{/if}
								</button>
							</SwipeRow>
						{:else}
							<div class="card plain" id="{uid}-r-{r.id}" data-qid={r.id} tabindex="-1">
								<span class="tx">{r.text}</span>
								{#if r.note}<span class="by">{r.note}</span>{/if}
								{#if r.kind === 'locked' && open}<span class="by lock">{m.locked}</span>{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
			{#if d.addZone === g.zone}
				<div class="card addbox" role="group" aria-label={m.addRowName(zoneNames[g.zone])}>
					<textarea
						id="{uid}-a-{g.zone}"
						rows="3"
						aria-label={m.questionLabel}
						value={d.addText}
						readonly={!open}
						aria-invalid={fieldError?.key === `add:${g.zone}` ? 'true' : undefined}
						aria-describedby={fieldError?.key === `add:${g.zone}` ? `${uid}-e-add-${g.zone}` : undefined}
						oninput={(e) => {
							d.addText = clampQuestionText(e.currentTarget.value);
							if (d.addText !== e.currentTarget.value) e.currentTarget.value = d.addText;
						}}
						onkeydown={(e) => {
							if (e.key === 'Escape') {
								e.preventDefault();
								cancelAdd();
							}
						}}
					></textarea>
					{#if fieldError?.key === `add:${g.zone}`}<p class="error" id="{uid}-e-add-{g.zone}" role="alert">{fieldError.text}</p>{/if}
					<div class="acts">
						<button type="button" class="link" disabled={busy} onclick={cancelAdd}>{m.cancel}</button>
						{#if open}<button type="button" class="pill go" disabled={busy} onclick={submitAdd}>{m.add}</button>{/if}
					</div>
				</div>
			{:else if open && !full}
				<button
					type="button"
					class="addz"
					id="{uid}-add-{g.zone}"
					aria-label={m.addRowName(zoneNames[g.zone])}
					onclick={() => startAdd(g.zone)}><span aria-hidden="true">＋</span> {m.addRow}</button
				>
			{/if}
		{/each}
		{#if open && full}<p class="thirty">{m.thirty}</p>{/if}
	</div>
	<p class="sr-only" role="status">{announce}</p>
</div>
<svelte:window onpointerdown={outsideTap} onpointercancel={() => (swallowOutside = false)} onkeydown={() => (swallowOutside = false)} onclickcapture={outsideClick} />

{#if confirm}
	<Sheet size="fit" title={m.confirmTitle} onclose={() => (confirm = null)}>
		<div class="sb">
			{#if confirm.error}<p class="error" role="alert">{confirm.error}</p>{/if}
			<button type="button" class="btn danger" aria-disabled={busy} onclick={submitDelete}>{m.del}</button>
			<button type="button" class="btn line" onclick={() => (confirm = null)}>{m.confirmKeep}</button>
		</div>
	</Sheet>
{:else if lastSheet}
	<Sheet size="fit" title={m.lastTitle} onclose={() => (lastSheet = false)}>
		<div class="sb">
			<p class="lead">{m.lastLine}</p>
			<button type="button" class="btn line" onclick={() => (lastSheet = false)}>{m.lastClose}</button>
		</div>
	</Sheet>
{:else if discard}
	<Sheet size="fit" title={m.discardTitle} onclose={() => (discard = null)}>
		<div class="sb">
			<p class="lead">{m.discardLine}</p>
			<button
				type="button"
				class="btn danger"
				onclick={() => {
					const next = discard?.then;
					discard = null;
					clearEdit();
					next?.();
				}}>{m.discard}</button
			>
			<button type="button" class="btn line" onclick={() => (discard = null)}>{m.keepEditing}</button>
		</div>
	</Sheet>
{/if}

<style>
	.list {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 10;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--paper);
		color: var(--tx);
		animation: up 220ms ease-out;
	}
	@keyframes up {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.list {
			animation: none;
		}
	}
	.body {
		padding: 0 var(--pad) 48px;
	}
	.top {
		margin-top: 12px;
		font: var(--t-body-strong);
		color: var(--ink);
	}
	.hint,
	.note {
		margin-top: 4px;
		font: var(--t-meta);
		color: var(--meta);
	}
	.note {
		color: var(--err);
		font: var(--t-error);
	}
	.zh {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 20px 0 8px;
		font: var(--t-label);
		color: var(--ink);
	}
	.rows {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 0;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
		min-height: 56px;
		padding: 10px 14px;
		border: 2px solid var(--ink);
		border-radius: 12px;
		background: var(--paper);
		color: var(--ink);
		text-align: left;
		font: var(--t-input);
	}
	button.card.main {
		cursor: pointer;
	}
	.card.plain:focus {
		outline: 2px solid var(--focus, var(--link));
		outline-offset: 2px;
	}
	.tx {
		overflow-wrap: anywhere;
	}
	.by {
		font: var(--t-meta);
		color: var(--meta);
	}
	.by.lock {
		color: var(--tx-sub);
	}
	li.hot .card {
		animation: hot 1200ms ease-out;
	}
	@keyframes hot {
		from {
			background: var(--cta-soft);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		li.hot .card {
			animation: none;
		}
	}
	.openrow,
	.addbox {
		gap: 12px;
		padding: 14px;
		background: var(--cta-soft);
	}
	.lbl {
		font: var(--t-label);
	}
	textarea {
		width: 100%;
		min-height: 88px;
		padding: 10px 12px;
		border: 2px solid var(--line);
		border-radius: 10px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-input);
		resize: none;
		overflow-wrap: anywhere;
	}
	textarea[readonly] {
		color: var(--sub);
	}
	textarea[aria-invalid='true'] {
		border-color: var(--err);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
	}
	.acts {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.del {
		order: -1;
	}
	.right {
		flex-direction: row-reverse;
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.link {
		min-width: 48px;
		min-height: 48px;
		padding: 0 10px;
		border: 0;
		background: none;
		color: var(--tx-link, var(--link));
		font: var(--t-button-s);
		text-decoration: underline;
		cursor: pointer;
	}
	.link.err {
		color: var(--err);
	}
	.pill {
		min-height: 48px;
		padding: 0 18px;
		border: 2px solid var(--ink);
		border-radius: 24px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.pill.go {
		background: var(--cta);
		color: var(--cta-ink);
	}
	button:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.addz {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 48px;
		margin-top: 8px;
		padding: 0 12px;
		border: 2px dashed var(--meta);
		border-radius: 12px;
		background: none;
		color: var(--tx-link, var(--link));
		font: var(--t-button-s);
		text-align: left;
		cursor: pointer;
	}
	.addbox {
		margin-top: 8px;
	}
	.thirty {
		margin-top: 20px;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.sb {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.danger {
		background: var(--err);
		color: #fff;
	}
	.btn.line {
		background: var(--paper);
		color: var(--ink);
	}
	.btn[aria-disabled='true'] {
		opacity: 0.6;
	}
</style>
