<!--
  남길 때 로그인(flows 4절, design/current/flow-01-entry.md 4-1–5-2, web-client.md 3-3).
  단계: 로그인 시트 → 번호 → 인증번호(6자리면 저절로 확인) → 닉네임이 없으면 닉네임 짓기(얼굴 + 닉네임) → ondone.
  - 닉네임 짓기(#118, web-client-scene.md 3-3·3-4, 정책 face-policy.ts 12-06 12차): 얼굴 고르기는 faces.ts(FacePicker).
    처음 들어올 때만 서버 후보(POST /me/icon-candidates) 첫째, 나갔다 들어옴·새로고침은 기기에 둔 묶음과 커서(iconDraft).
    "다른 얼굴"은 받은 후보의 다음 것, 다 보면 다시 받는다. 후보 429면 얼굴은 그대로 두고 "다른 얼굴"만 Retry-After 동안 끈다.
    얼굴 안내(12-07 2차, flow-01-entry.md "얼굴 안내" 46–49): 후보 429가 60초 이하면 꺼진 "다른 얼굴" 안 남은 시간(47),
    61초 이상이면 버튼 아래 .faceslot 기다림 꼬리표(48, role=status, 버튼 aria-describedby). 처음 후보를 못 받았고 기기 얼굴도 없으면
    같은 자리에 49(role=alert), 얼굴 자리는 비우고 저장 버튼은 꺼진다. "다른 얼굴"로 다시 받는다(자동 재시도 없음).
    저장은 POST /me/profile 한 요청(닉네임 + 보인 얼굴). icon_taken이면 토스트 46 뒤 새 후보의 첫째를 보이고("새 얼굴: …") 저절로 다시 보내지 않는다.
    invalid_icon은 안내 없이 같은 교체. profile_exists면 GET /me/profile로 다시 읽고 짓기를 닫는다(안내 없음). PUT /me/nickname은 쓰지 않는다.
  - 인증번호 단계(#290): 머리 ←(Sheet `lead`, BackButton "번호 입력으로 돌아가기")가 같은 시트의 번호 단계로 간다(번호 칸은 비운다, 받은 기록은 sentRecord.ts).
    "번호 고치기" 링크는 없다. 다시 받기는 남은 시간 0:00 뒤에만 그린다(그 전에는 DOM에 없다). resend_after(60초)는 쓰지 않는다.
  - 칸 아래 오류(번호·인증번호·닉네임 단계): 끊김 27, 그 밖 28(12-07 2차). 문자 발송 실패 503(21)은 따로.
  - 시즌 만들기에서 열면(purpose 'create', #171) 첫 화면 제목·한 줄(12-06 8차 11)과 닉네임 버튼 "이 이름으로 시작하기"(12-05 Q4-7)가 다르다.
  - 시트 하나가 기록 하나다(여는 쪽이 pushState, 닫기는 onclose → 여는 쪽이 history.back()). 단계는 기록을 쌓지 않는다.
  - 번호·인증번호는 요청 본문으로만 보낸다. 화면의 번호는 인증번호 단계 상황 문구에서 가린 모양(010-****-5678)뿐이다.
  - 429는 기다림(role="status", 빨간 오류 아님). 시각은 쓰지 않는다(12-05).
  - 저절로 포커스: 번호 칸, 인증번호 칸. 닉네임 칸은 주지 않는다(키보드가 가린다).
  - 카카오(#30, flows 4절 "카카오 로그인"): 처음 단계에 카카오 버튼(카카오 디자인 가이드 모양, Q4-11, web-client.md 3-3 "카카오")과
    두 계정 안내 한 줄(C-30a, 자리는 designer 몫이라 지금은 상황 문구 아래 작은 글씨). 누르면 kakao.ts goKakao가 돌아갈 곳만 탭 저장소에 두고
    전체 페이지 이동한다. start가 실패하면 옮기지 않고 시트 오류 자리에 카카오 실패 문장. 돌아와서 실패면 여는 쪽이 kakaoFailed로 같은 문장을 띄운다.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { getPlatform } from '#lib/platform/index.js';
	import { PersonIcon, describePerson } from '#lib/scene/index.js';
	import BackButton from '#lib/ui/BackButton.svelte';
	import Field from '#lib/ui/Field.svelte';
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import { commonMessages, waitMessages } from '#lib/ui/messages.js';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import Countdown from '#lib/ui/time/Countdown.svelte';
	import { startDeadline, type Deadline } from '#lib/ui/time/deadline.js';
	import Toast from '#lib/ui/Toast.svelte';
	import { authMethods } from './auth-methods.svelte';
	import { FacePicker, type FaceView } from './faces';
	import KakaoButton from './KakaoButton.svelte';
	import { goKakao, type KakaoAction } from './kakao';
	import { fetchIconCandidates, maskPhone, requestCode, saveProfile, verifyCode, type Wait } from './login';
	import { messages } from './messages';
	import { clampNickname, nicknameSuggestions, NICKNAME_MAX } from './nickname';
	import { canAutoVerify, expiredLine, otpDigits, OTP_LENGTH } from './otp';
	import { formatPhone, isMobilePhone, phoneToSend } from './phone';
	import { AccountBinding } from '#lib/api/index.js';
	import { bindAccount, fillAccount } from './account-changed';
	import { auth, markLoggedIn, markProfile, refreshProfile } from './state.svelte';
	import { forgetSent, recallSent, rememberSent } from './sentRecord';
	import { SHORT_WAIT_MAX_SEC, waitLength } from './wait';

	type Step = 'intro' | 'phone' | 'otp' | 'nickname';

	type Props = {
		/** 로그인한 사람이 닉네임 짓기 전이면 'nickname'부터. 웹 첫 주소 "휴대폰 번호로 로그인"은 'phone'부터 */
		start?: 'intro' | 'phone' | 'nickname';
		/** 어디서 열었나: 남기기(기본) / 시즌 만들기(#171, 첫 화면 제목·한 줄과 닉네임 버튼이 다르다) / 웹 첫 주소 로그인(#211, 번호 단계부터, 닉네임 버튼 "이 이름으로 시작하기") */
		purpose?: 'hang' | 'create' | 'login';
		/** 닫기(로그인 시트 ×, Esc, 가림막). 여는 쪽이 history.back() */
		onclose: () => void;
		/** 로그인 뒤 이어 보내는 답 요청이 나가 응답을 기다리는 중(#454): ×·←·가림막·Esc가 아무 일도 하지 않는다 */
		sending?: boolean;
		/** 로그인했고 닉네임이 있다. 여는 쪽이 하던 동작(남기기)을 마저 한다 */
		ondone: () => void;
		/** 카카오 버튼: 돌아온 뒤 이을 동작과 시작한 곳 경로. 없으면 카카오 버튼을 그리지 않는다 */
		kakao?: { action: KakaoAction; from: string } | null;
		/** 카카오에서 돌아왔는데 실패(flows 4절 분기표): 처음 단계 오류 자리에 카카오 실패 문장 */
		kakaoFailed?: boolean;
	};

	let { start = 'intro', purpose = 'hang', onclose: closeSheet, sending = false, ondone, kakao = null, kakaoFailed = false }: Props = $props();

	/** 닫는 길(×·가림막·Esc)은 이 하나다. 보내는 중에는 아무 일도 없다 */
	function onclose() {
		if (sending) return;
		closeSheet();
	}

	// 처음 단계만 props에서 받는다. 그 뒤 단계는 이 시트 안에서 바뀐다.
	let step = $state<Step>(untrack(() => start));
	let body = $state<HTMLElement>();
	let busy = $state(false);
	let againBtn = $state<HTMLButtonElement>();

	const isDigit = (ch: string) => ch >= '0' && ch <= '9';

	const titles: Record<Step, string> = $derived({
		intro: purpose === 'create' ? messages.createLoginTitle : purpose === 'login' ? messages.plainLoginTitle : messages.loginTitle,
		phone: messages.phoneTitle,
		otp: messages.otpTitle,
		nickname: messages.nicknameTitle
	});

	/**
	 * 시트 안 첫 입력칸에 포커스. preventScroll: iOS는 포커스한 칸을 보이려고 화면을 민다. 시트가 아래에서 올라오는 중(slide-in)에
	 * 포커스하면 칸이 화면 밖 아래에 있는 것으로 계산해 화면을 아래로 밀고, 끝난 뒤에도 그 자리에 남는다(#640).
	 */
	function focusInput() {
		body?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
	}

	async function go(next: Step) {
		step = next;
		await tick();
		if (next === 'phone' || next === 'otp') focusInput();
	}

	// 번호 단계로 열면(웹 첫 주소 "휴대폰 번호로 로그인", #211) 번호 칸에 포커스. 시트가 먼저 닫기 버튼에 포커스를 주므로 한 틱 뒤에
	$effect(() => {
		if (untrack(() => start) !== 'phone') return;
		void tick().then(focusInput);
	});

	/** 기다림 문장(종류 + 길이, 12-06 8차·9차) */
	function waitText(w: Wait): string {
		if (w.kind === 'short') return waitMessages.short();
		return waitMessages[w.kind](waitLength(w.seconds, w.kind === 'locked'));
	}

	/** 칸 아래 한 줄: 끊김은 27, 그 밖(5xx·모르는 오류)은 28(12-07 2차) */
	function failLine(offline: boolean): string {
		return offline ? commonMessages.noResponseLine : commonMessages.serverLine;
	}

	/** 시트 안 토스트(다시 받기 뒤). 시트 밖 알림은 시트가 열린 동안 가려진다 */
	let toast = $state<{ text: string; key: number } | null>(null);
	function notice(text: string) {
		toast = { text, key: (toast?.key ?? 0) + 1 };
	}

	// --- 카카오 ---
	let kakaoError = $state(untrack(() => kakaoFailed));
	/** 카카오로 떠나는 중(start 요청 ~ 페이지 이동). 두 번 눌러도 한 번 */
	let leaving = $state(false);

	async function startKakao() {
		if (!kakao || leaving || busy) return;
		kakaoError = false;
		leaving = true;
		const res = await goKakao(kakao.action, kakao.from);
		if (res === 'failed') {
			leaving = false;
			kakaoError = true;
		}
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
		// 받은 기록(Q4-12 C): 같은 번호로 3분 안에 받았으면 요청 없이 인증번호 단계로, 남은 시간 그대로
		const again = recallSent(digits);
		if (again) {
			phoneWait = null;
			sent(digits, again.remainingSec, again.failed, false);
			await go('otp');
			return;
		}
		busy = true;
		const res = await requestCode(digits);
		busy = false;
		if (res.kind === 'sent') {
			phoneWait = null;
			sent(digits, res.expiresIn);
			await go('otp');
		} else if (res.kind === 'invalid_phone') phoneError = messages.errors['POST /auth/otp/request invalid_phone'];
		else if (res.kind === 'wait') startWait(res.wait, digits);
		else if (res.kind === 'unavailable') {
			// 문자를 못 보냈을 수 있다: 인증번호 화면으로 넘어가 3:00을 센다(문구 21). 저절로 다시 받지 않는다
			sent(digits, UNAVAILABLE_EXPIRES_SEC, true);
			await go('otp');
		} else phoneError = failLine(res.kind === 'offline');
	}

	// --- 인증번호 ---
	let sentDigits = $state('');
	let otp = $state('');
	let otpError = $state('');
	let expires = $state<Deadline | null>(null);
	/** 다시 받기는 남은 시간이 0:00이 된 뒤에만 그린다(12-11 #290 (b)). 그 전에는 DOM에 없다 */
	let resendShown = $state(false);
	/** 확인 429(잠금) 또는 다시 받기 429 */
	let otpWait = $state<{ wait: Wait; deadline: Deadline | null } | null>(null);
	let lastTried = '';
	const locked = $derived(otpWait?.wait.kind === 'locked');

	function stopTimers() {
		expires?.stop();
		otpWait?.deadline?.stop();
	}

	/** 받기 503: 문자가 갔는지 모른다. 서버 값이 없으니 평소 길이를 쓴다(3:00) */
	const UNAVAILABLE_EXPIRES_SEC = 180;
	/** 상황 문구 21: 문자를 보내지 못했을 수 있다(받기·다시 받기 503) */
	let couldNotSend = $state(false);
	/** 확인 503(문구 50·51): 칸 값은 그대로, 칸 아래 안내 + "다시 확인". 칸을 고치거나 다시 받거나 0:00이면 사라진다 */
	let verifyDown = $state(false);

	/** 인증번호 단계를 연다. 서버의 resend_after(60초)는 화면에서 쓰지 않는다(12-11 #290). record가 false면 받은 기록은 그대로다(기록으로 돌아올 때) */
	function sent(digits: string, expiresIn: number, failed = false, record = true) {
		stopTimers();
		if (record) rememberSent(digits, expiresIn, failed);
		couldNotSend = failed;
		verifyDown = false;
		sentDigits = digits;
		otp = '';
		otpError = '';
		otpWait = null;
		lastTried = '';
		expires = startDeadline(expiresIn);
		resendShown = false;
	}

	$effect(() => {
		const d = expires;
		if (!d) return;
		return d.onExpire(() => {
			if (expires !== d) return;
			verifyDown = false;
			otpError = expiredLine(locked, messages.errors['otp expired']);
			// 0:00: 칸 오류와 다시 받기가 같은 때 나타난다
			resendShown = true;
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
		if (verifyDown && code !== lastTried) {
			verifyDown = false;
			otpError = '';
		}
		if (code.length < OTP_LENGTH) {
			lastTried = '';
			return;
		}
		if (step !== 'otp' || busy || locked || !canAutoVerify(expires) || code === lastTried) return;
		lastTried = code;
		void verify(code);
	});

	/** 누르는 동안 꺼진 "다시 확인"이 포커스를 잃으므로 되돌린다. 칸에 주면 모바일 키보드가 버튼을 가린다(system.md 8-4). */
	async function refocusAgain() {
		await tick();
		againBtn?.focus();
	}

	// 로그인이 확인된 계정(#755). 처음 짓기·닉네임은 이 계정으로만 보낸다. 번호로 로그인하면 확인된 계정으로, 카카오로 돌아오면 처음 보낼 때 채워진다
	let account = bindAccount();

	async function verify(code: string, again = false) {
		busy = true;
		const res = await verifyCode(sentDigits, code);
		busy = false;
		// 확인 중에 머리 ←로 번호 단계에 갔다: 성공이면 로그인은 끝난 것이라 이어 가고, 실패 응답은 버린다(flows 4 머리 ← 표)
		if (step !== 'otp' && res.kind !== 'ok') return;
		if (res.kind === 'unavailable') {
			otpError = messages.verifyDown;
			verifyDown = true;
			if (again) await refocusAgain();
			return;
		}
		if (again && res.kind === 'offline') {
			// 다시 확인 뒤 끊김: 칸 값·버튼 그대로, 칸 아래는 27번 한 줄(토스트 없음, 12-10 대표 결정)
			otpError = commonMessages.noResponseLine;
			await refocusAgain();
			return;
		}
		verifyDown = false;
		if (res.kind === 'ok') {
			stopTimers();
			forgetSent();
			account = new AccountBinding(res.user.id);
			await markLoggedIn(res.user);
			if (auth.status !== 'in') {
				otpError = commonMessages.serverLine;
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
		} else otpError = failLine(res.kind === 'offline');
	}

	async function resend() {
		if (busy || !resendShown || locked) return;
		busy = true;
		const digits = sentDigits;
		const res = await requestCode(digits);
		busy = false;
		if (step !== 'otp') {
			// 요청 중에 머리 ←로 번호 단계에 갔다: 응답이 202·503이면 받은 기록만 새로 센다(화면은 번호 입력 그대로)
			if (res.kind === 'sent') rememberSent(digits, res.expiresIn, false);
			else if (res.kind === 'unavailable') rememberSent(digits, UNAVAILABLE_EXPIRES_SEC, true);
			return;
		}
		if (res.kind === 'sent') {
			sent(digits, res.expiresIn);
			notice(messages.resent);
			await tick();
			focusInput();
		} else if (res.kind === 'wait') {
			otpWait = {
				wait: res.wait,
				deadline: res.wait.kind === 'short' ? startDeadline(res.wait.seconds) : null
			};
		} else if (res.kind === 'unavailable') {
			// 문구 21: 상황 문구 줄만 바뀌고, 3:00을 처음부터 센다(다시 받기는 숨김)
			sent(digits, UNAVAILABLE_EXPIRES_SEC, true);
			await tick();
			focusInput();
		} else otpError = failLine(res.kind === 'offline');
	}

	/** 문구 51: 같은 번호·같은 칸 값으로 확인만 다시 보낸다(문자 없음). 두 번 눌러도 한 요청 */
	function confirmAgain() {
		if (busy || !verifyDown || otp.length < OTP_LENGTH) return;
		void verify(otp, true);
	}

	/** 머리 ←(#290): 같은 시트의 번호 단계로. 번호 칸은 비우고(12-15 대표 결정, 포커스는 번호 칸), 인증번호 칸·오류·"다시 확인"·상황 문구는 버린다. 받은 기록은 남긴다 */
	async function backToPhone() {
		if (sending) return;
		stopTimers();
		expires = null;
		resendShown = false;
		otpWait = null;
		couldNotSend = false;
		verifyDown = false;
		otp = '';
		otpError = '';
		phone = '';
		phoneError = '';
		await go('phone');
	}

	// --- 얼굴(서버 후보, web-client-scene.md 3-3·3-4, faces.ts) ---
	let face = $state<FaceView>({ kind: 'loading' });
	let faces: FacePicker | null = null;
	/** "다른 얼굴" 뒤 스크린리더가 읽을 글(aria-live) */
	let faceSaid = $state('');
	let facesStarted = false;
	const faceShown = $derived(face.kind === 'shown' ? face : null);
	/** "다른 얼굴"이 쉬는 중(429)이면 그 쉼 */
	const faceRest = $derived(face.kind === 'loading' ? null : face.rest);
	const faceRestLong = $derived(faceRest !== null && faceRest.seconds > SHORT_WAIT_MAX_SEC);
	/** 49: 보일 얼굴이 없고 쉬는 중도, 받는 중도 아니다 */
	const faceMiss = $derived(face.kind === 'missing' && face.rest === null && !face.busy);
	const faceBusy = $derived(face.kind === 'loading' || face.busy);
	/** 짧은 쉼(47)의 남은 시간. 쉼마다 새로 센다 */
	let faceRestDeadline = $state<Deadline | null>(null);
	$effect(() => {
		const r = faceRest;
		if (r === null || r.seconds > SHORT_WAIT_MAX_SEC) return;
		const d = startDeadline(r.seconds);
		faceRestDeadline = d;
		return () => {
			d.stop();
			if (faceRestDeadline === d) faceRestDeadline = null;
		};
	});
	const uid = $props.id();
	const faceSlotId = `${uid}-faceslot`;

	async function startFaces() {
		if (facesStarted || auth.userId === null) return;
		fillAccount(account);
		facesStarted = true;
		const platform = await getPlatform();
		const picker = new FacePicker({
			fetchCandidates: () => fetchIconCandidates(account),
			userId: auth.userId,
			store: {
				get: () => platform.storage.get('iconDraft'),
				set: (v) => platform.storage.set('iconDraft', v),
				remove: () => platform.storage.remove('iconDraft')
			},
			onchange: (v) => (face = v),
			onunauthorized: () => void go('intro')
		});
		faces = picker;
		await picker.start();
	}

	async function otherFace() {
		if (!faces) return;
		const before = faces.icon;
		await faces.next();
		const now = faces.icon;
		if (now && now !== before) faceSaid = messages.faceNews(describePerson(now));
	}

	$effect(() => () => faces?.dispose());

	// 닉네임 짓기에 들어오면(로그인한 사람이 여기서 시작해도) 얼굴을 받는다
	$effect(() => {
		if (step === 'nickname') untrack(() => void startFaces());
	});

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
		const icon = faces?.icon ?? null;
		if (!faces || icon === null) return;
		busy = true;
		const res = await saveProfile(value, icon, account);
		busy = false;
		if (res.kind === 'ok') {
			markProfile(res.nickname, res.icon, res.sentAt);
			await faces.saved();
			ondone();
		} else if (res.kind === 'taken') {
			// 얼굴은 그대로(web-client-scene.md 3-4)
			suggestions = nicknameSuggestions(value);
			nicknameError =
				suggestions.length > 0
					? messages.errors['POST /me/profile nickname_taken']
					: messages.errors['POST /me/profile nickname_taken no suggestion'];
		} else if (res.kind === 'icon_taken' || res.kind === 'invalid_icon') {
			// 새 후보의 첫 얼굴로 바꾼다. 이름은 그대로, 사람이 한 번 더 누른다(저절로 다시 보내지 않음, 칸 오류 없음, PM 12-06).
			// icon_taken은 토스트 46을 먼저 띄우고, 그 뒤 "새 얼굴: …"을 읽는다(12-07 2차).
			// invalid_icon은 웹 잘못이라 기기 임시 저장부터 지우고 안내 없이 바꾼다(web-client-scene.md 3-4).
			nicknameError = '';
			suggestions = [];
			if (res.kind === 'icon_taken') {
				notice(messages.faceTaken);
				await tick();
			}
			const before = faces.icon;
			await faces.replace({ forget: res.kind === 'invalid_icon' });
			const now = faces.icon;
			if (now && now !== before) faceSaid = messages.faceNews(describePerson(now));
		} else if (res.kind === 'exists') {
			// 다른 기기에서 이미 지었다: 다시 읽고 짓기를 닫고 그 이름으로 하던 일(남기기)을 잇는다. 안내 없음(토스트는 "남겼어요" 하나, 12-07 2차)
			busy = true;
			await refreshProfile();
			busy = false;
			if (auth.status !== 'in') await go('intro');
			else if (auth.nickname === null) nicknameError = commonMessages.serverLine;
			else {
				await faces.saved();
				ondone();
			}
		} else if (res.kind === 'invalid') {
			nicknameError = messages.errors['POST /me/profile invalid_nickname'];
			suggestions = [];
		} else if (res.kind === 'unauthorized') {
			await go('intro');
		} else nicknameError = failLine(res.kind === 'offline');
	}

	$effect(() => stopTimers);
</script>

{#snippet otpBack()}
	<BackButton label={messages.otpBackAria} onclick={backToPhone} />
{/snippet}

<Sheet title={titles[step]} size={step === 'intro' ? 'fit' : 'full'} {onclose} closeDisabled={sending} lead={step === 'otp' ? otpBack : undefined}>
	<div class="steps" bind:this={body}>
		{#if step === 'intro'}
			<p class="lead">{purpose === 'create' ? messages.createLoginLine : purpose === 'login' ? messages.plainLoginLine : messages.loginLine}</p>
			<!-- 로그인 방법(#649, web-client-auth.md 2-7): 결과 전에는 버튼·안내·꺼짐 문장을 그리지 않는다. 실패·20초는 둘 다 켜짐 -->
			{#if authMethods.known}
				{@const showPhone = authMethods.phone}
				{@const showKakao = authMethods.kakao && !!kakao}
				{#if showPhone && showKakao}
					<!-- C-30a: 두 계정 안내 한 줄. 자리는 designer가 정한다(지금은 상황 문구 아래) -->
					<p class="note">{messages.loginOneMethod}</p>
				{/if}
				{#if showPhone}
					<button type="button" class="btn primary" disabled={leaving} onclick={() => go('phone')}
						>{messages.loginPhone}</button
					>
				{/if}
				{#if showKakao}
					<KakaoButton label={messages.loginKakao} {leaving} onclick={startKakao} />
					{#if kakaoError}
						<InlineNote text={messages.kakaoLoginFailed} />
					{/if}
				{/if}
				{#if !showPhone && !showKakao}
					<p class="note">{messages.loginUnavailable}</p>
				{/if}
			{/if}
		{:else if step === 'phone'}
			<p class="lead note-size">{messages.phoneTrust}</p>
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
					<InlineNote kind="wait" text={waitText(phoneWait.wait)} />
				{/if}
				<button type="submit" class="btn primary" disabled={phoneBlocked || busy}>
					{messages.requestCode}
					{#if phoneBlocked && phoneWait?.deadline}<Countdown deadline={phoneWait.deadline} />{/if}
				</button>
			</form>
		{:else if step === 'otp'}
			<p class="lead">
				{#if couldNotSend}{messages.otpCouldNotSend(maskPhone(sentDigits))}{:else}{messages.otpSentTo(maskPhone(sentDigits))}{/if}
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
				soft={verifyDown}
			/>
			{#if verifyDown}
				<button type="button" class="btn line" bind:this={againBtn} disabled={busy} onclick={confirmAgain}>{messages.confirmAgain}</button>
			{/if}
			<div class="otprow">
				{#if expires}
					<p class="meta">{messages.remaining} <Countdown deadline={expires} /></p>
				{/if}
				{#if resendShown}
					<button
						type="button"
						class="btn line sm"
						disabled={locked || otpWait !== null || busy}
						onclick={resend}>{messages.resend}</button
					>
				{/if}
			</div>
			{#if otpWait}
				<InlineNote kind="wait" text={waitText(otpWait.wait)} />
			{/if}
		{:else}
			<p class="lead note-size">{messages.nicknameLine}</p>
			<div class="face">
				<div class="face-box">
					{#if faceShown}
						<PersonIcon
							icon={faceShown.icon}
							size="large"
							cell={5}
							label={messages.faceLabel(describePerson(faceShown.icon))}
						/>
					{/if}
					<!-- 얼굴이 없으면 빈 자리(이름 없음). 알리는 것은 아래 49(PM 12-07) -->
				</div>
				<button
					type="button"
					class="btn line sm"
					disabled={faceBusy || faceRest !== null || busy}
					aria-describedby={faceSlotId}
					onclick={otherFace}
				>
					{messages.otherFace}
					{#if faceRest && !faceRestLong && faceRestDeadline}<Countdown deadline={faceRestDeadline} />{/if}
				</button>
				<!-- 얼굴 안내 자리(.faceslot, 12-07 2차): 긴 429 기다림(48, role=status) 또는 첫 후보 실패(49, role=alert) -->
				<div class="faceslot" id={faceSlotId}>
					{#if faceRest && faceRestLong}
						<InlineNote kind="wait" text={messages.faceWait(waitLength(faceRest.seconds, false))} />
					{:else if faceMiss}
						<InlineNote text={messages.faceMiss} />
					{/if}
				</div>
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
				<button type="submit" class="btn primary" disabled={busy || faceShown === null}
					>{purpose === 'hang' ? messages.nicknameConfirm : messages.nicknameStart}</button
				>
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
	/* 믿음 문구(번호·닉네임 안내)는 안내 글 14, 같은 .lead의 로그인 설명은 16(#730 10번) */
	.lead.note-size {
		font: var(--t-note);
	}
	.note {
		font: var(--t-note);
		color: var(--tx-sub);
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
		min-height: var(--btn-h-in);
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
		min-width: 100px;
		height: 110px;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.faceslot {
		align-self: stretch;
	}
	.faceslot:empty {
		display: none;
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
