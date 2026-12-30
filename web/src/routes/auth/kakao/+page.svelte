<!--
  카카오가 돌려보내는 주소(KAKAO_REDIRECT_URI = https://retro.dogu.im/auth/kakao, #30). 로그인과 계정 삭제 다시 확인이 같은 주소다.
  flows 4절 "카카오 로그인" 화면 순서 4–8, 12절 "카카오 계정의 다시 확인" 화면 순서 4. 이 페이지는 조립만 한다(규칙은 features).
  1. 주소의 code·state·error를 메모리로 읽고, 바로 주소에서 쿼리를 지운다(기록·새로고침에 code·state가 남지 않게).
  2. 이 탭 저장소의 돌아갈 곳을 읽는다. 동작이 계정 삭제면 features/account, 아니면 features/auth가 처리한다.
  3. 시작한 곳으로 기록을 바꿔(replace) 옮긴다. 결과는 같은 탭 메모리로 넘기고 시작한 곳 화면이 이어 한다.
  기다림 상태 하나(문장·버튼 없음). 계정 삭제는 응답이 10초쯤 걸릴 수 있다(카카오 확인 + 삭제 + 연결 끊기). 그동안 이 기다림이 떠 있다.
  계정 삭제가 끝났으면(204, 또는 보냄 표시가 있었는데 세션이 없음) 계정 삭제 끝과 같게 웹 첫 주소 + 끝 토스트(flows 12 화면 순서 6·"보낸 뒤 끊겨").
  보내기 전부터 세션이 없던 401은 토스트 없이 웹 첫 주소. 그 밖은 미리 보기가 이어 한다.
-->
<script lang="ts">
	import { pageTitle, screenNames } from '#lib/ui/page-title.js';
	import { goto, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deleteMessages, finishKakaoDelete, setDeleteHandoff } from '#lib/features/account/index.js';
	import {
		clearKakaoReturn,
		finishKakaoLogin,
		peekKakaoReturn,
		readKakaoParams,
		setKakaoHandoff
	} from '#lib/features/auth/index.js';
	import { showNotice } from '#lib/ui/notice/notice.svelte.js';

	let started = false;

	async function run() {
		const params = readKakaoParams(page.url);
		if (page.url.search !== '') void replaceState(resolve('/auth/kakao'), {});
		const info = await peekKakaoReturn();
		let to: string;
		if (info.action.kind === 'account_delete') {
			const outcome = await finishKakaoDelete(params, info);
			// 끝 토스트: 지워졌거나(204), 보낸 뒤 끊겨 돌아와 세션이 없다(보냄 표시가 있었을 때만, flows 12)
			if (outcome.kind === 'deleted' || (outcome.kind === 'gone' && outcome.afterSent)) showNotice(deleteMessages.done, { next: true });
			else if (outcome.kind !== 'switched') setDeleteHandoff(outcome);
			to = outcome.to;
		} else {
			const outcome = await finishKakaoLogin(params, info);
			setKakaoHandoff(outcome);
			to = outcome.to;
		}
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- 시작한 곳은 같은 출처 경로로 검사해 둔 값이다(platform tab isLocalPath)
		await goto(to, { replaceState: true });
		// 살아 있는 문서가 옮겨 갔다: 응답을 못 받아 남긴 "보냄" 기록을 지운다(#755). 남기면 카카오에서 다시 돌아왔을 때 지우지 않고도 "지웠어요"가 된다.
		// 새로고침으로 죽는 문서는 여기까지 오지 않아 기록이 남는다
		if (info.action.kind === 'account_delete') await clearKakaoReturn();
	}

	$effect(() => {
		if (started) return;
		started = true;
		void run();
	});
</script>

<svelte:head>
	<title>{pageTitle(screenNames.kakaoReturn)}</title>
</svelte:head>

<main class="wait" aria-busy="true">
	<span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
</main>

<style>
	.wait {
		min-height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		background: var(--bg);
	}
	.dots {
		display: flex;
		gap: 8px;
	}
	.dots i {
		width: 8px;
		height: 8px;
		background: var(--on-bg);
		animation: blink 1.2s steps(2, jump-none) infinite;
	}
	.dots i:nth-child(2) {
		animation-delay: 0.4s;
	}
	.dots i:nth-child(3) {
		animation-delay: 0.8s;
	}
	@keyframes blink {
		from {
			opacity: 0.2;
		}
		to {
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dots i {
			animation: none;
		}
	}
</style>
