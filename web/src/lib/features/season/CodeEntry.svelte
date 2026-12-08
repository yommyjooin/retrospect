<!--
  웹 첫 주소의 코드 입구(flow-01-entry.md 7-1–7-3, flows 1-B, 12-05 Q0-5 A안 입구).
  칸은 계약 normalize_invite_code와 같은 규칙으로 바로 고쳐 보인다(web-client-parts.md 3-2).
  틀린 코드는 칸 아래 오류 한 줄, 칸 내용은 그대로. 맞으면 그 시즌 마당(/i/XXXX-XXXX).
  "새 시즌 만들기"는 oncreate를 부른다(로그인·만들기 흐름은 routes/+page.svelte, #171).
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Field from '#lib/ui/Field.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import { formatInviteCode } from './inviteCode';
	import { loadInvite, normalizeInviteCode } from './invite';
	import { messages } from './messages';

	let { oncreate }: { oncreate: () => void } = $props();

	let value = $state('');
	let error = $state('');
	let busy = $state(false);

	const isCodeChar = (ch: string) => /^[A-Za-z0-9]$/.test(ch);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		const code = normalizeInviteCode(value);
		if (code === null) {
			error = messages.errors['GET /invites/{code} not_found'];
			return;
		}
		busy = true;
		const res = await loadInvite(code);
		busy = false;
		if (res.kind === 'ok') {
			error = '';
			await goto(resolve('/i/[code]', { code: res.value.code }));
		} else if (res.kind === 'not_found') error = messages.errors['GET /invites/{code} not_found'];
		else error = res.reason === 'no_response' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}
</script>

<main class="screen surface-paper">
	<ScreenHead title={messages.codeTitle} />
	<form class="form" onsubmit={submit} novalidate>
		<Field
			label={messages.codeLabel}
			type="text"
			inputmode="text"
			autocapitalize="characters"
			autocomplete="off"
			spellcheck="false"
			enterkeyhint="go"
			format={formatInviteCode}
			isCounted={isCodeChar}
			bind:value
			{error}
		/>
		<button type="submit" class="btn primary" disabled={busy}>{messages.enter}</button>
		<button type="button" class="btn line" onclick={oncreate}>{messages.newSeason}</button>
	</form>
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
	.line {
		background: var(--paper);
		color: var(--ink);
	}
	.btn:disabled {
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
</style>
