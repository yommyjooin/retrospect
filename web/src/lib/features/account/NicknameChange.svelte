<!--
  닉네임 바꾸기(web-client.md 1-2 `/more/nickname`, flows 12 "닉네임 바꾸기 흐름" 화면 순서 1–5·분기표, #283). 로그인한 사람만.
  - 열면 `GET /me/profile`(받기 전에는 칸과 주 버튼이 꺼져 있다). 못 받으면 더보기로 돌아가 토스트 + 다시 시도(PM 12-12 판단 4).
  - 칸에는 지금 닉네임이 채워져 있다(20자까지). 같은 글자면 주 버튼이 꺼진다. "다른 얼굴"은 없다.
  - 제목 아래 한 줄: 바꿀 수 있음(`nickname_changeable_at` null) / 바꾸기 잠김(그 시각의 {때}, 다음 정시로 올림).
  - 주 버튼: 빈 칸이면 시트 없이 칸 아래 오류, 아니면 두 상태 모두 바꾸기 확인 시트(기록 하나, 30일 안내는 바꿀 수 있음에서만).
    시트의 "바꾸기"가 `PUT /me/nickname`을 보낸다. 보내는 중에는 시트의 닫기·취소·Esc·가림막이 꺼지고 요청은 하나다.
  - 200이면 시트와 화면이 함께 닫히고 더보기가 되돌리기 토스트를 띄운다(handoff.ts). 200이 아니면 시트만 닫히고 이 화면에 머문다(칸 값 그대로).
  - 보내기 전에 모양만 바꾸기·되돌리기·센 바꾸기를 가르지 않는다. 서버가 가른다(계약 answers `PUT /me/nickname` 검사 3–5).
  - 바꾸기 실패 토스트의 "다시 시도하기"는 시트를 다시 거친다(주 버튼을 다시 누른 것과 같다, PM 12-12 판단 3).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		auth,
		clampNickname,
		markNickname,
		NICKNAME_MAX,
		refreshProfile
	} from '#lib/features/auth/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import Field from '#lib/ui/Field.svelte';
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import { setMoreHandoff } from './handoff';
	import { changeNickname, formatWhen, loadProfile, suggestNicknames } from './nickname';
	import { nicknameMessages as m } from './nickname-messages';

	type Props = {
		/** 확인 시트와 바꾸기 화면을 닫고 더보기로 돌아간다 */
		onleave: () => void;
		/** 세션이 끝났다(401) */
		onunauthorized: () => void;
	};

	let { onleave, onunauthorized }: Props = $props();

	const SHEET_ID = 'nickname-confirm';

	let loading = $state(true);
	/** 열 때 받은 지금 닉네임. 같은 글자 검사·시트의 예전 이름·되돌리기 대상이 쓴다 */
	let current = $state(auth.nickname ?? '');
	/** 바꾸기 잠김이 끝나는 시각(ISO). null이면 바꿀 수 있음 */
	let changeableAt = $state<string | null>(null);
	let text = $state(auth.nickname ?? '');
	let error = $state('');
	let suggestions = $state<string[]>([]);
	/** 잠김 기다림 꼬리표(409 nickname_change_too_soon) */
	let tooSoon = $state(false);
	let sending = $state(false);
	let active = true;
	let leftConfirmation = false;
	let openedConfirmation = $state(false);
	/** 겹침 뒤 제안을 받는 중 */
	let suggesting = $state(false);

	const waitTagId = 'nickname-wait-tag';

	const line = $derived(
		loading ? undefined : changeableAt === null ? m.change.lineOpen : m.change.lineLocked(formatWhen(changeableAt))
	);
	const sameAsCurrent = $derived(text === current);
	const sheetOpen = $derived(openedConfirmation && page.state.sheet?.id === SHEET_ID && !sameAsCurrent);

	type ToastView = { text: string; key: number; action?: { label: string; onclick: () => void } };
	let toast = $state<ToastView | null>(null);
	let toastKey = 0;
	function show(text: string, action?: ToastView['action']) {
		toastKey += 1;
		toast = { text, key: toastKey, action };
	}

	async function load() {
		const res = await loadProfile();
		if (!active) return;
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'failed') {
			setMoreHandoff({ kind: 'load-failed' });
			return close();
		}
		if (res.nickname === null) {
			// 짓기 전인 계정이 주소로 바로 열었다: 더보기의 닉네임 짓기로 보낸다
			await refreshProfile();
			if (!active) return;
			setMoreHandoff({ kind: 'naming' });
			return onleave();
		}
		current = res.nickname;
		markNickname(res.nickname);
		text = res.nickname;
		changeableAt = res.changeableAt;
		loading = false;
	}

	onMount(() => {
		const pathname = page.url.pathname;
		function onHistoryChange() {
			if (location.pathname !== pathname) active = false;
			if (sending) leftConfirmation = true;
		}
		window.addEventListener('popstate', onHistoryChange);
		void load();
		return () => {
			active = false;
			window.removeEventListener('popstate', onHistoryChange);
		};
	});

	function close() {
		active = false;
		onleave();
	}

	/** 시트가 있을 때만 닫는다(브라우저 뒤로로 이미 닫혔으면 기록을 더 되돌리지 않는다) */
	function closeSheet() {
		if (page.state.sheet?.id === SHEET_ID) history.back();
	}

	function onSheetClose() {
		if (sending) return;
		closeSheet();
	}

	function pressMain() {
		if (loading || sending || suggesting) return;
		const value = clampNickname(text);
		error = '';
		suggestions = [];
		tooSoon = false;
		if (value.trim() === '') {
			error = m.errors.empty;
			return;
		}
		const state = { sheet: { id: SHEET_ID, size: 'base' } } satisfies App.PageState;
		const suffix = `${page.url.search}${page.url.hash}` as '' | `?${string}` | `#${string}`;
		openedConfirmation = true;
		void goto(resolve(`/more/nickname${suffix}`), {
			state,
			reset: false,
			replace: page.state.sheet?.id === SHEET_ID
		});
	}

	function onsubmit(e: SubmitEvent) {
		e.preventDefault();
		if (sameAsCurrent) return;
		pressMain();
	}

	/** 칩은 칸에 채우기만 한다(바로 보내지 않는다). 겹침 문장과 칩은 다음에 주 버튼을 누를 때까지 그대로 둔다 */
	function pick(s: string) {
		text = s;
	}

	/** 다른 기기에서 그 사이 센 바꾸기를 했다: 서버 값을 다시 받아 제목 아래 한 줄을 맞춘다(409 본문에 시각이 없다) */
	async function syncLock() {
		const nickname = current;
		const res = await loadProfile();
		if (!active || current !== nickname) return;
		if (res.kind === 'ok') changeableAt = res.changeableAt;
		else if (res.kind === 'unauthorized') onunauthorized();
	}

	async function confirm() {
		if (!sheetOpen || sending) return;
		leftConfirmation = false;
		sending = true;
		const before = current;
		const value = clampNickname(text);
		const res = await changeNickname(value);
		if (!active) return;
		sending = false;
		if (leftConfirmation) {
			openedConfirmation = false;
			if (res.kind === 'ok') {
				current = res.nickname;
				markNickname(res.nickname);
				void syncLock();
			}
			return;
		}
		if (res.kind === 'ok') {
			markNickname(res.nickname);
			setMoreHandoff({ kind: 'changed', previous: before });
			onleave();
			return;
		}
		if (res.kind === 'unauthorized') return onunauthorized();
		if (res.kind === 'profile_required') {
			await refreshProfile();
			if (!active || !sheetOpen) return;
			setMoreHandoff({ kind: 'naming' });
			return onleave();
		}
		closeSheet();
		if (res.kind === 'invalid') {
			error = m.errors.invalid;
		} else if (res.kind === 'taken') {
			suggesting = true;
			const list = await suggestNicknames(value);
			if (!active) return;
			suggesting = false;
			suggestions = list;
			error = list.length > 0 ? m.errors.taken : m.errors.takenNoSuggestion;
		} else if (res.kind === 'too_soon') {
			tooSoon = true;
			void syncLock();
		} else {
			show(m.toast.changeFailed, { label: commonMessages.retry, onclick: pressMain });
		}
	}
