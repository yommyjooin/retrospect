<!--
  시즌 안 화면 한 장 화면(#568, flows 11 "시즌 안 화면 공통" "한 장 화면"). 목록 카드를 누르면 열린다. 남의 아지트·다이어리가 같이 쓴다.
  몸은 넘겨보기 사람별 모양(AnswerFlip)과 같다: 위 ← + 한 장 머리, 가운데 종이 한 장(날짜·표시·⋯, 질문, 본문 전체, 한마디 전체), 아래 고정 입력 줄 하나, 그 아래 둥근 앞·뒤 단추.
  - 본문은 접지 않는다(줄 노트 배경). 쪽 수·끝 장 줄("다음 사람"·"질문 보고 쓰기")이 없다. 첫 장에 앞 단추, 끝 장에 뒤 단추가 없고 돌지 않는다.
  - 한마디 상태는 목록과 같은 것(SeasonThreads)을 쓴다. 장을 열 때 다시 부르지 않고, 아직 안 부른 답을 보이면 그때 한 번 부른다.
  - 입력 줄은 화면에 하나이고 지금 보이는 장의 답에 쓴다. 쓰던 글은 답마다 상태에 있다(장을 넘겨도 남는다).
  - 한마디를 부르지 않는 답(다이어리 공개 전·지운 시즌·보관/지운 질문)의 장은 한마디 자리·입력 줄이 없다.
  - 넘기기: 앞·뒤 단추, 좌우 쓸기, 키보드 ←/→. ←·Esc는 닫기(부르는 쪽이 기록과 함께 닫는다). 열면 초점은 한 장 머리 제목으로 간다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Toast from '#lib/ui/Toast.svelte';
	import { dayLabel } from '#lib/ui/day.js';
	import { inertBehind } from '#lib/ui/inert.js';
	import CommentBar from './CommentBar.svelte';
	import CommentDeleteSheet from './CommentDeleteSheet.svelte';
	import CommentThread from './CommentThread.svelte';
	import type { ListAnswer } from './list-item';
	import { messages } from './messages';
	import type { SeasonThreads } from './season-threads.svelte';

	type Props = {
		items: readonly ListAnswer[];
		/** 지금 보이는 장의 답 id */
		curId: string;
		oncur: (id: string) => void;
		threads: SeasonThreads;
		/** 한 장 머리 제목 안의 내용(남의 아지트: 아이콘 + 닉네임, 다이어리: 시즌 이름) */
		head: Snippet;
		/** 종이 머리 줄 오른쪽 ⋯(다이어리) */
		menu?: Snippet<[ListAnswer]>;
		onclose: () => void;
		toast: string | null;
		toastKey: number;
		onhidetoast: () => void;
	};
	let { items, curId, oncur, threads, head, menu, onclose, toast, toastKey, onhidetoast }: Props = $props();

	const i = $derived(Math.max(0, items.findIndex((a) => a.id === curId)));
	const item = $derived(items[i] ?? null);
	const thread = $derived(item ? threads.get(item.id) : null);
	let dir = $state<'next' | 'prev' | null>(null);

	// 아직 안 부른 답이 보이면 그때 한 번 부른다(이미 부른 답은 다시 부르지 않는다)
	$effect(() => {
		const id = item?.id;
		if (id) threads.request(id);
	});

	function go(step: 1 | -1) {
		const next = items[i + step];
		if (!next) return;
		dir = step > 0 ? 'next' : 'prev';
		oncur(next.id);
	}

	function onkey(e: KeyboardEvent) {
		if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
		// 이 화면 밖(확인 창·메뉴)에서 온 키는 그쪽 몫이다
		if (e.target instanceof Node && e.target !== document.body && root && !root.contains(e.target)) return;
		const open = threads.deleting();
		if (open) {
			if (e.key === 'Escape') {
				open.cancelDelete();
				e.preventDefault();
				e.stopPropagation();
			}
			return;
		}
		// 입력칸에서 쓰는 중 ←/→는 글자 옮기기다
		if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return;
		if (e.key === 'ArrowRight') go(1);
		else if (e.key === 'ArrowLeft') go(-1);
		else if (e.key === 'Escape') onclose();
		else return;
		e.preventDefault();
		e.stopPropagation();
	}

	// --- 쓸어 넘기기: 가로로 충분히 끌고 세로보다 클 때만(스크롤을 막지 않는다) ---
	const SWIPE_PX = 60;
	let drag: { id: number; x: number; y: number } | null = null;
	function onpointerdown(e: PointerEvent & { currentTarget: HTMLElement }) {
		if (e.button !== 0 || (e.target instanceof Element && e.target.closest('button, input'))) return;
		drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
		e.currentTarget.setPointerCapture(e.pointerId);
	}
	function onpointerup(e: PointerEvent) {
		const d = drag;
		drag = null;
		if (!d || d.id !== e.pointerId) return;
		const dx = e.clientX - d.x;
		const dy = e.clientY - d.y;
		if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
	}

	// --- 열린 동안 뒤 화면 inert, 열면 초점은 한 장 머리 제목으로 ---
	let root = $state<HTMLElement>();
	let heading = $state<HTMLElement>();
	$effect(() => {
		if (!root) return;
		const release = inertBehind(root);
		heading?.focus({ preventScroll: true });
		return release;
	});

</script>

<svelte:window onkeydown={onkey} />

{#snippet arrow(left: boolean)}
	<svg viewBox="0 0 9 9" width="22" height="22" aria-hidden="true" shape-rendering="crispEdges">
		<path
			d={left
				? 'M1 4h7v1H1zM2 3h1v1H2zM3 2h1v1H3zM4 1h1v1H4zM2 5h1v1H2zM3 6h1v1H3zM4 7h1v1H4z'
				: 'M1 4h7v1H1zM6 3h1v1H6zM5 2h1v1H5zM4 1h1v1H4zM6 5h1v1H6zM5 6h1v1H5zM4 7h1v1H4z'}
			fill="currentColor"
		/>
	</svg>
{/snippet}

<div class="flip surface-theme" role="dialog" aria-modal="true" aria-labelledby="answer-page-head" bind:this={root}>
	<header class="fhd">
		<button type="button" class="back" aria-label={messages.flipBack} onclick={onclose}>{@render arrow(true)}</button>
		<h2 class="mid" id="answer-page-head" tabindex="-1" bind:this={heading}>{@render head()}</h2>
		<span class="spacer" aria-hidden="true"></span>
	</header>

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="stage" aria-live="polite" {onpointerdown} {onpointerup} onpointercancel={() => (drag = null)}>
		{#key item?.id}
			{#if item}
				<article class="leaf surface-paper cur" class:in-next={dir === 'next'} class:in-prev={dir === 'prev'} class:priv={item.isPrivate}>
					<div class="lh">
						<span class="meta">{dayLabel(item.createdAt)}</span>
						{#each item.tags as tag (tag)}<span class="status-chip">{tag}</span>{/each}
						{#if menu}<span class="lm">{@render menu(item)}</span>{/if}
					</div>
					<p class="lq">{item.questionText}</p>
					<p class="lans">{item.body}</p>
					{#if thread}<CommentThread c={thread} />{/if}
				</article>
			{/if}
		{/key}
	</div>

	{#if thread && item}
		<CommentBar c={thread} nickname={item.authorNickname} mine={item.isMine} />
	{/if}

	<nav class="fnav">
		{#if i > 0}
			<button type="button" class="rbtn" aria-label={messages.flipPrev} onclick={() => go(-1)}>{@render arrow(true)}</button>
		{:else}
			<span class="rbtn-gap" aria-hidden="true"></span>
		{/if}
		{#if i < items.length - 1}
			<button type="button" class="rbtn" aria-label={messages.flipNext} onclick={() => go(1)}>{@render arrow(false)}</button>
		{/if}
	</nav>
	<Toast text={toast} key={toastKey} onhide={onhidetoast} />
	{#if thread}<CommentDeleteSheet c={thread} />{/if}
</div>

<style>
	.flip {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 30;
		display: flex;
		flex-direction: column;
		background: var(--bg);
		color: var(--on-bg);
		padding-bottom: var(--kb, 0px);
		box-sizing: border-box;
	}
	.fhd {
		flex: none;
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 8px;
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
		color: var(--on-bg);
		cursor: pointer;
	}
	.spacer {
		flex: none;
		width: 48px;
	}
	.mid {
		flex: 1;
		min-width: 0;
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 8px;
		font: var(--t-title);
		outline: none;
	}
	.stage {
		flex: 1;
		min-height: 0;
		position: relative;
		overflow: hidden;
		touch-action: pan-y;
	}
	.leaf {
		position: absolute;
		top: 4px;
		bottom: 8px;
		left: 24px;
		right: 24px;
		display: flex;
		flex-direction: column;
		padding: 22px 18px 14px;
		overflow-y: auto;
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--ink);
		border-radius: 14px;
		box-shadow: var(--shadow);
	}
	.leaf.priv {
		border-style: dashed;
	}
	.leaf::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 0;
		height: 7px;
		background: repeating-linear-gradient(-45deg, var(--red) 0 8px, var(--paper) 8px 14px, var(--link) 14px 22px, var(--paper) 22px 28px);
	}
	.leaf.in-next {
		animation: lin-next 0.2s ease-out;
	}
	.leaf.in-prev {
		animation: lin-prev 0.2s ease-out;
	}
	@keyframes lin-next {
		from {
			transform: translateX(40px);
			opacity: 0.4;
		}
	}
	@keyframes lin-prev {
		from {
			transform: translateX(-40px);
			opacity: 0.4;
		}
	}
	.lh {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
	}
	.meta {
		font: var(--t-meta-strong);
		color: var(--meta);
	}
	.lm {
		margin: -8px -12px -8px auto;
	}
	.lq {
		margin-top: 6px;
		font: var(--t-title);
		overflow-wrap: anywhere;
	}
	/* 본문이 남는 자리를 채워 한마디 구역이 종이 아래(입력 줄 바로 위)에 앉는다(넘겨보기 카드와 같다) */
	.lans {
		flex: 1 0 auto;
		margin-top: 12px;
		padding-right: 4px;
		font: 400 var(--fs-4) / 32px var(--f-body);
		background: linear-gradient(transparent 31px, #ddd5bf 31px) 0 0 / 100% 32px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.fnav {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 68px;
		padding: 4px 14px 12px;
	}
	.rbtn,
	.rbtn-gap {
		flex: none;
		width: 52px;
		height: 52px;
	}
	.rbtn {
		display: grid;
		place-items: center;
		padding: 0;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink);
		cursor: pointer;
	}
	.rbtn:active:not(:disabled) {
		transform: translateY(var(--btn-press-y, 2px));
	}
</style>
