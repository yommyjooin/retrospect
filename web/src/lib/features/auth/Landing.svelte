<!--
  웹 첫 주소 화면(flows 1-C, design/current/flow-01c-landing.md 1·2번): 처음 온 사람의 `/`.
  제목 + 한 줄, 종이 카드 안에 번호 로그인(주 버튼) + 카카오 로그인(보조) + 두 계정 안내 한 줄, 카드 밖 보조 글자 링크 "코드로 들어가기".
  "새 시즌 만들기"·아래 탭·←·숫자는 없다. 이 화면은 서버에 묻지 않고, 앱이 시작할 때 받은 켜진 로그인 방법(`authMethods`, #649)을 그린다(로그인 버튼을 누른 뒤의 API는 로그인 시트·카카오).
  카카오 버튼은 동작 login, 시작한 곳 `/`로 떠난다. 돌아와서 실패하면 여는 쪽이 kakaoFailed로 같은 문장을 띄운다(취소는 문장 없음).
  start가 실패하면 옮기지 않고 같은 자리에 문장을 띄운다(로그인 시트를 열지 않는다, 버튼이 화면에 있다).
-->
<script lang="ts">
	import InlineNote from '#lib/ui/InlineNote.svelte';
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import { authMethods } from './auth-methods.svelte';
	import { goKakao } from './kakao';
	import KakaoButton from './KakaoButton.svelte';
	import { messages } from './messages';
	import { privacyMessages } from './privacy';

	type Props = {
		/** 휴대폰 번호로 로그인: 로그인 시트를 번호 입력부터 연다 */
		onphone: () => void;
		/** 코드로 들어가기: 같은 주소의 코드 화면을 연다 */
		oncode: () => void;
		/** 카카오에서 돌아왔는데 실패 */
		kakaoFailed?: boolean;
		/** 로그인 시트가 위에 열려 있다: 아래 화면은 보조기기에서 숨긴다(시트가 inert로 막는 것과 같다. 시트와 이름이 같은 버튼이 둘 읽히지 않게) */
		covered?: boolean;
		/** 로그인을 시작하기 전에 부른다(세션 확인 실패 뒤 다시 확인, #609). false면 이어 가지 않는다 */
		beforeLogin?: () => Promise<boolean>;
	};

	let { onphone, oncode, kakaoFailed = false, covered = false, beforeLogin }: Props = $props();

	let kakaoError = $state(untrack(() => kakaoFailed));
	/** 카카오로 떠나는 중(start 요청 ~ 페이지 이동). 두 번 눌러도 한 번 */
	let leaving = $state(false);

	async function startKakao() {
		if (leaving) return;
		kakaoError = false;
		leaving = true;
		if (beforeLogin && !(await beforeLogin())) {
			leaving = false;
			return;
		}
		const res = await goKakao({ kind: 'login' }, resolve('/'));
		if (res === 'failed') {
			leaving = false;
			kakaoError = true;
		}
	}
</script>

<main class="land surface-theme" aria-hidden={covered ? true : undefined}>
	<div class="col">
		<header class="hero">
			<h1>{messages.landingTitle}</h1>
			<p class="lead">{messages.landingLine}</p>
		</header>
		<section class="post surface-paper" aria-label={messages.landingRegion}>
			<!-- 로그인 방법(#649, web-client-auth.md 2-7): 결과 전에는 아무것도 그리지 않는다. 실패·20초는 둘 다 켜짐 -->
			{#if authMethods.known}
				{#if authMethods.phone}
					<button type="button" class="btn primary" disabled={leaving} onclick={onphone}>{messages.loginPhone}</button>
				{/if}
				{#if authMethods.kakao}
					<KakaoButton label={messages.landingKakao} {leaving} onclick={startKakao} />
					{#if kakaoError}
						<div class="err"><InlineNote text={messages.landingKakaoFailed} /></div>
					{/if}
				{/if}
				{#if authMethods.phone && authMethods.kakao}
					<p class="note">{messages.landingOneMethod}</p>
				{:else if !authMethods.phone && !authMethods.kakao}
					<p class="note">{messages.loginUnavailable}</p>
				{/if}
			{/if}
		</section>
		<div class="after">
			<button type="button" class="tlink" onclick={oncode}>{messages.landingCode}</button>
		</div>
		<!-- 14세 줄 + 처리방침 링크(#120). 로그인 방법을 받기 전에도 있다. 체크 칸·동의 창 없음. 같은 탭에서 연다. 카카오로 떠나는 중에는 이동하지 않는다 -->
		<div class="fine">
			<p class="note">{privacyMessages.age}</p>
			<a
				class="tlink"
				href={resolve('/privacy')}
				onclick={(e) => {
					if (leaving) e.preventDefault();
				}}>{privacyMessages.link}</a
			>
		</div>
	</div>
</main>

<style>
	.land {
		min-height: 100dvh;
		display: flex;
		justify-content: center;
		background: var(--bg);
		color: var(--tx);
	}
	/* 폭이 넓어도 가운데 한 줄 칸만 넓어진다(시안 6번) */
	.col {
		width: 100%;
		max-width: 440px;
		display: flex;
		flex-direction: column;
		padding: 0 var(--pad);
	}
	@media (min-width: 900px) {
		.col {
			max-width: 480px;
		}
	}
	.hero {
		flex: 1;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 10px;
		padding-bottom: 36px;
	}
	h1 {
		font: var(--t-screen);
		color: var(--tx);
		text-shadow: var(--title-shadow);
	}
	.lead {
		font: var(--t-body);
		color: var(--tx-sub);
	}
	.post {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 20px;
		border: 2px solid var(--line);
		border-radius: var(--r);
		background: var(--paper);
		color: var(--tx);
	}
	.btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: var(--btn-h);
		border: 2px solid var(--line);
		border-radius: var(--r);
		font: var(--t-button);
		cursor: pointer;
	}
	.primary {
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
	/* 오류 줄도 아래 안내 줄처럼 가운데. 공용 InlineNote(flex)를 이 화면에서만 블록 글줄로 바꿔, 아이콘이 글 첫 줄 앞에 글자처럼 붙고 줄마다 가운데다. #548 */
	.err {
		display: flex;
		justify-content: center;
	}
	.err :global(.note) {
		display: block;
		text-align: center;
		max-width: 100%;
	}
	.err :global(.note .glyph) {
		display: inline-block;
		vertical-align: -1px;
		margin: 0 6px 0 0;
	}
	/* 좁은 화면: 글이 두 줄로 꺾이는 폭(15em)으로 줄여 가운데에 둔다. 넓은 화면은 한 줄이라 줄이지 않는다 */
	@media (max-width: 480px) {
		.err :global(.note) {
			max-width: 15em;
			margin-inline: auto;
		}
	}
	.note {
		margin-top: 2px;
		font: var(--t-note);
		color: var(--tx-sub);
		text-align: center;
	}
	.after {
		display: flex;
		justify-content: center;
		padding: 6px 0 20px;
	}
	.tlink {
		padding: 0 16px;
	}
	.fine {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding-bottom: 20px;
	}
	.fine .note {
		margin-top: 0;
	}
</style>
