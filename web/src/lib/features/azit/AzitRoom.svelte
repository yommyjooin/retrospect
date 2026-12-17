<!--
  남의 아지트 방 화면(flows 11 "남의 아지트", design/current/azit-room-1216.md V-1). `/azit/{닉네임}`. 로그인한 사람만.
  - 머리: ← + "{닉네임}의 아지트". 방 그림(`Room`: 빈 방 + 첫 책장 + 주인 아이콘 + 받은 기념품) + 방 아래 "함께한 시즌" 줄 목록(시즌 이름 + 공개일, 서버 순서, 개수 없음).
    곧 올 기념품·기념품 목록·시작하기 버튼·꾸미기·한마디는 없다. 줄을 누르면 시즌 안 화면.
  - 방문 불가: 모든 404가 같은 한 줄 + ←. 이유를 말하지 않고, 닉네임·기념품·시즌 줄을 보이지 않는다. 다시 시도하기도 없다.
  - 불러오기: 끝까지 내리면 next_cursor로 다음 시즌 줄을 받는다(실패하면 "더 보기" 버튼). 이 화면은 답 목록을 부르지 않는다.
  - 서버가 `nickname`을 저장된 모양으로 준다. 주소의 닉네임은 조회 키로 맞춘다(대소문자·띄어쓰기만 달라도 같은 방).
  아래 탭은 부르는 쪽(routes)이 둔다.
-->
<script lang="ts">
	import type { AzitWire } from '#lib/api/index.js';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import Offline from '#lib/ui/Offline.svelte';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import { loadAzit } from './api';
	import { messages } from './messages';
	import { azitSeasonPath } from './path';
	import Room from './Room.svelte';

	/** `back`: 이전 화면으로(부르는 쪽이 기록 유무를 안다). `onunauthorized`: 세션이 끝났다(401) */
	let { nickname, back, onunauthorized }: { nickname: string; back: () => void; onunauthorized: () => void } = $props();

	type Status = 'loading' | 'ready' | 'failed' | 'hidden';
	let status = $state<Status>('loading');
	let failure = $state<LoadFailure>('server');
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
			failure = r.reason;
			status = 'failed';
		} else {
			azit = r.azit;
			seasons = r.azit.seasons;
			next = r.azit.next_cursor;
			status = 'ready';
		}
	}
	void first();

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

	// 목록 맨 아래가 보이면 다음 시즌 줄을 받는다. 받은 뒤에도 보이면 다시 받는다(관찰자를 새로 만든다)
	let sentinel = $state<HTMLElement>();
	$effect(() => {
		const el = sentinel;
		void next;
		void moreState;
		if (!el || moreState !== 'idle') return;
		const io = new IntersectionObserver((entries) => {
			if (entries.some((e) => e.isIntersecting)) void more();
		});
		io.observe(el);
		return () => io.disconnect();
	});

	const roomName = $derived(azit?.nickname ?? nickname);
</script>

{#if status === 'failed'}
	<Offline title={messages.roomFailedTitle} reason={failure} line={messages.failedLine} onretry={() => void first()} />
{:else}
	<div class="screen surface-theme">
		<BackHead label={messages.backLabel} onclick={back}>
			{#if status === 'ready'}<h1>{messages.roomTitle(roomName)}</h1>{/if}
		</BackHead>
		{#if status === 'hidden'}
			<main class="gone">
				<p>{messages.notVisitable}</p>
				<button type="button" class="btn line sm" onclick={back}>{messages.back}</button>
			</main>
		{:else if status === 'loading'}
			<p class="center" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
		{:else if azit}
			<Room keepsakes={azit.keepsakes} icon={azit.icon} label={messages.roomArt(roomName)} />
			<main>
				<h2 class="label">{messages.jointSeasons}</h2>
				<ul class="rows">
					{#each seasons as s (s.invite_code)}
						<li>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitSeasonPath가 resolve로 만든 주소(닉네임 %2F 인코딩, #512) -->
							<a class="row surface-paper" href={azitSeasonPath(roomName, s.invite_code)}>
								<span class="t">{s.title}</span>
								<span class="d">{messages.revealDone(dayLabel(s.reveal_at))}</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if next !== null}
					{#if moreState === 'failed'}
						<button type="button" class="btn line more" onclick={() => ((moreState = 'idle'), void more())}>{messages.loadMore}</button>
					{:else}
						<div class="sentinel" bind:this={sentinel} aria-hidden="true"></div>
					{/if}
				{/if}
			</main>
		{/if}
	</div>
{/if}

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--bg);
		color: var(--on-bg);
		--tx: var(--on-bg);
	}
	.screen :global(.bh) {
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
	.center,
	.gone {
		min-height: 50dvh;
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
	main:not(.gone) {
		padding: 0 var(--pad);
	}
	.label {
		padding: 14px 0 6px;
		font: var(--t-label);
		color: var(--on-bg-sub);
	}
	.rows {
		display: flex;
		flex-direction: column;
		gap: 10px;
		list-style: none;
	}
	.row {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 2px;
		min-height: 64px;
		padding: 8px 14px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		text-decoration: none;
		box-shadow: var(--shadow);
	}
	.t {
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	.d {
		font: var(--t-meta);
		color: var(--tx-meta);
	}
	.more {
		width: 100%;
		margin-top: 12px;
	}
	.sentinel {
		height: 1px;
	}
</style>
