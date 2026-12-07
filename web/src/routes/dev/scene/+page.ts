import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// 데모 화면은 플래그가 켜진 빌드에서만 불러온다. 운영 빌드는 이 import를 지워서 데모 조각을 내보내지 않는다
// (tests/rules/build-output.test.ts "데모 경로").
export const load: PageLoad = async () => {
	if (import.meta.env.VITE_DEMO_ROUTES === '1') {
		const { default: Demo } = await import('./SceneDemo.svelte');
		return { Demo };
	}
	error(404, 'Not Found');
};
