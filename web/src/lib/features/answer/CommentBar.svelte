<!--
  한마디 입력 줄(#481, flows 7 "쓰는 곳", system.md 한마디 입력·8-2·8-4). 남의 답 카드와 내 답 카드(12-17) 모두, 카드 밖 맨 아래.
  입력칸 높이 48, 알약(--r-pill), 글자 16. enterkeyhint="send", autocomplete="off", 200자까지. "쓰기"는 비었거나 보내는 중이면 눌리지 않는다.
  쓰기가 거절·실패하면 입력 줄 위에 한 문장(InlineNote: 오류는 role=alert, 429는 kind=wait role=status), 쓴 글은 남는다. 키보드가 올라오면 넘겨보기 화면이 --kb만큼 아래를 비워 위로 올라온다(AnswerFlip).
-->
<script lang="ts">
	import { COMMENT_MAX } from './comments';
	import type { CardComments } from './comments.svelte';
	import { messages } from './messages';
	import InlineNote from '#lib/ui/InlineNote.svelte';

	/** inline: 카드(article) 안에 놓을 때(남의 아지트, #511). 좌우 여백 24를 없앤다(카드 안쪽 여백이 대신한다) */
	let { c, nickname, mine = false, inline = false }: { c: CardComments; nickname: string; mine?: boolean; inline?: boolean } = $props();
	const hint = $derived(mine ? messages.myCommentPlaceholder : messages.commentPlaceholder(nickname));

	function onsubmit(e: SubmitEvent) {
		e.preventDefault();
		void c.send();
	}
</script>

<form class="bar" class:inline {onsubmit}>
	{#if c.sendNote}<div class="err"><InlineNote text={c.sendNote.text} kind={c.sendNote.kind} /></div>{/if}
	<div class="row">
		<!-- eslint-disable no-restricted-syntax -- 한마디 입력 줄만 자리표시를 둔다(flows 0-13 표, Q7-17 정함 12-09 #170) -->
		<input
			type="text"
			class="in"
			value={c.draft}
			placeholder={hint}
			aria-label={hint}
			maxlength={COMMENT_MAX}
			enterkeyhint="send"
			autocomplete="off"
			oninput={(e) => c.setDraft(e.currentTarget.value)}
		/>
		<!-- eslint-enable no-restricted-syntax -->
		<button type="submit" class="send" disabled={!c.canSend}>{messages.commentSend}</button>
	</div>
</form>

<style>
	.bar {
		flex: none;
		padding: 4px 24px 6px;
	}
	.bar.inline {
		padding: 4px 0 6px;
	}
	.err {
		margin: 0 0 8px 4px;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.in {
		flex: 1;
		min-width: 0;
		height: 48px;
		padding: 0 18px;
		border: 2px solid var(--ink);
		border-radius: var(--r-pill);
		background: #fff;
		color: var(--ink);
		font: 400 var(--fs-3) / var(--lh-ui) var(--f-body);
	}
	.in::placeholder {
		color: var(--meta);
	}
	.send {
		flex: none;
		min-width: 64px;
		height: 48px;
		padding: 0 18px;
		border: 2px solid var(--line);
		border-radius: var(--r-pill);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
	.send:disabled {
		border-color: var(--hair);
		background: var(--paper2);
		color: var(--meta);
		cursor: default;
	}
</style>
