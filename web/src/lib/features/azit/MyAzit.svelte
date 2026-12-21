<!--
  내 아지트 방 화면 `/azit`(#489, flows 11 "12/25 아지트 탭 화면", design/current/azit-room-1216.md). 로그인한 사람만(부르는 쪽 routes가 확인한다). 아래 탭도 부르는 쪽이 둔다.
  방 그림(`Room`: 남의 아지트와 같은 부품. 빈 방 + 책장 + 내 사람 아이콘 + 받은 기념품) 아래에 상태 하나:
  - 불러오는 중: 한 줄 "불러오는 중…"(잠깐이면 띄우지 않는다). 방 그림은 그대로 보인다. 말풍선은 받은 뒤에 정한다.
  - 불러오지 못함: 한 줄 + "다시 시도하기". 방만 보인다. 실패를 "목록 없음"으로 보이지 않는다(기념품 없음으로 잘못 알리지 않는다).
  - 목록 없음(`keepsakes`가 비었다): 방 가운데 말풍선 한 줄 + 방 아래 버튼 둘(흰 바탕·검정 글씨). 목록 틀을 그리지 않는다.
  - 목록 있음: 방 아래 줄 목록. 곧 올 기념품은 그림을 흐리게 + 공개일 줄, 받은 기념품은 이름뿐. 방에는 받은 기념품만 놓는다.
  배치(#543): 머리·방(높이 고정 `--azit-room-h`)·목록 칸 머리·아래 탭은 제자리, 목록 영역(`ListArea`) 하나만 스크롤된다. 방 아래 자리는 상태가 달라도 같은 크기다.
  곧 올 기념품 그림은 blur(4px)(`KeepsakeArt`).
  말풍선 자리(#552, flows 11 "분기표: 내 아지트"): 사람 머리 위 한 자리(`SpeechBubble`). 받은 뒤에만 정한다(불러오는 중·실패는 비운다).
  - 닉네임 있음 + 내 말풍선 있음: 내 말풍선(연필 배지, 눌러 쓰기 시트). 목록이 여럿이면 4초마다 끝없이 돈다.
  - 닉네임 있음 + 목록 빔: 안내 말풍선(누르면 쓰기 시트). 기념품 목록 없음이면 ① 기념품 안내 → ② 쓰기 안내가 차례로 돈다(대표 12-19, 움직임 줄이기면 ①에서 멈춘다). 기념품이 있으면 쓰기 안내만.
  - 닉네임 짓기 전: 기념품 목록 없음일 때만 기념품 안내 하나(단추 아님, 돌지 않는다). 기념품이 있으면 아무것도 없다.
  - 숨김 판(`bubbleEnabled()` false): 말풍선·안내·시트가 없다. 기념품 목록 없음이면 기념품 안내 하나(옛 모양 그대로).
  움직이는 말풍선(내 말풍선 여럿, 안내 말풍선)에는 왼쪽 위 멈춤 배지(#593, `SpeechBubble` `pausable`). 혼자 뜬 기념품 안내는 흔들지 않고 배지도 없다.
  쓰기 시트가 열린 동안 돌기를 멈추고 닫으면 첫 글부터. 저장하면 서버가 돌려준 목록으로 그린다(다시 부르지 않는다).
  기념품 셈은 서버가 한다(계약 azits.md `GET /me/azit`). 화면은 서버가 준 순서 그대로 그리고 `state`로 나눌 뿐 세지 않는다. 누르는 곳이 없다(12/25).
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { MyAzitWire } from '#lib/api/index.js';
	import { dayLabel } from '#lib/ui/day.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import TabHead from '#lib/ui/TabHead.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { loadMyAzit } from './api';
	import { bubbleEnabled } from './bubble-flag';
	import BubbleSheet from './BubbleSheet.svelte';
	import SpeechBubble from './SpeechBubble.svelte';
	import { keepsakeName } from './keepsake';
	import { messages } from './messages';
	import KeepsakeArt from './KeepsakeArt.svelte';
	import ListArea from './ListArea.svelte';
	import Room from './Room.svelte';

	/** `topSignal`: 값이 바뀌면 목록 영역을 맨 위로(같은 탭을 다시 눌렀을 때, 방은 그대로) */
	let {
		oncode,
		oncreate,
		onunauthorized,
		topSignal = 0,
		blocked
	}: {
		oncode: () => void;
		oncreate: () => void;
		onunauthorized: () => void;
		topSignal?: number;
		/** 세션 확인이 실패했다(#609): 아지트를 받지 않고 "불러오기 실패" 줄을 그린다. 다시 시도는 세션 확인부터 */
		blocked?: { retry: () => void };
	} = $props();

	type View = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; azit: MyAzitWire };
	let view = $state<View>(untrack(() => (blocked ? { kind: 'failed' } : { kind: 'loading' })));
	/** 불러오는 중 글은 잠깐 걸리는 일에는 띄우지 않는다 */
	let lateLoading = $state(false);
	/** 뒤늦게 온 이전 요청의 결과를 버린다 */
	let token = 0;

	async function load() {
		const mine = (token += 1);
		view = { kind: 'loading' };
		savedList = null;
		const res = await loadMyAzit();
		// 401은 이 화면을 떠난 뒤에 와도 세션 소식이다: 상태만 로그아웃으로 한다(#612). 새 세션 뒤의 옛 401은 `send`가 거른다(계약 15)
		if (res.kind === 'login') onunauthorized();
		if (mine !== token) return;
		if (res.kind === 'login') return;
		if (res.kind === 'failed') view = { kind: 'failed' };
		else view = { kind: 'ready', azit: res.azit };
	}

	onMount(() => {
		if (!blocked) void load();
		return () => (token += 1);
	});

	$effect(() => {
		if (view.kind !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	const items = $derived(view.kind === 'ready' ? view.azit.keepsakes : []);
	/** 방에는 받은 기념품만 놓는다(서버 순서 그대로) */
	const received = $derived(items.filter((k) => k.state === 'received'));
	const empty = $derived(view.kind === 'ready' && items.length === 0);
	const icon = $derived(view.kind === 'ready' ? view.azit.icon : null);

	// --- 말풍선(#552) ---
	/** 판: 보통 판이면 말풍선·안내·시트가 있다. 숨김 판이면 없다 */
	const bubblesOn = bubbleEnabled();
	/** 저장 응답의 목록(서버가 정리한 값). 방을 다시 부르면 지운다 */
	let savedList = $state<string[] | null>(null);
	const named = $derived(view.kind === 'ready' && view.azit.nickname !== null);
	const bubbles = $derived(savedList ?? (view.kind === 'ready' ? view.azit.bubbles : []));
	let sheetOpen = $state(false);
	let toast = $state<string | null>(null);
	let toastKey = $state(0);

	type Spot = { texts: string[]; tone: 'paper' | 'guide'; label?: string; badge?: boolean; press: boolean; pausable?: boolean; still?: boolean } | null;
	const spot = $derived.by((): Spot => {
		if (view.kind !== 'ready') return null;
		const keepsakeGuide = { texts: [messages.bubble], tone: 'guide' as const, press: false, still: true };
		if (!bubblesOn || !named) return empty ? keepsakeGuide : null;
		const first = bubbles[0];
		if (first !== undefined) return { texts: bubbles, tone: 'paper', label: messages.bubbleEditLabel(first), badge: true, press: true, pausable: bubbles.length > 1 };
		const texts = empty ? [messages.bubble, messages.writeGuide] : [messages.writeGuide];
		return { texts, tone: 'guide', label: messages.bubbleSheetTitle, press: true, pausable: true };
	});

	function saved(list: string[]) {
		savedList = list;
		sheetOpen = false;
		toast = list.length > 0 ? messages.bubbleSaved : messages.bubbleCleared;
		toastKey += 1;
	}
</script>

<main class="screen surface-theme">
	<TabHead title={messages.myAzitTitle} />
	<Room
		keepsakes={received}
		{icon}
		label={messages.myRoomArt}
		artRole="img"
		fixed
		iconLabel={messages.myIcon}
	>
		{#if spot}
			<SpeechBubble
				texts={spot.texts}
				tone={spot.tone}
				icon={icon !== null}
				label={spot.label}
				badge={spot.badge}
				pausable={spot.pausable}
				still={spot.still}
				paused={sheetOpen}
				onpress={spot.press ? () => (sheetOpen = true) : undefined}
			/>
		{/if}
	</Room>

	{#if sheetOpen}
		<BubbleSheet
			initial={bubbles}
			onclose={() => (sheetOpen = false)}
			onsaved={saved}
			onnickname={() => {
				sheetOpen = false;
				void load();
			}}
			onunauthorized={() => {
				sheetOpen = false;
				onunauthorized();
			}}
		/>
	{/if}
	<Toast text={toast} key={toastKey} onhide={() => (toast = null)} />

	{#if view.kind === 'ready' && !empty}
		<ListArea {topSignal} title={messages.keepsakesLabel}>
			{#each items as k (`${k.object_type}-${k.year}`)}
				<div class="item surface-paper" role="listitem">
					<KeepsakeArt size={56} soon={k.state === 'upcoming'} />
					<span class="tx">
						<b>{keepsakeName(k)}</b>
						{#if k.state === 'upcoming' && k.reveal_at}
							<span class="d">{messages.upcomingLine(dayLabel(k.reveal_at))}</span>
						{/if}
					</span>
				</div>
			{/each}
		</ListArea>
	{:else}
		<div class="under">
			{#if view.kind === 'loading'}
				<p class="note" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
			{:else if view.kind === 'failed'}
				<div class="failbox" role="alert">
					<p class="note">{messages.keepsakesFailed}</p>
					<button type="button" class="btn line" onclick={() => (blocked ? blocked.retry() : void load())}>{commonMessages.retry}</button>
				</div>
			{:else if empty}
				<div class="start">
					<button type="button" class="btn line" onclick={oncode}>{messages.enterByCode}</button>
					<button type="button" class="btn line" onclick={oncreate}>{messages.newSeason}</button>
				</div>
			{/if}
		</div>
	{/if}
</main>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
		padding-bottom: calc(var(--tab-h) + env(safe-area-inset-bottom, 0px));
		background: var(--bg);
		color: var(--on-bg);
		--tx: var(--on-bg);
	}
	/* 목록 없음·불러오는 중·실패: 방 아래 남는 자리(목록 영역과 같은 자리) */
	.under {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 20px var(--pad) 12px;
	}
	.note {
		min-height: 24px;
		font: var(--t-body);
		color: var(--on-bg-sub);
		text-align: center;
	}
	.failbox {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.failbox .note {
		color: var(--tx-err);
		font: var(--t-error);
	}
	.start {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.item {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 64px;
		padding: 8px 14px 8px 8px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow);
	}
	.tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.tx b {
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	.d {
		font: var(--t-meta);
		color: var(--tx-meta);
	}
</style>
