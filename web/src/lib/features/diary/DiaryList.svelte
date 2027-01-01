<!--
  다이어리 시즌 목록 화면(flows 11절 "다이어리 두 단계", 책장 보강, design/current/diary-1216.md 안 A). `/diary`. 로그인한 사람의 내 답이 있는 시즌만.
  - 시즌 줄 = 표지(`Cover`). 누르면 시즌 안 화면. 답 본문·개수는 보이지 않는다.
  - 공개일의 해마다 머리(해 머리)로 묶는다. 처음에는 가장 최근 두 해만 펼치고 나머지 해와 "지운 시즌"은 접는다(`shelf.ts`). 머리에 시즌 수를 쓰지 않는다.
  - 선반 하나에 두 권씩. 목록 끝에 닿으면 next_cursor로 다음 시즌을 받는다. 받은 시즌은 제 해 머리 안에 든다.
  - 받은 시즌은 `store.svelte.ts`에 있다. 시즌 안 화면에서 돌아오면 바꾼 것이 있을 때만 다시 받는다.
  - 이 화면은 초대 코드 요청을 하지 않고, 남의 답·닉네임·개수를 받지도 그리지도 않는다. 아래 탭은 부르는 쪽(routes)이 둔다.
-->
<script lang="ts">
	import ScreenDots from '#lib/ui/ScreenDots.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import TabHead from '#lib/ui/TabHead.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { finishNotice, lendNotice, notice as carried } from '#lib/ui/notice/notice.svelte.js';
	import Cover from './Cover.svelte';
	import { warmSeasonPage } from './lazy';
	import { messages } from './messages';
	import { groupShelf, isOpen, shelves } from './shelf';
	import { diary, type Settled } from './store.svelte';

	/** 세션이 끝났다(401): 부르는 쪽이 웹 첫 주소로 보낸다 */
	let { onunauthorized }: { onunauthorized: () => void } = $props();

	// --- 토스트 ---
	let toast = $state<{ text: string; key: number; lent?: number } | null>(null);
	let toastKey = 0;
	function say(text: string) {
		toastKey += 1;
		toast = { text, key: toastKey };
	}

	function settled(r: Settled) {
		if (r === 'login') onunauthorized();
	}

	// 열릴 때(그리기 전): 다른 화면이 남긴 토스트를 보이고, 시즌 안 화면에서 돌아오는 길이면 받은 목록을 쓰고 아니면 처음부터 받는다
	// 다른 화면이 남긴 토스트(시즌 안 화면에서 옮겨 오며, 떠난 시즌 안 화면의 늦은 응답)를 한 번 보인다. 쌓아 두지 않는다(`ui/notice`, #454)
	$effect(() => {
		if (toast !== null || carried.text === null) return;
		const l = lendNotice();
		if (l) {
			toastKey += 1;
			toast = { text: l.text, key: toastKey, lent: l.lent };
		}
	});
	void diary.enterList().then(settled);
	// 시즌 줄을 누르기 전에 시즌 안 화면 덩어리를 받아 둔다
	warmSeasonPage();

	async function loadMore() {
		const r = await diary.loadMore();
		if (r === 'failed') say(messages.dropped);
		settled(r);
	}

	// 목록 맨 아래 표지가 보이면 다음 시즌을 받는다. 받은 뒤에도 보이면 다시 받는다(관찰자를 새로 만든다)
	let sentinel = $state<HTMLElement>();
	$effect(() => {
		const el = sentinel;
		void diary.nextCursor;
		void diary.moreState;
		if (!el || diary.moreState !== 'idle') return;
		const io = new IntersectionObserver((entries) => {
			if (entries.some((e) => e.isIntersecting)) void loadMore();
		});
		io.observe(el);
		return () => io.disconnect();
	});

	const groups = $derived(groupShelf(diary.seasons));
	/** 받는 동안 옛 목록을 그리지 않는다(목록이 있고 아직 받지 못함) */
	let mainEl = $state<HTMLElement>();
	// 목록을 그린 높이를 적어 둔다: 바꾼 뒤 돌아와 다시 받는 동안 같은 높이를 비워 두어 스크롤 자리가 줄지 않게 한다
	$effect(() => {
		const el = mainEl;
		if (!el) return;
		const ro = new ResizeObserver(() => {
			if (!veiled && diary.status === 'ready') diary.listHeight = el.offsetHeight;
		});
		ro.observe(el);
		return () => ro.disconnect();
	});
	const veiled = $derived(diary.status !== 'ready' && diary.seasons.length > 0);
