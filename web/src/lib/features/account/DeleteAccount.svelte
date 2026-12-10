<!--
  계정 삭제(flows 12 "계정 삭제 흐름", 계약 accounts-delete.md). 바로 삭제: 인증번호 6자리가 차면 저절로 확인되고 그때 지워진다(12-06 6차).
  1 지울 것 미리 보기: 지워지는 것, 함께 지워지는 시즌, 주인 없이 남는 시즌, 되돌릴 수 없다는 한 줄. 내 답 개수는 숫자로 보이지 않는다.
    주 "인증번호 받기" + 보조 "그만두기". 마지막에 따로 누르는 지우기 버튼은 없다.
  2 인증번호: 번호는 계정 번호라 "번호 고치기"가 없다. 3:00, 다시 받기 60초. 받기 503이어도 이 화면(상황 문구만 다름, 12-06 12차).
    확인 503이면 칸 값 그대로 + "아직 아무것도 지워지지 않았어요." + "다시 확인"(누를 때만, 12-07). 429는 기다림(role=status).
  3 끝: 이 기기는 로그아웃 상태로 웹 첫 주소 + 토스트(여는 쪽 ondone).
  카카오 계정(#30, flows 12 "카카오 계정의 다시 확인"): 미리 보기 한 줄은 previewLineKakao, "인증번호 받기" 대신 KakaoDeleteConfirm("카카오로 확인하기"),
    지워지는 것 첫 항목은 "카카오 로그인". 카카오에서 돌아오면 돌아온 주소가 넘긴 결과(takeDeleteHandoff)를 미리 보기에 보인다:
    kakao_mismatch 문장, 그 밖 실패 "아직 아무것도 지워지지 않았어요.", 취소·새로고침은 문장 없음. 지워진 경우(204)는 돌아온 주소가 웹 첫 주소로 보낸다.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { markSessionEnded, OTP_LENGTH, otpDigits, waitLength } from '#lib/features/auth/index.js';
	import Field from '#lib/ui/Field.svelte';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import { commonMessages, waitMessages } from '#lib/ui/messages.js';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import Toast from '#lib/ui/Toast.svelte';
	import {
		CODE_EXPIRES_SEC,
		CODE_RESEND_SEC,
		confirmDelete,
		loadPreview,
		requestDeleteCode,
		type DeletePreview,
		type Wait
	} from './delete';
	import KakaoDeleteConfirm from './KakaoDeleteConfirm.svelte';
	import { takeDeleteHandoff } from './kakaoDelete';
	import { messages as m } from './messages';

	type Props = {
		/** 그만두기 */
		onquit: () => void;
		/** 지워졌다(또는 이미 지워졌다): 여는 쪽이 웹 첫 주소 + 토스트 */
		ondone: () => void;
		/** 로그인 전(세션이 없다) */
		onunauthorized: () => void;
		/** 지금 경로(카카오 다시 확인의 시작한 곳) */
		from?: string;
	};

	let { onquit, ondone, onunauthorized, from = '/more/delete' }: Props = $props();

	type View = 'loading' | 'load_failed' | 'preview' | 'code';
	let view = $state<View>('loading');
	let loadOffline = $state(false);
	let preview = $state<DeletePreview | null>(null);
	let busy = $state(false);
	let body = $state<HTMLElement>();
	/** 카카오에서 돌아와 미리 보기에 보일 한 문장(돌아온 주소 처리가 정함) */
	let kakaoLine = $state<'mismatch' | 'failed' | null>(null);
	const goneItems = $derived(
		preview?.loginMethod === 'kakao' ? [m.deleteKakaoLoginItem, ...m.gone.slice(1)] : [...m.gone]
	);

	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	function waitText(w: Wait): string {
		if (w.kind === 'short') return waitMessages.short();
		return waitMessages[w.kind](waitLength(w.seconds, w.kind === 'locked'));
	}

	async function load() {
		view = 'loading';
		const res = await loadPreview();
		if (res.kind === 'ok') {
			const back = takeDeleteHandoff();
			if (back?.kind === 'back') kakaoLine = back.line;
			preview = res.value;
			view = 'preview';
		} else if (res.kind === 'unauthorized') onunauthorized();
		else {
			loadOffline = res.offline;
			view = 'load_failed';
		}
	}

	$effect(() => {
		void load();
	});

	// --- 인증번호 받기 ---
	let getError = $state('');
	let getWait = $state<{ wait: Wait; deadline: Deadline | null } | null>(null);
	let unsent = $state(false);

	$effect(() => {
		const w = getWait;
		if (!w?.deadline) return;
		return w.deadline.onExpire(() => {
			if (getWait === w) getWait = null;
		});
	});

	async function getCode() {
		if (busy || getWait) return;
		busy = true;
		getError = '';
		const res = await requestDeleteCode();
		busy = false;
		if (res.kind === 'sent' || res.kind === 'unsent') {
			unsent = res.kind === 'unsent';
			startTimers(
				res.kind === 'sent' ? res.expiresIn : CODE_EXPIRES_SEC,
				res.kind === 'sent' ? res.resendAfter : CODE_RESEND_SEC
			);
			view = 'code';
			await tick();
			body?.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')?.focus();
		} else if (res.kind === 'wait') {
			getWait = { wait: res.wait, deadline: res.wait.kind === 'short' ? startDeadline(res.wait.seconds) : null };
		} else if (res.kind === 'unauthorized') onunauthorized();
		else getError = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	// --- 인증번호 ---
	let otp = $state('');
	let otpError = $state('');
	let expires = $state<Deadline | null>(null);
	let resendAt = $state<Deadline | null>(null);
	let resendReady = $state(false);
	let otpWait = $state<{ wait: Wait; deadline: Deadline | null } | null>(null);
	/** 확인 503 뒤에만 "다시 확인"(12-07) */
	let canConfirmAgain = $state(false);
	let lastTried = '';
	const locked = $derived(otpWait?.wait.kind === 'locked');
	const isDigit = (ch: string) => ch >= '0' && ch <= '9';

	function stopTimers() {
		expires?.stop();
		resendAt?.stop();
		otpWait?.deadline?.stop();
		getWait?.deadline?.stop();
	}

	function startTimers(expiresIn: number, resendAfter: number) {
		expires?.stop();
		resendAt?.stop();
		otp = '';
		otpError = '';
		otpWait = null;
		canConfirmAgain = false;
		lastTried = '';
		expires = startDeadline(expiresIn);
		resendAt = startDeadline(resendAfter);
		resendReady = false;
	}

	$effect(() => {
		const d = expires;
		if (!d) return;
		return d.onExpire(() => {
			if (expires === d) {
				otpError = m.expired;
				canConfirmAgain = false;
			}
		});
	});

	$effect(() => {
		const d = resendAt;
		if (!d) return;
		return d.onExpire(() => {
			if (resendAt === d) resendReady = true;
		});
	});

	$effect(() => {
		const w = otpWait;
		if (!w?.deadline) return;
		return w.deadline.onExpire(() => {
			if (otpWait === w) otpWait = null;
		});
	});

	// 6자리가 차면 저절로 확인한다. 같은 값은 한 번만 보낸다(고치면 다시). 다시 보내기는 "다시 확인"으로만
	$effect(() => {
		const code = otp;
		if (code.length < OTP_LENGTH) {
			lastTried = '';
			canConfirmAgain = false;
			return;
		}
		if (view !== 'code' || busy || locked || code === lastTried) return;
		lastTried = code;
		void confirm(code);
	});

	async function confirm(code: string) {
		busy = true;
		otpError = '';
		canConfirmAgain = false;
		const res = await confirmDelete(code);
		busy = false;
		if (res.kind === 'deleted') {
			stopTimers();
			await markSessionEnded();
			ondone();
		} else if (res.kind === 'invalid_code') otpError = m.wrongCode;
		else if (res.kind === 'wait') otpWait = { wait: res.wait, deadline: null };
		else if (res.kind === 'unavailable') {
			canConfirmAgain = true;
		} else {
			otpError = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
			// 끊겼으면 칸을 고쳐 다시 보낼 수 있게 둔다
			lastTried = '';
		}
	}

	function confirmAgain() {
		if (busy || otp.length < OTP_LENGTH) return;
		void confirm(otp);
	}

	async function resend() {
		if (busy || !resendReady || locked) return;
		busy = true;
		const res = await requestDeleteCode();
		busy = false;
		if (res.kind === 'sent' || res.kind === 'unsent') {
			unsent = res.kind === 'unsent';
			startTimers(
				res.kind === 'sent' ? res.expiresIn : CODE_EXPIRES_SEC,
				res.kind === 'sent' ? res.resendAfter : CODE_RESEND_SEC
			);
			if (res.kind === 'sent') notice(m.resent);
			await tick();
			body?.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')?.focus();
		} else if (res.kind === 'wait') {
			otpWait = { wait: res.wait, deadline: res.wait.kind === 'short' ? startDeadline(res.wait.seconds) : null };
		} else if (res.kind === 'unauthorized') onunauthorized();
		else otpError = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	$effect(() => stopTimers);
</script>

<main
	class="screen"
	class:surface-paper={view !== 'code'}
	class:surface-theme={view === 'code'}
	bind:this={body}
>
	<header class="gh">
		<button type="button" class="icon" aria-label={m.back} onclick={onquit}>
			<PixelIcon glyph="back" />
		</button>
	</header>
	{#if view === 'loading'}
		<p class="lead" role="status">{m.loading}</p>
	{:else if view === 'load_failed'}
		<div class="center">
			<p class="lead">{loadOffline ? commonMessages.noResponseLine : commonMessages.serverLine}</p>
			<button type="button" class="btn primary" onclick={load}>{commonMessages.retry}</button>
		</div>
	{:else if view === 'preview' && preview}
		<ScreenHead title={m.previewTitle} line={preview.loginMethod === 'kakao' ? m.previewLineKakao : m.previewLine} />
		<section class="block">
			<h2 class="label">{m.goneLabel}</h2>
			<ul class="list card">
				{#each goneItems as g (g)}<li>{g}</li>{/each}
			</ul>
		</section>
		{#if preview.seasonsToDelete.length > 0}
			<section class="block">
				<h2 class="label">{m.deletedSeasonsLabel}</h2>
				<p class="note">{m.deletedSeasonsLine}</p>
				<ul class="list card">
					{#each preview.seasonsToDelete as s (s.id)}<li>{s.title}</li>{/each}
				</ul>
			</section>
		{/if}
		{#if preview.seasonsToKeep.length > 0}
			<section class="block">
				<h2 class="label">{m.keptSeasonsLabel}</h2>
				<p class="note">{m.keptSeasonsLine}</p>
				<ul class="list card">
					{#each preview.seasonsToKeep as s (s.id)}<li>{s.title}</li>{/each}
				</ul>
			</section>
		{/if}
		<div class="actions">
			{#if preview.loginMethod === 'kakao'}
				<KakaoDeleteConfirm {from} line={kakaoLine} />
				<button type="button" class="btn line" onclick={onquit}>{m.giveUp}</button>
			{:else}
				{#if getWait}<p class="wait" role="status">{waitText(getWait.wait)}</p>{/if}
				{#if getError}<p class="error" role="alert">{getError}</p>{/if}
				<button type="button" class="btn primary" disabled={busy || getWait !== null} onclick={getCode}>
					{m.getCode}
					{#if getWait?.deadline}<Countdown deadline={getWait.deadline} />{/if}
				</button>
				<button type="button" class="btn line" onclick={onquit}>{m.giveUp}</button>
			{/if}
		</div>
	{:else if view === 'code' && preview && preview.maskedPhone !== null}
		<ScreenHead title={m.codeTitle} />
		<p class="lead">{unsent ? m.notSent(preview.maskedPhone) : m.sentTo(preview.maskedPhone)}</p>
		<Field
			label={m.codeLabel}
			inputmode="numeric"
			autocomplete="one-time-code"
			pattern="[0-9]*"
			maxlength={OTP_LENGTH}
			enterkeyhint="done"
			format={otpDigits}
			isCounted={isDigit}
			disabled={locked}
			bind:value={otp}
			error={otpError}
		/>
		{#if canConfirmAgain}
			<p class="errtag" role="alert">
				<svg width="24" height="16" viewBox="0 0 12 8" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><rect x="0" y="0" width="1" height="1" class="ink" /><rect x="1" y="0" width="1" height="1" class="ink" /><rect x="2" y="0" width="1" height="1" class="ink" /><rect x="3" y="0" width="1" height="1" class="ink" /><rect x="4" y="0" width="1" height="1" class="ink" /><rect x="5" y="0" width="1" height="1" class="ink" /><rect x="6" y="0" width="1" height="1" class="ink" /><rect x="7" y="0" width="1" height="1" class="ink" /><rect x="8" y="0" width="1" height="1" class="ink" /><rect x="9" y="0" width="1" height="1" class="ink" /><rect x="10" y="0" width="1" height="1" class="ink" /><rect x="11" y="0" width="1" height="1" class="ink" /><rect x="0" y="1" width="1" height="1" class="ink" /><rect x="1" y="1" width="1" height="1" class="ink" /><rect x="2" y="1" width="1" height="1" class="paper" /><rect x="3" y="1" width="1" height="1" class="paper" /><rect x="4" y="1" width="1" height="1" class="paper" /><rect x="5" y="1" width="1" height="1" class="paper" /><rect x="6" y="1" width="1" height="1" class="paper" /><rect x="7" y="1" width="1" height="1" class="paper" /><rect x="8" y="1" width="1" height="1" class="paper" /><rect x="9" y="1" width="1" height="1" class="paper" /><rect x="10" y="1" width="1" height="1" class="ink" /><rect x="11" y="1" width="1" height="1" class="ink" /><rect x="0" y="2" width="1" height="1" class="ink" /><rect x="1" y="2" width="1" height="1" class="paper" /><rect x="2" y="2" width="1" height="1" class="ink" /><rect x="3" y="2" width="1" height="1" class="paper" /><rect x="4" y="2" width="1" height="1" class="paper" /><rect x="5" y="2" width="1" height="1" class="paper" /><rect x="6" y="2" width="1" height="1" class="paper" /><rect x="7" y="2" width="1" height="1" class="paper" /><rect x="8" y="2" width="1" height="1" class="paper" /><rect x="9" y="2" width="1" height="1" class="ink" /><rect x="10" y="2" width="1" height="1" class="paper" /><rect x="11" y="2" width="1" height="1" class="ink" /><rect x="0" y="3" width="1" height="1" class="ink" /><rect x="1" y="3" width="1" height="1" class="paper" /><rect x="2" y="3" width="1" height="1" class="paper" /><rect x="3" y="3" width="1" height="1" class="ink" /><rect x="4" y="3" width="1" height="1" class="paper" /><rect x="5" y="3" width="1" height="1" class="paper" /><rect x="6" y="3" width="1" height="1" class="paper" /><rect x="7" y="3" width="1" height="1" class="paper" /><rect x="8" y="3" width="1" height="1" class="ink" /><rect x="9" y="3" width="1" height="1" class="paper" /><rect x="10" y="3" width="1" height="1" class="paper" /><rect x="11" y="3" width="1" height="1" class="ink" /><rect x="0" y="4" width="1" height="1" class="ink" /><rect x="1" y="4" width="1" height="1" class="paper" /><rect x="2" y="4" width="1" height="1" class="paper" /><rect x="3" y="4" width="1" height="1" class="paper" /><rect x="4" y="4" width="1" height="1" class="ink" /><rect x="5" y="4" width="1" height="1" class="red" /><rect x="6" y="4" width="1" height="1" class="red" /><rect x="7" y="4" width="1" height="1" class="ink" /><rect x="8" y="4" width="1" height="1" class="paper" /><rect x="9" y="4" width="1" height="1" class="paper" /><rect x="10" y="4" width="1" height="1" class="paper" /><rect x="11" y="4" width="1" height="1" class="ink" /><rect x="0" y="5" width="1" height="1" class="ink" /><rect x="1" y="5" width="1" height="1" class="paper" /><rect x="2" y="5" width="1" height="1" class="paper" /><rect x="3" y="5" width="1" height="1" class="paper" /><rect x="4" y="5" width="1" height="1" class="paper" /><rect x="5" y="5" width="1" height="1" class="red" /><rect x="6" y="5" width="1" height="1" class="red" /><rect x="7" y="5" width="1" height="1" class="paper" /><rect x="8" y="5" width="1" height="1" class="paper" /><rect x="9" y="5" width="1" height="1" class="paper" /><rect x="10" y="5" width="1" height="1" class="paper" /><rect x="11" y="5" width="1" height="1" class="ink" /><rect x="0" y="6" width="1" height="1" class="ink" /><rect x="1" y="6" width="1" height="1" class="paper" /><rect x="2" y="6" width="1" height="1" class="paper" /><rect x="3" y="6" width="1" height="1" class="paper" /><rect x="4" y="6" width="1" height="1" class="paper" /><rect x="5" y="6" width="1" height="1" class="paper" /><rect x="6" y="6" width="1" height="1" class="paper" /><rect x="7" y="6" width="1" height="1" class="paper" /><rect x="8" y="6" width="1" height="1" class="paper" /><rect x="9" y="6" width="1" height="1" class="paper" /><rect x="10" y="6" width="1" height="1" class="paper" /><rect x="11" y="6" width="1" height="1" class="ink" /><rect x="0" y="7" width="1" height="1" class="ink" /><rect x="1" y="7" width="1" height="1" class="ink" /><rect x="2" y="7" width="1" height="1" class="ink" /><rect x="3" y="7" width="1" height="1" class="ink" /><rect x="4" y="7" width="1" height="1" class="ink" /><rect x="5" y="7" width="1" height="1" class="ink" /><rect x="6" y="7" width="1" height="1" class="ink" /><rect x="7" y="7" width="1" height="1" class="ink" /><rect x="8" y="7" width="1" height="1" class="ink" /><rect x="9" y="7" width="1" height="1" class="ink" /><rect x="10" y="7" width="1" height="1" class="ink" /><rect x="11" y="7" width="1" height="1" class="ink" /></svg>
				<span>{m.notDeleted}</span>
			</p>
			<button type="button" class="btn line" disabled={busy} onclick={confirmAgain}>{m.confirmAgain}</button>
		{/if}
		{#if expires}
			<p class="meta">{m.remaining} <Countdown deadline={expires} /></p>
		{/if}
		{#if otpWait}
			<p class="wait" role="status">{waitText(otpWait.wait)}</p>
		{/if}
		<button
			type="button"
			class="btn line"
			disabled={!resendReady || locked || otpWait !== null || busy}
			onclick={resend}
		>
			{#if resendReady}
				{m.resend}
			{:else}
				{m.resendWaiting}
				{#if resendAt}<Countdown deadline={resendAt} />{/if}
			{/if}
		</button>
	{/if}
	<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />
</main>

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
	.screen.surface-theme {
		background: var(--bg);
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
	.center {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 30vh;
	}
	.lead,
	.note,
	.meta {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.label {
		font: var(--t-label);
		color: var(--tx);
	}
	.card {
		margin: 0;
		padding: 4px 16px;
		list-style: none;
		background: var(--paper);
		border: 2px solid var(--ink);
		border-radius: var(--r);
		box-shadow: var(--shadow);
		font: var(--t-body);
		color: var(--ink);
	}
	.card li {
		display: flex;
		align-items: center;
		min-height: 48px;
		padding: 8px 0;
		border-bottom: 1px solid var(--hair);
	}
	.card li:last-child {
		border-bottom: 0;
	}
	.errtag svg {
		flex: none;
		margin-top: 4px;
	}
	.errtag .ink {
		fill: var(--ink);
	}
	.errtag .paper {
		fill: var(--paper);
	}
	.errtag .red {
		fill: var(--red);
	}
	.errtag {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		padding: 10px 12px;
		background: var(--paper);
		color: var(--ink);
		border: 2px solid var(--ink);
		border-radius: var(--r);
		font: var(--t-error);
		font-weight: 400;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding-top: 8px;
	}
	.wait {
		font: 400 var(--fs-2) / var(--lh-body) var(--f-body);
		color: var(--tx);
	}
	.error {
		font: var(--t-error);
		color: var(--err);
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
		box-shadow: var(--shadow);
	}
	.btn.line {
		min-height: 48px;
		background: var(--paper);
		color: var(--ink);
		font: var(--t-button-s);
	}
	.btn:disabled {
		background: transparent;
		border-style: dashed;
		color: var(--sub);
		box-shadow: none;
		cursor: default;
	}
	.screen :global(input[autocomplete='one-time-code']) {
		font: var(--t-code);
		letter-spacing: 0.3em;
	}
</style>
