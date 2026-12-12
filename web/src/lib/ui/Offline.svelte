<!--
  처음 불러오기 실패(flows 1-A 1-3, flow-01-entry.md 1-3, 12-06 8차 27·28·10차). 제목 + 한 줄 + 주 "다시 시도하기".
  한 줄만 까닭으로 나눈다: 응답 없음(끊김) / 서버 오류·시간 초과(20초). 다시 누르면 까닭을 다시 고른다.
  링크 오류와 다른 화면이다(끊김·서버 오류를 링크 오류로 보이지 않는다).
-->
<script lang="ts">
	import { commonMessages, failureLine, type LoadFailure } from './messages.js';

	/** `title`은 부르는 쪽 기능 문구(예: seasonMessages.loadFailedTitle). `line`을 주면 까닭별 한 줄 대신 그 글을 쓴다(다이어리 #281) */
	let {
		title,
		reason,
		line,
		onretry
	}: { title: string; reason: LoadFailure; line?: string; onretry: () => void } = $props();
</script>

<main class="screen">
	<h1>{title}</h1>
	<p>{line ?? failureLine(reason)}</p>
	<button type="button" class="btn" onclick={onretry}>{commonMessages.retry}</button>
</main>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 16px;
		padding: var(--pad);
		background: var(--bg);
		--tx: var(--on-bg);
		--tx-sub: var(--on-bg-sub);
	}
	h1 {
		font: var(--t-screen);
		color: var(--tx);
	}
	p {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.btn {
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button);
		box-shadow: var(--btn-shadow, none);
		cursor: pointer;
	}
</style>