</script>

<main class="screen surface-paper">
	<header class="gh">
		<button type="button" class="icon" aria-label={m.change.closeAria} onclick={close}>
			<PixelIcon glyph="back" />
		</button>
	</header>
	<ScreenHead title={m.change.title} {line} />
	<form class="form" {onsubmit} novalidate aria-busy={loading}>
		<Field
			label={m.fieldLabel}
			maxlength={NICKNAME_MAX}
			autocomplete="nickname"
			enterkeyhint="done"
			disabled={loading}
			bind:value={text}
			{error}
			describedby={tooSoon ? waitTagId : undefined}
		/>
		{#if tooSoon}
			<InlineNote kind="wait" id={waitTagId} text={m.change.tooSoon} />
		{/if}
		{#if suggestions.length > 0}
			<div class="chips" role="group" aria-label={m.suggestionsLabel}>
				{#each suggestions as s (s)}
					<button type="button" class="chip" onclick={() => pick(s)}>{s}</button>
				{/each}
			</div>
		{/if}
		<button type="submit" class="btn primary" disabled={loading || sameAsCurrent}>{m.change.submit}</button>
	</form>
</main>

{#if sheetOpen}
	<Sheet title={m.sheet.title} onclose={onSheetClose} closeDisabled={sending}>
		<div class="confirm">
			<p class="names" aria-hidden="true">
				<span>{current}</span>
				<span class="arrow">→</span>
				<span>{text}</span>
			</p>
			<p class="sr-only">{m.sheet.namesAria(current, text)}</p>
			{#if changeableAt === null}
				<p class="lock">{m.sheet.lineLock}</p>
			{/if}
			<div class="actions">
				<button
					type="button"
					class="btn primary"
					class:pressed={sending}
					aria-busy={sending}
					onclick={() => void confirm()}>{m.sheet.confirm}</button
				>
				<button type="button" class="btn line" disabled={sending} onclick={onSheetClose}>{m.sheet.cancel}</button>
			</div>
		</div>
	</Sheet>
{/if}

<ActionToast
	text={toast?.text ?? null}
	key={toast?.key}
	action={toast?.action}
	onhide={() => (toast = null)}
/>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 0 var(--pad) 48px;
		background: var(--paper);
		color: var(--tx);
	}
	.gh {
		display: flex;
		align-items: center;
		min-height: 56px;
		margin: 0 calc(12px - var(--pad));
	}
	.icon {
		width: 48px;
		height: 48px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: none;
		color: var(--tx);
		cursor: pointer;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chip {
		min-height: 48px;
		padding: 0 12px;
		border: 2px solid var(--line);
		border-radius: 24px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-label);
		cursor: pointer;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 100%;
		min-height: var(--btn-h);
		padding: 0 16px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.btn.primary {
		background: var(--cta);
		color: var(--cta-ink);
	}
	.btn:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.names {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		font: var(--t-title);
		color: var(--tx);
		overflow-wrap: anywhere;
	}
	.arrow {
		color: var(--tx-sub);
	}
	.lock {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
</style>
