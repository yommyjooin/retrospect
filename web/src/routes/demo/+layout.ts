// 데모 경로(/demo/*): 부품을 화면 없이 띄워 e2e가 쓴다(tests/acceptance/ui/README.md "데모 페이지").
// VITE_DEMO_ROUTES=1로 빌드·개발할 때만 열린다. 운영 빌드(플래그 없음)에서는 404다.
// 각 페이지의 +page.ts도 같은 플래그로 데모 부품을 import하므로, 운영 빌드에는 데모 코드가 들어가지 않는다.
import { error } from '@sveltejs/kit';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = () => {
	if (import.meta.env.VITE_DEMO_ROUTES !== '1') error(404, 'Not Found');
	return {};
};
