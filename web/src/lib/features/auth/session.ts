// 세션 시작(web-client.md 2-2, web-client-auth.md 4절).
// platform.session을 api 클라이언트에 넘기는 자리다. routes는 platform을 모르므로 여기서 한다.
import { API_BASE_URL, createApiClient, type ApiClient } from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';

let started: Promise<ApiClient> | null = null;

/** 앱이 시작할 때 routes/+layout.ts가 한 번 부른다. 두 번 불러도 같은 클라이언트다. */
export function startSession(): Promise<ApiClient> {
	started ??= getPlatform().then((platform) =>
		createApiClient({ baseUrl: API_BASE_URL, transport: platform.session })
	);
	return started;
}
