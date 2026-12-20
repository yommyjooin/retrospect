<!--
  시즌 탭(web-client.md 1-2 `/seasons`, flows 14, design/current/flow-14-season-tab.md 14-1–14-4, 이슈 #260).
  위: 제목 "시즌" + 버튼 둘(주 "새 시즌 만들기", 보조 "초대 코드로 들어가기"). 로딩·실패 중에도 쓸 수 있다.
  아래(상태 하나): 불러오는 중(점 셋, role=status aria-busy, 카드 모양 없음) / 불러오지 못함(role=alert + "다시 시도하기") /
  빈 상태(눈 마당 + 트리 + 말풍선) / "참여 중" 카드 목록(공개일 가까운 순, 카드 = 링크 하나).
  숫자(남은 날·사람 수·답 수·시즌 수)는 그리지 않는다. 닫힌 시즌(`closed`)은 칩 "닫힘"(점선 테두리, #360). 401은 onunauthorized(웹 첫 주소로).
  여러 페이지 중 하나라도 실패하면 받은 카드를 버리고 실패 화면. 다시 시도는 첫 페이지부터(PM 정리 13).
  아래 탭 바는 라우트가 얹는다(이 화면은 탭 높이만큼 아래를 비운다).
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { sessionEpoch } from '#lib/features/auth/index.js';
	import { resolve } from '$app/paths';
	import { CENTER_Y, cssY } from '#lib/scene/layout/index.js';
	import { Scene, type SceneGeom, type SceneInput } from '#lib/scene/index.js';
	import TabHead from '#lib/ui/TabHead.svelte';
	import { commonMessages, type LoadFailure } from '#lib/ui/messages.js';
	import { cardLabel, chipText, CLOSED_CHIP, loadSeasonList, OWNER_CHIP, type SeasonCard } from './list';
	import { messages } from './messages';

	let {
		oncreate,
		oncode,
		onunauthorized,
		blocked
	}: {
		oncreate: () => void;
		oncode: () => void;
		onunauthorized: () => void;
		/** 세션 확인이 실패했다(#609): 목록을 받지 않고 "목록 받기 실패"를 그린다. 다시 시도는 세션 확인부터 */
		blocked?: { retry: () => void };
	} = $props();

	type View = { kind: 'loading' } | { kind: 'failed'; reason: LoadFailure } | { kind: 'ready'; cards: SeasonCard[] };
	let view = $state<View>(untrack(() => (blocked ? { kind: 'failed', reason: 'no_response' } : { kind: 'loading' })));
	/** 뒤늦게 온 이전 요청의 결과를 버린다 */
	let token = 0;

	async function load() {
		const mine = (token += 1);
		view = { kind: 'loading' };
		const epoch = sessionEpoch();
		const res = await loadSeasonList();
		// 401은 이 화면을 떠난 뒤에 와도 세션 소식이다: 상태만 로그아웃으로 한다(#612). 다만 보낸 뒤 새 세션이 생겼으면 옛 세션의 401이라 알리지 않는다(계약 15)
		if (res.kind === 'unauthorized' && epoch === sessionEpoch()) onunauthorized();
		if (mine !== token) return;
		if (res.kind === 'unauthorized') return;
		if (res.kind === 'failed') view = { kind: 'failed', reason: res.reason };
		else view = { kind: 'ready', cards: res.cards };
	}

	onMount(() => {
		if (!blocked) void load();
		return () => (token += 1);
	});

	const EMPTY_SCENE: SceneInput = { colorTheme: 'night', phase: 'before_reveal', people: [] };
	const href = (code: string) => resolve('/i/[code]', { code });
</script>

<main class="tab surface-theme">
	<TabHead title={messages.tab.title} />
	<div class="acts">
		<button type="button" class="btn primary" onclick={oncreate}>
			<svg width="20" height="20" viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false"
				><path d="M3 0h1v7H3zM0 3h7v1H0z" fill="currentColor" /></svg
			>{messages.newSeason}
		</button>
		<button type="button" class="btn ghostline" onclick={oncode}>{messages.enterByCodeTab}</button>
	</div>

	{#if view.kind === 'loading'}
		<div class="body" role="status" aria-busy="true">
			<div class="wait" aria-hidden="true"><i></i><i></i><i></i></div>
			<span class="sr-only">{messages.tab.loading}</span>
		</div>
	{:else if view.kind === 'failed'}
		<div class="body">
			<div class="failbox" role="alert">
				<p>{messages.tab.loadFailed}</p>
				<button type="button" class="btn ghostline full" onclick={blocked ? blocked.retry : load}>{commonMessages.retry}</button>
			</div>
		</div>
	{:else if view.cards.length === 0}
		<div class="yard">
			<Scene input={EMPTY_SCENE}>
				{#snippet overlay(g: SceneGeom)}
					<p class="bubble surface-paper" style:top="{cssY(g, CENTER_Y)}px">{messages.tab.empty}</p>
				{/snippet}
			</Scene>
		</div>
	{:else}
		<div class="body">
			<h2 class="sec">{messages.tab.listHeading}</h2>
			<ul class="list">
				{#each view.cards as card (card.code)}
					<li>
						<a class="card surface-paper" href={href(card.code)} aria-label={cardLabel(card)}>
							<span class="ic" aria-hidden="true">
								<svg width="27" height="27" viewBox="0 0 9 9" shape-rendering="crispEdges" focusable="false"
									><path
										d="M4 0h1v1H4zM3 1h3v1H3zM2 2h5v1H2zM3 3h3v1H3zM1 4h7v1H1zM2 5h5v1H2zM0 6h9v1H0zM4 7h1v2H4z"
										fill="currentColor"
									/></svg
								>
							</span>
							<span class="tx" aria-hidden="true">
								<b>{card.title}</b>
								<span class="chips">
									<span class="chip">{chipText(card)}</span>
									{#if card.closed}<span class="chip closed">{CLOSED_CHIP}</span>{/if}
									{#if card.owner}<span class="chip mine">{OWNER_CHIP}</span>{/if}
								</span>
							</span>
							<span class="chev" aria-hidden="true">›</span>
						</a>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</main>

<style>
	.tab {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: var(--col-w);
		margin: 0 auto;
		padding-bottom: var(--tab-h);
		background: var(--bg);
		color: var(--tx);
	}
	.acts {
		display: flex;
		gap: 12px;
		padding: 8px var(--pad) 16px;
	}
	.btn {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 52px;
		padding: 0 8px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.primary {
		background: var(--cta);
		color: var(--cta-ink);
		box-shadow: var(--shadow);
	}
	/* 보조: 투명 + 바탕 위 글자색 테두리(웹 첫 주소 화면의 보조와 같은 모양) */
	.ghostline {
		background: transparent;
		color: var(--on-bg);
		border-color: var(--on-bg);
	}
	.full {
		flex: none;
		width: 100%;
	}
	.body {
		flex: 1;
		padding: 0 var(--pad) 24px;
	}
	.sec {
		margin: 4px 0 12px;
		font: var(--t-label);
		color: var(--tx-sub);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 12px;
		list-style: none;
	}
	.card {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 72px;
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
		box-shadow: var(--shadow);
		text-decoration: none;
	}
	.ic {
		flex: none;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: var(--r);
		background: var(--bg2);
		color: var(--paper);
	}
	.tx {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.tx b {
		font: var(--t-row);
		overflow-wrap: anywhere;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		padding: 2px 8px;
		border-radius: 12px;
		background: var(--paper2);
		color: var(--ink);
		font: var(--t-meta);
	}
	.chip.closed {
		background: transparent;
		border: 1.5px dashed var(--meta);
		color: var(--meta);
	}
	.chip.mine {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.chev {
		flex: none;
		font: var(--t-title);
		color: var(--tx-meta);
	}
	/* 불러오는 중: 점 셋 */
	.wait {
		display: flex;
		justify-content: center;
		gap: 10px;
		padding: 48px 0;
	}
	.wait i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--on-bg);
		animation: blink 1s ease-in-out infinite;
	}
	.wait i:nth-child(2) {
		animation-delay: 0.2s;
	}
	.wait i:nth-child(3) {
		animation-delay: 0.4s;
	}
	@keyframes blink {
		0%,
		100% {
			opacity: 0.25;
		}
		50% {
			opacity: 1;
		}
	}
	.failbox {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
		padding: 32px 0;
	}
	.failbox p {
		font: var(--t-error);
		color: var(--tx-err);
		text-align: center;
	}
	/* 빈 상태: 눈 마당이 버튼 아래부터 아래 탭 위까지 남는 높이를 채운다 */
	.yard {
		position: relative;
		flex: 1;
		min-height: 240px;
	}
	/* 장면은 칸을 채운다(Scene은 height:100%라 부모 높이가 정해져 있어야 한다) */
	.yard > :global(.scene) {
		position: absolute;
		inset: 0;
		height: auto;
	}
	/* 그림이다: 트리 버튼은 누르는 곳이 아니다(키보드·읽기 프로그램에도 없다). 그림은 canvas가 그린다 */
	.yard :global(.hit) {
		display: none;
	}
	.bubble {
		position: absolute;
		left: 50%;
		transform: translate(-50%, -50%);
		width: max-content;
		max-width: calc(100% - 32px);
		padding: 12px 14px;
		border: 2px solid var(--line);
		border-radius: 14px;
		background: var(--paper);
		color: var(--tx);
		font: var(--t-body-strong);
		text-align: center;
		box-shadow: 0 3px 0 var(--ink);
		pointer-events: none;
	}
	/* 꼬리: 트리를 가리킨다(design/current/flow-14-season-tab.md "구현 기준") */
	.bubble::before {
		content: '';
		position: absolute;
		top: -9px;
		left: calc(50% - 7px);
		width: 14px;
		height: 14px;
		background: var(--paper);
		border-left: 2px solid var(--line);
		border-top: 2px solid var(--line);
		transform: rotate(45deg);
	}
</style>
