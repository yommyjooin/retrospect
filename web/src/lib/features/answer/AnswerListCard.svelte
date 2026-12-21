<!--
  시즌 안 화면 목록 카드(#568, flows 11 "시즌 안 화면 공통" "목록 카드", design/current/u1-568.md 안 B `x-b-390`). 남의 아지트·다이어리가 같이 쓴다.
  - 평평한 종이 카드: 2px 먹 테두리, 모서리 `--r`, 그림자 없음. 나만 보는 답은 점선.
  - 위에서 아래로 날짜 줄(날짜 + 표시 + 부르는 쪽 ⋯) → 질문 단추 → 본문(4줄 뒤 흐림) → 한마디가 있으면 카드 아래 띠(미리보기 + ›), 없으면 오른쪽 아래 › 하나.
  - 누르는 곳: 질문 단추 하나가 카드 전체를 덮는다(::after). 읽는 이름은 질문 글, 카드 aria-label은 "{날짜}에 남긴 답". 띠는 aria-hidden 장식.
    ⋯ 만 따로 눌린다(위에 얹는다). 카드 안에 글자 링크·다른 단추·입력 줄이 없다.
  - 미리보기: 받은 한마디(최신순) 중 숨김 표시가 아닌 첫 한마디. 날짜 없음, 내 것은 "(나)". 한마디가 없으면(그 밖 모든 상태) 띠 없이 카드 오른쪽 아래에 › 하나(#644). 카드가 한마디를 받으면 띠가 생겨 조금 커진다.
  미리보기가 있을 때만 질문 단추에 설명 "한마디 있음"(aria-describedby, Q11-590a 정함 B). 알리지 않는다(aria-live 없음). 개수는 어디에도 없다.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PersonIcon } from '#lib/scene/index.js';
	import { dayLabel } from '#lib/ui/day.js';
	import type { CardComments } from './comments.svelte';
	import type { ListAnswer } from './list-item';
	import { messages } from './messages';

	type Props = {
		item: ListAnswer;
		/** 한마디를 부르지 않는 답이면 null */
		thread: CardComments | null;
		onopen: () => void;
		/** 화면 근처에 들어왔다(한마디를 부를 때) */
		onnear: () => void;
		/** 날짜 줄 오른쪽 끝(다이어리 ⋯) */
		menu?: Snippet;
	};
	let { item, thread, onopen, onnear, menu }: Props = $props();

	const preview = $derived(thread && thread.status === 'ready' ? (thread.shown[0] ?? null) : null);
	const hintId = $derived(`answer-hint-${item.id}`);
	const day = $derived(dayLabel(item.createdAt));

	// 4줄을 넘는 본문만 아래가 흐려진다("더 있다"만 알린다)
	let bodyEl = $state<HTMLElement>();
	let cut = $state(false);
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		void item.body;
		const measure = () => (cut = el.scrollHeight > el.clientHeight + 1);
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	});

	/** 화면 안과 아래 400px 안에 들어오면 한 번 알린다(명세 그대로, 위쪽 여유 없음) */
	function near(node: HTMLElement) {
		const io = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) {
					io.disconnect();
					onnear();
				}
			},
			{ rootMargin: '0px 0px 400px 0px' }
		);
		io.observe(node);
		return { destroy: () => io.disconnect() };
	}
</script>

