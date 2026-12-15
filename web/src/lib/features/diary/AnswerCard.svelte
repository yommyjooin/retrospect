<!--
  다이어리 답 하나(design/current/diary-more.md "화면 읽기"·"토큰 이름"): 질문 + 본문 + 날짜·표시 줄 + ⋯.
  - 본문은 세 줄 뒤 "…"와 "더 읽기"(넘칠 때만). 누르면 그 자리에서 펼치고 버튼이 사라진다.
  - ⋯ 버튼 이름 "이 답에 할 수 있는 것". 누르면 부르는 쪽이 동작 시트를 연다.
  - 표시: 나만 보는 답은 글자 표시(혼자 시즌은 부르는 쪽이 showTag=false로 넘긴다). 보관·지운 질문의 답은 "시즌에서 보관된 질문"·"시즌에서 지워진 질문"(#360)이 붙는다(나만 보는 답 표시와 함께 붙을 수 있다).
  남의 답·닉네임·개수는 이 부품이 받지 않는다.
-->
<script lang="ts">
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { messages } from './messages';
	import { dayLabel, questionStateTag, type DiaryAnswer } from './model';

	type Props = { answer: DiaryAnswer; showTag: boolean; onactions: () => void };
	let { answer, showTag, onactions }: Props = $props();

	let bodyEl = $state<HTMLElement>();
	let open = $state(false);
	let long = $state(false);

	// 접힌 동안 넘치는지 잰다. 글이 바뀌거나 폭이 바뀌면(회전, 글꼴 로딩) 다시 잰다
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		void answer.body;
		const measure = () => {
			if (!open) long = el.scrollHeight > el.clientHeight + 1;
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});
</script>

<article class="card">
	<div class="top">
		<p class="q">{answer.questionText}</p>
		<button type="button" class="more" aria-label={messages.actions} onclick={onactions}>
			<PixelIcon glyph="more" />
		</button>
	</div>
	<p class="body" class:clamp={!open} bind:this={bodyEl}>{answer.body}</p>
	{#if long && !open}
		<button type="button" class="tlink" onclick={() => (open = true)}>{messages.readMore}</button>
	{/if}
	<p class="meta">
		<span class="date">{dayLabel(answer.createdAt)}</span>
		{#if showTag}<span class="tag">{messages.privateTag}</span>{/if}
		{#if questionStateTag(answer)}<span class="tag">{questionStateTag(answer)}</span>{/if}
	</p>
</article>

<style>
	.card {
		padding: 14px 8px 8px 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		box-shadow: var(--shadow);
	}
	.top {
		display: flex;
		align-items: flex-start;
		gap: 4px;
	}
	.q {
		flex: 1;
		min-width: 0;
		padding-top: 4px;
		font: var(--t-row);
		color: var(--tx);
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.more {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.body {
		margin: 4px 8px 0 0;
		font: var(--t-read);
		color: var(--tx);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.body.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		margin: 4px 8px 4px 0;
		font: var(--t-meta);
		color: var(--tx-meta);
	}
	.tag {
		padding: 1px 8px;
		border: 1.5px dashed var(--meta);
		border-radius: 999px;
		font: var(--t-label);
		color: var(--meta);
	}
</style>
