import { error } from '@sveltejs/kit';
import type { LayoutLoad } from './$types';

// 데모 경로(/dev/*): VITE_DEMO_ROUTES=1 빌드에만 있다. 운영 빌드에서는 404다(web-client-scene.md 4절).
export const load: LayoutLoad = () => {
	if (import.meta.env.VITE_DEMO_ROUTES !== '1') error(404, 'Not Found');
	return {};
};