</script>

{#if diary.status === 'failed'}
	<Offline
		title={messages.loadFailedTitle}
		reason={diary.failure}
		line={messages.loadFailedLine}
		onretry={() => void diary.loadFirst(false).then(settled)}
	/>
{:else}
	<div class="screen surface-paper paper-screen">
		<TabHead title={messages.title} />
		{#if diary.status !== 'ready'}
			<ScreenDots delay={400} />
		{/if}
		<!-- 시즌 안에서 바꾼 뒤 다시 받는 동안(#714): 옛 목록은 그리지 않고 높이만 남겨 돌아온 스크롤 자리가 그대로다 -->
		<main bind:this={mainEl} style:min-height={veiled ? `${diary.listHeight}px` : undefined}>
			{#if diary.status === 'ready' && diary.seasons.length === 0}
				<p class="center">{messages.empty}</p>
			{:else if !veiled}
				{#each groups as group, i (group.key)}
					{@const open = isOpen(groups, i, diary.toggled)}
					<section class="group">
						<button
							type="button"
							class="yhb"
							class:fold={!open}
							aria-expanded={open}
							onclick={() => diary.toggle(group.key, !open)}
						>
							<span class="yt">{group.kind === 'year' ? group.year : messages.deletedSeason}</span>
							<span class="yl" aria-hidden="true"></span>
							<svg class="chev" class:up={open} width="20" height="12" viewBox="0 0 7 4" shape-rendering="crispEdges" aria-hidden="true" focusable="false"
								><path d="M0 0h1v1H0zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 2h1v1H4zM5 1h1v1H5zM6 0h1v1H6z" fill="currentColor" /></svg
							>
						</button>
						{#if open}
							{#each shelves(group.seasons) as shelf (shelf[0]?.id)}
								<div class="shelf">
									<div class="row">
										{#each shelf as season (season.id)}
											<Cover {season} />
										{/each}
										{#if shelf.length === 1}<span class="empty-slot" aria-hidden="true"></span>{/if}
									</div>
									<div class="plank" aria-hidden="true"></div>
								</div>
							{/each}
						{/if}
					</section>
				{/each}
				{#if diary.nextCursor !== null}
					{#if diary.moreState === 'failed'}
						<button type="button" class="btn line more" onclick={() => ((diary.moreState = 'idle'), void loadMore())}
							>{messages.loadMore}</button
						>
					{:else}
						<div class="sentinel" bind:this={sentinel} aria-hidden="true"></div>
					{/if}
				{/if}
			{/if}
		</main>
	</div>
{/if}

<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => {
		if (toast?.lent !== undefined) finishNotice(toast.lent);
		toast = null;
	}} />

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	main {
		display: flex;
		flex-direction: column;
		padding: 0 var(--pad);
	}
	.center {
		min-height: 50dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.group {
		display: flex;
		flex-direction: column;
	}
	/* 해 머리: 머리 전체가 누르는 곳(높이 48), 오른쪽 ⌃/⌄ */
	.yhb {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 48px;
		margin-top: 8px;
		padding: 0;
		border: 0;
		background: none;
		font: var(--t-title);
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.yl {
		flex: 1;
		border-top: 2px dotted var(--ink);
	}
	.yhb.fold .yl {
		border-top-style: solid;
		border-top-width: 1px;
		border-top-color: var(--hair);
	}
	/* ⌄ 접힘, ⌃ 펼침 */
	.chev {
		flex: none;
		color: var(--ink);
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.shelf {
		margin-top: 2px;
	}
	.row {
		display: flex;
		gap: 14px;
		align-items: flex-end;
	}
	.empty-slot {
		flex: 1;
	}
	.plank {
		height: 12px;
		margin: 0 -6px 18px;
		background: #b8895a;
		border: 2px solid var(--ink);
		border-radius: 2px;
	}
	.sentinel {
		height: 1px;
	}
	.more {
		margin-top: 8px;
	}
</style>
