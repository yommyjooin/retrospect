<!--
  남의 아지트 시즌 안 화면(flows 11 "남의 아지트" 자리 표 "시즌 안 화면"·"답 순서"·"시즌 안 빈 상태", design/current/azit-room-1216.md V-2·X-4).
  `/azit/{닉네임}/{초대 코드}`. 그 시즌에서 방 주인(O)의 답만, 시즌 마당의 질문 순서(요약 `questions`)로.
  - 머리: ← + O의 닉네임(방 주인의 얼굴은 답이 있을 때). 시즌 이름·공개일은 머리에 두지 않는다.
  - 불러오기: 시즌 요약(질문 순서)과 `GET /invites/{code}/answers?author_nickname=O`를 next_cursor 끝까지 받는다. 서버가 그 시즌에서 볼 수 있는 답만 준다.
  - O의 답이 없으면 "이 시즌에 남긴 답이 없어요" + ←. 다시 부르지 않는다. 개수는 어디에도 없다.
  - 불러오기 실패는 제목 + "다시 시도하기"(Offline). 코드가 틀리거나 그사이 함께한 시즌이 아니게 되면(404) 방문 불가 화면과 같다(명세에 없는 자리, 테스트 README 모호점 4).
  - 한마디(#511): 답(article)마다 그 답의 한마디 목록(최신순)과 쓰기 줄. 넘겨보기의 부품(features/answer `CardComments`·`CommentThread`·`CommentBar`·`CommentDeleteSheet`)을 그대로 쓴다. 답마다 상태 하나(isMine=false, 이 화면은 방 주인의 답만), 토스트와 지우기 시트는 화면에 하나. 숨기기는 없다(내 답이 아니므로). 불러오기·쓰기 실패·요청 수 규칙은 CardComments 그대로(한마디 GET이 409·5xx·끊김이면 그 답 아래 실패 한 줄 + "다시 시도하기", 403·404면 "이 답의 한마디를 이제 볼 수도 쓸 수도 없어요." 한 줄만, 401이면 웹 첫 주소로).
  긴 답은 `ui/FoldedBody`(다이어리 AnswerCard 접기와 같은 규칙, 합치기는 후속)로 8줄에서 접는다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import BackHead from '#lib/ui/BackHead.svelte';
	import FoldedBody from '#lib/ui/FoldedBody.svelte';
	import Offline from '#lib/ui/Offline.svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { CardComments, CommentBar, CommentDeleteSheet, CommentThread } from '#lib/features/answer/index.js';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import { loadOwnerAnswers, loadSummary } from './api';
	import { messages } from './messages';
	import { orderOwnerAnswers, type OwnerAnswer } from './model';

	let {
		nickname,
		code,
		back,
		onunauthorized
	}: { nickname: string; code: string; back: () => void; onunauthorized: () => void } = $props();

	type Status = 'loading' | 'ready' | 'failed' | 'hidden';
	let status = $state<Status>('loading');
	let failure = $state<LoadFailure>('server');
	let answers = $state<OwnerAnswer[]>([]);
	let lateLoading = $state(false);

	// --- 한마디(#511): 답마다 상태 하나. 화면이 ready가 된 뒤 답마다 한 번 불러온다 ---
	let toast = $state<string | null>(null);
	let toastKey = $state(0);
	function notify(text: string) {
		toast = text;
		toastKey += 1;
	}
	let threads = $state.raw(new Map<string, CardComments>());
	/** 지우기 확인 시트는 화면에 하나: 지우려는 한마디가 있는 답의 상태 */
	const deleting = $derived([...threads.values()].find((t) => t.deleting) ?? null);
	$effect(() => {
		if (status !== 'ready') return;
		const all = threads;
		untrack(() => all.forEach((t) => void t.load()));
	});

	async function load() {
		status = 'loading';
		const summary = await loadSummary(code);
		if (summary.kind === 'login') return onunauthorized();
		if (summary.kind === 'missing') return void (status = 'hidden');
		if (summary.kind === 'failed') return fail(summary.reason);
		// 답 쪽을 끝까지 받는다(서버가 이어 받을 자리를 next_cursor로 준다)
		const items = [];
		let cursor: string | null = null;
		do {
			const r = await loadOwnerAnswers(code, nickname, cursor);
			if (r.kind === 'login') return onunauthorized();
			if (r.kind === 'missing') return void (status = 'hidden');
			if (r.kind === 'failed') return fail(r.reason);
			items.push(...r.page.answers);
			cursor = r.page.next_cursor;
		} while (cursor !== null);
		answers = orderOwnerAnswers(items, summary.summary);
		threads = new Map(answers.map((a): [string, CardComments] => [a.id, new CardComments(a.id, false, notify)]));
		status = 'ready';
	}
	function fail(reason: LoadFailure) {
		failure = reason;
		status = 'failed';
	}
	void load();

	$effect(() => {
		if (status !== 'loading') {
			lateLoading = false;
			return;
		}
		const t = setTimeout(() => (lateLoading = true), 400);
		return () => clearTimeout(t);
	});

	const face = $derived(answers[0]?.icon);
</script>

{#if status === 'failed'}
	<Offline title={messages.seasonFailedTitle} reason={failure} line={messages.failedLine} onretry={() => void load()} />
{:else}
	<div class="screen surface-paper paper-screen">
		<BackHead label={messages.backLabel} onclick={back} sticky>
			{#if status === 'ready'}
				{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={3} /></span>{/if}
				<h1>{nickname}</h1>
			{/if}
		</BackHead>
		{#if status === 'hidden'}
			<main class="gone">
				<p>{messages.notVisitable}</p>
				<button type="button" class="btn line sm" onclick={back}>{messages.back}</button>
			</main>
		{:else if status === 'loading'}
			<p class="center" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
		{:else if answers.length === 0}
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
	</div>
{/if}

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	h1 {
		flex: 1;
		min-width: 0;
		font: var(--t-scene);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.face {
		flex: none;
		width: 44px;
		height: 44px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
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
		padding: 8px var(--pad) 0;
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
