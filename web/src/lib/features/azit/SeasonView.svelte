<!--
  남의 아지트 시즌 안 화면(flows 11 "남의 아지트" 자리 표 "시즌 안 화면"·"답 순서"·"시즌 안 빈 상태", design/current/azit-room-1216.md V-2·X-4).
  `/azit/{닉네임}/{초대 코드}`. 그 시즌에서 방 주인(O)의 답만, 시즌 마당의 질문 순서(요약 `questions`)로.
  - 머리: ← + O의 닉네임(방 주인의 얼굴은 답이 있을 때). 시즌 이름·공개일은 머리에 두지 않는다.
  - 불러오기: 시즌 요약(질문 순서)과 `GET /invites/{code}/answers?author_nickname=O`를 next_cursor 끝까지 받는다. 서버가 그 시즌에서 볼 수 있는 답만 준다.
  - O의 답이 없으면 "이 시즌에 남긴 답이 없어요" + ←. 다시 부르지 않는다. 개수는 어디에도 없다.
  - 불러오기 실패는 제목 + "다시 시도하기"(Offline). 코드가 틀리거나 그사이 함께한 시즌이 아니게 되면(404) 방문 불가 화면과 같다(명세에 없는 자리, 테스트 README 모호점 4).
  - 한마디 읽기·쓰기는 이번 범위가 아니다(#495 뒤).
  답 한 쪽은 다이어리 시즌 안 부품과 같은 모양이어야 한다(긴 답 8줄 접기·"더 읽기"). 아래 TODO 참고.
-->
<script lang="ts">
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import BackHead from '#lib/ui/BackHead.svelte';
	import Offline from '#lib/ui/Offline.svelte';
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
					<!-- TODO(#501, 막힘): 다이어리 `AnswerCard`(긴 답 8줄 접기·"더 읽기")를 수정 없이 쓸 수 없어 임시로 줄만 그린다. 보고 참고 -->
					{#each answers as a (a.id)}
						<article class="ent">
							<p class="et">{a.questionText}</p>
							<p class="eb">{a.body}</p>
						</article>
					{/each}
				</section>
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
	.eb {
		margin-top: 8px;
		font: 400 var(--fs-4) / 32px var(--f-body);
		color: var(--ink);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
