<!--
  넘겨보기 자리(흐름 03 ①, #201). 넘겨보기(질문별·사람별·한 통씩, 4-x)는 ②에서 이 자리를 바꾼다.
  ①은 들어가는 길(장식 → 이름표 → 한 번 더, [함께한 사람] 줄, 답 카드)이 그 사람·그 질문의 답에 닿는 데까지만 둔다:
  - 사람별(person): 그 사람의 공개된 답을 질문 순서로. 없으면 "아직 남겨 둔 답이 없어요"(4-6, 12-05).
  - 질문별(question): 그 질문의 답을 읽는 순서(내 답 → 가나다)로.
  - 왼쪽 위 ← "뒤로" = 들어온 곳(onclose). 넘기기·소인·끝 장·한마디는 ② 몫이다.
  받은 답(ReadAnswer)만 그린다. 남의 나만 보는 답은 서버가 주지 않고 read.ts가 한 번 더 거른다.
-->
<script lang="ts">
	import type { SeasonQuestion } from '#lib/features/season/index.js';
	import { seoulDay } from '#lib/features/season/index.js';
	import { messages } from './messages';
	import { readingOrder, type ReadAnswer } from './read';

	type Props = {
		mode: 'person' | 'question';
		/** person: 닉네임, question: 질문 id */
		target: string;
		questions: readonly SeasonQuestion[];
		answers: readonly ReadAnswer[];
		onclose: () => void;
	};

	let { mode, target, questions, answers, onclose }: Props = $props();

	let back = $state<HTMLButtonElement>();
	$effect(() => {
		back?.focus();
	});

	/** 질문 순서: 공개 전 질문(position) → 공개일 질문 */
	const qOrder = $derived(
		new Map(
			[...questions]
				.sort((a, b) => Number(a.phase === 'after_reveal') - Number(b.phase === 'after_reveal') || a.position - b.position)
				.map((q, i): [string, number] => [q.id, i])
		)
	);
	const qText = $derived(new Map(questions.map((q): [string, string] => [q.id, q.text])));

	const list = $derived(
		mode === 'person'
			? answers
					.filter((a) => a.authorNickname === target)
					.sort((a, b) => (qOrder.get(a.questionId) ?? 0) - (qOrder.get(b.questionId) ?? 0))
			: readingOrder(answers.filter((a) => a.questionId === target))
	);
	const title = $derived(mode === 'person' ? messages.flipPersonTitle(target) : (qText.get(target) ?? ''));
</script>

<div class="flip surface-paper" role="dialog" aria-modal="true" aria-label={title}>
	<header class="head">
		<button type="button" class="back" aria-label={messages.flipBack} bind:this={back} onclick={onclose}>
			<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
				<path d="M1 4h7v1H1zM2 3h1v1H2zM3 2h1v1H3zM4 1h1v1H4zM2 5h1v1H2zM3 6h1v1H3zM4 7h1v1H4z" fill="currentColor" />
			</svg>
		</button>
		<p class="title">{title}</p>
	</header>
	<div class="body">
		{#if list.length === 0}
			<p class="empty">{messages.noSharedAnswer}</p>
		{:else}
			{#each list as a (a.id)}
				<article class="leaf">
					{#if a.isPrivate}<p class="pv">{messages.privateMark}</p>{/if}
					{#if mode === 'person'}
						<p class="lq">{qText.get(a.questionId) ?? ''}</p>
					{:else}
						<p class="who">{a.authorNickname}{a.isMine ? '(나)' : ''}</p>
					{/if}
					<p class="lans">{a.body}</p>
					<p class="d">{seoulDay(a.createdAt)}</p>
				</article>
			{/each}
		{/if}
	</div>
</div>

<style>
	.flip {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		flex-direction: column;
		background: var(--paper);
		color: var(--tx);
	}
	.head {
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 12px 0 4px;
		border-bottom: 1px solid var(--hair);
	}
	.back {
		flex: none;
		width: 48px;
		height: 48px;
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.title {
		flex: 1;
		min-width: 0;
		font: var(--t-title);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 16px var(--pad) 32px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.leaf {
		padding: 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		box-shadow: 0 3px 0 var(--ink);
	}
	.pv {
		font: var(--t-meta-strong);
		color: var(--meta);
	}
	.lq,
	.who {
		font: var(--t-row);
	}
	.lans {
		margin-top: 8px;
		font: var(--t-read);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.d {
		margin-top: 8px;
		font: var(--t-meta);
		color: var(--meta);
	}
	.empty {
		padding: 48px 0;
		text-align: center;
		font: var(--t-title);
	}
</style>