{#snippet arrow()}
	<svg viewBox="0 0 9 9" width="16" height="16" shape-rendering="crispEdges" focusable="false"
		><path d="M1 4h7v1H1zM6 3h1v1H6zM5 2h1v1H5zM4 1h1v1H4zM6 5h1v1H6zM5 6h1v1H5zM4 7h1v1H4z" fill="currentColor" /></svg
	>
{/snippet}

<article class="kc" class:priv={item.isPrivate} aria-label={messages.listCardLabel(day)} data-answer-card={item.id} use:near>
	<div class="hd">
		<span class="dm">{day}</span>
		{#each item.tags as tag (tag)}<span class="status-chip">{tag}</span>{/each}
		{#if menu}<span class="kb">{@render menu()}</span>{/if}
	</div>
	<p class="q"><button type="button" class="go" data-answer-go={item.id} aria-describedby={preview ? hintId : undefined} onclick={onopen}>{item.questionText}</button></p>
	<p class="b" class:cut bind:this={bodyEl}>{item.body}</p>
	{#if preview}<span id={hintId} class="sr-only">{messages.cardHasComments}</span>{/if}
	{#if preview}
		<div class="band" aria-hidden="true">
			<span class="fav"><PersonIcon icon={preview.author_icon} size="face" cell={2} /></span>
			<p class="pv"><b>{preview.author_nickname}{#if preview.is_mine}<span class="own">{messages.me}</span>{/if}</b>{preview.body}</p>
			<span class="chv">{@render arrow()}</span>
		</div>
	{:else}
		<span class="tail" aria-hidden="true">{@render arrow()}</span>
	{/if}
</article>

<style>
	.kc {
		position: relative;
		isolation: isolate;
		margin-bottom: 12px;
		padding: 12px 16px 0;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		box-shadow: none;
	}
	.kc.priv {
		border-style: dashed;
		border-color: var(--meta);
	}
	.hd {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
	}
	.dm {
		font: var(--t-meta-strong);
		color: var(--sub);
	}
	/* ⋯ 는 카드 전체를 덮는 질문 단추 위에 얹는다 */
	.kb {
		position: relative;
		z-index: 2;
		margin: -6px -12px -6px auto;
	}
	.q {
		margin: 2px 0 0;
		font: var(--t-title);
		color: var(--ink);
	}
	.go {
		display: block;
		width: 100%;
		min-height: 48px;
		padding: 6px 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		overflow-wrap: anywhere;
		cursor: pointer;
	}
	.go::after {
		content: '';
		position: absolute;
		inset: 0;
		z-index: 1;
		border-radius: inherit;
	}
	.go:focus-visible {
		outline: none;
	}
	.go:focus-visible::after {
		outline: 3px solid var(--cta);
		outline-offset: 2px;
	}
	/* 본문: 4줄 뒤 흐림(줄 높이 --lh-body 1.6, 아래 34px가 흐려진다) */
	/* 질문 단추의 ::after(z-index 1)가 카드 전체를 덮어 본문 위를 눌러도 한 장이 열린다 */
	.b {
		max-height: calc(4 * 1.6em);
		overflow: hidden;
		font: var(--t-body);
		color: var(--ink);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	/* 4줄을 넘으면 아래 34px가 흐려진다("더 있다"만 알린다) */
	.b.cut {
		-webkit-mask-image: linear-gradient(to bottom, #000 calc(100% - 34px), transparent);
		mask-image: linear-gradient(to bottom, #000 calc(100% - 34px), transparent);
	}
	.band {
		display: flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		width: calc(100% + 32px);
		min-height: 52px;
		margin: 10px -16px 0;
		padding: 0 14px 0 16px;
		border-top: 1.5px solid var(--hair);
		border-radius: 0 0 10px 10px;
		background: var(--paper2);
		color: var(--ink);
	}
	.fav {
		flex: none;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		overflow: hidden;
		box-sizing: border-box;
	}
	.pv {
		flex: 1;
		min-width: 0;
		font: var(--t-body);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pv b {
		margin-right: 6px;
	}
	.own {
		font-weight: 400;
		opacity: 0.75;
	}
	/* 띠 안 ›: 원 없는 › 하나(#644) */
	.chv {
		flex: none;
		width: 34px;
		height: 34px;
		display: grid;
		place-items: center;
	}
	/* 한마디가 없을 때: 띠 없이 카드 오른쪽 아래에 › 하나(#644, 대표 12-21). 누르는 면은 카드 전체 그대로 */
	.tail {
		display: flex;
		justify-content: flex-end;
		padding: 0 0 10px;
		margin-right: -4px;
		color: var(--ink);
	}
</style>
