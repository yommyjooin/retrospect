<!--
  질문 줄 묶음(flows 10 "질문 목록", 12-24 #737 안 A). 구역마다 줄 + 구역 끝 "＋ 질문 추가하기" 줄. 줄을 누르면 그 자리에서 열려 고치고, 왼쪽으로 밀면 단추 하나가 드러난다.
  참여자 화면(`QuestionList`)과 시즌 주인 화면(만들기 2단계·관리)이 같이 쓴다. 서버·계정·초안을 모른다: 줄(`rows`)의 종류·능력과 요청(`onadd`·`onsave`·`ondelete` 등)을 부르는 쪽이 넘긴다.
  - 줄 종류: plain(단추가 아니다), mine(참여자: 눌러 열고 밀어 지운다), locked(잠긴 내 줄), owner(주인: 줄이 가진 능력 필드를 따른다. `question-list.ts` `abilitiesOf`).
  - `open`이 false면 참여자는 읽기만 한다(보태기 닫힘). 주인 줄은 `open`을 보지 않는다. 더하기 줄은 `canAdd`(기본 `open`)가 정한다.
  - 요청은 한 번에 하나(`busy`). 실패하면 쓴 글이 칸에 남고 칸 아래에 한 줄이 선다. 열림 여부를 기기 시계로 정하지 않는다(부르는 쪽이 서버 값을 넘긴다).
  - 쓴 칸·고친 줄이 있는 채 다른 줄·더하기 줄·←를 누르면 확인 시트("고친 내용을 버릴까요?"). ←는 부르는 쪽이 `leave(then)`으로 건다.
  - 밀기는 `SwipeRow`(포인터 이벤트, 터치·펜만). 열린 줄 안에 같은 일을 하는 단추가 늘 있다(키보드·마우스·스크린리더).
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { clampQuestionText, type ContributeFail, type ContributeResult } from './contribute';
	import { contributeMessages as m } from './contribute-messages';
	import type { ZoneWire } from './manage-wire';
	import { zoneNames } from './owner-messages';
	import { abilitiesOf, applyMove, dropIndex, LONG_PRESS_MS, MOVE_SLOP, nextTicket, type ListDraft, type ListRow, type RowAction } from './question-list';
	import { ZONES } from './question-sets';
	import SwipeRow from './SwipeRow.svelte';
	import ZonePicker from './ZonePicker.svelte';

	type Props = {
		rows: readonly ListRow[];
		/** 참여자의 보태기 열림(서버 값). 주인 줄은 보지 않는다 */
		open: boolean;
		/** 더하기 줄을 두나. 기본은 `open` */
		canAdd?: boolean;
		/** 열린 줄·쓴 칸의 글(부르는 쪽이 `createListDraft()`로 만들어 들고 있는다) */
		draft: ListDraft;
		/** 더하기: 성공하면 새 질문 id. 요청 뒤 목록을 다시 받는 일까지 부르는 쪽이 끝낸 뒤 돌려준다 */
		onadd: (zone: ZoneWire, text: string) => Promise<ContributeResult>;
		onsave: (id: string, patch: { text?: string; zone?: ZoneWire }) => Promise<ContributeResult>;
		/** 지우기(확인 시트를 거친 뒤) */
		ondelete?: (id: string) => Promise<ContributeResult>;
		/** 더하기 줄·칸 단추와 30개 문장을 참여자와 다르게 쓸 때(주인 화면) */
		labels?: { addRow?: string; addRowName?: (zone: string) => string; add?: string; full?: string };
		/** 빼기: 바로 빠진다(만들기). 되돌리기 토스트·포커스는 부르는 쪽이 한다 */
		onremove?: (id: string) => void;
		/** 보관하기: 바로 보관한다(관리) */
		onarchive?: (id: string) => Promise<ContributeResult>;
		/** 같은 구역 안 toIndex번(0부터)으로 옮긴다 */
		onmove?: (id: string, toIndex: number) => Promise<ContributeResult>;
		/** 이 줄이 마지막 보이는 공개 전 질문이면 true: 확인 없이 `onlast`를 부른다(주인의 안내 시트) */
		guardLast?: (id: string) => boolean;
		onlast?: () => void;
		/** 보관·지우기·옮기기 실패를 토스트로 알린다(주인). 없으면 줄 안·목록 위 한 줄 */
		onfail?: (text: string) => void;
		/** 부르는 쪽의 요청이 가는 중이다(보관 되돌리기 등): 이 부품의 단추도 누를 수 없다("요청 중") */
		busyOutside?: boolean;
		/** 로그인이 풀린 것을 안다. 쓰던 칸에 "다시 로그인해 주세요."를 보이고, 더하기·저장은 보내지 않는다(PM 12-30) */
		signedOut?: boolean;
	};

	let { rows: sourceRows, open, canAdd, draft, onadd, onsave, ondelete, labels, onremove, onarchive, onmove, guardLast, onlast, onfail, busyOutside = false, signedOut = false }: Props = $props();
	const L = $derived({ addRow: labels?.addRow ?? m.addRow, addRowName: labels?.addRowName ?? m.addRowName, add: labels?.add ?? m.add, full: labels?.full ?? m.thirty });
	const adding = $derived(canAdd ?? open);

	const uid = $props.id();
	const GLYPH = { past: 'hourglass', present: 'sun', future: 'star' } as const;
	const MAX_VISIBLE = 30;

	// 쓴 글은 부르는 쪽이 들고 있는 `draft`에 둔다: 브라우저 뒤로(아이폰 가장자리 밀기)가 목록을 닫아도 글이 남아 다시 열면 그대로 있다
	// (SvelteKit은 얕은 기록 사이의 뒤로를 막을 수 없다). 글을 말없이 잃지 않는다. 타이머 없음
	const d = $derived(draft);
	let fieldError = $state<{ key: string; text: string } | null>(null);
	/** 목록 맨 위에 서는 한 줄(요청이 거절돼 줄이 바뀐 경우) */
	let note = $state<string | null>(null);
	/** 주인 [저장]이 거절된 까닭 한 줄(열린 줄 안). 줄의 까닭(`lockReason`)이 같은 글로 서면 그쪽이 이긴다 */
	let lockedNote = $state<{ id: string; text: string } | null>(null);
	/** 보내는 중(요청은 한 번에 하나): 목록을 닫았다 다시 열어도 이어지도록 부르는 쪽의 `draft`가 들고 있는다 */
	const busy = $derived(d.sending !== null || busyOutside);
	let revealedId = $state<string | null>(null);
	let confirm = $state<{ id: string; error: string | null } | null>(null);
	let lastSheet = $state(false);
	/** 순서 요청이 가는 동안 보이는 차례(낙관적): 응답 전 줄은 놓은 자리에 있고, 실패하면 원래 자리로 돌아간다 */
	let pendingMove = $state<{ id: string; to: number } | null>(null);
	const rows = $derived(applyMove(sourceRows, pendingMove));
	const confirmLine = $derived(confirm ? (rows.find((r) => r.id === confirm?.id)?.deleteLine ?? null) : null);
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

	// 열린 줄의 글이 잠기면(답이 달림) 칸은 저장된 글로 돌아간다. 고른 구역은 남는다
	$effect(() => {
		const r = openRow;
		if (r === null || r.kind !== 'owner') return;
		const ab = abilitiesOf(r, open);
		if (!ab.text && d.draftText !== r.text) d.draftText = r.text;
		// 구역도 저장된 값으로(구역을 더는 못 고르게 됐을 때만: question_locked에서는 고른 구역이 남는다)
		if (!ab.zone && d.draftZone !== r.zone) d.draftZone = r.zone;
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
		lockedNote = null;
		d.openId = null;
		d.addZone = null;
		d.addText = '';
		fieldError = null;
	}

	async function focusRow(id: string) {
		await tick();
		document.getElementById(`${uid}-r-${id}`)?.focus({ preventScroll: false });
	}

	/** 열린 줄·더하기 칸이 단추까지 다 보이게 스크롤한다(아래 고정 버튼은 `--rows-bottom`). 이미 다 보이면 움직이지 않는다. 키보드가 떠 있으면 글 칸이 먼저 보이게 둔다 */
	function showWhole(el: HTMLElement | null | undefined) {
		if (!el) return;
		el.scrollIntoView({ block: 'nearest' });
	}

	function openFor(r: ListRow) {
		if (drag !== null || busy || !abilitiesOf(r, open).openable) return;
		guard(() => {
			clearEdit();
			revealedId = null;
			d.openId = r.id;
			d.draftText = r.text;
			d.draftZone = r.zone;
			// 글을 고칠 수 없으면 포커스는 구역 고르기(고른 구역)로 간다(flows 10 포커스 1)
			const ab = abilitiesOf(r, open);
			void tick().then(() => {
				const box = document.getElementById(`${uid}-o-${r.id}`);
				const el = ab.text
					? document.getElementById(`${uid}-f-${r.id}`)
					: box?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
				el?.focus({ preventScroll: true });
				showWhole(box);
			});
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
		if (busy || !adding) return;
		guard(() => {
			clearEdit();
			revealedId = null;
			d.addZone = zone;
			d.addText = '';
			void tick().then(() => {
				document.getElementById(`${uid}-a-${zone}`)?.focus({ preventScroll: true });
				showWhole(document.getElementById(`${uid}-ac-${zone}`));
			});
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

	/** 목록을 떠나기 전(←·단계 이동·닫기): 버릴 것이 있으면 확인 시트를 먼저 띄우고 [버리기]면 `then`을 한다. 요청 중이면 아무 일도 없다 */
	export function leave(then: () => void) {
		if (busy) return;
		guard(then);
	}
	/** 그 줄로 포커스(요청·되돌리기 뒤 부르는 쪽이 쓴다) */
	export function focusRowById(id: string) {
		void focusRow(id);
	}
	/** 그 구역 더하기 줄로 포커스 */
	export function focusAdd(zone: ZoneWire) {
		void tick().then(() => document.getElementById(`${uid}-add-${zone}`)?.focus());
	}
	/** 요청 중인가(←·다음 같은 바깥 단추가 꺼질 때) */
	export function isBusy(): boolean {
		return busy;
	}
	/** 고친 열린 줄 또는 쓴 칸이 있나 */
	export function isDirty(): boolean {
		return dirty;
	}

	/** 거절 종류에 따라 어디에 한 줄을 낼지 정한다. 요약을 다시 받는 일은 부르는 쪽이 한다 */
	function fail(key: string, kind: ContributeFail) {
		fieldError = { key, text: m.fail(kind) };
	}

	/** 같은 문장을 다시 눌러도 화면 읽기가 다시 알리게, 뺐다가 넣는다 */
	async function sayLogIn(key: string) {
		fieldError = null;
		await tick();
		fail(key, 'unauthorized');
	}
	$effect(() => {
		const out = signedOut;
		untrack(() => {
			if (!out) {
				// 같은 계정이 다시 확인됐다: 그 문장만 지운다(글은 둔다, PM 12-30)
				if (fieldError?.text === m.fail('unauthorized')) fieldError = null;
				return;
			}
			if (d.addZone !== null && hasText(d.addText)) fail(`add:${d.addZone}`, 'unauthorized');
			else if (openRow !== null && (d.draftText.trim() !== openRow.text || d.draftZone !== openRow.zone)) fail(openRow.id, 'unauthorized');
		});
	});

	async function submitAdd() {
		const zone = d.addZone;
		if (busy || zone === null) return;
		const text = d.addText.trim();
		if (text === '') return fail(`add:${zone}`, 'invalid_text');
		if (signedOut) return void sayLogIn(`add:${zone}`);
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
		const ab = abilitiesOf(r, open);
		const text = ab.text ? d.draftText.trim() : r.text;
		if (text === '') return fail(r.id, 'invalid_text');
		const patch: { text?: string; zone?: ZoneWire } = {};
		if (ab.text && text !== r.text) patch.text = text;
		if (ab.zone && d.draftZone !== r.zone) patch.zone = d.draftZone;
		if (patch.text === undefined && patch.zone === undefined) {
			clearEdit();
			void focusRow(r.id);
			return;
		}
		if (signedOut) return void sayLogIn(r.id);
		const sentZone = ab.zone ? d.draftZone : r.zone;
		const ticket = nextTicket();
		d.sending = ticket;
		fieldError = null;
		lockedNote = null;
		note = null;
		const res = await onsave(r.id, patch);
		if (d.sending !== ticket) return;
		d.sending = null;
		if (!res.ok) {
			// 주인: 그사이 답이 달렸거나 시즌이 공개·멈췄다. 줄은 열린 채 잠긴 모양이 되고(부르는 쪽이 목록을 다시 받는다) 글 칸은 저장된 글로 돌아간다.
			// 까닭은 빨간 줄을 따로 더하지 않고 열린 줄의 까닭 한 줄 자리에 한 번만 선다. 다시 받지 못해도 보이게 이 줄이 먼저 쥔다(flows 10 문구 18·19·21)
			if (r.kind === 'owner' && (res.kind === 'locked' || res.kind === 'revealed' || res.kind === 'stopped')) {
				lockedNote = { id: r.id, text: res.kind === 'locked' ? m.lockedByAnswer : m.fail(res.kind) };
				return;
			}
			if (res.kind !== 'gone') return fail(r.id, res.kind);
			// 그 질문이 없어졌다(주인이 보관·지움): 줄이 사라졌으므로 목록 위 한 줄로 알린다
			if (d.openId === r.id) {
				d.openId = null;
				fieldError = null;
			}
			note = m.fail('gone');
			return;
		}
		if (d.openId === r.id && (!ab.text || d.draftText.trim() === text) && (!ab.zone || d.draftZone === sentZone)) clearEdit();
		void focusRow(r.id);
	}

	/** 마지막 질문 안내: 주인은 부르는 쪽 시트("시즌 지우기로"), 참여자는 이 부품의 시트 */
	function showLast() {
		if (onlast) onlast();
		else lastSheet = true;
	}

	/** 마지막 보이는 공개 전 질문이면 확인 없이 안내 시트(주인). 맞으면 true */
	function lastGuarded(id: string): boolean {
		if (!guardLast?.(id)) return false;
		revealedId = null;
		onlast?.();
		return true;
	}

	function askDelete(id: string) {
		const r = rows.find((x) => x.id === id);
		if (busy || !r || !abilitiesOf(r, open).actions.includes('delete')) return;
		if (lastGuarded(id)) return;
		revealedId = null;
		confirm = { id, error: null };
	}

	/** 빼기(만들기): 바로 빠진다. 열린 줄·밀린 줄 상태를 접고 뒤는 부르는 쪽이 한다 */
	function doRemove(id: string) {
		const r = rows.find((x) => x.id === id);
		if (busy || !r || !abilitiesOf(r, open).actions.includes('remove')) return;
		revealedId = null;
		if (d.openId === id) {
			d.openId = null;
			fieldError = null;
		}
		onremove?.(id);
	}

	/** 보관하기(관리): 바로 보관한다. 거절은 줄 안(열려 있으면) 또는 목록 위 한 줄로 알린다 */
	async function doArchive(id: string) {
		const r = rows.find((x) => x.id === id);
		if (busy || !r || !abilitiesOf(r, open).actions.includes('archive') || !onarchive) return;
		if (lastGuarded(id)) return;
		revealedId = null;
		const near = neighborOf(id);
		const ticket = nextTicket();
		d.sending = ticket;
		note = null;
		fieldError = null;
		const res = await onarchive(id);
		if (d.sending !== ticket) return;
		d.sending = null;
		if (res.ok) {
			if (d.openId === id) d.openId = null;
			await tick();
			if (near?.row) void focusRow(near.row);
			else if (near) document.getElementById(`${uid}-add-${near.zone}`)?.focus();
			return;
		}
		if (res.kind === 'last_question') showLast();
		else if (onfail) onfail(m.fail(res.kind));
		else if (d.openId === id) fieldError = { key: id, text: m.fail(res.kind) };
		else note = m.fail(res.kind);
	}

	/** 밀기 단추·열린 줄 단추가 같은 길로 온다 */
	function runAction(id: string, action: RowAction) {
		if (action === 'delete') askDelete(id);
		// 마지막 질문이면 안내 시트가 먼저다(잃는 글이 없다). 만들기는 `guardLast`가 없어 막지 않는다
		else if (lastGuarded(id)) return;
		// 고친 글이 있는 줄은 빼기·보관하기 전에 같은 "버리기" 확인을 먼저 묻는다(지우기는 지우기 확인 시트 하나가 묻는다)
		else if (action === 'remove') guard(() => doRemove(id));
		else guard(() => void doArchive(id));
	}

	/** 같은 구역 안 to번(0부터)으로 옮긴다. 줄은 열린 채 둔다. 단추로 옮겼으면 포커스는 누른 단추(자리가 끝에 닿아 단추가 없어지면 남은 쪽), 끌어 옮겼으면 그 줄 */
	async function moveTo(id: string, to: number, by: 'up' | 'down' | 'drag') {
		const r = rows.find((x) => x.id === id);
		if (busy || !r || !onmove || !abilitiesOf(r, open).movable) return;
		const same = rows.filter((x) => x.zone === r.zone);
		const at = same.findIndex((x) => x.id === id);
		if (to < 0 || to >= same.length || to === at) return;
		const ticket = nextTicket();
		d.sending = ticket;
		note = null;
		fieldError = null;
		pendingMove = { id, to };
		const sent = onmove(id, to);
		// 줄이 놓은 자리로 옮겨 그려지면 브라우저가 포커스를 놓는다: 누른 단추로 다시 돌려 요청 중에도 포커스가 남게 한다
		if (by !== 'drag') {
			await tick();
			document.getElementById(`${uid}-mv-${by}-${id}`)?.focus();
		}
		const res = await sent;
		pendingMove = null;
		if (d.sending !== ticket) return;
		d.sending = null;
		if (!res.ok) {
			const text = res.kind === 'failed' ? m.moveFail : m.fail(res.kind);
			if (onfail) onfail(text);
			else if (d.openId === id) fieldError = { key: id, text };
			else note = text;
			return;
		}
		announce = m.moved(r.text, at + 1, to + 1);
		await tick();
		const other = by === 'up' ? 'down' : 'up';
		const el = by === 'drag' ? null : (document.getElementById(`${uid}-mv-${by}-${id}`) ?? document.getElementById(`${uid}-mv-${other}-${id}`));
		if (el) el.focus();
		else void focusRow(id);
	}

	function moveBy(id: string, delta: -1 | 1) {
		const r = rows.find((x) => x.id === id);
		if (!r) return;
		const at = rows.filter((x) => x.zone === r.zone).findIndex((x) => x.id === id);
		void moveTo(id, at + delta, delta < 0 ? 'up' : 'down');
	}

	// --- 길게 눌러 끌기(터치·펜만, 같은 구역 안에서만) ---
	type Drag = { id: string; zone: ZoneWire; dy: number; from: number; target: number; height: number };
	let drag = $state<Drag | null>(null);
	/** 끌고 난 뒤 따라오는 click은 줄을 여는 일로 세지 않는다 */
	let swallowClickAfterDrag = false;

	/**
	 * 들린 줄이 있는 동안 touchmove의 기본 동작(목록 스크롤)을 막는다. 아이폰 Safari는 터치가 시작된 뒤에 단 touchmove 듣기의
	 * preventDefault를 듣지 않을 수 있어(WebKit), 목록이 화면에 있는 동안 passive: false로 미리 달아 둔다. 들리지 않았을 때는 아무것도 하지 않아
	 * 스크롤과 밀기는 그대로다. Svelte의 `on:`·`onxxx`는 touchmove를 passive로 달기 때문에 action으로 단다.
	 */
	function holdTouch(node: HTMLElement) {
		const h = (e: TouchEvent) => {
			if (drag !== null && e.cancelable) e.preventDefault();
		};
		node.addEventListener('touchmove', h, { passive: false });
		return { destroy: () => node.removeEventListener('touchmove', h) };
	}

	/** 줄을 누르고 있는(든 줄 포함) pointerId. 하나가 끌기를 맡는 동안 다른 손가락의 누름은 새 들기를 시작하지 못한다 */
	let dragPointer: number | null = null;

	function onRowDown(r: ListRow, e: PointerEvent) {
		swallowClickAfterDrag = false;
		if (dragPointer !== null || drag !== null) return;
		const ab = abilitiesOf(r, open);
		if (!ab.movable || !onmove || busy || e.pointerType === 'mouse' || e.button !== 0) return;
		// 열린 줄은 들지 않는다. 고친 것이 있으면 다른 줄도 들 수 없다(먼저 저장·접기)
		if (d.openId === r.id || dirty) return;
		const li = e.currentTarget instanceof HTMLElement ? e.currentTarget : null;
		const ul = li?.parentElement;
		if (!li || !(ul instanceof HTMLElement)) return;
		const same = rows.filter((x) => x.zone === r.zone);
		if (same.length < 2) return;
		const pointerId = e.pointerId;
		dragPointer = pointerId;
		const startX = e.clientX;
		const startY = e.clientY;
		const from = same.findIndex((x) => x.id === r.id);
		let lifted = false;
		let mids: number[] = [];
		const stopMenu = (c: Event) => c.preventDefault();
		let timer: ReturnType<typeof setTimeout> | undefined = setTimeout(() => {
			timer = undefined;
			lifted = true;
			revealedId = null;
			mids = same.map((x) => {
				const rect = ul.querySelector(`[data-li="${x.id}"]`)?.getBoundingClientRect();
				return rect ? rect.top + rect.height / 2 : 0;
			});
			const h = li.getBoundingClientRect().height + 8;
			drag = { id: r.id, zone: r.zone, dy: 0, from, target: from, height: h };
			try {
				ul.setPointerCapture(pointerId);
			} catch {
				// 이미 끝난 누름이면 잡을 수 없다: 끌기는 시작되지 않는다
			}
		}, LONG_PRESS_MS);
		li.addEventListener('contextmenu', stopMenu);
		const clear = () => {
			clearTimeout(timer);
			timer = undefined;
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', cancel);
			window.removeEventListener('keydown', key);
			if (dragPointer === pointerId) dragPointer = null;
			li.removeEventListener('contextmenu', stopMenu);
			if (ul.hasPointerCapture?.(pointerId)) ul.releasePointerCapture(pointerId);
		};
		const move = (ev: PointerEvent) => {
			if (ev.pointerId !== pointerId) return;
			const dx = ev.clientX - startX;
			const dy = ev.clientY - startY;
			if (!lifted) {
				// 들기 전에 움직이면 스크롤이거나 밀기다: 이 누름은 끌기가 아니다
				if (Math.hypot(dx, dy) >= MOVE_SLOP) clear();
				return;
			}
			if (ev.cancelable) ev.preventDefault();
			drag = { id: r.id, zone: r.zone, dy, from, target: dropIndex(mids, from, dy), height: drag?.height ?? 0 };
		};
		const finish = (cancelled: boolean) => {
			const dd = drag;
			clear();
			drag = null;
			if (!lifted) return;
			swallowClickAfterDrag = true;
			if (cancelled || dd === null || dd.target === dd.from) return;
			void moveTo(r.id, dd.target, 'drag');
		};
		const up = (ev: PointerEvent) => {
			if (ev.pointerId === pointerId) finish(false);
		};
		const cancel = (ev: PointerEvent) => {
			if (ev.pointerId === pointerId) finish(true);
		};
		const key = (ev: KeyboardEvent) => {
			if (ev.key === 'Escape') finish(true);
		};
		window.addEventListener('pointermove', move, { passive: false });
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
		window.addEventListener('keydown', key);
	}

	/** 끌고 난 뒤의 click은 아래 단추로 지나가지 않는다 */
	function dragClick(e: MouseEvent) {
		if (!swallowClickAfterDrag) return;
		swallowClickAfterDrag = false;
		if (e.detail === 0) return;
		e.preventDefault();
		e.stopPropagation();
	}

	/** 끄는 동안 다른 줄이 비켜 서는 거리(든 줄의 높이 + 간격) */
	function shiftOf(id: string, zone: ZoneWire): number {
		const g = drag;
		if (!g || g.zone !== zone || g.id === id) return 0;
		const same = rows.filter((x) => x.zone === zone);
		const i = same.findIndex((x) => x.id === id);
		if (g.target > g.from && i > g.from && i <= g.target) return -g.height;
		if (g.target < g.from && i >= g.target && i < g.from) return g.height;
		return 0;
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

	/** 시트를 닫으면 포커스는 시트를 연 단추로, 밀기로 열었으면 제자리로 돌아온 닫힌 줄로(flows 10 포커스 6) */
	function closeConfirm() {
		// 지우는 요청이 가는 중에는 닫지 못한다(닫혔는데 지워지는 일이 없게): 그대로 두기·닫기·Esc·가림막·끌어내림 모두
		if (busy) return;
		const id = confirm?.id ?? null;
		confirm = null;
		if (id !== null && d.openId !== id) void tick().then(() => focusRow(id));
	}

	async function submitDelete() {
		const c = confirm;
		if (busy || c === null) return;
		if (!ondelete) return;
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
			showLast();
		} else if (onfail) {
			confirm = null;
			onfail(m.fail(res.kind));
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

	/** 열린 줄 밖(Tab으로 나간 뒤)에서 누른 Esc도 [접기]와 같다. 시트가 떠 있으면 시트 몫이다 */
	function onWindowKey(e: KeyboardEvent) {
		swallowOutside = false;
		if (e.key === 'Escape' && !e.defaultPrevented && d.openId !== null && !document.querySelector('[role="dialog"][aria-modal="true"]')) {
			e.preventDefault();
			fold();
		}
	}

	function onRowKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && !e.defaultPrevented) {
			e.preventDefault();
			fold();
		}
	}
</script>

<div class="qrows" use:holdTouch>
	{#if note}<p class="note" role="alert">{note}</p>{/if}

		{#each byZone as g (g.zone)}
			<h2 class="zh" id="{uid}-z-{g.zone}">
				<PixelIcon glyph={GLYPH[g.zone]} />
				<span>{zoneNames[g.zone]}</span>
			</h2>
			<ul class="rows" aria-labelledby="{uid}-z-{g.zone}">
				{#each g.rows as r (r.id)}
					{@const ab = abilitiesOf(r, open)}
					<li
						class:hot={hotId === r.id}
						class:lifted={drag?.id === r.id}
						class:movable={ab.movable}
						data-li={r.id}
						style:transform={drag?.id === r.id ? `translateY(${drag.dy}px)` : shiftOf(r.id, g.zone) !== 0 ? `translateY(${shiftOf(r.id, g.zone)}px)` : undefined}
						onpointerdown={(e) => onRowDown(r, e)}
						onclickcapture={dragClick}
					>
						{#if d.openId === r.id}
							{@const reason = r.lockReason ?? (lockedNote?.id === r.id ? lockedNote.text : null)}
							<!-- 옮기기 단추는 저장된 자리 기준이다: 요청 중에 줄이 놓은 자리로 먼저 보여도 누른 단추가 사라지지 않는다(포커스가 남는다) -->
							{@const zoneCount = sourceRows.filter((x) => x.zone === r.zone).length}
							{@const at = sourceRows.filter((x) => x.zone === r.zone).findIndex((x) => x.id === r.id)}
							<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
							<div class="card openrow" id="{uid}-o-{r.id}" role="group" aria-label={m.openRowName(r.text)} onkeydown={onRowKey}>
								<label class="lbl" for="{uid}-f-{r.id}">{m.questionLabel}</label>
								<textarea
									id="{uid}-f-{r.id}"
									rows="3"
									value={d.draftText}
									readonly={!ab.text}
									aria-invalid={fieldError?.key === r.id ? 'true' : undefined}
									aria-describedby={fieldError?.key === r.id ? `${uid}-e-${r.id}` : undefined}
									oninput={(e) => {
										d.draftText = clampQuestionText(e.currentTarget.value);
										if (d.draftText !== e.currentTarget.value) e.currentTarget.value = d.draftText;
									}}
								></textarea>
								{#if reason}<p class="by lock">{reason}</p>{/if}
								{#if ab.zone}<ZonePicker bind:value={d.draftZone} label={m.zoneLabel} />{/if}
								{#if fieldError?.key === r.id}<p class="error" id="{uid}-e-{r.id}" role="alert">{fieldError.text}</p>{/if}
								<!-- 단추 자리: 시트를 여는 단추(보관하기·지우기·접기)는 오른쪽 반 칸, 저장·옮기기는 왼쪽 반 칸(#732 두 번 누름). 첫 줄 [저장] [접기], 둘째 줄 왼쪽 옮기기 오른쪽 보관하기·지우기. 보이는 차례 = Tab 차례(저장 → 접기 → 위로 → 아래로 → 보관하기 → 지우기) -->
								{#if r.archiveNote && ab.actions.includes('archive')}<p class="by">{r.archiveNote}</p>{/if}
								<div class="acts grid">
									{#if ab.text || ab.zone}
										<button type="button" class="pill go sv" disabled={busy} onclick={submitSave}>{m.save}</button>
									{/if}
									<button type="button" class="link fd" disabled={busy} onclick={fold}>{m.fold}</button>
									{#if ab.movable && zoneCount > 1}
										<span class="mv">
											{#if at > 0}
												<button type="button" class="link" id="{uid}-mv-up-{r.id}" aria-disabled={busy ? 'true' : undefined} onclick={() => moveBy(r.id, -1)}>{m.moveUp}</button>
											{/if}
											{#if at < zoneCount - 1}
												<button type="button" class="link" id="{uid}-mv-down-{r.id}" aria-disabled={busy ? 'true' : undefined} onclick={() => moveBy(r.id, 1)}>{m.moveDown}</button>
											{/if}
										</span>
									{/if}
									<span class="rt">
										{#each ab.actions as act (act)}
											<button type="button" class="link err del" disabled={busy} onclick={() => runAction(r.id, act)}>{m.actionName[act]}</button>
										{/each}
									</span>
								</div>
							</div>
						{:else if ab.openable}
							<SwipeRow
								enabled={!busy && drag === null && ab.action !== null}
								revealed={revealedId === r.id}
								onreveal={(on) => (revealedId = on ? r.id : revealedId === r.id ? null : revealedId)}
								onaction={() => ab.action && runAction(r.id, ab.action)}
								actionLabel={ab.action ? m.swipeName[ab.action] : ''}
								actionName="{r.text} {ab.action ? m.swipeName[ab.action] : ''}"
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
				<div class="card addbox" id="{uid}-ac-{g.zone}" role="group" aria-label={L.addRowName(zoneNames[g.zone])}>
					<textarea
						id="{uid}-a-{g.zone}"
						rows="3"
						aria-label={m.questionLabel}
						value={d.addText}
						readonly={!adding}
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
						{#if adding}<button type="button" class="pill go" disabled={busy} onclick={submitAdd}>{L.add}</button>{/if}
					</div>
				</div>
			{:else if adding && !full}
				<button
					type="button"
					class="addz"
					id="{uid}-add-{g.zone}"
					aria-label={L.addRowName(zoneNames[g.zone])}
					onclick={() => startAdd(g.zone)}><span aria-hidden="true">＋</span> {L.addRow}</button
				>
			{/if}
		{/each}
		{#if adding && full}<p class="thirty">{L.full}</p>{/if}
	<p class="sr-only" role="status">{announce}</p>
</div>
<svelte:window onpointerdown={outsideTap} onpointercancel={() => (swallowOutside = false)} onkeydown={onWindowKey} onclickcapture={outsideClick} />

{#if confirm}
	<Sheet size="fit" focusTitle title={m.confirmTitle} closeDisabled={busy} onclose={closeConfirm}>
		<div class="sb">
			{#if confirmLine}<p class="lead">{confirmLine}</p>{/if}
			{#if confirm.error}<p class="error" role="alert">{confirm.error}</p>{/if}
			<div class="pair">
				<button type="button" class="btn danger" aria-disabled={busy} onclick={submitDelete}>{m.del}</button>
				<button type="button" class="btn line" aria-disabled={busy ? 'true' : undefined} onclick={closeConfirm}>{m.confirmKeep}</button>
			</div>
		</div>
	</Sheet>
{:else if lastSheet}
	<Sheet size="fit" focusTitle title={m.lastTitle} onclose={() => (lastSheet = false)}>
		<div class="sb">
			<p class="lead">{m.lastLine}</p>
			<button type="button" class="btn line" onclick={() => (lastSheet = false)}>{m.lastClose}</button>
		</div>
	</Sheet>
{:else if discard}
	<Sheet size="fit" focusTitle title={m.discardTitle} onclose={() => (discard = null)}>
		<div class="sb">
			<p class="lead">{m.discardLine}</p>
			<div class="pair">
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
		</div>
	</Sheet>
{/if}

<style>
	.qrows {
		padding-bottom: 8px;
	}
	.note {
		margin-top: 4px;
		font: var(--t-error);
		color: var(--err);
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
	/* 누르면 2px 내려앉는다(system.md 3절, button.css와 같은 --btn-press-y). 밀기 덮개(.swipe)가 자르지 않게 줄(li) 전체가 내려앉는다.
	   끌어 옮기는 줄은 li의 style transform이 이긴다 */
	li:has(button.card.main:active) {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.addz:active:not(:disabled),
	.pill:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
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
	li {
		transition: transform 120ms ease-out;
	}
	/* 길게 눌러도 iOS의 글 고르기·확대경·콜아웃이 뜨지 않게: 닫힌 줄에만(열린 줄의 글 칸은 고를 수 있어야 한다) */
	li.movable .card.main {
		-webkit-touch-callout: none;
		-webkit-user-select: none;
		user-select: none;
	}
	li.lifted {
		position: relative;
		z-index: 2;
		transition: none;
		box-shadow: 0 6px 0 var(--ink);
		border-radius: 12px;
	}
	@media (prefers-reduced-motion: reduce) {
		li {
			transition: none;
		}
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
		scroll-margin-bottom: var(--rows-bottom, 16px);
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
	.acts.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 8px 12px;
		align-items: center;
	}
	.sv {
		grid-column: 1;
		grid-row: 1;
		justify-self: start;
	}
	.fd {
		grid-column: 2;
		grid-row: 1;
		justify-self: end;
	}
	.mv {
		grid-column: 1;
		grid-row: 2;
		justify-self: start;
		text-align: left;
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.rt {
		grid-column: 2;
		grid-row: 2;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 8px 12px;
	}
	.pair {
		display: flex;
		gap: 8px;
	}
	.pair .btn {
		flex: 1;
		min-width: 0;
		height: auto;
		min-height: 48px;
		white-space: normal;
		overflow-wrap: anywhere;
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
