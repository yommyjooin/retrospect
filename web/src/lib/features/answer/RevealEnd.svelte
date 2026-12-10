<!--
  공개일 연출 끝 장면의 최소형(흐름 03 ②, #201, flows 6 "끝 장면", design/current/flow-03-reveal.md 1-5).
  움직임 줄이기 모양 하나만: 제목 "{날짜}, 공개됐어요" + 주 버튼 "한 통씩 넘겨 읽기" + 글자 버튼 "나중에 트리에서 골라 읽을게요".
  연출 단계·빛·별·눈가루·건너뛰기·다시 보기는 ③에서 이 자리를 감싼다. 끝나면 "한 통씩 넘겨 읽기"에 포커스(시안 접근성).
  본 기록(POST reveal-seen)은 여는 쪽이 한 번 보낸다.
-->
<script lang="ts">
	import { inertBehind } from './inert';
	import { messages } from './messages';

	type Props = {
		/** "12월 25일" */
		day: string;
		onread: () => void;
		onlater: () => void;
	};

	let { day, onread, onlater }: Props = $props();

	let root = $state<HTMLElement>();
	let read = $state<HTMLButtonElement>();
	$effect(() => {
		if (!root) return;
		const release = inertBehind(root);
		read?.focus();
		return release;
	});
</script>

<div class="end" role="dialog" aria-modal="true" aria-label={messages.revealEndTitle(day)} bind:this={root}>
	<h2 class="big">{messages.revealEndTitle(day)}</h2>
	<button type="button" class="btn primary" bind:this={read} onclick={onread}>{messages.mixedRead}</button>
	<button type="button" class="btn ghost" onclick={onlater}>{messages.readLater}</button>
</div>

<style>
	.end {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 0 var(--pad);
		background: var(--bg);
		color: var(--on-bg);
		text-align: center;
	}
	.big {
		margin-bottom: 12px;
		font: var(--t-screen);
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
		color: var(--on-bg);
		font: var(--t-button-s);
		text-decoration: underline;
	}
</style>
