<!--
  공개 후 마당 아래 "공개일 질문" 봉투 줄(#871, flows reading-together-871 10-9). 장면 위에 겹치지 않고 장면 아래 칸이다.
  항공 우편 띠, 봉투 그림, 이름, 질문 글. 점·수·닫기가 없다. 질문 글은 두 줄(화면 높이 600 이하는 한 줄)에서 자르고 화면 읽기는 전체를 읽는다.
  기다리는 동안은 눌린 모양 + aria-busy. 자리와 글은 그대로다. 있고 없고와 누른 뒤의 일은 부르는 쪽이 정한다.
-->
<script lang="ts">
	import { messages } from './messages';

	type Props = { question: string; busy: boolean; onpress: () => void };
	let { question, busy, onpress }: Props = $props();
</script>

<div class="foot">
	<button type="button" class="line" data-yard-letter aria-busy={busy} onclick={onpress}>
		<span class="air" aria-hidden="true"></span>
		<span class="in">
			<svg width="32" height="24" viewBox="0 0 16 12" aria-hidden="true" shape-rendering="crispEdges">
				<path
					d="M0 0h16v1H0zM0 11h16v1H0zM0 1h1v10H0zM15 1h1v10h-1zM1 1h1v1H1zM2 2h1v1H2zM3 3h1v1H3zM4 4h1v1H4zM5 5h1v1H5zM6 6h1v1H6zM7 7h2v1H7zM9 6h1v1H9zM10 5h1v1h-1zM11 4h1v1h-1zM12 3h1v1h-1zM13 2h1v1h-1zM14 1h1v1h-1z"
				/>
			</svg>
			<span class="words"><span class="kick">{messages.letterName}</span><strong>{question}</strong></span>
		</span>
		<span class="air" aria-hidden="true"></span>
	</button>
</div>

<style>
	.foot {
		position: relative;
		padding: 0 12px calc(8px + env(safe-area-inset-bottom, 0px));
	}
	.line {
		display: block;
		width: 100%;
		min-height: 48px;
		padding: 0;
		border: 2px solid var(--ink);
		border-radius: 12px;
		overflow: hidden;
		background: var(--paper);
		color: var(--ink);
		text-align: left;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	/* 눌러서 여는 카드는 그림자가 없고 누르는 동안 2px 내려앉는다(system.md 3절). 기다리는 동안은 자리를 두고 바탕만 바꾼다 */
	.line:active {
		transform: translateY(var(--btn-press-y));
		box-shadow: var(--shadow-press);
	}
	.line[aria-busy='true'] {
		background: var(--paper2);
	}
	.line:focus-visible {
		outline: 3px dashed var(--cta);
		outline-offset: 2px;
	}
	.air {
		display: block;
		height: 6px;
		background: repeating-linear-gradient(
			90deg,
			var(--red) 0 12px,
			transparent 12px 18px,
			var(--link) 18px 30px,
			transparent 30px 36px
		);
	}
	.in {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px;
	}
	svg {
		flex: none;
		fill: currentColor;
	}
	.words {
		flex: 1;
		min-width: 0;
	}
	.kick {
		display: block;
		font: var(--t-meta);
		color: var(--meta);
	}
	strong {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		font: var(--t-row);
	}
	@media (max-height: 600px) {
		strong {
			-webkit-line-clamp: 1;
			line-clamp: 1;
		}
	}
</style>
