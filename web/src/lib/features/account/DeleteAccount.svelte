<!--
  계정 삭제(flows 12 "계정 삭제 흐름", 계약 accounts-delete.md). 바로 삭제: 인증번호 6자리가 차면 저절로 확인되고 그때 지워진다(12-06 6차).
  1 지울 것 미리 보기: 지워지는 것, 함께 지워지는 시즌, 주인 없이 남는 시즌, 되돌릴 수 없다는 한 줄. 내 답 개수는 숫자로 보이지 않는다.
    주 "인증번호 받기" + 보조 "그만두기". 마지막에 따로 누르는 지우기 버튼은 없다.
  2 인증번호: 번호는 계정 번호라 번호 단계가 없고 머리 ←는 미리 보기로 간다. 3:00, 다시 받기는 0:00 뒤에만 나타난다(12-11 #290). 받기 503이어도 이 화면(상황 문구만 다름, 12-06 12차).
    확인 503이면 칸 값 그대로 + "아직 아무것도 지워지지 않았어요." + "다시 확인"(누를 때만, 12-07). 429는 기다림(role=status).
  3 끝: 이 기기는 로그아웃 상태로 웹 첫 주소 + 토스트(여는 쪽 ondone).
  카카오 계정(#30, flows 12 "카카오 계정의 다시 확인"): 미리 보기 한 줄은 previewLineKakao, "인증번호 받기" 대신 KakaoDeleteConfirm("카카오로 확인하기"),
    지워지는 것 첫 항목은 "카카오 로그인". 카카오에서 돌아오면 돌아온 주소가 넘긴 결과(takeDeleteHandoff)를 미리 보기에 보인다:
    kakao_mismatch 문장, 그 밖 실패 "아직 아무것도 지워지지 않았어요.", 취소·새로고침은 문장 없음. 지워진 경우(204)는 돌아온 주소가 웹 첫 주소로 보낸다.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { bubbleEnabled } from '#lib/features/azit/index.js';
	import { bindAccount, canAutoVerify, expiredLine, markSessionEnded, OTP_LENGTH, otpDigits, waitLength } from '#lib/features/auth/index.js';
	import Field from '#lib/ui/Field.svelte';
	import BackHead from '#lib/ui/BackHead.svelte';
	import { commonMessages, failureLine, waitMessages } from '#lib/ui/messages.js';
	import ScreenHead from '#lib/ui/ScreenHead.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import Toast from '#lib/ui/Toast.svelte';
	import {
		CODE_EXPIRES_SEC,
		confirmDelete,
		loadPreview,
		requestDeleteCode,
		type DeletePreview,
		type Wait
	} from './delete';
	import ErrTag from './ErrTag.svelte';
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
		/** 세션 확인이 실패했다(#609): 미리 보기를 받지 않고 "불러오지 못함"을 그린다. 다시 시도는 세션 확인부터 */
		blocked?: { retry: () => void };
	};

	let { onquit, ondone, onunauthorized, from = '/more/delete', blocked }: Props = $props();
	// 이 화면·시트를 연 계정(#755). 쓰기는 이 계정으로만 보낸다
	const account = bindAccount();

	type View = 'loading' | 'load_failed' | 'preview' | 'code';
	let view = $state<View>(untrack(() => (blocked ? 'load_failed' : 'loading')));
	let loadOffline = $state(untrack(() => blocked !== undefined));
	let preview = $state<DeletePreview | null>(null);
	let busy = $state(false);
	let body = $state<HTMLElement>();
	/** 카카오에서 돌아와 미리 보기에 보일 한 문장(돌아온 주소 처리가 정함) */
	let kakaoLine = $state<'mismatch' | 'failed' | null>(null);
	const goneItems = $derived.by(() => {
		const items: string[] = preview?.loginMethod === 'kakao' ? [m.deleteKakaoLoginItem, ...m.gone.slice(1)] : [...m.gone];
		// "내가 남긴 답 모두" 줄(셋째) 바로 다음에 "아지트 말풍선"(#552). 숨김 판이면 줄이 없다
		if (bubbleEnabled()) items.splice(3, 0, m.goneBubble);
		items.push(m.goneContributed);
		return items;
	});
	/** 접힌 목록 "지워지지 않는 것"(#737): 열 때마다 접힌다(미리 보기를 다시 그릴 때 이 값도 처음으로). 서버에 보내지 않는다 */
	let keptOpen = $state(false);
	const keptItems = $derived([
		m.keptContributed,
		...(preview && preview.seasonsToKeep.length > 0 ? [m.keptOwnerSeasons] : []),
		m.keptInvites,
		m.keptImages
	]);

	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	function waitText(w: Wait): string {
		if (w.kind === 'short') return waitMessages.short();
		return waitMessages[w.kind](waitLength(w.seconds, w.kind === 'locked'));
	}

	/** 그만두기·머리 ←. 6자리 확인을 보낸 뒤 결과 전이면 받아 두고 결과를 기다린다(Q12-338a B): 204면 끝, 아니면 나간다 */
	let quitAfterConfirm = false;
	/** 6자리 확인(`POST /me/delete`) 요청이 나가 있는 동안만 참(다시 받기·인증번호 받기 중에는 거짓) */
	let confirming = false;
	let alive = true;
	$effect(() => () => {
		alive = false;
	});

	function quit() {
		if (confirming) {
			quitAfterConfirm = true;
			return;
		}
		onquit();
	}

	async function load() {
		view = 'loading';
		const res = await loadPreview();
		if (!alive) return;
		if (res.kind === 'ok') {
			const back = takeDeleteHandoff();
			if (back?.kind === 'back') kakaoLine = back.line;
			preview = res.value;
			keptOpen = false;
			view = 'preview';
		} else if (res.kind === 'unauthorized') onunauthorized();
		else {
			loadOffline = res.offline;
			view = 'load_failed';
		}
	}

	$effect(() => {
		if (!untrack(() => blocked)) void load();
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
		let res: Awaited<ReturnType<typeof requestDeleteCode>>;
		try {
			res = await requestDeleteCode(account);
		} finally {
			busy = false;
		}
		if (!alive && res.kind !== 'unauthorized') return;
		if (res.kind === 'sent' || res.kind === 'unsent') {
			unsent = res.kind === 'unsent';
			startTimers(res.kind === 'sent' ? res.expiresIn : CODE_EXPIRES_SEC);
			view = 'code';
			await tick();
			body?.querySelector<HTMLInputElement>('input[autocomplete="one-time-code"]')?.focus();
		} else if (res.kind === 'wait') {
			getWait = { wait: res.wait, deadline: res.wait.kind === 'short' ? startDeadline(res.wait.seconds) : null };
		} else if (res.kind === 'unauthorized') onunauthorized();
		else getError = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	// --- 인증번호 ---
	const uid = $props.id();
	const tagId = `${uid}-tag`;
	let otp = $state('');
	let otpError = $state('');
	let expires = $state<Deadline | null>(null);
	/** 다시 받기는 남은 시간이 0:00이 된 뒤에만 그린다(12-11 #290 (b)) */
	let resendShown = $state(false);
	let otpWait = $state<{ wait: Wait; deadline: Deadline | null } | null>(null);
	/** 확인 503 뒤에만 "다시 확인"(12-07) */
	let canConfirmAgain = $state(false);
	/** 확인 503 문장(먹 글 꼬리표, 오류 아님) */
	let notDeleted = $state(false);
	/** 확인 500·응답 없음 문장. 칸을 고치면 사라진다 */
	let confirmFailed = $state(false);
	let lastTried = '';
	const locked = $derived(otpWait?.wait.kind === 'locked');
	const isDigit = (ch: string) => ch >= '0' && ch <= '9';

	function stopTimers() {
		expires?.stop();
		otpWait?.deadline?.stop();
		getWait?.deadline?.stop();
	}

	/** 서버의 resend_after(60초)는 화면에서 쓰지 않는다(12-11 #290) */
	function startTimers(expiresIn: number) {
		expires?.stop();
		otp = '';
		otpError = '';
		otpWait = null;
		canConfirmAgain = false;
		notDeleted = false;
		lastTried = '';
		expires = startDeadline(expiresIn);
		resendShown = false;
	}

	$effect(() => {
		const d = expires;
		if (!d) return;
		return d.onExpire(() => {
			if (expires === d) {
				otpError = expiredLine(locked, m.expired);
				canConfirmAgain = false;
				notDeleted = false;
				// 0:00: 칸 오류와 다시 받기가 같은 때 나타난다
				resendShown = true;
			}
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
			notDeleted = false;
			if (confirmFailed) {
				confirmFailed = false;
				otpError = '';
			}
			return;
		}
		if (view !== 'code' || busy || locked || !canAutoVerify(expires) || code === lastTried) return;
		lastTried = code;
		void confirm(code);
	});

	async function confirm(code: string) {
		busy = true;
		otpError = '';
		canConfirmAgain = false;
		notDeleted = false;
		confirmFailed = false;
		confirming = true;
		let res: Awaited<ReturnType<typeof confirmDelete>>;
		try {
			res = await confirmDelete(code, account);
		} finally {
			confirming = false;
			busy = false;
		}
		if (res.kind === 'unauthorized') {
			stopTimers();
			onunauthorized();
			return;
		}
		if (res.kind !== 'deleted' && quitAfterConfirm) {
			quitAfterConfirm = false;
			stopTimers();
			onquit();
			return;
		}
		if (res.kind === 'deleted') {
			stopTimers();
			await markSessionEnded();
			ondone();
		} else if (res.kind === 'invalid_code') otpError = m.wrongCode;
		else if (res.kind === 'wait') otpWait = { wait: res.wait, deadline: null };
		else if (res.kind === 'unavailable') {
			notDeleted = true;
			canConfirmAgain = true;
		} else {
			otpError = res.kind === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine;
			// 자동 재시도 없음(flows 4): lastTried를 비우면 busy 변화가 effect를 깨워 끝없이 보낸다. 칸을 고칠 때만 다시 보낸다
			confirmFailed = true;
		}
	}

	function confirmAgain() {
		if (busy || otp.length < OTP_LENGTH) return;
		void confirm(otp);
	}

	async function resend() {
		if (busy || !resendShown || locked) return;
		busy = true;
		// 앞 확인의 문장은 비운다: 받기 오류와 503 꼬리표가 같이 뜨지 않게
		otpError = '';
		notDeleted = false;
		canConfirmAgain = false;
		confirmFailed = false;
		let res: Awaited<ReturnType<typeof requestDeleteCode>>;
		try {
			res = await requestDeleteCode(account);
		} finally {
			busy = false;
		}
		if (!alive && res.kind !== 'unauthorized') return;
		if (res.kind === 'sent' || res.kind === 'unsent') {
			unsent = res.kind === 'unsent';
			startTimers(res.kind === 'sent' ? res.expiresIn : CODE_EXPIRES_SEC);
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
	class:paper-screen={view !== 'code'}
	class:surface-theme={view === 'code'}
	bind:this={body}
>
	<BackHead label={m.back} onclick={quit} />
	{#if view === 'loading'}
		<p class="lead" role="status">{m.loading}</p>
	{:else if view === 'load_failed'}
		<div class="center">
			<p class="lead">{failureLine(loadOffline ? 'no_response' : 'server')}</p>
			<button type="button" class="btn primary" onclick={blocked ? blocked.retry : load}>{commonMessages.retry}</button>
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
		<section class="block">
			<h2 class="label kept-h">
				<button type="button" class="kept-btn" aria-expanded={keptOpen} aria-controls="kept-list" onclick={() => (keptOpen = !keptOpen)}>
					<span>{m.keptLabel}</span>
					<span class="kept-chev" aria-hidden="true"></span>
				</button>
			</h2>
			<ul class="list card" id="kept-list" hidden={!keptOpen}>
				{#each keptItems as k (k)}<li>{k}</li>{/each}
			</ul>
		</section>
		<div class="actions">
			{#if preview.loginMethod === 'kakao'}
				<KakaoDeleteConfirm {from} line={kakaoLine} />
				<button type="button" class="btn line" onclick={quit}>{m.giveUp}</button>
			{:else}
				{#if getWait}<p class="wait" role="status">{waitText(getWait.wait)}</p>{/if}
				{#if getError}<p class="error" role="alert">{getError}</p>{/if}
				<button type="button" class="btn primary" disabled={busy || getWait !== null} onclick={getCode}>
					{m.getCode}
					{#if getWait?.deadline}<Countdown deadline={getWait.deadline} />{/if}
				</button>
				<button type="button" class="btn line" onclick={quit}>{m.giveUp}</button>
			{/if}
		</div>
	{:else if view === 'code' && preview}
		<ScreenHead title={m.codeTitle} />
		<!-- 가린 번호가 계약 모양이 아니면 번호가 든 문장을 빼고 칸은 연다(#399) -->
		{#if preview.maskedPhone !== null}
			<p class="lead">{unsent ? m.notSent(preview.maskedPhone) : m.sentTo(preview.maskedPhone)}</p>
		{/if}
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
			invalid={otpError !== ''}
			describedby={otpError || notDeleted ? tagId : undefined}
		/>
		{#if otpError}
			<ErrTag id={tagId}>{otpError}</ErrTag>
		{/if}
		{#if notDeleted}
			<ErrTag calm id={tagId}>{m.notDeleted}</ErrTag>
		{/if}
		{#if canConfirmAgain}
			<button type="button" class="btn line reverify" disabled={busy} onclick={confirmAgain}>{m.confirmAgain}</button>
		{/if}
		<div class="otprow">
			{#if expires}
				<p class="meta">{m.remaining} <Countdown deadline={expires} /></p>
			{/if}
			{#if resendShown}
				<button
					type="button"
					class="btn line sm"
					disabled={locked || otpWait !== null || busy}
					onclick={resend}>{m.resend}</button
				>
			{/if}
		</div>
		{#if otpWait}
			<p class="wait" role="status">{waitText(otpWait.wait)}</p>
		{/if}
	{/if}
	<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />
</main>

<style>
	.screen {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		--gap: 20px;
		gap: var(--gap);
		padding: 0 var(--pad) 48px;
		background: var(--paper);
		color: var(--tx);
	}
	.screen.surface-theme {
		background: var(--bg);
	}
	/* 테마 바탕 위 보조 버튼(시안 .btn.line): 속 비움, --on-bg 테두리·글. 꺼지면 점선 --on-bg-sub */
	.surface-theme .btn.line {
		min-height: 52px;
		background: none;
		border-color: var(--on-bg);
		color: var(--on-bg);
	}
	.surface-theme .btn.line.sm {
		min-height: 48px;
	}
	.surface-theme .btn.line:disabled {
		min-height: 48px;
		border: 2px dashed var(--on-bg-sub);
		color: var(--on-bg-sub);
	}
	.surface-theme .btn.line.reverify {
		/* 시안 .reverify margin-top 10px, 화면 gap 안에서 맞춘다 */
		margin-top: calc(10px - var(--gap));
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
	/* 안내 글은 14(#730 10번), 남은 시간은 13 */
	.note {
		font: var(--t-note);
	}
	.meta {
		font: var(--t-meta);
		color: var(--tx-meta);
	}
	/* 남은 시간 숫자도 13(굵기는 그대로 700, #730 10번) */
	.meta :global(.num) {
		font: var(--t-meta-strong);
	}
	/* 시안 .otprow: 왼쪽 남은 시간, 오른쪽 작은 다시 받기 */
	.otprow {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}
	.otprow .btn {
		margin-left: auto;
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
	.kept-btn {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		min-height: 48px;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.kept-btn:focus-visible {
		outline: 3px solid var(--link);
		outline-offset: 2px;
	}
	/* 접힘 › 펼침 ⌄ 은 그림 글자라 글 내용에 넣지 않는다 */
	.kept-chev::after {
		content: '›';
		display: inline-block;
		color: var(--sub);
	}
	.kept-btn[aria-expanded='true'] .kept-chev::after {
		transform: rotate(90deg);
	}
	.card[hidden] {
		display: none;
	}
	.card {
		margin: 0;
		padding: 4px 16px;
		list-style: none;
		background: var(--paper);
		border: 2px solid var(--ink);
		border-radius: var(--r);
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
