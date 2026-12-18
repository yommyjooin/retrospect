<!--
  남의 아지트 시즌 안 화면(flows 11 "남의 아지트" 자리 표 "시즌 안 화면"·"답 순서"·"시즌 안 빈 상태", design/current/azit-room-1216.md V-2·X-4).
  `/azit/{닉네임}/{초대 코드}`. 그 시즌에서 방 주인(O)의 답만, 시즌 마당의 질문 순서(요약 `questions`)로.
  - 머리와 띠(안 3, #567·#543): ← 줄(56, 위에 고정) + 꽉 찬 띠(`--bg`, 칸 폭, 카드 아님)가 한 덩어리다. 띠: 기념품 그림 64 + `<h1>` 시즌 이름 + 주인 줄(O의 얼굴 28 + "{O}의 답") + 공개일 줄.
    시즌 이름·공개일은 시즌 요약에서(새 요청 없음). ← 줄 오른쪽에 링크 "마당 보기"(`/i/{코드}`, 맨 위·내린 뒤 모두 같은 자리).
    내린 뒤 상태(`<h1>` 아래 끝 ≤ ← 줄 아래 끝 56): ← 줄 가운데에 시즌 이름(`aria-hidden`, 한 줄 …)과 아래 2 먹 선. 올리면 사라진다(움직임 없음).
    받는 중: 띠 자리(키 174)를 바탕색으로만 그린다(글·그림·링크 없음). 실패·404에는 띠가 없다.
  - 불러오기: 시즌 요약(질문 순서)과 `GET /invites/{code}/answers?author_nickname=O`를 next_cursor 끝까지 받는다. 서버가 그 시즌에서 볼 수 있는 답만 준다.
  - O의 답이 없으면 "이 시즌에 남긴 답이 없어요" + ←. 다시 부르지 않는다. 개수는 어디에도 없다.
  - 불러오기 실패는 제목 + "다시 시도하기"(Offline). 코드가 틀리거나 그사이 함께한 시즌이 아니게 되면(404) 방문 불가 화면과 같다(명세에 없는 자리, 테스트 README 모호점 4).
  - 한마디(#511): 답(article)마다 그 답의 한마디 목록(최신순)과 쓰기 줄. 넘겨보기의 부품(features/answer `CardComments`·`CommentThread`·`CommentBar`·`CommentDeleteSheet`)을 그대로 쓴다. 답마다 상태 하나(isMine=false, 이 화면은 방 주인의 답만), 토스트와 지우기 시트는 화면에 하나. 숨기기는 없다(내 답이 아니므로). 불러오기·쓰기 실패·요청 수 규칙은 CardComments 그대로(한마디 GET이 409·5xx·끊김이면 그 답 아래 실패 한 줄 + "다시 시도하기", 403·404면 "이 답의 한마디를 이제 볼 수도 쓸 수도 없어요." 한 줄만, 401이면 웹 첫 주소로).
  긴 답은 `ui/FoldedBody`(다이어리 AnswerCard 접기와 같은 규칙, 합치기는 후속)로 8줄에서 접는다.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { CommentItemWire } from '#lib/api/index.js';
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { resolve } from '$app/paths';
	import BackButton from '#lib/ui/BackButton.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import FoldedBody from '#lib/ui/FoldedBody.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { CardComments, CommentBar, CommentDeleteSheet, CommentThread } from '#lib/features/answer/index.js';
	import { auth } from '#lib/features/auth/index.js';
	import { keepSnapshot, takeSnapshot } from './return-snapshot';
	import { yardLinkClick } from '#lib/features/yard/index.js';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import { loadOwnerAnswers, loadSummary } from './api';
	import KeepsakeArt from './KeepsakeArt.svelte';
	import { messages } from './messages';
	import { orderOwnerAnswers, type OwnerAnswer } from './model';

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
	let lateLoading = $state(false);

	// --- 한마디(#511): 답마다 상태 하나. 화면이 ready가 된 뒤 답마다 한 번 불러온다 ---
	let toast = $state<string | null>(null);
	let toastKey = $state(0);
	function notify(text: string) {
		toast = text;
		toastKey += 1;
	}
	/** 답마다 한마디 상태. 돌아온 화면은 남겨 둔 한마디를 먼저 보인다 */
	function threadsFor(list: readonly OwnerAnswer[], carried?: Map<string, CommentItemWire[]>) {
		return new Map(
			list.map((a): [string, CardComments] => {
				const c = new CardComments(a.id, false, notify);
				const items = carried?.get(a.id);
				if (items) {
					c.items = items;
					c.status = 'ready';
				}
				return [a.id, c];
			})
		);
	}
	let threads = $state.raw(restored ? threadsFor(restored.answers, restored.comments) : new Map<string, CardComments>());
	/** 지우기 확인 시트는 화면에 하나: 지우려는 한마디가 있는 답의 상태 */
	const deleting = $derived([...threads.values()].find((t) => t.deleting) ?? null);
	$effect(() => {
		if (status !== 'ready') return;
		const all = threads;
		untrack(() => all.forEach((t) => void t.load()));
	});

	async function load(silent = false) {
		if (!silent) status = 'loading';
		const summary = await loadSummary(code);
		if (summary.kind === 'login') return onunauthorized();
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
		const next = orderOwnerAnswers(items, summary.summary);
		const same = silent && next.length === answers.length && next.every((a, i) => a.id === answers[i]?.id);
		answers = next;
		// 돌아와 다시 받은 답이 그대로면 한마디 상태도 그대로 둔다(다시 받는 것은 위 효과가 한 번 한다)
		if (!same) {
			const carried = new Map([...threads].map(([id, t]): [string, CommentItemWire[]] => [id, t.items]));
			threads = threadsFor(answers, carried);
		}
		status = 'ready';
	}
	function fail(reason: LoadFailure) {
		failure = reason;
		status = 'failed';
	}
	void load(restored !== null);

	// 돌아온 화면은 보던 스크롤 자리로 다시 선다. 그려진 뒤에도 높이가 달라진다("더 읽기" 줄, 글꼴이 늦게 와서 줄 높이가 바뀜).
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
		keepSnapshot({
			key,
			viewer: auth.nickname,
			season,
			answers,
			comments: new Map([...threads].map(([id, t]): [string, CommentItemWire[]] => [id, t.items])),
			scrollY: window.scrollY
		});
	}

	$effect(() => {
		if (status !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	const face = $derived(answers[0]?.icon);

	// 내린 뒤 상태: <h1> 아래 끝이 ← 줄 아래 끝(56) 위로 지나갔다(스크롤할 것이 없으면 늘 맨 위 상태)
	const BAR_H = 56;
	let titleEl = $state<HTMLElement>();
	let scrolled = $state(false);
	$effect(() => {
		const el = titleEl;
		if (!el) {
			scrolled = false;
			return;
		}
		const update = () => (scrolled = el.getBoundingClientRect().bottom <= BAR_H);
		update();
		window.addEventListener('scroll', update, { passive: true });
		window.addEventListener('resize', update);
		const ro = new ResizeObserver(update);
		ro.observe(el);
		return () => {
			window.removeEventListener('scroll', update);
			window.removeEventListener('resize', update);
			ro.disconnect();
		};
	});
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

{#if status === 'failed'}
	<Offline title={messages.seasonFailedTitle} reason={failure} line={messages.failedLine} onretry={() => void load()} />
{:else if status === 'hidden'}
	<div class="screen surface-paper paper-screen">
		<BackHead label={messages.backLabel} onclick={back} sticky />
		<main class="gone">
			<p>{messages.notVisitable}</p>
			<button type="button" class="btn line sm" onclick={back}>{messages.back}</button>
		</main>
	</div>
{:else}
	<div class="screen surface-paper paper-screen">
		<!-- ← 줄(56, 위에 고정)과 띠가 한 덩어리다. 내린 뒤 상태에는 가운데에 시즌 이름과 아래 선 -->
		<header class="bar surface-theme" class:scrolled>
			<BackButton label={messages.backLabel} onclick={back} />
			{#if scrolled && season}<span class="bt" aria-hidden="true">{season.title}</span>{:else}<span class="bt gap"></span>{/if}
			{#if status === 'ready'}{@render yardLink()}{/if}
		</header>
		<section class="band surface-theme">
			{#if status === 'ready' && season}
				<KeepsakeArt size={64} />
				<div class="bx">
					<h1 bind:this={titleEl}>{season.title}</h1>
					<p class="own">
						{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={2} /></span>{/if}
						<span>{messages.ownerAnswers(nickname)}</span>
					</p>
					<p class="day">{messages.revealDone(dayLabel(season.revealAt))}</p>
				</div>
			{/if}
		</section>
		{#if status === 'loading'}
			<p class="center" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
		{:else}
			{#if answers.length === 0}
				<p class="center">{messages.seasonEmpty}</p>
			{:else}
				<main>
					<section class="spage">
						{#each answers as a (a.id)}
							{@const t = threads.get(a.id)}
							<article class="ent">
								<p class="et">{a.questionText}</p>
								<FoldedBody body={a.body} readMore={messages.readMore} fold={messages.readFold} />
								{#if t}
									<CommentThread c={t} />
									<CommentBar c={t} {nickname} inline />
								{/if}
							</article>
						{/each}
					</section>
				</main>
				<Toast text={toast} key={toastKey} onhide={() => (toast = null)} />
				{#if deleting}<CommentDeleteSheet c={deleting} />{/if}
			{/if}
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
	/* ← 줄: 높이 56, 위에 고정. 줄 안 시즌 이름은 남는 폭만 쓰고 "마당 보기"를 밀어내지 않는다 */
	.bar {
		position: sticky;
		top: 0;
		z-index: 4;
		display: flex;
		align-items: center;
		gap: 4px;
		height: 56px;
		padding: 0 var(--pad);
		background: var(--bg);
		color: var(--on-bg);
	}
	/* 내린 뒤 상태의 아래 선: 줄 높이를 바꾸지 않으려고 그림자로 긋는다 */
	.bar.scrolled {
		box-shadow: 0 2px 0 var(--ink);
	}
	.bt {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--on-bg);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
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
	/* 띠: 칸 폭을 꽉 채운다(카드 아님). 받는 중에도 같은 키(174 = ← 줄 56 + 118) */
	.band {
		display: flex;
		align-items: flex-start;
		gap: 16px;
		min-height: 118px;
		padding: 4px var(--pad) 20px;
		background: var(--bg);
		color: var(--on-bg);
		border-bottom: 2px solid var(--ink);
	}
	.bx {
		flex: 1;
		min-width: 0;
	}
	h1 {
		font: 24px / 1.25 var(--f-title);
		color: var(--on-bg);
		overflow-wrap: anywhere;
	}
	.own {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-top: 6px;
		font: var(--t-title);
		color: var(--on-bg);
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
	.day {
		margin-top: 2px;
		font: var(--t-meta);
		color: var(--on-bg-sub);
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
		color: var(--tx-sub);
	}
	main:not(.gone) {
		padding: 14px var(--pad) 0;
	}
	.spage {
		margin: 6px 0 24px;
		padding: 2px 8px 4px 20px;
		border: 2px solid var(--ink);
		border-radius: 6px;
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	.ent {
		padding: 12px 0 14px;
	}
	.ent + .ent {
		border-top: 2px dotted var(--meta);
	}
	.et {
		font: var(--t-title);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
</style>
