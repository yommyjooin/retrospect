// 플래그가 꺼진 빌드에서는 조건이 상수 false라 SheetDemo.svelte import가 빠진다(빌드 검사: tests/rules/build-output.test.ts).
import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
	if (import.meta.env.VITE_DEMO_ROUTES === '1') {
		const { default: Demo } = await import('./SheetDemo.svelte');
		return { Demo };
	}
	error(404, 'Not Found');
};
