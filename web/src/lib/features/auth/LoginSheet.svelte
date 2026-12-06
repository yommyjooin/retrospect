<!--
  남길 때 로그인(flows 4절, design/current/flow-01-entry.md 4-1–5-2, web-client.md 3-3).
  단계: 로그인 시트 → 번호 → 인증번호(6자리면 저절로 확인) → 닉네임이 없으면 닉네임 짓기(얼굴 + 닉네임) → ondone.
  - 닉네임 짓기(#118, web-client-scene.md 3-3·3-4): 서버 얼굴 후보(POST /me/icon-candidates) 첫째를 보인다(기기에 둔 얼굴이 있으면 그것).
    "다른 얼굴"은 받은 후보의 다음 것, 다 보면 다시 받는다. 후보 429면 얼굴은 그대로 두고 "다른 얼굴"만 Retry-After 동안 끈다.
    저장은 POST /me/profile 한 요청(닉네임 + 보인 얼굴). icon_taken이면 다음 얼굴을 보이고 저절로 다시 보내지 않는다.
    profile_exists면 GET /me/profile로 다시 읽고 짓기를 닫는다. invalid_icon이면 임시 저장을 지우고 후보를 다시 받는다.
  - 시트 하나가 기록 하나다(여는 쪽이 pushState, 닫기는 onclose → 여는 쪽이 history.back()). 단계는 기록을 쌓지 않는다.
  - 번호·인증번호는 요청 본문으로만 보낸다. 화면의 번호는 인증번호 단계 상황 문구에서 가린 모양(010-****-5678)뿐이다.
  - 429는 기다림(role="status", 빨간 오류 아님). 시각은 쓰지 않는다(12-05).
  - 저절로 포커스: 번호 칸, 인증번호 칸. 닉네임 칸은 주지 않는다(키보드가 가린다).
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { IconWire } from '#lib/api/index.js';
	import { describePerson, PersonPicture } from '#lib/scene/index.js';
	import Field from '#lib/ui/Field.svelte';
	import { commonMessages, waitMessages } from '#lib/ui/messages.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import Toast from '#lib/ui/Toast.svelte';
	import { clearIconDraft, loadIconDraft, saveIconDraft } from './iconDraft';
	import { fetchIconCandidates, maskPhone, requestCode, saveProfile, verifyCode, type Wait } from './login';
	import { messages } from './messages';
	import { clampNickname, nicknameSuggestions, NICKNAME_MAX } from './nickname';
	import { otpDigits, OTP_LENGTH } from './otp';
	import { formatPhone, isMobilePhone, phoneToSend } from './phone';
	import { auth, markLoggedIn, markLoggedOut, markProfile, rereadProfile } from './state.svelte';
	import { waitLength } from './wait';

	type Step = 'intro' | 'phone' | 'otp' | 'nickname';

	type Props = {
		/** 로그인한 사람이 닉네임 짓기 전이면 'nickname'부터 */
		start?: 'intro' | 'nickname';
		/** 닫기(로그인 시트 ×, Esc, 가림막). 여는 쪽이 history.back() */
		onclose: () => void;
		/** 로그인했고 닉네임이 있다. 여는 쪽이 하던 동작(남기기)을 마저 한다 */
		ondone: () => void;
	};

	let { start = 'intro', onclose, ondone }: Props = $props();

	// 처음 단계만 props에서 받는다. 그 뒤 단계는 이 시트 안에서 바뀐다.
	let step = $state<Step>(untrack(() => start));
	let body = $state<HTMLElement>();
	let busy = $state(false);

	const isDigit = (ch: string) => ch >= '0' && ch <= '9';

	const titles: Record<Step, string> = {
		intro: messages.loginTitle,
		phone: messages.phoneTitle,
		otp: messages.otpTitle,
		nickname: messages.nicknameTitle
	};

	async function go(next: Step) {
		step = next;
		await tick();
		if (next === 'phone' || next === 'otp') body?.querySelector<HTMLInputElement>('input')?.focus();
	}

	/** 기다림 문장(종류 + 길이, 12-06 8차·9차) */
	function waitText(w: Wait): string {
		if (w.kind === 'short') return waitMessages.short();
		return waitMessages[w.kind](waitLength(w.seconds, w.kind === 'locked'));
	}

	/** 시트 안 토스트(다시 받기 뒤). 시트 밖 알림은 시트가 열린 동안 가려진다 */
	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	// --- 번호 ---
	let phone = $state('');
	let phoneError = $state('');
	/** 받기 429. digits는 그 번호(번호를 고치면 풀린다) */
	let phoneWait = $state<{ wait: Wait; digits: string; deadline: Deadline | null } | null>(null);
	const phoneDigits = $derived(phoneToSend(phone));
	const phoneBlocked = $derived(phoneWait !== null && phoneWait.digits === phoneDigits);

	$effect(() => {
		const w = phoneWait;
		if (!w?.deadline) return;
		return w.deadline.onExpire(() => {
			if (phoneWait === w) phoneWait = null;
		});
	});

	function startWait(wait: Wait, digits: string) {
		phoneWait = { wait, digits, deadline: wait.kind === 'short' ? startDeadline(wait.seconds) : null };
	}

	async function submitPhone(e: SubmitEvent) {
		e.preventDefault();
		if (busy || phoneBlocked) return;
		const digits = phoneDigits;
		if (!isMobilePhone(digits)) {
			phoneError = messages.errors['POST /auth/otp/request invalid_phone'];
			return;
		}
		phoneError = '';
		busy = true;
		const res = await requestCode(digits);
		busy = false;
		if (res.kind === 'sent') {
			phoneWait = null;
			sent(digits, res.expiresIn, res.resendAfter);
			await go('otp');
		} else if (res.kind === 'invalid_phone') phoneError = messages.errors['POST /auth/otp/request invalid_phone'];
		else if (res.kind === 'wait') startWait(res.wait, digits);
		else if (res.kind === 'unavailable') phoneError = messages.errors['POST /auth/otp/request unavailable'];
		else if (res.kind === 'offline') phoneError = commonMessages.offline;
		else phoneError = commonMessages.unavailable;
	}

	// --- 인증번호 ---
	let sentDigits = $state('');
	let otp = $state('');
	let otpError = $state('');
	let expires = $state<Deadline | null>(null);
	let resendAt = $state<Deadline | null>(null);
	let resendReady = $state(false);
	/** 확인 429(잠금) 또는 다시 받기 429 */
	let otpWait = $state<{ wait: Wait; deadline: Deadline | null } | null>(null);
	let lastTried = '';
	const locked = $derived(otpWait?.wait.kind === 'locked');

	function stopTimers() {
		expires?.stop();
		resendAt?.stop();
		otpWait?.deadline?.stop();
	}

	function sent(digits: string, expiresIn: number, resendAfter: number) {
		stopTimers();
		sentDigits = digits;
		otp = '';
		otpError = '';
		otpWait = null;
		lastTried = '';
		expires = startDeadline(expiresIn);
		resendAt = startDeadline(resendAfter);
		resendReady = false;
	}

	$effect(() => {
		const d = expires;
		if (!d) return;
		return d.onExpire(() => {
			if (expires === d) otpError = messages.errors['otp expired'];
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

	// 6자리가 차면 저절로 확인한다. 같은 값은 한 번만 보낸다(고치면 다시).
	$effect(() => {
		const code = otp;
		if (code.length < OTP_LENGTH) {
			lastTried = '';
			return;
		}
		if (step !== 'otp' || busy || locked || code === lastTried) return;
		lastTried = code;
		void verify(code);
	});

	async function verify(code: string) {
		busy = true;
		const res = await verifyCode(sentDigits, code);
		busy = false;
		if (res.kind === 'ok') {
			stopTimers();
			await markLoggedIn(res.userId);
			if (auth.status !== 'in') {
				otpError = commonMessages.unavailable;
				return;
			}
			if (auth.nickname === null) await go('nickname');
			else ondone();
		} else if (res.kind === 'invalid_code') otpError = messages.errors['POST /auth/otp/verify invalid_code'];
		else if (res.kind === 'wait') {
			otpError = '';
			otpWait = { wait: res.wait, deadline: null };
		} else if (res.kind === 'invalid_phone') {
			phoneError = messages.errors['POST /auth/otp/request invalid_phone'];
			await go('phone');
		} else if (res.kind === 'offline') otpError = commonMessages.offline;
		else otpError = commonMessages.unavailable;
	}

	async function resend() {
		if (busy || !resendReady || locked) return;
		busy = true;
		const res = await requestCode(sentDigits);
		busy = false;
		if (res.kind === 'sent') {
			sent(sentDigits, res.expiresIn, res.resendAfter);
			notice(messages.resent);
			await tick();
			body?.querySelector<HTMLInputElement>('input')?.focus();
		} else if (res.kind === 'wait') {
			otpWait = {
				wait: res.wait,
				deadline: res.wait.kind === 'short' ? startDeadline(res.wait.seconds) : null
			};
		} else if (res.kind === 'unavailable') otpError = messages.errors['POST /auth/otp/request unavailable'];
		else if (res.kind === 'offline') otpError = commonMessages.offline;
		else otpError = commonMessages.unavailable;
	}

	async function fixNumber() {
		stopTimers();
		expires = null;
		resendAt = null;
		otpWait = null;
		otp = '';
		otpError = '';
		await go('phone');
	}

	// --- 얼굴(서버 후보, web-client-scene.md 3-3·3-4) ---
	/** 지금 보이는 얼굴. 없으면(후보를 못 받았고 임시 저장도 없음) 저장 버튼을 누를 수 없다 */
	let face = $state<IconWire | null>(null);
	/** 받은 후보와 지금 보인 자리(-1: 아직 후보를 보이지 않음, 임시 저장한 얼굴을 보이는 중) */
	let candidates: IconWire[] = [];
	let cursor = -1;
	let faceLoading = $state(false);
	/** 후보 429: Retry-After 동안 "다른 얼굴"만 쉰다 */
	let faceRest = $state<Deadline | null>(null);
	/** "다른 얼굴" 뒤 스크린리더가 읽을 글 */
	let faceSaid = $state('');
	let faceStarted = false;
	const faceName = $derived(face ? describePerson(face) : '');

	$effect(() => {
		const d = faceRest;
		if (!d) return;
		return d.onExpire(() => {
			if (faceRest === d) faceRest = null;
		});
	});

	const sameIcon = (a: IconWire, b: IconWire) =>
		(Object.keys(a) as (keyof IconWire)[]).every((k) => a[k] === b[k]);

	function show(icon: IconWire, announce: boolean) {
		face = icon;
		void saveIconDraft(icon);
		if (announce) faceSaid = messages.newFace(describePerson(icon));
	}

	/** 후보를 받는다. 받았으면 true(0개여도) */
	async function loadCandidates(): Promise<boolean> {
		faceLoading = true;
		const res = await fetchIconCandidates();
		faceLoading = false;
		if (res.kind === 'ok') {
			candidates = res.candidates;
			cursor = -1;
			return true;
		}
		if (res.kind === 'wait') {
			faceRest?.stop();
			faceRest = startDeadline(res.seconds);
		} else if (res.kind === 'unauthorized') {
			markLoggedOut();
			await go('intro');
		}
		return false;
	}

	/** 받아 둔 다음 후보(지금 얼굴과 다른 것). 다 썼으면 다시 받는다. 못 받으면 얼굴을 그대로 둔다 */
	async function nextFace(announce: boolean): Promise<void> {
		for (let round = 0; round < 2; round += 1) {
			while (cursor + 1 < candidates.length) {
				cursor += 1;
				const c = candidates[cursor];
				if (c && !(face && sameIcon(c, face))) {
					show(c, announce);
					return;
				}
			}
			if (!(await loadCandidates()) || candidates.length === 0) return;
		}
	}

	/** 닉네임 짓기에 들어왔다: 기기에 둔 얼굴이 있으면 그것, 없으면 첫 후보 */
	async function startFace(): Promise<void> {
		const draft = await loadIconDraft();
		if (draft) face = draft;
		const got = await loadCandidates();
		if (face === null && got) await nextFace(false);
	}

	$effect(() => {
		if (step !== 'nickname' || faceStarted) return;
		faceStarted = true;
		void startFace();
	});

	function otherFace() {
		if (faceLoading || faceRest !== null) return;
		void nextFace(true);
	}

	// --- 닉네임 ---
	let nickname = $state('');
	let nicknameError = $state('');
	let suggestions = $state<string[]>([]);

	function pick(s: string) {
		nickname = s;
		nicknameError = '';
		suggestions = [];
	}

	async function submitNickname(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		const value = clampNickname(nickname).trim();
		if (value === '') {
			nicknameError = messages.errors['POST /me/profile empty'];
			suggestions = [];
			return;
		}
		const icon = face;
		if (icon === null) return;
		busy = true;
		const res = await saveProfile(value, icon);
		busy = false;
		if (res.kind === 'ok') {
			await clearIconDraft();
			markProfile(res.nickname, res.icon);
			ondone();
		} else if (res.kind === 'taken') {
			// 얼굴은 그대로(web-client-scene.md 3-4)
			suggestions = nicknameSuggestions(value);
			nicknameError =
				suggestions.length > 0
					? messages.errors['POST /me/profile nickname_taken']
					: messages.errors['POST /me/profile nickname_taken no suggestion'];
		} else if (res.kind === 'icon_taken') {
			// 그 얼굴을 다른 사람이 먼저 가져갔다. 다음 얼굴을 보이고 사람이 한 번 더 누른다(저절로 다시 보내지 않는다).
			// 안내 문구는 정해지지 않았다(content-writer). 새 얼굴은 "새 얼굴: …"로 읽는다.
			nicknameError = '';
			suggestions = [];
			await nextFace(true);
		} else if (res.kind === 'invalid_icon') {
			// 웹 잘못: 임시 저장을 지우고 후보를 다시 받는다
			await clearIconDraft();
			face = null;
			if (await loadCandidates()) await nextFace(true);
		} else if (res.kind === 'exists') {
			// 다른 기기에서 이미 지었다: 다시 읽고 짓기를 닫고 하던 일을 잇는다(안내 문구는 정해지지 않았다)
			busy = true;
			const read = await rereadProfile();
			busy = false;
			if (read && auth.status === 'in' && auth.nickname !== null) {
				await clearIconDraft();
				ondone();
			} else if (auth.status !== 'in') await go('intro');
			else nicknameError = commonMessages.unavailable;
		} else if (res.kind === 'invalid') {
			nicknameError = messages.errors['POST /me/profile invalid_nickname'];
			suggestions = [];
		} else if (res.kind === 'unauthorized') {
			markLoggedOut();
			await go('intro');
		} else if (res.kind === 'offline') nicknameError = commonMessages.offline;
		else nicknameError = commonMessages.unavailable;
	}

	$effect(() => () => {
		stopTimers();
		faceRest?.stop();
	});
</script>

<Sheet title={titles[step]} size={step === 'intro' ? 'base' : 'full'} {onclose}>
	<div class="steps" bind:this={body}>
		{#if step === 'intro'}
			<p class="lead">{messages.loginLine}</p>
			<button type="button" class="btn primary" onclick={() => go('phone')}>{messages.loginPhone}</button>
		{:else if step === 'phone'}
			<p class="lead">{messages.phoneTrust}</p>
			<form class="form" onsubmit={submitPhone} novalidate>
				<Field
					label={messages.phoneLabel}
					type="tel"
					inputmode="numeric"
					autocomplete="tel"
					enterkeyhint="go"
					format={formatPhone}
					isCounted={isDigit}
					bind:value={phone}
					error={phoneError}
				/>
				{#if phoneWait && phoneBlocked}
					<p class="wait" role="status">{waitText(phoneWait.wait)}</p>
				{/if}
				<button type="submit" class="btn primary" disabled={phoneBlocked || busy}>
					{messages.requestCode}
					{#if phoneBlocked && phoneWait?.deadline}<Countdown deadline={phoneWait.deadline} />{/if}
				</button>
			</form>
		{:else if step === 'otp'}
			<p class="lead">
				{messages.otpSentTo(maskPhone(sentDigits))}
				<button type="button" class="tlink" onclick={fixNumber}>{messages.fixNumber}</button>
			</p>
			<Field
				label={messages.otpLabel}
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
			{#if expires}
				<p class="meta">{messages.remaining} <Countdown deadline={expires} /></p>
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
					{messages.resend}
				{:else}
					{messages.resendWaiting}
					{#if resendAt}<Countdown deadline={resendAt} />{/if}
				{/if}
			</button>
		{:else}
			<p class="lead">{messages.nicknameLine}</p>
			<div class="face">
				<div class="face-box">
					{#if face}
						<PersonPicture icon={face} size="large" cell={5} label={faceName} />
					{/if}
				</div>
				<button
					type="button"
					class="btn line"
					disabled={faceLoading || faceRest !== null}
					onclick={otherFace}>{messages.otherFace}</button
				>
				<p class="sr-only" aria-live="polite">{faceSaid}</p>
			</div>
			<form class="form" onsubmit={submitNickname} novalidate>
				<Field
					label={messages.nicknameLabel}
					maxlength={NICKNAME_MAX}
					autocomplete="nickname"
					enterkeyhint="go"
					bind:value={nickname}
					error={nicknameError}
				/>
				{#if suggestions.length > 0}
					<div class="chips" role="group" aria-label={messages.nicknameSuggestions}>
						{#each suggestions as s (s)}
							<button type="button" class="chip" onclick={() => pick(s)}>{s}</button>
						{/each}
					</div>
				{/if}
				<button type="submit" class="btn primary" disabled={busy || face === null}>{messages.nicknameConfirm}</button>
			</form>
		{/if}
	</div>
	<Toast text={toast?.text ?? null} key={toast?.key} onhide={() => (toast = null)} />
</Sheet>

<style>
	.steps {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.meta {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.wait {
		font: 400 var(--fs-2) / var(--lh-body) var(--f-body);
		color: var(--tx);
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
	.tlink {
		border: 0;
		background: none;
		color: var(--tx-link);
		font: var(--t-button-s);
		text-decoration: underline;
		cursor: pointer;
	}
	.steps :global(input[autocomplete='one-time-code']) {
		font: var(--t-code);
		letter-spacing: 0.3em;
	}
	.face {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	/* 큰 그림 20×22칸 × 5px. 자리를 먼저 잡아 얼굴이 들어와도 아래가 밀리지 않는다 */
	.face-box {
		width: 100px;
		height: 110px;
		display: flex;
	}
	.face .btn.line {
		width: auto;
		min-width: 160px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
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
</style>
