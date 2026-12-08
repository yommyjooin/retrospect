<!--
	개발용 가짜 카카오 화면(#30). 모의 API(src/mocks/auth.ts)의 POST /auth/kakao/start가 이 주소를 authorize_url로 준다.
	고른 결과를 돌아올 주소(/auth/kakao)에 code·state·error로 붙여 전체 페이지 이동한다(카카오가 302로 돌려보내는 것과 같다).
	VITE_DEMO_ROUTES=1 빌드에만 들어간다. 운영 빌드에는 없다.
-->
<script lang="ts">
	import { page } from '$app/state';

	/** 운영 빌드에 데모가 없음을 보는 표식(tests/rules/build-output.test.ts) */
	const DEMO_MARK = 'retrospect-demo-route:kakao';

	const state = $derived(page.url.searchParams.get('state') ?? '');

	const choices: { label: string; q: Record<string, string> }[] = $derived<{ label: string; q: Record<string, string> }[]>([
		{ label: '새 카카오 계정', q: { code: 'mock-new', state } },
		{ label: '쓰던 카카오 계정(닉네임 귤빛)', q: { code: 'mock-known', state } },
		{ label: '다른 카카오 계정(삭제면 kakao_mismatch)', q: { code: 'mock-other', state } },
		{ label: '취소(error=access_denied)', q: { error: 'access_denied', error_description: 'User denied access', state } },
		{ label: '카카오 쪽 오류(error=server_error)', q: { error: 'server_error', state } },
		{ label: 'state 틀림(400 invalid_state)', q: { code: 'mock-known', state: 'wrong' } },
		{ label: '코드 거절(400 invalid_code)', q: { code: 'mock-expired', state } },
		{ label: '카카오 확인 실패(503)', q: { code: 'mock-down', state } }
	]);

	function back(q: Record<string, string>) {
		const u = new URL('/auth/kakao', location.origin);
		for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
		location.replace(u.toString());
	}
</script>

<main class="kakao-demo" data-demo={DEMO_MARK}>
	<h1>가짜 카카오(개발용)</h1>
	{#each choices as c (c.label)}
		<button type="button" onclick={() => back(c.q)}>{c.label}</button>
	{/each}
</main>

<style>
	.kakao-demo {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 24px;
		background: #fee500;
		min-height: 100dvh;
	}
	h1 {
		font: var(--t-title);
	}
	button {
		min-height: 48px;
		border: 2px solid var(--ink);
		border-radius: var(--r);
		background: var(--paper);
		font: var(--t-button-s);
	}
</style>
