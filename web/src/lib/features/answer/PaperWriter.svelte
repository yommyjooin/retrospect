<!--
  종이 글쓰기(flows 3절, proto-yard.md "종이 글쓰기", flow-01-entry.md 3-3·6-2, web-client-ui.md 2-3 PaperWriter).
  - 머리: 왼쪽 닫기("쓰지 않고 닫기" / 고치기면 "고치지 않고 닫기"), 가운데 시즌 이름, 오른쪽 "남기기". 닫을 때 묻지 않는다.
  - 입력칸에 저절로 포커스. 자리표시자 속성은 없다. 빈 종이 위 흐린 글(web-client-ui.md 3-1 예외)은 입력칸 밖 글이다.
  - 2000자에서 더 써지지 않는다. 남은 글자 수는 보이지 않는다(12-04 Q3-1).
  - 쓰던 글: 바뀌면 0.5초 뒤, 화면이 숨으면 바로 기기에 저장(drafts). 남기기·로그인은 여는 쪽이 한다(onhang).
  - Esc는 닫기 ×와 같다(#448, 보내는 중 동작은 ❓Q3-448a 결정 전이라 × 그대로). 한글 조합 중에는 닫지 않는다.
  - 닫힌 시즌(closed, #426): 입력칸 읽기 전용(여는 쪽이 서버 본문을 준다), 머리 버튼 없음, 닫기 "닫기", 아래 줄 "닫힌 시즌이라 고칠 수 없어요". 보이는 답은 "나만 보기로 바꾸기"만.
  - 흐름 02(#168) 모양 셋(mode):
    - new: 아래 줄 "{닉네임}로 남겨요". "나만 보기로 바꾸기" 없음(3-1).
    - edit: 내 답이 채워져 열림, 닫기 "고치지 않고 닫기", 아래 줄 오른쪽 끝 글자 링크 "나만 보기로 바꾸기"(4-1) → onprivate.
    - private: 머리 버튼 "저장"(나만 보는 채로, 4-6), 아래 줄 "나만 보는 답이에요 · 다시 남기기" 한 덩어리(링크는 글 바로 뒤, 48px).
    빈 채로 남기기·저장·다시 남기기는 토스트만 띄우고 머문다(공개 후 #201: 새 답 아래 줄 뒤 반 "바로 함께 읽어요", 공개일 질문은 위에 "공개일 질문")(3-5, 4-6 빈 채로 저장, 빈 채로 다시 남기기는 #168 frontend-dev: 남기기와 같은 토스트).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { auth } from '#lib/features/auth/index.js';
	import type { SeasonQuestion } from '#lib/features/season/index.js';
	import { inertBehind } from '#lib/ui/inert.js';
	import { drafts } from './drafts';
	import { ANSWER_MAX, clampAnswer, isBlankAnswer, writerEscCloses, type WriterMode } from './hang';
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
		/** 새 답 / 내 답 고치기 / 나만 보는 답 */
		mode: WriterMode;
		/** 남기기 실패 띠 */
		failed: boolean;
		/** 남기는 중: 남기기 버튼이 눌린 모양을 지키고 두 번 남기지 않는다 */
		busy: boolean;
		onclose: () => void;
		/** 머리 버튼(남기기 / 나만 보는 답이면 저장) */
		onhang: (body: string) => void;
		/** "나만 보기로 바꾸기"(edit) */
		onprivate: () => void;
		/** "다시 남기기"(private) */
		onleaveagain: (body: string) => void;
		/** 토스트로 알릴 글(빈 채로 남기기) */
		onnotice: (text: string) => void;
		/** 공개 후(#201 6-1): 새 답 아래 줄 뒤 반 "바로 함께 읽어요" */
		revealed?: boolean;
		/** 나만 보기로 바꾸기 링크를 두지 않는다(혼자 시즌의 다이어리 답 고치기, #281) */
		noSwitch?: boolean;
		/** 닫힌 시즌(#426, 대표 12-15 Q-426a): 본문을 고칠 수 없다. 입력칸은 읽기 전용(서버 본문), 머리 버튼·"다시 남기기" 없음. 보이는 답은 "나만 보기로 바꾸기"만 된다 */
		closed?: boolean;
	};

	let {
		code,
		seasonTitle,
		question,
		initialBody,
		baseAnswerId,
		mode,
		failed,
		busy,
		onclose,
		onhang,
		onprivate,
		onleaveagain,
		onnotice,
		revealed = false,
		noSwitch = false,
		closed = false
	}: Props = $props();

	let body = $state(untrack(() => initialBody));
	let area = $state<HTMLTextAreaElement>();

	let root = $state<HTMLElement>();
	let closeBtn = $state<HTMLButtonElement>();

	// 열린 동안 뒤 화면(마당·질문 시트·다이어리·아래 탭 막대)은 inert로 둔다(system.md 6절). 
	// 토스트 영역(.toast-zone)은 inert 밖이라 "남겼어요" 같은 알림이 읽힌다(#437). 포커스를 안으로 옮기기 전에 연 요소를 잡는다.
	$effect(() => {
		if (!root) return;
		return inertBehind(root, { keep: '.toast-zone' });
	});

	// 열면 포커스를 안으로(system.md 6·8절). 닫힌 시즌은 입력칸이 읽기 전용이라 닫기 버튼에 둔다(나만 보는 답엔 머리 버튼이 없다)
	$effect(() => {
		if (closed) closeBtn?.focus();
		else area?.focus();
	});

	/**
	 * Tab이 글쓰기 밖(뒤 화면)으로 나가지 않게 안에서 돈다. 뒤 화면은 inert지만 inert만으로는 Tab이 문서 밖(브라우저 UI)으로 나가 돌아오지 않는다.
	 * 브라우저 기본 Tab 순서에 기대지 않고 목록에서 다음·앞 요소로 직접 옮긴다(WebKit 기본 설정은 Tab이 버튼을 건너뛴다).
	 * 닫힌 시즌의 읽기 전용 입력칸: WebKit은 편집이 없는 Backspace를 브라우저 뒤로 가기로 보내 글쓰기가 닫히므로 막는다
	 */
	function onkeydown(e: KeyboardEvent) {
		if (closed && e.key === 'Backspace' && e.target instanceof HTMLTextAreaElement) {
			e.preventDefault();
			return;
		}
		if (e.key === 'Escape') {
			// Esc = 닫기 ×(#448). 한글 조합 중에는 입력기가 받는다. 위에 시트가 열려 있으면(포커스가 글쓰기 밖) 그 시트가 받는다.
			// 같은 Esc를 뒤 시트(Sheet.svelte 창 수준 keydown)가 받지 않게 막는다
			if (!writerEscCloses(e, !!root && root.contains(document.activeElement))) return;
			e.preventDefault();
			e.stopPropagation();
			onclose();
			return;
		}
		if (e.key !== 'Tab' || !root) return;
		const items = [...root.querySelectorAll<HTMLElement>('button, textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')].filter(
			(el) => !el.hasAttribute('disabled')
		);
		if (items.length === 0) return;
		e.preventDefault();
		const at = items.indexOf(document.activeElement as HTMLElement);
		const step = e.shiftKey ? -1 : 1;
		const next = at === -1 ? (e.shiftKey ? items.length - 1 : 0) : (at + step + items.length) % items.length;
		items[next]?.focus();
	}

	const line = $derived(
		closed
			? messages.closedNote
			: auth.status !== 'in'
			? messages.lineLoggedOut
			: auth.nickname === null
				? messages.lineNoNickname
				: revealed && mode === 'new'
					? `${messages.lineAs(withRo(auth.nickname))} · ${messages.lineAfterReveal}`
					: messages.lineAs(withRo(auth.nickname))
	);

	function oninput(e: Event & { currentTarget: HTMLTextAreaElement }) {
		if (closed) return;
		const el = e.currentTarget;
		const next = clampAnswer(el.value);
		if (next !== el.value) el.value = next;
		body = next;
		void drafts().then((d) =>
			d.edit({ code, questionId: question.id, body: next, ownerUserId: auth.userId, baseAnswerId })
		);
	}

	/** 빈 글이면 토스트를 띄우고 머문다 */
	function blank(text: string): boolean {
		if (!isBlankAnswer(body)) return false;
		onnotice(text);
		area?.focus();
		return true;
	}

	function hang() {
		if (closed || busy || blank(mode === 'private' ? messages.emptySave : messages.empty)) return;
		onhang(body);
	}

	function leaveAgain() {
		if (closed || busy || blank(messages.empty)) return;
		onleaveagain(body);
	}

	function toPrivate() {
		if (busy) return;
		onprivate();
	}
</script>

<!-- tabindex 없음: WebKit은 버튼을 눌러도 포커스를 옮기지 않고 가장 가까운 tabindex 조상(대화 상자)에 둬서, 시트가 닫힌 뒤 돌아갈 자리를 버튼이 아닌 대화 상자로 잡는다 -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div class="writer surface-paper" role="dialog" aria-modal="true" aria-label={question.text} bind:this={root} {onkeydown}>
	<header class="head">
		<button
			type="button"
			class="close"
			bind:this={closeBtn}
			aria-label={closed ? messages.closeClosed : mode === 'new' ? messages.closeNew : messages.closeEdit}
			onclick={onclose}
		>
			<span aria-hidden="true">×</span>
		</button>
		<p class="title">{seasonTitle}</p>
		{#if closed}
			<span class="hang" aria-hidden="true"></span>
		{:else}
			<button type="button" class="hang" class:pressed={busy} aria-disabled={busy} onclick={hang}
				><span class="pill">{mode === 'private' ? messages.save : messages.leave}</span></button
			>
		{/if}
	</header>
	{#if failed}<p class="banner" role="alert">{messages.failed}</p>{/if}
	{#if question.phase === 'after_reveal'}<p class="rqmark">{messages.revealQuestion}</p>{/if}
	<p class="question" class:after-mark={question.phase === 'after_reveal'}>{question.text}</p>
	<div class="paper">
		<textarea bind:this={area} value={closed ? initialBody : body} {oninput} readonly={closed} maxlength={ANSWER_MAX} aria-label={question.text}></textarea>
		{#if body === '' && !closed}<p class="hint" aria-hidden="true">{messages.paperHint}</p>{/if}
	</div>
	{#if mode === 'private'}
		<div class="toolbar">
			{#if closed}
				<p class="w">{messages.privateLineAlone}&nbsp;· {messages.closedNote}</p>
			{:else}
				<p class="w tight">{messages.privateLine}</p>
				<button type="button" class="tlink near" onclick={leaveAgain}>{messages.leaveAgain}</button>
			{/if}
		</div>
	{:else}
		<div class="toolbar">
			<p class="w">{line}</p>
			{#if mode === 'edit' && !noSwitch}
				<button type="button" class="tlink" onclick={toPrivate}>{messages.toPrivate}</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.writer {
		position: fixed;
		inset: 0 auto;
		left: var(--col-x);
		width: var(--col-w);
		z-index: 10;
		display: flex;
		flex-direction: column;
		padding-bottom: max(var(--kb, 0px), env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
		animation: up 220ms ease-out;
	}
	.head {
		min-height: 56px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 8px;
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
	/* 머리 알약(system.md 4절, 12-11): 버튼 요소는 누르는 영역 48 이상, 보이는 알약은 36. 그림자 없음.
	   머리 오른쪽 안쪽 8 + 요소 안쪽 12 = 알약 오른쪽 바깥 여백 20 */
	.hang {
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.pill {
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: 999px;
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button-s);
	}
	.hang:active .pill,
	.hang.pressed .pill {
		transform: translateY(2px);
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
	/* 6-3: 공개일 질문 표시(글자만, 구역 표시 자리) */
	.rqmark {
		padding: 16px var(--pad) 0;
		font: var(--t-label);
		color: var(--meta);
	}
	.question.after-mark {
		padding-top: 4px;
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
	.toolbar {
		min-height: 48px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 var(--pad);
		margin: 4px 0;
	}
	.w {
		flex: 1;
		padding: 12px 0;
		color: var(--tx-sub);
		font: var(--t-body);
	}
	/* 나만 보는 답: 글은 제 너비만, 링크는 글 바로 뒤(12-06 2차 "한 덩어리") */
	.w.tight {
		flex: none;
	}
	.tlink {
		padding: 0 0 0 8px;
	}
	.tlink.near {
		margin-left: -4px;
		padding: 0;
	}
	/* 아래에서 올라오는 모양을 자르기(clip-path)로 낸다. 글자·버튼 자리는 처음부터 제자리라 여는 동안 재거나 눌러도 같다(#168) */
	@keyframes up {
		from {
			clip-path: inset(100% 0 0 0);
		}
		to {
			clip-path: inset(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.writer {
			animation: none;
		}
	}
</style>
