<!--
  참여자 질문 목록 화면(flows 10 "질문 목록", "참여자 보기", 12-24 #737). 전체 화면 위 덮개: 머리 ← + 제목 + 맨 위 줄 + 안내 한 줄 + 줄 묶음(`QuestionRows`).
  줄·요청·확인 시트는 `QuestionRows`가 한다(시즌 주인 화면과 같은 부품). 서버·계정을 모른다: 줄(`rows`)과 요청(`onadd`·`onsave`·`ondelete`)을 부르는 쪽이 넘긴다.
  길게 눌러 끌기·보관·구역 사이 옮기기는 참여자에게 없는 기능이라 줄이 그런 능력을 주지 않는다.
-->
<script lang="ts">
	import BackHead from '#lib/ui/BackHead.svelte';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import type { ContributeResult } from './contribute';
	import { contributeMessages as m } from './contribute-messages';
	import type { ZoneWire } from './manage-wire';
	import type { ListDraft, ListRow } from './question-list';
	import QuestionRows from './QuestionRows.svelte';

	type Props = {
		rows: readonly ListRow[];
		/** 보태기 열림(서버 값) */
		open: boolean;
		/** 맨 위 마감 한 줄. null이면 없다 */
		topLine: string | null;
		/** 열린 줄·쓴 칸의 글(부르는 쪽이 `createListDraft()`로 만들어 들고 있는다) */
		draft: ListDraft;
		onback: () => void;
		/** 더하기: 성공하면 새 질문 id. 요청 뒤 목록을 다시 받는 일까지 부르는 쪽이 끝낸 뒤 돌려준다 */
		onadd: (zone: ZoneWire, text: string) => Promise<ContributeResult>;
		onsave: (id: string, patch: { text?: string; zone?: ZoneWire }) => Promise<ContributeResult>;
		ondelete: (id: string) => Promise<ContributeResult>;
		/** 로그인이 풀린 것을 안다(`QuestionRows`) */
		signedOut?: boolean;
	};

	let { rows, open, topLine, draft, onback, onadd, onsave, ondelete, signedOut = false }: Props = $props();

	/** `QuestionRows`가 밖에 내놓는 것 */
	let list = $state<{ leave: (then: () => void) => void; isBusy: () => boolean }>();
</script>

<div class="list surface-paper">
	<BackHead label={m.back} onclick={() => list?.leave(onback)} sticky disabled={list?.isBusy() ?? false} />
	<div class="body">
		<ScreenHead title={m.title} focusOnMount />
		{#if open}
			{#if topLine}<p class="top">{topLine}</p>{/if}
			<p class="hint">{m.hint}</p>
		{/if}
		<QuestionRows bind:this={list} {rows} {open} {draft} {onadd} {onsave} {ondelete} {signedOut} />
	</div>
</div>

<style>
	.list {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 10;
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		background: var(--paper);
		color: var(--tx);
		animation: up 220ms ease-out;
	}
	@keyframes up {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.list {
			animation: none;
		}
	}
	.body {
		padding: 0 var(--pad) 48px;
	}
	.top {
		margin-top: 12px;
		font: var(--t-body-strong);
		color: var(--ink);
	}
	.hint {
		margin-top: 4px;
		font: var(--t-meta);
		color: var(--meta);
	}
</style>
