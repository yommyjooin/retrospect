<!--
  공개일 연출 끝 장면(흐름 03 ②③, #201·#282, flows 6 "끝 장면", docs/design/reveal-spec.md 4절, design/current/flow-03-reveal.md 1-5).
  연출 장면(features/yard RevealStage)이 `end` 조각으로 이 부품을 그린다. 트리 위로 어둠 띠가 올라오고(0.4초, 움직임 줄이기면 바로)
  그 위에 제목 "{날짜}, 공개됐어요" + 주 버튼 "한 통씩 넘겨 읽기" + 글자 버튼 "나중에 트리에서 골라 읽을게요".
  그리자마자 "한 통씩 넘겨 읽기"에 포커스. 뒤 화면 inert는 연출 장면(RevealStage)이 맡는다. 숫자(인원·답 개수)·순위는 보이지 않는다.
  본 기록(POST reveal-seen)은 여는 쪽이 연출을 연 순간 한 번 보낸다.
-->
<script lang="ts">
	import { messages } from './messages';

	type Props = {
		/** "12월 25일" */
		day: string;
		onread: () => void;
		onlater: () => void;
	};

	let { day, onread, onlater }: Props = $props();

	let read = $state<HTMLButtonElement>();
	$effect(() => {
		read?.focus({ preventScroll: true });
	});
</script>

<div class="end" role="dialog" aria-modal="true" aria-label={messages.revealEndTitle(day)}>
	<h2 class="big">{messages.revealEndTitle(day)}</h2>
	<button type="button" class="btn primary" bind:this={read} onclick={onread}>{messages.mixedRead}</button>
	<button type="button" class="btn ghost" onclick={onlater}>{messages.readLater}</button>
</div>

<style>
	/* 아래에서 올라온 어둠 띠 위에 글과 버튼(시안 .rvend) */
	.end {
		position: absolute;
		inset: auto 0 0 0;
		z-index: 8;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		padding: 80px var(--pad) calc(26px + env(safe-area-inset-bottom, 0px));
		background: linear-gradient(
			to bottom,
			rgba(12, 18, 48, 0) 0,
			rgba(12, 18, 48, 0.55) 40px,
			rgba(12, 18, 48, 0.94) 76px,
			#0c1230 100%
		);
		color: #ffffff;
		text-align: center;
		animation: endin 0.4s ease-out;
	}
	@keyframes endin {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.end {
			animation: none;
		}
	}
	.big {
		margin-bottom: 12px;
		font: var(--t-screen);
		color: #ffffff;
		text-shadow: var(--title-shadow);
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		max-width: 360px;
		cursor: pointer;
	}
	.btn.primary {
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		box-shadow: var(--shadow);
	}
	.btn.ghost {
		min-height: 48px;
		border: 0;
		background: none;
		color: #ffffff;
		font: var(--t-button-s);
	}
</style>
