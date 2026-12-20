<!--
  방 안 주인 머리 위 말풍선 한 자리(#552, flows 11 "아지트 말풍선", design/current/azit-bubble-552.md). 내 방·남의 방이 같은 부품을 쓴다.
  Room의 `children`(방 그림 위 겹침 칸, 누르지 못하는 층) 안에 놓는다. 자리만 정한다: 사람 머리 위, 방 그림 안으로 가둔다(배치는 #543 그대로).
  - `texts`: 이 자리에서 차례로 바뀌는 글. 둘 이상이면 4초마다 바뀌고 끝없이 돈다(움직임 줄이기·`paused`·탭이 가려진 동안은 세지 않는다).
    바뀔 때 화면 읽기 프로그램이 읽지 않는다: `aria-live`·`role=status`를 쓰지 않는다.
  - `label`이 있으면 말풍선 전체가 단추 하나(이름이 label, 글 그림은 읽지 않는다). 없으면 글이다.
  - `advance`(남의 방): 그림은 `aria-hidden`. 누르면 다음 글, 누른 뒤에는 저절로 돌지 않는다. 읽는 글은 `reading` 숨은 글이 모든 말풍선을 순서대로 한 번 읽는다.
  - `tone` guide: 안내 말풍선(옅은 금색, 글 400, 위아래로 천천히 흔들림). paper: 내가 쓴 말풍선(종이색, 글 700).
  - 개수·차례 숫자·점을 그리지 않는다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { BUBBLE_STEP_MS } from './bubble-text';
	import { avatarFootPoint, ROOM_VIEW_FIXED } from './room-art';

	type Props = {
		texts: readonly string[];
		tone: 'paper' | 'guide';
		/** 방에 주인 사람이 있다(꼬리가 머리를 가리킨다). 없으면 꼬리 없이 방 가운데 */
		icon: boolean;
		label?: string;
		badge?: boolean;
		onpress?: () => void;
		advance?: boolean;
		/** 멈춘다(쓰기 시트가 열린 동안). 풀리면 첫 글부터 */
		paused?: boolean;
		reading?: readonly string[];
	};
	let { texts, tone, icon, label, badge = false, onpress, advance = false, paused = false, reading }: Props = $props();

	const pt = avatarFootPoint();
	/** 방 안 사람 아이콘(cell 3)의 높이와 말풍선 꼬리 길이 */
	const PERSON_H = 66;
	const TAIL = 7;
	const EDGE = 12;

	let W = $state(0);
	let H = $state(0);
	let w = $state(0);
	let index = $state(0);
	/** 남의 방에서 눌렀다: 그 뒤로는 저절로 돌지 않는다 */
	let stopped = $state(false);
	let reduced = $state(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

	$effect(() => {
		const mq = matchMedia('(prefers-reduced-motion: reduce)');
		const on = () => (reduced = mq.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});

	const count = $derived(texts.length);
	const text = $derived(texts[index % Math.max(count, 1)] ?? '');

	// 글 목록이 바뀌거나 멈춤이 풀리면 첫 글부터
	$effect(() => {
		void texts.join('\u0000');
		void paused;
		untrack(() => (index = 0));
	});

	// 4초마다 다음 글. 탭이 가려지면 세지 않고, 다시 보이면 보이던 글부터 이어 센다
	$effect(() => {
		const n = count;
		if (n < 2 || reduced || stopped || paused) return;
		let id: ReturnType<typeof setInterval> | undefined;
		const stop = () => {
			if (id !== undefined) clearInterval(id);
			id = undefined;
		};
		const start = () => {
			if (id === undefined) id = setInterval(() => (index = (index + 1) % n), BUBBLE_STEP_MS);
		};
		const onVisibility = () => (document.visibilityState === 'hidden' ? stop() : start());
		if (document.visibilityState !== 'hidden') start();
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});

	function step() {
		stopped = true;
		index = (index + 1) % count;
	}

	// 자리: 방 그림 배율(Room과 같은 식)로 사람 머리 위. 가로는 방 안으로 가둔다
	const scale = $derived(Math.max(W / 390, H / 400));
	const personX = $derived(icon ? W / 2 + (pt.x - 195) * scale : W / 2);
	const bodyBottom = $derived(icon ? (pt.y - ROOM_VIEW_FIXED.y) * scale - PERSON_H - TAIL : H * 0.3);
	const rightPad = $derived(badge ? EDGE + 12 : EDGE);
	const left = $derived(Math.max(EDGE, Math.min(personX - w / 2, W - rightPad - w)));
	const tailX = $derived(Math.max(18, Math.min(personX - left, w - 18)));
	const ready = $derived(W > 0 && w > 0);
</script>

{#snippet face()}
	<span class="face {tone}" class:bob={tone === 'guide'}>
		<!-- 꼬리는 말풍선 뒤에 깔려 윗절반이 가려진다 -->
		{#if icon}<i class="tail" style:left="{tailX}px" aria-hidden="true"></i>{/if}
		<span class="bubble" class:has-badge={badge}>
			{#key index}<span class="t">{text}</span>{/key}
			{#if badge}<span class="badge" aria-hidden="true"><PixelIcon glyph="pencil" /></span>{/if}
		</span>
	</span>
{/snippet}

<div class="spot" bind:clientWidth={W} bind:clientHeight={H}>
	<div
		class="wrap"
		bind:clientWidth={w}
		style:left="{left}px"
		style:top="{bodyBottom}px"
		style:max-width="{Math.max(0, Math.min(332, W - EDGE - rightPad))}px"
		style:visibility={ready ? 'visible' : 'hidden'}
	>
		{#if label}
			<button type="button" class="hit" aria-label={label} onclick={onpress}>{@render face()}</button>
		{:else if advance && count > 1}
			<!-- 마우스·손가락으로만 넘긴다. 키보드·화면 읽기에는 숨은 글이 모든 말풍선을 읽는다 -->
			<button type="button" class="hit" tabindex="-1" aria-hidden="true" onclick={step}>{@render face()}</button>
		{:else if reading}
			<div class="hit" aria-hidden="true">{@render face()}</div>
		{:else}
			<div class="hit">{@render face()}</div>
		{/if}
		{#if reading}
			{#each reading as r, k (k)}<span class="sr-only">{r}</span>{/each}
		{/if}
	</div>
</div>

<style>
	.spot {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}
	.wrap {
		position: absolute;
		width: max-content;
		transform: translateY(-100%);
	}
	.hit {
		display: block;
		max-width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: inherit;
		pointer-events: auto;
	}
	button.hit {
		cursor: pointer;
		min-height: 48px;
		border-radius: 16px;
	}
	button.hit:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 3px;
	}
	.face {
		position: relative;
		display: block;
	}
	.bubble {
		position: relative;
		z-index: 1;
		box-sizing: border-box;
		min-height: 48px;
		padding: 8px 14px;
		border: 2px solid var(--ink);
		border-radius: 16px;
		background: var(--paper);
		color: var(--ink);
		font: 600 var(--fs-px) / 1.35 var(--f-body);
		text-align: center;
		overflow-wrap: anywhere;
		box-shadow: 0 3px 0 var(--ink);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	/* 연필 배지가 오른쪽 위 모서리에서 안쪽으로 20px 들어온다: 끝 글자와 겹치지 않게 오른쪽 여백을 늘린다 */
	.bubble.has-badge {
		padding-right: 30px;
	}
	.guide .bubble {
		background: #fff3c2;
		font-weight: 400;
	}
	.t {
		display: block;
	}
	.tail {
		position: absolute;
		bottom: -8px;
		width: 14px;
		height: 14px;
		margin-left: -7px;
		background: var(--paper);
		border-right: 2px solid var(--ink);
		border-bottom: 2px solid var(--ink);
		transform: rotate(45deg);
	}
	.guide .tail {
		background: #fff3c2;
	}
	.badge {
		position: absolute;
		top: -15px;
		right: -12px;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink);
		box-shadow: 0 2px 0 var(--ink);
	}
	.badge :global(svg) {
		width: 17px;
		height: 17px;
	}
	@media (prefers-reduced-motion: no-preference) {
		.t {
			animation: appear 0.3s ease-out;
		}
		/* 단추 상자는 그대로 두고 그림만 흔든다(누르려는 손가락이 흔들리지 않게) */
		.bob {
			animation: bob 2.4s ease-in-out infinite;
		}
	}
	@keyframes appear {
		from {
			opacity: 0;
			transform: translateY(4px);
		}
	}
	@keyframes bob {
		50% {
			transform: translateY(-3px);
		}
	}
</style>
