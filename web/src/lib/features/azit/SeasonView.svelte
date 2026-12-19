<!--
  남의 아지트 시즌 안 화면(flows 11 "남의 아지트" 자리 표 "시즌 안 화면"·"답 순서"·"시즌 안 빈 상태", 같은 부품 규칙 "시즌 안 화면 공통" #568).
  `/azit/{닉네임}/{초대 코드}`. 그 시즌에서 방 주인(O)의 답만, 시즌 마당의 질문 순서(요약 `questions`)로.
  - 머리와 띠(안 3, #567·#543): `SeasonHead`(← 줄 + 꽉 찬 띠). 주인 줄(O의 얼굴 28 + "{O}의 답")과 공개일 줄, ← 줄 오른쪽 "마당 보기" 링크(`/i/{코드}`)는 이 화면만 둔다.
    시즌 이름·공개일은 시즌 요약에서(새 요청 없음). 받는 중: 띠 자리만. 실패·404에는 띠가 없다.
  - 불러오기: 시즌 요약(질문 순서)과 `GET /invites/{code}/answers?author_nickname=O`를 next_cursor 끝까지 받는다. 서버가 그 시즌에서 볼 수 있는 답만 준다.
  - O의 답이 없으면 "이 시즌에 남긴 답이 없어요" + ←. 다시 부르지 않는다. 개수는 어디에도 없다.
  - 불러오기 실패는 제목 + "다시 시도하기"(Offline). 코드가 틀리거나 그사이 함께한 시즌이 아니게 되면(404) 방문 불가 화면과 같다(명세에 없는 자리, 테스트 README 모호점 4).
  - 답 목록(#568): 다이어리와 같은 부품 `features/answer` `AnswerList`(목록 카드 + 한 장 화면 + 답마다 한마디). 한마디는 모든 답이 대상이다(함께한 시즌은 공개가 지났다).
    이 화면은 방 주인의 답만이라 숨기기가 없고(isMine false) ⋯ 메뉴가 없다. 한 장 머리는 O의 얼굴 + 닉네임.
-->
<script lang="ts">
	import { PersonIcon, toPersonIcon } from '#lib/scene/index.js';
	import { resolve } from '$app/paths';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import Offline from '#lib/ui/Offline.svelte';
	import { AnswerList, type ListAnswer } from '#lib/features/answer/index.js';
	import type { LoadFailure } from '#lib/ui/messages.js';
	import { loadOwnerAnswers, loadSummary } from './api';
	import { messages } from './messages';
	import { orderOwnerAnswers, type OwnerAnswer } from './model';
	import SeasonHead from './SeasonHead.svelte';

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
	/** 띠의 시즌 이름·공개일(시즌 요약 `season`) */
	let season = $state<{ title: string; revealAt: string } | null>(null);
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
		season = { title: summary.summary.season.title, revealAt: summary.summary.season.reveal_at };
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
	<a class="yard" href={resolve('/i/[code]', { code })}>{messages.viewYard}</a>
{/snippet}

{#snippet ownerLine()}
	<p class="own">
		{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={2} /></span>{/if}
		<span>{messages.ownerAnswers(nickname)}</span>
	</p>
{/snippet}

{#snippet pageHead()}
	{#if face}<span class="face" aria-hidden="true"><PersonIcon icon={toPersonIcon(face)} size="face" cell={2} /></span>{/if}
	<span class="nick">{nickname}</span>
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
		<SeasonHead
			backLabel={messages.backLabel}
			onback={back}
			title={status === 'ready' && season ? season.title : null}
			day={season ? messages.revealDone(dayLabel(season.revealAt)) : ''}
			owner={ownerLine}
			end={yardLink}
		/>
		{#if status === 'loading'}
			<p class="center" aria-live="polite">{lateLoading ? messages.loading : ''}</p>
		{:else if answers.length === 0}
			<p class="center">{messages.seasonEmpty}</p>
		{:else}
			<main>
				<AnswerList {items} {pageHead} />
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
	.nick {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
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
</style>
