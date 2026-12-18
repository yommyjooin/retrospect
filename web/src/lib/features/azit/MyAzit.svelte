<!--
  내 아지트 방 화면 `/azit`(#489, flows 11 "12/25 아지트 탭 화면", design/current/azit-room-1216.md). 로그인한 사람만(부르는 쪽 routes가 확인한다). 아래 탭도 부르는 쪽이 둔다.
  방 그림(`Room`: 남의 아지트와 같은 부품. 빈 방 + 책장 + 내 사람 아이콘 + 받은 기념품) 아래에 상태 하나:
  - 불러오는 중: 한 줄 "불러오는 중…"(잠깐이면 띄우지 않는다). 방 그림은 그대로 보인다. 말풍선은 받은 뒤에 정한다.
  - 불러오지 못함: 한 줄 + "다시 시도하기". 방만 보인다. 실패를 "목록 없음"으로 보이지 않는다(기념품 없음으로 잘못 알리지 않는다).
  - 목록 없음(`keepsakes`가 비었다): 방 가운데 말풍선 한 줄 + 방 아래 버튼 둘(흰 바탕·검정 글씨). 목록 틀을 그리지 않는다.
  - 목록 있음: 방 아래 줄 목록. 곧 올 기념품은 그림을 흐리게 + 공개일 줄, 받은 기념품은 이름뿐. 방에는 받은 기념품만 놓는다.
  배치(#543): 머리·방(높이 고정 `--azit-room-h`)·목록 칸 머리·아래 탭은 제자리, 목록 영역(`ListArea`) 하나만 스크롤된다. 방 아래 자리는 상태가 달라도 같은 크기다.
  곧 올 기념품 그림은 blur(4px)(`KeepsakeArt`). 방 안 주인 말풍선 자리(#552)는 비워 둔다.
  기념품 셈은 서버가 한다(계약 azits.md `GET /me/azit`). 화면은 서버가 준 순서 그대로 그리고 `state`로 나눌 뿐 세지 않는다. 누르는 곳이 없다(12/25).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { MyAzitWire } from '#lib/api/index.js';
	import { dayLabel } from '#lib/ui/day.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import { loadMyAzit } from './api';
	import { keepsakeName } from './keepsake';
	import { messages } from './messages';
	import KeepsakeArt from './KeepsakeArt.svelte';
	import ListArea from './ListArea.svelte';
	import Room from './Room.svelte';
	import { avatarFootPoint } from './room-art';

	/** `topSignal`: 값이 바뀌면 목록 영역을 맨 위로(같은 탭을 다시 눌렀을 때, 방은 그대로) */
	let {
		oncode,
		oncreate,
		onunauthorized,
		topSignal = 0
	}: { oncode: () => void; oncreate: () => void; onunauthorized: () => void; topSignal?: number } = $props();

	type View = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; azit: MyAzitWire };
	let view = $state<View>({ kind: 'loading' });
	/** 불러오는 중 글은 잠깐 걸리는 일에는 띄우지 않는다 */
	let lateLoading = $state(false);
	/** 뒤늦게 온 이전 요청의 결과를 버린다 */
	let token = 0;

	async function load() {
		const mine = (token += 1);
		view = { kind: 'loading' };
		const res = await loadMyAzit();
		if (mine !== token) return;
		if (res.kind === 'login') onunauthorized();
		else if (res.kind === 'failed') view = { kind: 'failed' };
		else view = { kind: 'ready', azit: res.azit };
	}

	onMount(() => {
		void load();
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

	/** 말풍선 꼬리: 방 그림 배율에 맞춘 아이콘 가로 자리(Room의 아이콘과 같은 식) */
	const foot = avatarFootPoint();
</script>

<main class="screen surface-theme">
	<Room
		keepsakes={received}
		{icon}
		label={messages.myRoomArt}
		artRole="img"
		fixed
		iconLabel={messages.myIcon}
	>
		{#if empty}
			<div class="speech">
				<!-- 꼬리: 방석 위 내 사람 아이콘을 가리킨다(아이콘이 없으면 꼬리도 없다) -->
				{#if icon}<i class="tail" style:left="calc(50cqw + {foot.x - 195} * max(100cqw / 390, 100cqh / 400))" aria-hidden="true"></i>{/if}
				<p class="bubble">{messages.bubble}</p>
			</div>
		{/if}
	</Room>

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
					<button type="button" class="btn line" onclick={() => void load()}>{commonMessages.retry}</button>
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
	/* 방 가운데 말풍선: 방 그림 위, 가로 가운데. 아이콘 위쪽에서 한 줄로 */
	.speech {
		position: absolute;
		left: 0;
		right: 0;
		top: 4%;
		display: flex;
		justify-content: center;
		padding: 0 12px;
	}
	.bubble {
		position: relative;
		z-index: 1;
		width: max-content;
		max-width: 100%;
		padding: 10px 14px;
		border: 2px solid var(--ink);
		border-radius: 14px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-body-strong);
		text-align: center;
		box-shadow: 0 3px 0 var(--ink);
	}
	.tail {
		position: absolute;
		bottom: -7px;
		width: 14px;
		height: 14px;
		margin-left: -7px;
		background: var(--paper);
		border-right: 2px solid var(--ink);
		border-bottom: 2px solid var(--ink);
		transform: rotate(45deg);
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
