<!--
  더보기(web-client.md 1-2 `/more`, flows 12 "항목"·"더보기 프로필과 프로필 수정", #283). 로그인한 사람만. 아래 탭은 부르는 쪽(routes)이 둔다.
  맨 위 프로필 덩어리(#487, 12-16 대표 #483-4 ② + 연필 배지 ㉠, 시안 small-ui-1216 D-7·D-8): 큰 얼굴 120 + 작은 라벨 "닉네임" + 이름(› 없음).
  아래에 상자(연결된 로그인 값만) + 상자(로그아웃 ›) + 카드 밖 맨 아래 "계정 삭제" 링크. 닉네임 짓기 전에는 큰 프로필 없이 옛 줄("내 계정" 라벨 + 닉네임 · 정하기) 그대로.
  - 연결된 로그인 줄(#338): 누르는 동작이 없다(› 없음). 번호 계정은 서버가 준 가린 번호만 "010-••••-5678 · 나에게만 보여요"(모양이 안 맞으면 값 비움), 카카오 계정은 "카카오 계정".
  - 로그아웃 줄: 확인 시트(제목·한 줄·"로그아웃"·"그대로 두기") → `POST /auth/logout`. 끝(204·이미 끝난 401)이면 부르는 쪽이 웹 첫 주소 + 토스트로 보낸다.
    끊김·5xx·20초 응답 없음은 시트를 닫지 않고 공용 실패 문장(`commonMessages`)을 시트 안에 보인다(쿠키가 남을 수 있어 로컬 상태를 지우지 않는다).
    시트는 기록 하나(#409): 열 때 pushState, 닫기·Esc도 history.back(). 보내는 중 뒤로 가기로 시트가 닫히면 결과를 기다리고, 끝이면 부르는 쪽이 보내고, 실패면 더보기에 머물며 같은 문장을 토스트로 띄운다.
  - 프로필 덩어리(큰 얼굴 + 연필 배지 + 라벨 + 이름)는 고칠 것이 있으면(`auth.iconChangeable` 또는 `auth.nicknameChangeable`이 true) 링크 하나("프로필 수정, 닉네임 {닉네임}", 누르는 영역 ≥ 120 × 170) → `/more/profile`.
    얼굴 그림·배지·라벨·이름은 모두 그 이름 안에 들어가 따로 읽지 않는다(aria-hidden). 둘 다 잠김(false)·모름(null: 받기 전·실패)이면 링크가 아니고 배지도 없다.
  - 닉네임 짓기 전: "정하기"를 누르면 닉네임 짓기(4-B, `LoginSheet`의 닉네임 단계)를 기록 하나로 연다(pushState, 닫기·끝 = history.back()). 끝나면 더보기에 그대로 있고 프로필을 다시 읽는다(짓기 끝 → 더보기).
  - 프로필 수정 화면에서 돌아오면 한 번짜리 알림(handoff.ts)을 꺼낸다: 바꿨다 → 토스트("얼굴을 바꿨어요"·"닉네임을 바꿨어요", 되돌리기 없음) + `GET /me/profile` 다시,
    이미 바꿨다 → 토스트("이미 얼굴을 바꿨어요"·"이미 닉네임을 바꿨어요") + 프로필 다시, 불러오기 실패 → 토스트 + 다시 시도(프로필 수정 화면을 다시 연다), 짓기 전 → 닉네임 짓기를 연다.
  - 더보기를 떠나면 토스트와 버튼이 함께 사라진다(컴포넌트가 사라진다).
  - 더보기를 다시 열면 프로필(닉네임·얼굴·변경권)을 다시 읽는다.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { pushState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { auth, LoginSheet, logout, refreshProfile } from '#lib/features/auth/index.js';
	import { PersonIcon } from '#lib/scene/index.js';
	import ActionToast from '#lib/ui/ActionToast.svelte';
	import { commonMessages } from '#lib/ui/messages.js';
	import PixelIcon from '#lib/ui/PixelIcon.svelte';
	import Sheet from '#lib/ui/sheet/Sheet.svelte';
	import TabHead from '#lib/ui/TabHead.svelte';
	import { takeMoreHandoff } from './handoff';
	import { messages as accountMessages } from './messages';
	import { formatMaskedPhone, maskedPhoneParts, spellDigits } from './maskedPhone';
	import { moreMessages, nicknameMessages as m } from './nickname-messages';
	import { profileMessages } from './profile-messages';

	type Props = {
		/** 로그아웃을 마쳤다(서버 세션 끝, 쓰던 글 지움): 부르는 쪽이 웹 첫 주소 + 토스트로 보낸다 */
		onloggedout: () => void;
		/** 프로필 수정 화면을 연다(프로필 불러오기 실패의 다시 시도하기) */
		onchange: () => void;
		/**
		 * 로그아웃을 보내는 중이거나 마치고 떠나는 중이다(#631). 부르는 쪽은 이 동안 세션이 끝났다고 스스로 이동하지 않는다:
		 * 로그아웃이 상태를 끈 뒤 시트 기록을 되돌리기 전에 주소를 바꿔 넣으면 시트 칸이 첫 주소가 되고, 되돌린 뒤 `/more`에 첫 화면이 그려진다.
		 */
		loggingOut?: boolean;
	};

	let { onloggedout, onchange, loggingOut = $bindable(false) }: Props = $props();

	type ToastView = {
		text: string;
		key: number;
		action?: { label: string; onclick: () => void };
	};
	let toast = $state<ToastView | null>(null);
	let toastKey = 0;
	let active = true;
	let profileRequest: AbortController | undefined;

	function reloadProfile() {
		profileRequest?.abort();
		profileRequest = new AbortController();
		void refreshProfile(profileRequest.signal);
	}

	function show(text: string, action?: ToastView['action']) {
		toastKey += 1;
		toast = { text, key: toastKey, action };
	}

	const handoff = takeMoreHandoff();

	onMount(() => {
		if (handoff === null) {
			reloadProfile();
		} else if (handoff.kind === 'changed') {
			show(handoff.what === 'face' ? profileMessages.toast.faceChanged : profileMessages.toast.nicknameChanged);
			reloadProfile();
		} else if (handoff.kind === 'already') {
			show(handoff.what === 'face' ? profileMessages.toast.faceAlready : profileMessages.toast.nicknameAlready);
			reloadProfile();
		} else if (handoff.kind === 'load-failed') {
			show(profileMessages.toast.loadFailed, { label: commonMessages.retry, onclick: onchange });
		} else {
			openNaming();
		}
		return () => {
			active = false;
			profileRequest?.abort();
		};
	});

	/** 고칠 것이 있다(얼굴 또는 닉네임 변경권이 남았다). 모름(null)이면 링크·배지를 보이지 않는다 */
	const editable = $derived(auth.iconChangeable === true || auth.nicknameChangeable === true);

	// --- 연결된 로그인 줄 값 ---
	const loginValue = $derived.by(() => {
		if (auth.loginMethod === 'kakao') return accountMessages.linkedLoginKakao;
		const masked = formatMaskedPhone(auth.maskedPhone, '•');
		return masked === null ? '' : `${masked} · ${moreMessages.loginRow.onlyMe}`;
	});

	/** 가린 번호의 스크린리더 이름(#400). 번호 계정이고 서버 값 모양이 맞을 때만 */
	const loginAria = $derived.by(() => {
		if (auth.loginMethod === 'kakao') return null;
		const parts = maskedPhoneParts(auth.maskedPhone);
		return parts === null ? null : accountMessages.linkedLoginPhoneAria(spellDigits(parts.front), spellDigits(parts.last));
	});

	// --- 로그아웃 ---
	// 시트는 기록 하나(#409, web-client-parts.md "뒤로 가기"): 열 때 pushState, 닫기·Esc·가림막도 history.back().
	const LOGOUT_SHEET = 'logout';
	const logoutOpen = $derived(page.state.sheet?.id === LOGOUT_SHEET);
	let logoutFailed = $state<'offline' | 'server' | null>(null);

	function openLogout() {
		logoutFailed = null;
		void pushState('', { sheet: { id: LOGOUT_SHEET, size: 'base' } });
	}

	function closeLogout() {
		if (loggingOut) return;
		history.back();
	}

	async function confirmLogout() {
		if (loggingOut) return;
		loggingOut = true;
		logoutFailed = null;
		const res = await logout();
		if (!active) return;
		if (res === 'done') {
			// 시트 기록을 먼저 돌아간 뒤 떠난다: 시트 기록 위에서 주소를 바꿔 넣으면 뒤로 가기가 더보기 주소에 첫 화면을 그린다
			if (logoutOpen) {
				history.back();
				for (let i = 0; i < 50 && logoutOpen; i++) await new Promise((r) => setTimeout(r, 20));
				if (!active) return;
			}
			onloggedout();
			return;
		}
		loggingOut = false;
		const reason = res === 'offline' ? 'offline' : 'server';
		// 보내는 중 뒤로 가기로 시트가 닫혔으면 실패는 토스트로(시트 안에 보이던 문장과 같다). 시트를 다시 열지 않는다
		if (logoutOpen) logoutFailed = reason;
		else show(reason === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine);
	}

	// --- 닉네임 짓기(4-B) ---
	const naming = $derived(page.state.login !== undefined);

	function openNaming() {
		void pushState('', { login: { start: 'nickname', purpose: 'login' } });
	}

	function closeNaming() {
		history.back();
	}

	/** 짓기를 마쳤다: 닫고, 바꿀 수 있나(변경권)를 서버에서 읽어 배지를 맞춘다 */
	function doneNaming() {
		closeNaming();
		reloadProfile();
	}
</script>

<main class="screen surface-paper paper-screen">
	<TabHead title={moreMessages.title} />
	<div class="body">
		{#if auth.nickname !== null}
			<!-- 프로필 덩어리(#487 ② + ㉠, 12-17 한 덩어리). 큰 얼굴 120은 링크일 때도 아닐 때도 같은 자리라 가운데가 움직이지 않는다 -->
			<section class="profile" aria-label={moreMessages.accountLabel}>
				{#if editable}
					<a class="plink" href={resolve('/more/profile')} aria-label={profileMessages.linkAria(auth.nickname)}>
						<span class="avwrap" aria-hidden="true">
							<span class="bigav" class:pending={auth.icon === null}>
								{#if auth.icon !== null}<PersonIcon icon={auth.icon} size="face" cell={8} />{/if}
							</span>
							<span class="badge"><PixelIcon glyph="pencil" /></span>
						</span>
						<span class="who" aria-hidden="true">
							<span class="lab">{m.row.label}</span>
							<span class="nm">{auth.nickname}</span>
						</span>
					</a>
				{:else}
					<div class="plink static">
						<span class="avwrap" aria-hidden="true">
							<span class="bigav" class:pending={auth.icon === null}>
								{#if auth.icon !== null}<PersonIcon icon={auth.icon} size="face" cell={8} />{/if}
							</span>
						</span>
						<span class="who">
							<span class="lab">{m.row.label}</span>
							<span class="nm">{auth.nickname}</span>
						</span>
					</div>
				{/if}
			</section>
			<div class="card cardlogin">
				<div class="row static two first">
					<span class="stack">
						<span class="tx k">{moreMessages.loginRow.label}</span>
						<span class="val under" aria-hidden={loginAria === null ? undefined : 'true'}>{loginValue}</span>
						{#if loginAria !== null}<span class="sr-only">{loginAria}</span>{/if}
					</span>
				</div>
			</div>
		{:else}
			<p class="grp">{moreMessages.accountLabel}</p>
			<div class="card">
				<button type="button" class="row" aria-label={m.row.ariaUnset} onclick={openNaming}>
					<span class="tx" aria-hidden="true">{m.row.label}</span>
					<span class="val" aria-hidden="true">{m.row.unset}</span>
					<span class="chev" aria-hidden="true">›</span>
				</button>
				<div class="row static two">
					<span class="stack">
						<span class="tx k">{moreMessages.loginRow.label}</span>
						<span class="val under" aria-hidden={loginAria === null ? undefined : 'true'}>{loginValue}</span>
						{#if loginAria !== null}<span class="sr-only">{loginAria}</span>{/if}
					</span>
				</div>
			</div>
		{/if}
		<div class="card second">
			<button type="button" class="row" onclick={openLogout}>
				<span class="tx">{moreMessages.logoutRow}</span>
				<span class="chev" aria-hidden="true">›</span>
			</button>
		</div>
		<!-- 처리방침(#120): 로그아웃 줄 다음, 계정 삭제 앞. 같은 탭, 밑줄 없음(다른 줄과 같다) -->
		<div class="card second">
			<a class="row" href={resolve('/privacy')}>
				<span class="tx">{moreMessages.privacyRow}</span>
				<span class="chev" aria-hidden="true">›</span>
			</a>
		</div>
		<div class="dzone">
			<a class="tlink danger" href={resolve('/more/delete')}>{moreMessages.deleteLink}</a>
		</div>
	</div>
</main>

<ActionToast
	text={toast?.text ?? null}
	key={toast?.key}
	action={toast?.action}
	onhide={() => (toast = null)}
/>

{#if logoutOpen}
	<Sheet size="fit" title={accountMessages.logout.title} onclose={closeLogout} closeDisabled={loggingOut}>
		<div class="confirm">
			<p class="line">{accountMessages.logout.line}</p>
			{#if logoutFailed !== null}
				<p class="fail" role="alert">{logoutFailed === 'offline' ? commonMessages.noResponseLine : commonMessages.serverLine}</p>
			{/if}
			<div class="actions">
				<button
					type="button"
					class="btn primary"
					class:pressed={loggingOut}
					aria-busy={loggingOut}
					onclick={() => void confirmLogout()}>{accountMessages.logout.confirm}</button
				>
				<button type="button" class="btn line" disabled={loggingOut} onclick={closeLogout}>{accountMessages.logout.keep}</button>
			</div>
		</div>
	</Sheet>
{/if}

{#if naming}
	<LoginSheet start="nickname" purpose="login" onclose={closeNaming} ondone={doneNaming} />
{/if}

<style>
	.screen {
		min-height: 100dvh;
		padding-bottom: calc(var(--tab-h) + 32px + env(safe-area-inset-bottom, 0px));
		background: var(--paper);
		color: var(--tx);
	}
	.body {
		display: flex;
		flex-direction: column;
		padding: 8px var(--pad) 0;
	}
	.card {
		padding: 0 16px;
		background: var(--paper);
		border: 2px solid var(--ink);
		border-radius: var(--r);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: var(--row-h);
		padding: 8px 0;
		border: 0;
		background: none;
		text-align: left;
		text-decoration: none;
		font: var(--t-row);
		color: var(--ink);
		cursor: pointer;
	}
	.tx {
		flex: 1;
		min-width: 0;
	}
	.val {
		font: var(--t-body);
		color: var(--sub);
		overflow-wrap: anywhere;
	}
	/* 시안 small-ui-1216 D-7·D-8 .prof: 얼굴 120(2px --ink, --paper2, --shadow), 안 그림 칸 8 = 96, 배지 36이 오른쪽 아래에 걸친다(절대 위치라 가운데에 영향 없음) */
	.profile {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		padding: 16px 0 4px;
	}
	.plink {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		min-width: 120px;
		min-height: 170px;
		padding: 0 12px 4px;
		border-radius: var(--r);
		color: var(--ink);
		text-decoration: none;
	}
	a.plink:focus-visible {
		outline: 3px dotted var(--ink);
		outline-offset: 2px;
	}
	a.plink:active .bigav {
		transform: translateY(var(--btn-press-y, 2px));
	}
	.avwrap {
		position: relative;
		display: block;
		width: 120px;
		height: 120px;
	}
	.bigav {
		width: 120px;
		height: 120px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper2);
		overflow: hidden;
		box-sizing: border-box;
	}
	.bigav.pending {
		visibility: hidden;
	}
	.badge {
		position: absolute;
		right: -6px;
		bottom: -2px;
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		border: 2px solid var(--ink);
		border-radius: 50%;
		background: var(--paper);
		color: var(--ink);
		box-sizing: border-box;
	}
	.who {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 2px;
		min-height: 48px;
	}
	.who .lab {
		font: var(--t-label);
		color: var(--tx);
	}
	.who .nm {
		max-width: 280px;
		font: var(--t-title);
		color: var(--ink);
		text-align: center;
		overflow-wrap: anywhere;
	}
	.cardlogin {
		margin-top: 12px;
	}
	.row.static.first {
		border-top: 0;
	}
	.chev {
		color: var(--meta);
		font: var(--t-body);
	}
	.grp {
		margin: 0 0 8px;
		font: var(--t-label);
		color: var(--tx);
	}
	.card.second {
		margin-top: 16px;
	}
	/* 시안 8-1 .mrow.two: 라벨(굵게) 위, 값 아래. 낱말 안에서 끊지 않는다(system.md 9절 5) */
	.row.two {
		min-height: 72px;
		word-break: keep-all;
		overflow-wrap: break-word;
	}
	.stack {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.stack .k {
		flex: none;
	}
	.stack .under {
		overflow-wrap: break-word;
	}
	.row.static {
		cursor: default;
		border-top: 1px solid var(--hair);
	}
	.confirm {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-bottom: 24px;
	}
	.line {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.fail {
		font: var(--t-body);
		color: var(--err);
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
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
	.dzone {
		margin-top: 24px;
	}
	.danger {
		color: var(--err);
	}
</style>
