<!--
  마당의 우체통(#871, flows reading-together-871 10-9·10-10). 우체통, 깃발, 말이 단추 하나다. 모습·말·접근 이름·누르면 할 일은 밖에서 받는다.
  튕김은 되풀이하는 CSS 움직임(칸 단위)이고 그림의 박자일 뿐이다. 이것으로 상태를 정하지 않는다. 단추의 누르는 자리와 초점 고리는 움직이지 않는다.
  움직임 줄이기에서는 전역 규칙(global.css)이 모든 애니메이션을 끈다.
  누르는 동안과 기다리는 동안(busy)은 눌린 모양이고 튕김 시계는 멈춘다. 눌린 모양은 튕김이 걸린 요소와 다른 요소(`.pressed`)로 그린다.
  animation을 떼면 시계가 처음부터 다시 세므로 떼지 않는다.
-->
<script lang="ts">
	import { MAILBOX_COLS, MAILBOX_ROWS, mailboxArt, type MailboxView } from './mailbox';

	type Props = MailboxView & {
		/** 상자 왼쪽 위(CSS px, 장면 상자 기준) */
		x: number;
		y: number;
		/** 낮은 화면에서 올라가는 한계 */
		low: number;
		/** 장면 상자 높이(CSS px) */
		sceneHeight: number;
		/** 그림 한 칸(CSS px) */
		cell: number;
		/** 움직임이 선 상태("정지", 시트가 덮음) */
		paused: boolean;
		/** 둘러보기가 떠 있다: 받이와 말풍선 아래에 둔다 */
		under: boolean;
	};
	let { look, words, label, busy, onpress, x, y, low, sceneHeight, cell, paused, under }: Props = $props();

	const art = $derived(mailboxArt(look));
	const width = $derived(MAILBOX_COLS * cell);
	const height = $derived(MAILBOX_ROWS * cell);
	/** 탭이 숨으면 선다. 돌아오면 남은 시간을 이어 센다 */
	let hidden = $state(typeof document !== 'undefined' && document.visibilityState === 'hidden');
	/** 튕기지 않는 때: 깃발 우체통의 말이 숨은 동안(안내 말풍선). 말이 다시 보이면 그때부터 센다 */
	const still = $derived(look === 'flag' && words === null);
</script>

<svelte:document onvisibilitychange={() => (hidden = document.visibilityState === 'hidden')} />

<button
	type="button"
	class="mailbox"
	class:paused={paused || hidden}
	class:under
	data-yard-letter
	data-mailbox={look}
	aria-label={label}
	aria-busy={busy}
	style:left="{x}px"
	style:top="var(--y)"
	style:--y="max({low}px, min({y}px, calc({sceneHeight - height - 4}px - env(safe-area-inset-bottom, 0px))))"
	style:width="{width}px"
	style:height="{height}px"
	onclick={onpress}
>
	<svg viewBox="0 0 {MAILBOX_COLS} {MAILBOX_ROWS}" {width} {height} aria-hidden="true" shape-rendering="crispEdges">
		{#each art.shadow as c, i (i)}<rect x={c.x} y={c.y} width={c.w} height="1" style:fill={c.fill} />{/each}
		<!-- 모습이 바뀌면 움직임을 처음부터 다시 센다 -->
		{#key look}
			<g class="live">
				<g class="hop" class:still>
					<g class="rest">{#each art.rest as c, i (i)}<rect x={c.x} y={c.y} width={c.w} height="1" style:fill={c.fill} />{/each}</g>
					<g class="squash">{#each art.squash as c, i (i)}<rect x={c.x} y={c.y} width={c.w} height="1" style:fill={c.fill} />{/each}</g>
				</g>
			</g>
		{/key}
		<g class="pressed">{#each art.squash as c, i (i)}<rect x={c.x} y={c.y} width={c.w} height="1" style:fill={c.fill} />{/each}</g>
	</svg>
	<!-- 말: 장면 높이의 칸에서 우체통의 7번째 줄에 놓고, 아래가 모자라면 올린다(CSS만, 재지 않는다) -->
	{#if words}
		<span
			class="wrap"
			style:width="{Math.max(96, x - 20)}px"
			style:height="calc({sceneHeight - 6}px - env(safe-area-inset-bottom, 0px))"
			style:--tag-top="calc(var(--y) + {7 * cell}px)"
			aria-hidden="true"
		>
			<span class="words" data-living-block>{words}</span>
		</span>
	{/if}
</button>

<style>
	.mailbox {
		position: absolute;
		z-index: 3;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.mailbox.under {
		z-index: auto;
	}
	.mailbox:focus-visible {
		outline: 3px solid var(--focus);
		outline-offset: 2px;
	}
	svg {
		display: block;
		overflow: visible;
	}
	.wrap {
		position: absolute;
		top: calc(-1 * var(--y));
		right: calc(100% + 8px);
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		pointer-events: none;
	}
	.wrap::before {
		content: '';
		flex: 0 1 var(--tag-top);
	}
	.words {
		position: relative;
		flex: none;
		/* 왼쪽 끝을 넘지 않는다: 자리가 모자라면 줄을 바꾼다(빼거나 자르지 않는다) */
		max-width: 100%;
		pointer-events: auto;
		word-break: keep-all;
		padding: 6px 10px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		box-shadow: var(--shadow);
		font: var(--t-label);
		text-align: center;
		overflow-wrap: anywhere;
	}
	/* 누르는 높이 48 */
	.words::before {
		content: '';
		position: absolute;
		inset: -8px 0;
	}
	.words::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -7px;
		width: 10px;
		height: 10px;
		background: var(--paper);
		border-top: 2px solid var(--ink);
		border-right: 2px solid var(--ink);
		transform: translateY(-50%) rotate(45deg);
	}

	.squash,
	.pressed {
		visibility: hidden;
	}
	.mailbox:active .live,
	[aria-busy='true'] .live {
		opacity: 0;
	}
	.mailbox:active .pressed,
	[aria-busy='true'] .pressed {
		visibility: visible;
	}

	/* 깃발: 1초 뒤 처음, 12초마다 큰 튕김(700ms). 편지: 12초 뒤 처음, 24초마다 작은 튕김(120ms) */
	[data-mailbox='flag'] .hop:not(.still) {
		animation: jump 12s step-end 1s infinite;
	}
	[data-mailbox='flag'] .hop:not(.still) .rest {
		animation: jump-rest 12s step-end 1s infinite;
	}
	[data-mailbox='flag'] .hop:not(.still) .squash {
		animation: jump-squash 12s step-end 1s infinite;
	}
	[data-mailbox='letter'] .hop:not(.still) {
		animation: nudge 24s step-end 12s infinite;
	}
	.paused .hop,
	.paused .hop g,
	.mailbox:active .hop,
	.mailbox:active .hop g,
	[aria-busy='true'] .hop,
	[aria-busy='true'] .hop g {
		animation-play-state: paused !important;
	}
	/* 0 눌림, 120 −2, 200 −3, 320 −2, 400 눌림, 520 0, 600 −1, 700 0 (ms / 12000) */
	@keyframes jump {
		0% {
			transform: translateY(0);
		}
		1% {
			transform: translateY(-2px);
		}
		1.667% {
			transform: translateY(-3px);
		}
		2.667% {
			transform: translateY(-2px);
		}
		3.333% {
			transform: translateY(0);
		}
		5% {
			transform: translateY(-1px);
		}
		5.833%,
		100% {
			transform: translateY(0);
		}
	}
	@keyframes jump-rest {
		0% {
			visibility: hidden;
		}
		1% {
			visibility: visible;
		}
		3.333% {
			visibility: hidden;
		}
		4.333%,
		100% {
			visibility: visible;
		}
	}
	@keyframes jump-squash {
		0% {
			visibility: visible;
		}
		1% {
			visibility: hidden;
		}
		3.333% {
			visibility: visible;
		}
		4.333%,
		100% {
			visibility: hidden;
		}
	}
	/* SVG 안의 px는 viewBox 단위(한 칸)다 */
	@keyframes nudge {
		0% {
			transform: translateY(-1px);
		}
		0.5%,
		100% {
			transform: translateY(0);
		}
	}
</style>
