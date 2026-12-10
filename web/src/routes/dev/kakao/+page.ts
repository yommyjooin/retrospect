import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// 개발용 가짜 카카오 화면(#30, 모의 API의 authorize_url). 플래그가 켜진 빌드에서만 불러온다(build-output.test.ts "데모 경로").
export const load: PageLoad = async () => {
	if (import.meta.env.VITE_DEMO_ROUTES === '1') {
		const { default: Demo } = await import('./KakaoDemo.svelte');
		return { Demo };
	}
	error(404, 'Not Found');
};
