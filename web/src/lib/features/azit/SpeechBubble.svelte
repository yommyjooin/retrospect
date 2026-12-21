<!--
  방 안 주인 머리 위 말풍선 한 자리(#552, flows 11 "아지트 말풍선", design/current/azit-bubble-552.md). 내 방·남의 방이 같은 부품을 쓴다.
  Room의 `children`(방 그림 위 겹침 칸, 누르지 못하는 층) 안에 놓는다. 자리만 정한다: 사람 머리 위, 방 그림 안으로 가둔다(배치는 #543 그대로).
  - `texts`: 이 자리에서 차례로 바뀌는 글. 둘 이상이면 4초마다 바뀌고 끝없이 돈다(움직임 줄이기·`paused`·탭이 가려진 동안은 세지 않는다).
    바뀔 때 화면 읽기 프로그램이 읽지 않는다: `aria-live`·`role=status`를 쓰지 않는다.
  - `label`이 있으면 말풍선 전체가 단추 하나(이름이 label, 글 그림은 읽지 않는다). 없으면 글이다.
  - `advance`(남의 방): 글이 둘 이상이면 말풍선 전체가 단추 하나(#593). 이름 `advanceLabel(보이는 글)`, 설명 `visitBubbleHint`.
    누르면 다음 글, 누른 뒤에는 저절로 돌지 않는다. 단추면 숨은 읽기 글은 없다. 하나면 단추가 아니고 `reading` 숨은 글로 한 번 읽는다.
  - 멈춤(#593, flows 11 "멈춤 (#593)"): 글 바뀜을 멈추는 이유는 넷이다. 쓰기 시트(`paused`, 풀리면 첫 글부터), 배지 멈춤(`userPaused`, 풀면 그 글에서 이어),
    넘김 멈춤(`stopped`), 잠깐 멈춤(말풍선 단추 위 마우스, 보이는 초점). 하나라도 있으면 글이 안 바뀐다. 풀리면 4초를 새로 센다.
    `pausable`이면 왼쪽 위에 멈춤 배지(⏸·▶, 따로 된 단추 48). 흔들림은 배지 멈춤만 멈춘다(잠깐 멈춤은 흔들림을 안 멈춘다).
  - `tone` guide: 안내 말풍선(옅은 금색, 글 400, 위아래로 천천히 흔들림, `still`이면 안 흔들림). paper: 내가 쓴 말풍선(종이색, 글 700).
  - 개수·차례 숫자·점을 그리지 않는다.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { BUBBLE_STEP_MS } from './bubble-text';
	import { messages } from './messages';
	import { avatarFootPoint, ROOM_VIEW_FIXED } from './room-art';

	type Props = {
		texts: readonly string[];
		tone: 'paper' | 'guide';
		/** 방에 주인 사람이 있다(꼬리가 머리를 가리킨다). 없으면 꼬리 없이 방 가운데 */
		icon: boolean;
		label?: string;
		badge?: boolean;
		/** 멈춤 배지를 단다(움직이는 말풍선일 때, 내 아지트만). 움직임 줄이기면 그리지 않는다 */
		pausable?: boolean;
		/** 안내 말풍선이어도 흔들지 않는다(눌리지 않는 혼자 뜬 기념품 안내) */
		still?: boolean;
		onpress?: () => void;
		advance?: boolean;
		/** 남의 방 말풍선 단추 이름. 보이는 글을 받는다 */
		advanceLabel?: (shown: string) => string;
		/** 멈춘다(쓰기 시트가 열린 동안). 풀리면 첫 글부터 */
		paused?: boolean;
		reading?: readonly string[];
	};
	let {
		texts,
		tone,
		icon,
		label,
		badge = false,
		pausable = false,
		still = false,
		onpress,
		advance = false,
		advanceLabel,
		paused = false,
		reading
	}: Props = $props();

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
	/** 멈춤 배지로 멈췄다(화면이 떠 있는 동안만, 저장하지 않는다) */
	let userPaused = $state(false);
	/** 잠깐 멈춤: 말풍선 단추 위 마우스, 초점 고리가 보이는 초점 */
	let hover = $state(false);
	let focusHold = $state(false);
	/** 시트를 닫은 뒤 마우스가 움직이기 전까지 enter를 세지 않는다 */
	let hoverBlocked = false;
	let focusBlocked = false;
	/** 글이 저절로·눌러서 바뀔 때만 나타나는 모양(0.3초)을 쓴다. 처음 그릴 때와 목록·시트로 되돌릴 때는 바로 놓는다 */
	let fade = $state(false);
	let reduced = $state(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

	$effect(() => {
		const mq = matchMedia('(prefers-reduced-motion: reduce)');
		const on = () => (reduced = mq.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});

	const count = $derived(texts.length);
	const text = $derived(texts[index % Math.max(count, 1)] ?? '');

	const showPause = $derived(pausable && !reduced);

	// 글 목록이 바뀌면 첫 글부터(배지 멈춤이어도 새 목록의 첫 글에 선다)
	$effect(() => {
		void texts.join('\u0000');
		untrack(() => {
			fade = false;
			index = 0;
		});
	});
	// 쓰기 시트가 열리고 닫히면 첫 글부터. 배지 멈춤이면 멈춘 글 그대로
	let prevPaused = false;
	$effect(() => {
		const now = paused;
		untrack(() => {
			if (now === prevPaused) return;
			prevPaused = now;
			// 시트가 방을 덮으면 마우스는 말풍선을 떠난 것으로 본다. 브라우저가 닫은 뒤 새로 보내는 enter는 세지 않고, 마우스가 움직여야 다시 잠깐 멈춘다.
			// 시트를 닫고 말풍선 단추로 돌아온 초점도 세지 않는다(초점이 나갔다 들어와야 다시 잠깐 멈춘다).
			// 초점은 시트가 사라지는 중에 돌아와 이 효과보다 먼저라서, 시트가 열리는 때 막고 닫힌 뒤에 푼다
			hover = false;
			hoverBlocked = true;
			focusBlocked = now;
			if (!userPaused) {
				fade = false;
				index = 0;
			}
		});
	});

	// 4초마다 다음 글. 탭이 가려지면 세지 않고, 다시 보이면 보이던 글부터 이어 센다
	$effect(() => {
		const n = count;
		if (n < 2 || reduced || stopped || paused || userPaused || hover || focusHold) return;
		let id: ReturnType<typeof setInterval> | undefined;
		const stop = () => {
			if (id !== undefined) clearInterval(id);
			id = undefined;
		};
		const start = () => {
			if (id === undefined)
				id = setInterval(() => {
					fade = true;
					index = (index + 1) % n;
				}, BUBBLE_STEP_MS);
		};
		const onVisibility = () => (document.visibilityState === 'hidden' ? stop() : start());
		if (document.visibilityState !== 'hidden') start();
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			stop();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});

	/** 단추 설명(ARIA 1.3 `aria-description`): Svelte 타입에 아직 없어 펼쳐서 단다 */
	const visitHint = { 'aria-description': messages.visitBubbleHint };
	const onenter = (e: PointerEvent) => {
		if (e.pointerType === 'mouse' && !hoverBlocked) hover = true;
	};
	const onmove = (e: PointerEvent) => {
		if (e.pointerType === 'mouse' && (e.movementX !== 0 || e.movementY !== 0)) {
			hoverBlocked = false;
			hover = true;
		}
	};
	const onleave = () => {
		hover = false;
		hoverBlocked = false;
	};
	const onfocusin = (e: FocusEvent) => {
		focusHold = !focusBlocked && (e.currentTarget as HTMLElement).matches(':focus-visible');
	};
	const onfocusout = () => (focusHold = false);

	function step() {
		stopped = true;
		fade = true;
		index = (index + 1) % count;
	}

	// 자리: 방 그림 배율(Room과 같은 식)로 사람 머리 위. 가로는 방 안으로 가둔다
	const scale = $derived(Math.max(W / 390, H / 400));
	const personX = $derived(icon ? W / 2 + (pt.x - 195) * scale : W / 2);
	const bodyBottom = $derived(icon ? (pt.y - ROOM_VIEW_FIXED.y) * scale - PERSON_H - TAIL : H * 0.3);
	const rightPad = $derived(badge ? EDGE + 12 : EDGE);
	const leftPad = $derived(showPause ? EDGE + 12 : EDGE);
	const left = $derived(Math.max(leftPad, Math.min(personX - w / 2, W - rightPad - w)));
	const tailX = $derived(Math.max(18, Math.min(personX - left, w - 18)));
	const ready = $derived(W > 0 && w > 0);
</script>

{#snippet face()}
	<span class="face {tone}" class:bob={tone === 'guide' && !still} class:frozen={userPaused}>
		<!-- 꼬리는 말풍선 뒤에 깔려 윗절반이 가려진다 -->
		{#if icon}<i class="tail" style:left="{tailX}px" aria-hidden="true"></i>{/if}
		<span class="bubble" class:has-badge={badge} class:has-pause={showPause}>
			{#key index}<span class="t" class:fade>{text}</span>{/key}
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
		style:max-width="{Math.max(0, Math.min(332, W - leftPad - rightPad))}px"
		style:visibility={ready ? 'visible' : 'hidden'}
	>
		{#if label}
			<button
				type="button"
				class="hit"
				aria-label={label}
				onclick={onpress}
				onpointerenter={onenter}
				onpointermove={onmove}
				onpointerleave={onleave}
				onfocusin={onfocusin}
				onfocusout={onfocusout}>{@render face()}</button
			>
		{:else if advance && count > 1}
			<!-- 키보드·마우스·손가락으로 넘긴다. 이름이 지금 보이는 글을 읽는다(숨은 글 없음, aria-live 없음) -->
			<button
				type="button"
				class="hit"
				aria-label={advanceLabel ? advanceLabel(text) : text}
				{...visitHint}
				onclick={step}
				onpointerenter={onenter}
				onpointermove={onmove}
				onpointerleave={onleave}
				onfocusin={onfocusin}
				onfocusout={onfocusout}>{@render face()}</button
			>
		{:else if reading}
			<div class="hit" aria-hidden="true">{@render face()}</div>
		{:else}
			<div class="hit">{@render face()}</div>
		{/if}
		{#if showPause}
			<button
				type="button"
				class="pz"
				aria-label={userPaused ? messages.bubbleResume : messages.bubblePause}
				onclick={() => (userPaused = !userPaused)}
			>
				<svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
					{#if userPaused}
						<path d="M1 0h1v7H1zM2 1h1v5H2zM3 2h1v3H3zM4 3h1v1H4z" fill="currentColor" />
					{:else}
						<path d="M1 1h2v5H1zM4 1h2v5H4z" fill="currentColor" />
					{/if}
				</svg>
			</button>
		{/if}
		{#if reading && !(advance && count > 1)}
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
	/* 멈춤 배지: 누르는 영역 48, 보이는 원 32(연필 배지의 거울). 말풍선 단추 밖의 따로 된 단추 */
	.pz {
		position: absolute;
		left: -20px;
		top: -23px;
		z-index: 2;
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
		pointer-events: auto;
	}
	.pz::before {
		content: '';
		position: absolute;
		left: 8px;
		top: 8px;
		box-sizing: border-box;
		width: 32px;
		height: 32px;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		box-shadow: var(--shadow-press);
	}
	.pz svg {
		position: relative;
		display: block;
		width: 17px;
		height: 17px;
	}
	.pz:focus-visible::before {
		outline: 3px solid var(--link);
		outline-offset: 2px;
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
		box-shadow: var(--shadow-press);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	/* 연필 배지가 오른쪽 위 모서리에서 안쪽으로 20px 들어온다: 끝 글자와 겹치지 않게 오른쪽 여백을 늘린다 */
	.bubble.has-badge {
		padding-right: 30px;
	}
	.bubble.has-pause {
		padding-left: 30px;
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
		box-shadow: var(--shadow-press);
	}
	.badge :global(svg) {
		width: 17px;
		height: 17px;
	}
	@media (prefers-reduced-motion: no-preference) {
		.t.fade {
			animation: appear 0.3s ease-out;
		}
		/* 단추 상자는 그대로 두고 그림만 흔든다(누르려는 손가락이 흔들리지 않게) */
		.bob {
			animation: bob 2.4s ease-in-out infinite;
		}
		/* 배지 멈춤: 있던 자리에서 선다 */
		.bob.frozen {
			animation-play-state: paused;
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
