<!--
  종이 글쓰기(flows 3절, proto-yard.md "종이 글쓰기", flow-01-entry.md 3-3·6-2, web-client-ui.md 2-3 PaperWriter).
  - 머리: 왼쪽 닫기("쓰지 않고 닫기" / 고치기면 "고치지 않고 닫기"), 가운데 시즌 이름, 오른쪽 "남기기". 닫을 때 묻지 않는다.
  - 입력칸에 저절로 포커스. 자리표시자 속성은 없다. 빈 종이 위 흐린 글(web-client-ui.md 3-1 예외)은 입력칸 밖 글이다.
  - 2000자에서 더 써지지 않는다. 남은 글자 수는 보이지 않는다(12-04 Q3-1).
  - 쓰던 글: 바뀌면 0.5초 뒤, 화면이 숨으면 바로 기기에 저장(drafts). 남기기·로그인은 여는 쪽이 한다(onhang).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { auth } from '#lib/features/auth/index.js';
	import type { SeasonQuestion } from '#lib/features/season/index.js';
	import { drafts } from './drafts';
	import { ANSWER_MAX, clampAnswer, isBlankAnswer } from './hang';
	import { messages } from './messages';
	import { withRo } from './particle';

	type Props = {
		code: string;
		seasonTitle: string;
		question: SeasonQuestion;
		/** 열 때 채울 글(쓰던 글 > 내 답 > 빈 칸, 여는 쪽이 고른다) */
		initialBody: string;
		/** 내 답 고치기면 그 답 id */
		baseAnswerId: string | null;
		/** 남기기 실패 띠 */
		failed: boolean;
		/** 남기는 중: 남기기 버튼이 눌린 모양을 지키고 두 번 남기지 않는다 */
		busy: boolean;
		onclose: () => void;
		onhang: (body: string) => void;
		/** 토스트로 알릴 글(빈 채로 남기기) */
		onnotice: (text: string) => void;
	};

	let { code, seasonTitle, question, initialBody, baseAnswerId, failed, busy, onclose, onhang, onnotice }: Props =
		$props();

	let body = $state(untrack(() => initialBody));
	let area = $state<HTMLTextAreaElement>();

	$effect(() => {
		area?.focus();
	});

	const line = $derived(
		auth.status !== 'in'
			? messages.lineLoggedOut
			: auth.nickname === null
				? messages.lineNoNickname
				: messages.lineAs(withRo(auth.nickname))
	);

	function oninput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		const el = e.currentTarget;
		const next = clampAnswer(el.value);
		if (next !== el.value) el.value = next;
		body = next;
		void drafts().then((d) =>
			d.edit({ code, questionId: question.id, body: next, ownerUserId: auth.userId, baseAnswerId })
		);
	}

	function hang() {
		if (busy) return;
		if (isBlankAnswer(body)) {
			onnotice(messages.empty);
			area?.focus();
			return;
		}
		onhang(body);
	}
</script>

<div class="writer surface-paper" role="dialog" aria-modal="true" aria-label={question.text}>
	<header class="head">
		<button type="button" class="close" aria-label={baseAnswerId ? messages.closeEdit : messages.closeNew} onclick={onclose}>
			<span aria-hidden="true">×</span>
		</button>
		<p class="title">{seasonTitle}</p>
		<button type="button" class="hang" class:pressed={busy} aria-disabled={busy} onclick={hang}>{messages.leave}</button>
	</header>
	{#if failed}<p class="banner" role="alert">{messages.failed}</p>{/if}
	<p class="question">{question.text}</p>
	<div class="paper">
		<textarea bind:this={area} value={body} {oninput} maxlength={ANSWER_MAX} aria-label={question.text}></textarea>
		{#if body === ''}<p class="hint" aria-hidden="true">{messages.paperHint}</p>{/if}
	</div>
	<p class="line">{line}</p>
</div>

<style>
	.writer {
		position: fixed;
		inset: 0;
		z-index: 10;
		display: flex;
		flex-direction: column;
		padding-bottom: max(var(--kb, 0px), env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
		animation: up 220ms ease-out;
	}
	.head {
		min-height: 60px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 12px 0 4px;
		border-bottom: 1px solid var(--hair);
	}
	.close {
		min-width: 48px;
		min-height: 48px;
		border: 0;
		background: none;
		color: var(--ink);
		font: 400 28px / 1 var(--f-body);
		cursor: pointer;
	}
	.title {
		flex: 1;
		text-align: center;
		font: var(--t-title);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.hang {
		min-width: 72px;
		min-height: 48px;
		padding: 0 18px;
		border: 2px solid var(--line);
		border-radius: 999px;
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button-s);
		box-shadow: var(--shadow);
		cursor: pointer;
	}
	.hang.pressed {
		box-shadow: var(--shadow-press);
		transform: translateY(3px);
	}
	.banner {
		padding: 10px var(--pad);
		background: #ffe8e6;
		color: var(--err);
		font: var(--t-error);
	}
	.question {
		padding: 16px var(--pad) 8px;
		font: var(--t-title);
	}
	.paper {
		position: relative;
		flex: 1;
		min-height: 0;
		margin: 0 var(--pad);
	}
	textarea {
		width: 100%;
		height: 100%;
		resize: none;
		border: 0;
		outline-offset: 2px;
		background: repeating-linear-gradient(transparent 0 calc(1.7em - 1px), var(--hair) calc(1.7em - 1px) 1.7em);
		color: var(--ink);
		font: var(--t-read);
	}
	.hint {
		position: absolute;
		top: 0;
		left: 0;
		pointer-events: none;
		color: var(--meta);
		font: var(--t-read);
	}
	.line {
		padding: 12px var(--pad);
		color: var(--tx-sub);
		font: var(--t-body);
	}
	@keyframes up {
		from {
			transform: translateY(100%);
		}
	}
</style>
