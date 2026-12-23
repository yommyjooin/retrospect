<!--
  카드 안 한마디 구역(#481, flows 7 "한마디"·"최소 범위 [12/25]", system.md 한마디 줄·점선 구분).
  - 카드 답 아래, 2px 점선 위에 목록(role=list "한마디", 최신순). 한마디 줄 = 쓴 사람 얼굴(36)·닉네임·날짜·글.
  - 최신순(서버가 준 순서, 새 한마디는 맨 위). 내가 쓴 것(어느 카드든): 닉네임 옆 "(나)" + "지우기"(확인 시트는 CommentDeleteSheet가 연다. 넘겨보기 AnswerFlip과 남의 아지트 SeasonView가 함께 쓴다).
  - 내 답 카드(12-17): 남이 쓴 한마디에 "숨기기"(확인 없음). 맨 아래 "숨긴 한마디 보기"는 숨긴 것이 있을 때만(숫자 없음) → 숨긴 한마디마다 "다시 보이기".
  - 상태: 불러오는 중(막대, 알림 없음) / 실패(한 줄 + "다시 시도하기"; 403·404면 "이 답의 한마디를 이제 볼 수도 쓸 수도 없어요." 한 줄만) / 비면 아무것도 없다(12-17: 빈 상태 문장 없음).
  - 개수를 어디에도 그리지 않는다.
-->
<script lang="ts">
	import { PersonIcon } from '#lib/scene/index.js';
	import { azitPathOf } from '#lib/features/azit/index.js';
	import { dayLabel } from '#lib/ui/day.js';
	import { commonMessages } from '#lib/ui/messages.js';
	import type { CommentItemWire } from '#lib/api/index.js';
	import type { CardComments } from './comments.svelte';
	import { messages } from './messages';

	let { c }: { c: CardComments } = $props();
	let section = $state<HTMLElement>();

	// 쓰기에 성공하면 목록을 맨 위로 올려 새 한마디(맨 위 줄)가 보이게 한다(12-17)
	$effect(() => {
		if (c.sentTick === 0) return;
		void c.sentTick;
		queueMicrotask(() => section?.querySelector('ul li')?.scrollIntoView({ block: 'nearest' }));
	});
</script>

{#snippet row(item: CommentItemWire, mode: 'shown' | 'hidden')}
	<li class="c">
		<div class="cb">
			<p class="cw">
				<!-- 쓴 사람: 얼굴 + 닉네임이 링크 하나, 그 사람의 아지트로(#714 11 자리 표 10·11). 내 한마디는 내 아지트 탭 -->
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- azitPathOf가 resolve로 만든 주소 -->
				<a class="wl" href={azitPathOf(item.author_nickname, item.is_mine)}>
					<span class="av" aria-hidden="true"><PersonIcon icon={item.author_icon} size="face" cell={2} /></span>
					<b>{item.author_nickname}{#if item.is_mine}<span class="own">{messages.me}</span>{/if}</b>
				</a>
				<span class="cd">{dayLabel(item.created_at)}</span>
			</p>
			<p class="ct">{item.body}</p>
		</div>
		{#if item.is_mine}
			<button
				type="button"
				class="act"
				aria-label={messages.commentDeleteLabel(item.author_nickname)}
				onclick={() => c.askDelete(item)}>{messages.commentDelete}</button
			>
		{:else if c.isMine && mode === 'shown'}
			<button
				type="button"
				class="act"
				aria-label={messages.commentHideLabel(item.author_nickname)}
				aria-disabled={c.busyId !== null}
				onclick={() => c.setHidden(item, true)}>{messages.commentHide}</button
			>
		{:else if c.isMine && mode === 'hidden'}
			<button
				type="button"
				class="act"
				aria-label={messages.commentUnhideLabel(item.author_nickname)}
				aria-disabled={c.busyId !== null}
				onclick={() => c.setHidden(item, false)}>{messages.commentUnhide}</button
			>
		{/if}
	</li>
{/snippet}

<section class="thread" bind:this={section} aria-busy={c.status === 'loading'}>
	{#if c.status === 'gone'}
		<p class="gone" role="status">{messages.commentClosed}</p>
	{:else if c.status === 'failed'}
		<div class="fail">
			<p>{messages.commentsFailed}</p>
			<button type="button" class="btn line sm" onclick={() => c.load()}>{commonMessages.retry}</button>
		</div>
	{:else if c.status === 'loading'}
		<div class="wait" aria-hidden="true"><span></span><span></span></div>
	{:else}
		{#if c.shown.length > 0}
			<ul class="list" aria-label={messages.commentListLabel}>
				{#each c.shown as item (item.id)}{@render row(item, 'shown')}{/each}
			</ul>
		{/if}
		{#if c.isMine && c.hidden.length > 0}
			<button type="button" class="more" aria-expanded={c.showHidden} onclick={() => (c.showHidden = !c.showHidden)}
				>{messages.showHidden}</button
			>
			{#if c.showHidden}
				<ul class="list" aria-label={messages.hiddenListLabel}>
					{#each c.hidden as item (item.id)}{@render row(item, 'hidden')}{/each}
				</ul>
			{/if}
		{/if}
	{/if}
</section>

<style>
	.thread {
		flex: none;
		margin-top: 16px;
		padding-top: 12px;
		border-top: 2px dotted var(--meta);
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin: 0 0 8px;
		padding: 0;
		list-style: none;
	}
	.c {
		display: flex;
		align-items: flex-start;
		gap: var(--sp-3);
	}
	.av {
		flex: none;
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border: 2px solid var(--line);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.wl {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-3);
		min-width: 48px;
		min-height: 48px;
		color: inherit;
		text-decoration: none;
	}
	.cb {
		flex: 1;
		min-width: 0;
	}
	.cw {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 8px;
		font: var(--t-label);
		color: var(--ink);
	}
	.own {
		font-weight: 400;
		opacity: 0.75;
	}
	.cd {
		font: var(--t-meta);
		color: var(--meta);
	}
	.ct {
		font: var(--t-body);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		word-break: keep-all;
	}
	.act,
	.more {
		flex: none;
		min-width: 48px;
		min-height: 48px;
		margin: -8px -6px -8px 0;
		padding: 0 8px;
		border: 0;
		background: none;
		color: var(--meta);
		font: var(--t-meta-strong);
		text-decoration: underline;
		cursor: pointer;
	}
	.act[aria-disabled='true'] {
		text-decoration: none;
		cursor: default;
	}
	.more {
		display: block;
		margin: 0;
		padding: 0;
	}
	.fail {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		font: var(--t-body);
		color: var(--ink);
	}
	.gone {
		font: var(--t-body);
		color: var(--ink);
	}
	.wait {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.wait span {
		display: block;
		height: 14px;
		border-radius: 7px;
		background: var(--hair);
	}
	.wait span:last-child {
		width: 60%;
	}
</style>
