<!--
  남의 아지트 시즌 안 화면(flows 11 "남의 아지트" 자리 표 "시즌 안 화면"·"답 순서"·"시즌 안 빈 상태", 같은 부품 규칙 "시즌 안 화면 공통" #568).
  `/azit/{닉네임}/{초대 코드}`. 그 시즌에서 방 주인(O)의 답만, 시즌 마당의 질문 순서(요약 `questions`)로.
  - 머리와 띠(안 3, #567·#543): `SeasonHead`(← 줄 + 꽉 찬 띠). 주인 줄(O의 얼굴 28 + "{O}의 답")과 공개일 줄, ← 줄 오른쪽 "마당 보기" 링크(`/i/{코드}`)는 이 화면만 둔다.
    시즌 이름·공개일은 시즌 요약에서(새 요청 없음). 받는 중: 띠 자리만. 실패·404에는 띠가 없다.
  - 마당 길(#544): "마당 보기"를 누르면 화면 그대로(답·받아 둔 한마디·시즌·스크롤 자리)를 `return-snapshot.ts`에 남기고, 마당 ←·뒤로 가기로 돌아오면 그것으로 먼저 그리고 서버에서 조용히 다시 받는다.
  - 불러오기: 시즌 요약(질문 순서)과 `GET /invites/{code}/answers?author_nickname=O`를 next_cursor 끝까지 받는다. 서버가 그 시즌에서 볼 수 있는 답만 준다.
  - O의 답이 없으면 "이 시즌에 남긴 답이 없어요" + ←. 다시 부르지 않는다. 개수는 어디에도 없다.
  - 불러오기 실패는 제목 + "다시 시도하기"(Offline). 코드가 틀리거나 그사이 함께한 시즌이 아니게 되면(404) 방문 불가 화면과 같다(명세에 없는 자리, 테스트 README 모호점 4).
  - 답 목록(#568): 다이어리와 같은 부품 `features/answer` `AnswerList`(목록 카드 + 한 장 화면 + 답마다 한마디). 한마디는 모든 답이 대상이다(함께한 시즌은 공개가 지났다).
    이 화면은 방 주인의 답만이라 숨기기가 없고(isMine false) ⋯ 메뉴가 없다. 한 장 머리는 O의 얼굴 + 닉네임.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type { CommentItemWire } from '#lib/api/index.js';
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { resolve } from '$app/paths';
	import ScreenDots from '#lib/ui/ScreenDots.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import Offline from '#lib/ui/Offline.svelte';
	import { AnswerList, type ListAnswer } from '#lib/features/answer/index.js';
	import { auth } from '#lib/features/auth/index.js';
	import { yardLinkClick } from '#lib/features/yard/index.js';
	import { azitRoomPath } from './path';
	import { keepSnapshot, takeSnapshot } from './return-snapshot';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import { loadAzit, loadOwnerAnswers, loadSummary } from './api';
	import { messages } from './messages';
	import { orderOwnerAnswers, type OwnerAnswer } from './model';
	import LockedAzit from './LockedAzit.svelte';
	import SeasonHead from './SeasonHead.svelte';

	let {
		nickname,
		code,
		back,
		onunauthorized
	}: { nickname: string; code: string; back: () => void; onunauthorized: () => void } = $props();

	const key = untrack(() => `${nickname}/${code}`);
	const restored = takeSnapshot(key, auth.nickname);

	type Status = 'loading' | 'ready' | 'failed' | 'hidden';
	let status = $state<Status>(restored ? 'ready' : 'loading');
	let failure = $state<LoadFailure>('server');
	let answers = $state<OwnerAnswer[]>(restored?.answers ?? []);
	/** 띠의 시즌 이름·공개일(시즌 요약 `season`). 돌아온 화면은 남겨 둔 것으로 띠도 바로 그린다(#544) */
	let season = $state<{ title: string; revealAt: string } | null>(restored?.season ?? null);
	/** 답 목록 부품(마당 길을 누를 때 받아 둔 한마디를 꺼낸다) */
	let list = $state<{ comments: () => Map<string, CommentItemWire[]> }>();

	async function load(silent = false) {
		if (!silent) status = 'loading';
		// 시즌 안 주소도 아지트 조회가 404면 "아직 못 보는 아지트"다(flows 11, #714). 시즌 요약과 서로 기다리지 않는다
		const [room, summary] = await Promise.all([loadAzit(nickname, null), loadSummary(code)]);
		if (room.kind === 'login' || summary.kind === 'login') return onunauthorized();
		if (room.kind === 'hidden') return void (status = 'hidden');
		if (room.kind === 'failed') return silent ? undefined : fail(room.reason);
		if (summary.kind === 'missing') return void (status = 'hidden');
		if (summary.kind === 'failed') return silent ? undefined : fail(summary.reason);
		// 답 쪽을 끝까지 받는다(서버가 이어 받을 자리를 next_cursor로 준다)
		const items = [];
		let cursor: string | null = null;
		do {
			const r = await loadOwnerAnswers(code, nickname, cursor);
			if (r.kind === 'login') return onunauthorized();
			if (r.kind === 'missing') return void (status = 'hidden');
			if (r.kind === 'failed') return silent ? undefined : fail(r.reason);
			items.push(...r.page.answers);
			cursor = r.page.next_cursor;
		} while (cursor !== null);
		season = { title: summary.summary.season.title, revealAt: summary.summary.season.reveal_at };
		answers = orderOwnerAnswers(items, summary.summary);
		status = 'ready';
	}
	function fail(reason: LoadFailure) {
		failure = reason;
		status = 'failed';
	}
	void load(restored !== null);

	// 돌아온 화면은 보던 스크롤 자리로 다시 선다. 그려진 뒤에도 높이가 달라진다(글꼴이 늦게 와서 줄 높이가 바뀜).
	// 그때마다 문서가 짧아 자리가 밀리므로, 높이가 바뀔 때와 스크롤이 움직일 때 다시 맞춘다. 사람이 스크롤·누름을 시작하거나 2초가 지나면 그만둔다
	onMount(() => {
		if (!restored) return;
		const target = restored.scrollY;
		const apply = () => {
			if (Math.abs(window.scrollY - target) > 1) window.scrollTo(0, target);
		};
		const ro = new ResizeObserver(apply);
		ro.observe(document.body);
		// SvelteKit이 자기 복원 자리로 늦게 옮겨도(scroll 사건) 사람이 만진 것이 아니면 보던 자리로 되돌린다
		window.addEventListener('scroll', apply, { passive: true });
		const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
		const stop = () => {
			ro.disconnect();
			window.removeEventListener('scroll', apply);
			clearTimeout(timer);
			for (const e of events) window.removeEventListener(e, stop);
		};
		const timer = setTimeout(stop, 2000);
		for (const e of events) window.addEventListener(e, stop, { passive: true });
		apply();
		return stop;
	});

	/** 마당 길을 누르며 지금 화면을 남긴다 */
	function keepForReturn() {
		keepSnapshot({ key, viewer: auth.nickname, season, answers, comments: list?.comments() ?? new SvelteMap(), scrollY: window.scrollY });
	}

	const face = $derived(answers[0]?.icon);

	/** 목록 카드·한 장 화면에 넘기는 모양: 모든 답이 한마디를 부르는 답, 남의 답이라 숨기기가 없다 */
	const items = $derived<ListAnswer[]>(
		answers.map((a) => ({
			id: a.id,
			questionText: a.questionText,
			body: a.body,
			createdAt: a.createdAt,
			isPrivate: false,
			tags: [],
			commentable: true,
			isMine: false,
			authorNickname: nickname
		}))
	);
</script>

{#snippet yardLink()}
	<!-- 누르기 전에는 /invites/* 요청이 없다(preload 끔). 눌러 들어온 곳을 기록 상태에 넣어 마당 ←가 이 화면으로 온다(#544) -->
	<a
		class="yard"
		href={resolve('/i/[code]', { code })}
		data-sveltekit-preload-data="off"
		data-sveltekit-preload-code="off"
		onclick={(e) => {
			keepForReturn();
			yardLinkClick(e, code, { kind: 'azit', nickname });
		}}>{messages.viewYard}</a
	>
{/snippet}

{#snippet ownerLine()}
	<!-- 주인 줄은 그 사람의 방으로 가는 링크(#714 11 자리 표 13) -->
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitRoomPath가 resolve로 만든 주소 -->
	<a class="own" href={azitRoomPath(nickname)}>
		{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={2} /></span>{/if}
		<span>{messages.ownerAnswers(nickname)}</span>
	</a>
{/snippet}

{#snippet pageHead()}
	{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={2} /></span>{/if}
	<span class="nick">{nickname}</span>
{/snippet}

{#if status === 'failed'}
	<Offline title={messages.seasonFailedTitle} reason={failure} line={messages.failedLine} onretry={() => void load()} />
{:else if status === 'hidden'}
	<LockedAzit {nickname} back={back} />
{:else}
	<div class="screen surface-paper paper-screen">
		<SeasonHead
			backLabel={messages.backLabel}
			onback={back}
			title={status === 'ready' && season ? season.title : null}
			day={season ? messages.revealDone(dayLabel(season.revealAt)) : ''}
			owner={ownerLine}
			end={yardLink}
		/>
		{#if status === 'loading'}
			<ScreenDots delay={400} />
		{:else if answers.length === 0}
			<p class="center">{messages.seasonEmpty}</p>
		{:else}
			<main>
				<AnswerList bind:this={list} {items} {pageHead} initialComments={restored?.comments} />
			</main>
		{/if}
	</div>
{/if}

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	.yard {
		flex: none;
		display: inline-flex;
		align-items: center;
		min-height: 48px;
		margin-right: -12px;
		padding: 0 12px;
		font: var(--t-button-s);
		color: var(--on-bg);
		text-decoration: underline;
	}
	.yard:focus-visible {
		outline: 3px solid var(--cta);
		outline-offset: -3px;
	}
	.own {
		display: flex;
		align-items: center;
		gap: 8px;
		/* 누르는 영역 48, 띠 키는 그대로(174): 위아래 여백으로 겹쳐 둔다 */
		margin: -2px 0 -8px;
		min-height: 48px;
		font: var(--t-title);
		color: var(--on-bg);
		text-decoration: none;
	}
	.face {
		flex: none;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.nick {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.center {
		min-height: 50dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		padding: 0 var(--pad);
		text-align: center;
		font: var(--t-body);
		color: var(--tx-sub);
	}
	main {
		padding: 14px var(--pad) 0;
	}
</style>
