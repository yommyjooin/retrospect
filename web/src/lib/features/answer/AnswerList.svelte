<!--
  시즌 안 화면의 답 목록(#568, flows 11 "시즌 안 화면 공통"). 남의 아지트 `SeasonView`와 다이어리 `SeasonPage`가 같이 쓴다.
  목록 카드(AnswerListCard) + 미리보기 실패 줄 + 한 장 화면(AnswerPage) + 답마다 한마디 상태(SeasonThreads)를 한 곳에 둔다.
  - 한마디는 화면에 보이는 카드와 화면 아래 400px 안의 카드부터 부른다. 답마다 한 번. 한 장에서 안 부른 답을 보이면 그때 한 번.
  - 미리보기 실패 줄: 실패한 답이 하나라도 있으면 목록 맨 위에 한 줄 + "다시 시도하기" 하나. 줄이 생기거나 사라져도 보던 카드는 그 자리에 둔다.
  - 한 장을 열면 기록 하나를 더하고(주소 그대로) 넘겨도 더하지 않는다. ← 와 기기 뒤로 가기의 결과는 같다. 닫으면 넘기지 않았으면 연 때의 자리, 넘겼으면 마지막으로 본 장의 카드로 가서 그 카드의 질문 단추에 초점.
  - 쓰던 글은 SeasonThreads(답마다 화면 메모리)에 있다. 이 부품이 사라지면(시즌 안 화면을 떠남) 같이 버려진다. 기기 저장소에는 쓰지 않는다.
  - 답이 목록에서 빠지면(다이어리 지우기) 열린 한 장은 닫히고 다음 카드가 화면에 보인다.
-->
<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { pushState } from '$app/navigation';
	import { page } from '$app/state';
	import Toast from '#lib/ui/Toast.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import AnswerListCard from './AnswerListCard.svelte';
	import AnswerPage from './AnswerPage.svelte';
	import type { CommentItemWire } from '#lib/api/index.js';
	import { bindAccount } from '#lib/features/auth/index.js';
	import type { ListAnswer } from './list-item';
	import { messages } from './messages';
	import { SeasonThreads } from './season-threads.svelte';

	type Props = {
		items: readonly ListAnswer[];
		/** 한 장 머리 제목 안의 내용 */
		pageHead: Snippet;
		/** 카드와 한 장 종이 머리 줄 오른쪽 ⋯(다이어리). 없으면 없다 */
		menu?: Snippet<[ListAnswer]>;
		/** 목록 맨 위(미리보기 실패 줄 앞)의 안내 한 줄 */
		note?: Snippet;
		/** 돌아온 화면이 남겨 둔 한마디(#544). 처음 한 번만 읽는다 */
		initialComments?: ReadonlyMap<string, readonly CommentItemWire[]>;
	};
	let { items, pageHead, menu, note, initialComments }: Props = $props();

	// --- 토스트(한마디 쓰기 성공 등). 한 장이 열려 있으면 한 장 안에 그린다(뒤 화면은 inert) ---
	let toast = $state<string | null>(null);
	let toastKey = $state(0);
	const notify = (text: string) => {
		toast = text;
		toastKey += 1;
	};
	const hideToast = () => (toast = null);

	// --- 답마다 한마디 상태 ---
	// 이 화면을 연 계정(#755). 한마디 쓰기·지우기·숨기기는 이 계정으로 보낸다
	const account = bindAccount();
	const threads = new SeasonThreads(notify, account, untrack(() => initialComments));

	/** 받아 둔 한마디(마당 길을 누를 때 남긴다, #544) */
	export function comments(): Map<string, CommentItemWire[]> {
		return threads.comments();
	}
	const targets = () => items.map((a) => ({ id: a.id, commentable: a.commentable, isMine: a.isMine }));
	untrack(() => threads.sync(targets()));
	$effect.pre(() => {
		const t = targets();
		untrack(() => threads.sync(t));
	});

	// --- 미리보기 실패 줄이 생기거나 사라져도 보던 카드는 그 자리에 둔다(위로 지나간 줄일 때만 스크롤 자리를 맞춘다) ---
	let lineShown = untrack(() => threads.showFailLine);
	$effect.pre(() => {
		const show = threads.showFailLine;
		untrack(() => {
			if (show === lineShown) return;
			lineShown = show;
			if (window.scrollY <= 0) return;
			const ref = [...document.querySelectorAll<HTMLElement>('[data-answer-card]')].find((el) => el.getBoundingClientRect().bottom > 0);
			if (!ref) return;
			const before = ref.getBoundingClientRect().top;
			void tick().then(() => {
				const d = ref.getBoundingClientRect().top - before;
				if (d !== 0) window.scrollBy(0, d);
			});
		});
	});

	// --- 한 장 화면 ---
	let openId = $state<string | null>(null);
	let curId = $state('');
	const pageOpen = $derived(openId !== null && page.state.answerPage !== undefined);
	/** 마지막으로 본 장의 번호(답이 빠졌을 때 다음 카드를 정한다) */
	let lastIndex = 0;

	/** 기록이 쌓인 것을 한 번 봤다(`pushState`는 비동기라 쌓이기 전에 "닫혔다"로 읽지 않으려고) */
	let armed = false;

	function open(id: string) {
		openId = id;
		curId = id;
		armed = false;
		void pushState('', { answerPage: true });
	}
	/** ← · Esc: 기록을 되돌린다. 기기 뒤로 가기와 같은 길이다 */
	function close() {
		if (page.state.answerPage !== undefined) history.back();
	}

	function showCard(id: string, scroll: boolean) {
		void tick().then(() => {
			const btn = document.querySelector<HTMLElement>(`[data-answer-go="${CSS.escape(id)}"]`);
			if (!btn) return;
			if (scroll) btn.closest('article')?.scrollIntoView({ block: 'nearest' });
			btn.focus({ preventScroll: true });
		});
	}

	// 기록이 되돌려져 한 장이 닫혔다(←, 기기 뒤로 가기)
	$effect(() => {
		if (openId === null) return;
		if (page.state.answerPage !== undefined) {
			armed = true;
			return;
		}
		if (!armed) return;
		// 글쓰기 같은 다른 화면이 같은 기록 자리에 올라왔을 뿐이면 닫지 않는다(그 화면이 돌아오면 다시 보인다)
		if (Object.keys(page.state).length > 0) return;
		const flipped = curId !== openId;
		const id = curId;
		armed = false;
		openId = null;
		showCard(id, flipped);
	});

	// 답이 목록에서 빠졌다: 열린 한 장을 닫고 다음 카드를 화면에 보인다
	$effect(() => {
		if (openId === null) return;
		const idx = items.findIndex((a) => a.id === curId);
		if (idx >= 0) {
			lastIndex = idx;
			return;
		}
		const next = items[Math.min(lastIndex, items.length - 1)];
		if (!next) {
			openId = null;
			return;
		}
		curId = next.id;
		openId = next.id;
		close();
		showCard(next.id, true);
	});
</script>

{#snippet cardMenu(a: ListAnswer)}
	{#if menu}{@render menu(a)}{/if}
{/snippet}

<div class="alist">
	{#if note}{@render note()}{/if}
	{#if threads.showFailLine}
		<div class="fstrip" role="status">
			<p>{messages.commentsFailed}</p>
			<button type="button" class="btn line sm" aria-disabled={threads.retrying} onclick={() => void threads.retryFailed()}
				>{commonMessages.retry}</button
			>
		</div>
	{/if}
	<div class="cards">
		{#each items as a (a.id)}
			{#snippet m()}{@render cardMenu(a)}{/snippet}
			<AnswerListCard
				item={a}
				thread={threads.get(a.id)}
				onopen={() => open(a.id)}
				onnear={() => threads.request(a.id)}
				menu={menu ? m : undefined}
			/>
		{/each}
	</div>
</div>

{#if pageOpen}
	<AnswerPage
		{items}
		{curId}
		oncur={(id: string) => (curId = id)}
		{threads}
		head={pageHead}
		{menu}
		onclose={close}
		{toast}
		{toastKey}
		onhidetoast={hideToast}
	/>
{:else}
	<Toast text={toast} key={toastKey} onhide={hideToast} />
{/if}

<style>
	.alist {
		/* 줄이 생기거나 사라질 때 스크롤 자리는 위에서 직접 맞춘다 */
		overflow-anchor: none;
	}
	.fstrip {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 12px;
		padding: 8px 8px 8px 16px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper2);
		color: var(--ink);
	}
	.fstrip p {
		flex: 1;
		min-width: 0;
		font: var(--t-body);
	}
	.fstrip button[aria-disabled='true'] {
		opacity: 0.5;
		cursor: default;
	}
</style>
