<!--
  웹 첫 주소의 코드 입구(flow-01-entry.md 7-1–7-3, flows 1-B 12-06 12차, 12-05 Q0-5 A안 입구).
  칸은 4칸 + 고정 "-" + 4칸, 실제 입력은 하나(ui/BoxedInput). 값은 "-" 없는 8글자까지(inviteCode.ts).
  "들어가기"·Enter:
  - 8글자 미만·글자 집합 밖(U 등): 서버에 보내지 않고 칸 아래 "초대 코드를 다시 확인해 주세요."(결과가 404와 같다)
  - 맞으면 그 시즌 마당(/i/XXXX-XXXX). 404는 같은 문장, 칸 내용·주소 그대로
  - 429: 칸 아래 기다림 꼬리표(시각 없음), "들어가기"는 켜 둔다. 저절로 다시 보내지 않는다(PM 결정 #192 4)
  - 끊김·서버 오류: 화면 그대로, 토스트(흐름 01 문구 27·28) + "다시 시도하기"(PM 결정 #192 3)
  다시 치면 오류·기다림·토스트가 사라진다(PM 결정 #192 6).
  "새 시즌 만들기"는 oncreate를 부른다(로그인·만들기 흐름은 routes/+page.svelte, #171). oncreate가 없으면 그리지 않는다.
  ←는 onback이 있을 때만(처음 온 사람이 웹 첫 주소에서 연 코드 화면, flows 1-C 화면 순서 6, #211).
-->
<script lang="ts">
	import { goto, snapshot } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BoxedInput from '#lib/ui/BoxedInput.svelte';
	import { commonMessages, failureLine, type LoadFailure } from '#lib/ui/messages.js';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import { enterInvite, normalizeInviteCode } from './invite';
	import { INVITE_CODE_GROUPS, INVITE_CODE_LENGTH, inviteCodeValue, invitePastePiece } from './inviteCode';
	import { messages } from './messages';

	let { oncreate, onback }: { oncreate?: () => void; onback?: () => void } = $props();

	let value = $state('');

	// 마당에서 브라우저 뒤로 돌아오면 직전 코드를 칸에 남긴다(#277). 코드는 비밀이 아니다
	snapshot({
		id: 'invite-code',
		capture: () => value,
		restore: (v: string) => (value = v)
	});
	let error = $state('');
	let wait = $state('');
	let failed = $state<LoadFailure | null>(null);
	let busy = $state(false);

	// 다시 치면 오류·기다림·토스트를 지운다
	$effect(() => {
		void value;
		error = '';
		wait = '';
		failed = null;
	});

	const wrongCode = messages.errors['GET /invites/{code} not_found'];

	async function enter() {
		if (busy) return;
		const code = value.length === INVITE_CODE_LENGTH ? normalizeInviteCode(value) : null;
		error = '';
		wait = '';
		failed = null;
		if (code === null) {
			error = wrongCode;
			return;
		}
		busy = true;
		const res = await enterInvite(code);
		busy = false;
		if (res.kind === 'ok') await goto(resolve('/i/[code]', { code: res.value.code }));
		else if (res.kind === 'not_found') error = wrongCode;
		else if (res.kind === 'wait') wait = messages.codeWait;
		else failed = res.reason;
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		void enter();
	}
</script>

<main class="screen surface-paper">
	{#if onback}
		<button type="button" class="back" aria-label={messages.back} onclick={onback}>
			<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"
				><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" /></svg
			>
		</button>
	{/if}
	<ScreenHead title={messages.codeTitle} />
	<form class="form" onsubmit={submit} novalidate>
		<BoxedInput
			label={messages.codeLabel}
			groups={INVITE_CODE_GROUPS}
			format={inviteCodeValue}
			pastePiece={invitePastePiece}
			type="text"
			inputmode="text"
			autocapitalize="characters"
			autocomplete="off"
			autocorrect="off"
			spellcheck="false"
			enterkeyhint="go"
			bind:value
			{error}
			{wait}
		/>
		<button type="submit" class="btn primary" disabled={busy}>{messages.enter}</button>
		{#if oncreate}
			<button type="button" class="btn line" onclick={oncreate}>{messages.newSeason}</button>
		{/if}
	</form>
	<div class="toast-zone" role="status">
		{#if failed}
			<div class="toast">
				<p>{failureLine(failed)}</p>
				<button type="button" class="retry" onclick={enter} disabled={busy}>{commonMessages.retry}</button>
			</div>
		{/if}
	</div>
</main>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 24px;
		padding: 56px var(--pad) var(--pad);
		background: var(--paper);
		color: var(--tx);
	}
	/* ←: 누르는 영역 48×48, 화면 위 가장자리에 붙인다(시안 5번) */
	.back {
		align-self: flex-start;
		width: 48px;
		height: 48px;
		margin: -32px 0 -16px -12px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--ink);
		cursor: pointer;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.btn {
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.primary {
		background: var(--cta);
		color: var(--cta-ink);
		box-shadow: var(--shadow);
	}
	.btn:disabled {
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	/* 토스트 + 다시 시도(flows 1-B 분기표 "네트워크 끊김"). 다시 치거나 다시 시도할 때까지 남는다 */
	.toast-zone {
		position: fixed;
		left: var(--pad);
		right: var(--pad);
		bottom: calc(max(var(--kb, 0px), env(safe-area-inset-bottom, 0px)) + 24px);
		display: flex;
		justify-content: center;
		pointer-events: none;
		z-index: 40;
	}
	.toast {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 4px 4px 4px 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--ink);
		font: var(--t-body-strong);
		box-shadow: 0 3px 0 var(--ink);
		pointer-events: auto;
	}
	.retry {
		flex: none;
		min-width: 48px;
		min-height: 48px;
		padding: 0 12px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--cta);
		color: var(--cta-ink);
		font: var(--t-button-s);
		cursor: pointer;
	}
</style>
