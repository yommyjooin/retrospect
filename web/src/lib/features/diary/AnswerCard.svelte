<!--
  다이어리 답 하나(design/current/diary-1216.md 안 A "일기장 한 장", diary-more.md "화면 읽기"): 질문(소제목) + 날짜·표시 줄 + 본문 + ⋯.
  - 본문은 8줄까지 펼친 채 보이고, 넘으면 8째 줄에서 "…"와 "더 읽기"(책장 보강 6). 누르면 그 자리에서 펼치고 "접기"로 돌린다.
  - ⋯는 `AnswerMenu`(Bits UI 작은 메뉴, 이름 "이 답에 할 수 있는 것"). 줄은 부르는 쪽이 정한다.
  - 표시: 나만 보는 답은 글자 표시(혼자 시즌은 부르는 쪽이 showTag=false로 넘긴다). 보관·지운 질문의 답은 "시즌에서 보관된 질문"·"시즌에서 지워진 질문"(#360)이 붙는다(나만 보는 답 표시와 함께 붙을 수 있다).
  남의 답·닉네임·개수는 이 부품이 받지 않는다.
-->
<script lang="ts">
	import AnswerMenu from './AnswerMenu.svelte';
	import { messages } from './messages';
	import { dayLabel, questionStateTag, type DiaryAnswer, type Row } from './model';

	type Props = { answer: DiaryAnswer; showTag: boolean; rows: readonly Row[]; onpick: (row: Row) => void };
	let { answer, showTag, rows, onpick }: Props = $props();

	let bodyEl = $state<HTMLElement>();
	let open = $state(false);
	/** 접혔을 때 8줄을 넘는 본문인가. 한 번 알면 펼쳐도 남긴다("접기"를 보이려고) */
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

<article class="ent" class:priv={showTag}>
	<div class="eh">
		<p class="et">{answer.questionText}</p>
		<AnswerMenu answerId={answer.id} {rows} {onpick} />
	</div>
	<p class="em">
		<span class="date">{dayLabel(answer.createdAt)}</span>
		{#if showTag}<span class="tag">{messages.privateTag}</span>{/if}
		{#if questionStateTag(answer)}<span class="tag">{questionStateTag(answer)}</span>{/if}
	</p>
	<p class="eb" class:clamp={!open} bind:this={bodyEl}>{answer.body}</p>
	{#if long && !open}
		<button type="button" class="tlink" onclick={() => (open = true)}>{messages.readMore}</button>
	{:else if long && open}
		<button type="button" class="tlink" onclick={() => (open = false)}>{messages.readFold}</button>
	{/if}
</article>

<style>
	.ent {
		position: relative;
		padding: 12px 0 14px;
	}
	.ent.priv {
		background: repeating-linear-gradient(135deg, transparent 0 8px, rgba(20, 20, 20, 0.035) 8px 16px);
	}
	.eh {
		display: flex;
		align-items: flex-start;
		gap: 4px;
	}
	.et {
		flex: 1;
		min-width: 0;
		padding-top: 10px;
		font: var(--t-title);
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.em {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 8px;
		margin-top: -6px;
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
	.eb {
		margin-top: 8px;
		padding-right: 12px;
		/* 줄무늬 종이: 줄 간격 32px에 맞춘 선 */
		font: 400 var(--fs-4) / 32px var(--f-body);
		color: var(--ink);
		background: linear-gradient(transparent 31px, #ddd5bf 31px) 0 0 / 100% 32px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.eb.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 8;
		line-clamp: 8;
		overflow: hidden;
	}
</style>
