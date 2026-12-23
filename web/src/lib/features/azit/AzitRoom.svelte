<!--
  남의 아지트 방 화면(flows 11 "남의 아지트"·"배치 (가) 2차: 남의 아지트", design/current/azit-layout-543.md). `/azit/{닉네임}`. 로그인한 사람만.
  - 배치(#543): 머리(← + "{닉네임}의 아지트")·방(높이 고정 `--azit-room-h`, 곧 올 기념품·흐린 그림 없음)·목록 칸 머리 "함께한 시즌"·아래 탭은 제자리, 목록 영역(`ListArea`) 하나만 스크롤된다.
    방 안 주인 말풍선(#552): 받은 뒤 `bubbles`가 있으면 주인 머리 위에 보인다(`SpeechBubble` advance: 여럿이면 4초마다 돌고, 말풍선 전체가 단추 하나(이름 "{닉네임}의 말풍선. 지금 {글}", #593)다. 누르면 다음 글, 누른 뒤엔 저절로 돌지 않는다. 쓰기 시트·멈춤 배지 없음).
    불러오는 중·실패·방문 불가·빈 목록·숨김 판은 비운다. 시즌 안 화면(`SeasonView`)에는 없다.
  - 시즌 하나(첫 응답 `seasons` 1개, `next_cursor` null) = 큰 카드: 이름·공개일·점선·첫 질문 한 줄·O의 답 두 줄·"{O}의 답 보기 ›".
    질문·답은 시즌 요약 + 답 목록(`author_nickname=O`) 두 요청으로 받는다(Q11-543b A). 받는 중·실패에는 질문·답 줄 없이 둔다(오류 줄 없음).
    시즌 여럿 = 작은 카드(높이 64, 이름·공개일·›): 아지트 조회 하나만 쓴다. 카드 전체가 링크 하나(시즌 안 화면).
  - 불러오기: `limit` 50(서버 기본값). `next_cursor`가 있으면 목록 맨 아래에 글자 버튼 "더 보기"(숫자 없음). 누르면 다음 쪽을 같은 목록 끝에 붙인다.
  - 불러오는 중·실패: 방(같은 크기) + 목록 자리에 한 줄 / 한 줄 + "다시 시도하기". 방문 불가: 모든 404가 같은 한 줄 + ←, 방이 없다(이유를 말하지 않는다).
  - 서버가 `nickname`을 저장된 모양으로 준다. 주소의 닉네임은 조회 키로 맞춘다(대소문자·띄어쓰기만 달라도 같은 방).
  아래 탭은 부르는 쪽(routes)이 둔다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { AzitWire } from '#lib/api/index.js';
	import PixelDots from '#lib/ui/PixelDots.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import { bubbleEnabled } from './bubble-flag';
	import SpeechBubble from './SpeechBubble.svelte';
	import { loadAzit, loadOwnerAnswers, loadSummary } from './api';
	import KeepsakeArt from './KeepsakeArt.svelte';
	import ListArea from './ListArea.svelte';
	import { firstLines, type FirstLines } from './model';
	import { messages } from './messages';
	import { azitSeasonPath } from './path';
	import Room from './Room.svelte';

	/** `back`: 이전 화면으로(부르는 쪽이 기록 유무를 안다). `onunauthorized`: 세션이 끝났다(401) */
	let {
		nickname,
		back,
		onunauthorized,
		blocked
	}: {
		nickname: string;
		back: () => void;
		onunauthorized: () => void;
		/** 세션 확인이 실패했다(#609): 방을 받지 않고 "불러오기 실패" 줄을 그린다. 다시 시도는 세션 확인부터 */
		blocked?: { retry: () => void };
	} = $props();

	type Status = 'loading' | 'ready' | 'failed' | 'hidden';
	let status = $state<Status>(untrack(() => (blocked ? 'failed' : 'loading')));
	let azit = $state<AzitWire | null>(null);
	let seasons = $state<AzitWire['seasons']>([]);
	let next = $state<string | null>(null);
	let moreState = $state<'idle' | 'loading' | 'failed'>('idle');
	/** 불러오는 중 글은 잠깐 걸리는 일에는 띄우지 않는다 */
	let lateLoading = $state(false);

	async function first() {
		status = 'loading';
		const r = await loadAzit(nickname, null);
		if (r.kind === 'login') return onunauthorized();
		if (r.kind === 'hidden') {
			status = 'hidden';
		} else if (r.kind === 'failed') {
			status = 'failed';
		} else if (r.azit.seasons.length === 0) {
			// 판단 사이 함께한 시즌이 없어졌다: 다음 요청은 404다. 셋째 모양을 만들지 않고 방문 불가와 같게 둔다
			status = 'hidden';
		} else {
			azit = r.azit;
			bubbles = r.azit.bubbles;
			seasons = r.azit.seasons;
			next = r.azit.next_cursor;
			status = 'ready';
		}
	}
	if (!untrack(() => blocked)) void first();

	async function more() {
		if (next === null || moreState === 'loading') return;
		moreState = 'loading';
		const r = await loadAzit(nickname, next);
		if (r.kind === 'login') return onunauthorized();
		if (r.kind === 'hidden') {
			// 그사이 함께한 시즌이 없어졌다: 방문 불가와 같은 화면
			status = 'hidden';
			return;
		}
		if (r.kind === 'failed') {
			moreState = 'failed';
			return;
		}
		// 이어 받은 줄이 이미 있으면 건너뛴다(같은 시즌이 두 번 오지 않게)
		const have = new Set(seasons.map((s) => s.invite_code));
		seasons = [...seasons, ...r.azit.seasons.filter((s) => !have.has(s.invite_code))];
		next = r.azit.next_cursor;
		moreState = 'idle';
	}

	$effect(() => {
		if (status !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	// --- 큰 카드(시즌 하나)의 첫 질문·O의 답: 시즌 요약 + 답 목록. 받는 중·실패에는 줄 없이 둔다 ---
	const one = $derived(status === 'ready' && seasons.length === 1 && next === null);
	let lines = $state<FirstLines | null>(null);
	let linesFor = '';
	$effect(() => {
		const code = one ? (seasons[0]?.invite_code ?? '') : '';
		if (code === '' || code === linesFor) return;
		linesFor = code;
		untrack(() => void loadLines(code));
	});
	async function loadLines(code: string) {
		lines = null;
		// 시즌 요약과 답 목록 첫 쪽은 서로 기다리지 않는다(두 요청 동시에)
		const [summary, firstPage] = await Promise.all([loadSummary(code), loadOwnerAnswers(code, nickname, null)]);
		if (summary.kind === 'login' || firstPage.kind === 'login') return onunauthorized();
		if (summary.kind !== 'ok' || firstPage.kind !== 'ok') return;
		const items = [...firstPage.page.answers];
		let cursor = firstPage.page.next_cursor;
		while (cursor !== null) {
			const r = await loadOwnerAnswers(code, nickname, cursor);
			if (r.kind === 'login') return onunauthorized();
			if (r.kind !== 'ok') return;
			items.push(...r.page.answers);
			cursor = r.page.next_cursor;
		}
		if (linesFor === code) lines = firstLines(items, summary.summary);
	}

	/** 말풍선 판(숨김 판이면 남의 방에도 없다)과 첫 응답의 목록(다음 페이지는 목록을 바꾸지 않는다) */
	const bubblesOn = bubbleEnabled();
	let bubbles = $state<string[]>([]);

	const roomName = $derived(azit?.nickname ?? nickname);
	const visitName = (shown: string): string => messages.visitBubbleLabel(roomName, shown);
	/** 카드 읽는 이름: "{시즌 이름}, {공개일 줄}. {닉네임}의 답 보기" */
	const cardName = (s: AzitWire['seasons'][number]) =>
		`${s.title}, ${messages.revealDone(dayLabel(s.reveal_at))}. ${messages.viewAnswers(roomName)}`;
</script>

<div class="screen surface-theme">
	<BackHead label={messages.backLabel} onclick={back}>
		{#if status !== 'hidden'}<h1>{roomName}<span>{messages.roomTitleSuffix}</span></h1>{/if}
	</BackHead>
	{#if status === 'hidden'}
		<main class="gone">
			<p>{messages.notVisitable}</p>
			<button type="button" class="btn line sm" onclick={back}>{messages.back}</button>
		</main>
	{:else}
		<Room
			keepsakes={azit?.keepsakes ?? []}
			icon={azit?.icon ?? null}
			label={messages.roomArt(roomName)}
			artRole="img"
			fixed
		>
			{#if status === 'ready' && bubblesOn && bubbles.length > 0}
				<SpeechBubble texts={bubbles} tone="paper" icon={azit?.icon !== null && azit?.icon !== undefined} advance advanceLabel={visitName} reading={bubbles} />
			{/if}
		</Room>
		{#if status === 'ready'}
			<ListArea title={messages.jointSeasons}>
				{#each seasons as s (s.invite_code)}
					<div role="listitem">
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitSeasonPath가 resolve로 만든 주소(닉네임 %2F 인코딩, #512) -->
						<a class="card surface-paper" class:big={one} class:small={!one} href={azitSeasonPath(roomName, s.invite_code)} aria-label={cardName(s)}>
							<span class="top">
								<KeepsakeArt size={one ? 56 : 48} />
								<span class="tt">
									<b>{s.title}</b>
									<span class="m">{messages.revealDone(dayLabel(s.reveal_at))}</span>
								</span>
								{#if !one}<span class="chev" aria-hidden="true">›</span>{/if}
							</span>
							{#if one}
								{#if lines}
									<span class="qa">
										<span class="q">{lines.question}</span>
										{#if lines.answer !== null}<span class="a">{lines.answer}</span>{/if}
									</span>
								{/if}
								<span class="go">
									<span>{messages.viewAnswers(roomName)}</span>
									<span aria-hidden="true">›</span>
								</span>
							{/if}
						</a>
					</div>
				{/each}
				{#if next !== null}
					<button
						type="button"
						class="btn line more"
						disabled={moreState === 'loading'}
						onclick={() => void more()}>{messages.loadMore}</button
					>
				{/if}
			</ListArea>
		{:else}
			<div class="under">
				{#if status === 'failed'}
					<div class="failbox" role="alert">
						<p>{messages.roomFailedTitle}</p>
						<button type="button" class="btn line" onclick={() => (blocked ? blocked.retry() : void first())}>{commonMessages.retry}</button>
					</div>
				{:else}
					<p class="note" aria-live="polite">{#if lateLoading}{messages.loading}<PixelDots small />{/if}</p>
				{/if}
			</div>
		{/if}
	{/if}
</div>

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
	/* 어두운 바탕 위라 ← 는 흰색(#644) */
	.screen :global(.bh) {
		color: var(--on-bg);
		flex: none;
		padding: 0 var(--pad);
	}
	h1 {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--on-bg);
		text-shadow: var(--title-shadow);
		overflow-wrap: anywhere;
	}
	.gone {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		padding: 0 var(--pad);
		text-align: center;
		font: var(--t-body);
		color: var(--on-bg-sub);
	}
	/* 불러오는 중·실패: 방 아래 남는 자리(목록 영역과 같은 자리) */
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
		font: var(--t-error);
		color: var(--tx-err);
		text-align: center;
	}
	.card {
		display: flex;
		flex-direction: column;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		text-decoration: none;
	}
	.card:active {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.top {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.tt {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.35;
	}
	.tt b {
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	.m {
		font: var(--t-meta);
		color: var(--tx-meta);
	}
	/* 큰 카드 */
	.big {
		padding: 14px 14px 0;
	}
	.qa {
		display: flex;
		flex-direction: column;
		gap: 2px;
		margin-top: 12px;
		padding-top: 10px;
		border-top: 2px dotted var(--ink);
	}
	.q {
		font: var(--t-meta-strong);
		color: var(--tx-sub);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.a {
		font: var(--t-body);
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
	}
	.go {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		margin-top: 4px;
		font: var(--t-button-s);
		color: var(--link);
	}
	/* 작은 카드: 높이 64, 첫 질문·답 줄 없음 */
	.small {
		height: 64px;
		justify-content: center;
		padding: 0 14px 0 6px;
	}
	.small .tt b {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chev {
		flex: none;
		font: var(--t-title);
		color: var(--tx-meta);
	}
	.more {
		width: 100%;
	}
</style>
