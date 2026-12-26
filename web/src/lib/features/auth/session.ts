// 세션 시작(web-client.md 2-2, web-client-auth.md 4절).
// platform.session을 api 클라이언트에 넘기는 자리다. routes는 platform을 모르므로 여기서 한다.
import {
	API_BASE_URL,
	createApiClient,
	setAccountChangedHandler,
	setAccountReader,
	setSessionEpochReader,
	type ApiClient
} from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { handleAccountChanged, knownAccount } from './account-changed';
import { sessionEpoch } from './state.svelte';

let started: Promise<ApiClient> | null = null;

/** 앱이 시작할 때 routes/+layout.ts가 한 번 부른다. 두 번 불러도 같은 클라이언트다. */
export function startSession(): Promise<ApiClient> {
	// 모든 요청의 401이 "보낸 뒤 새 세션"인지 가린다(계약 15, `lib/api/result.ts`)
	setSessionEpochReader(sessionEpoch);
	// 쓰기는 누른 때 화면이 아는 계정을 `X-Account`로 싣고, 거절(409 account_changed)은 한 곳에서 확인한다(#755, `lib/api/result.ts`)
	setAccountReader(knownAccount);
	setAccountChangedHandler(handleAccountChanged);
	started ??= getPlatform().then((platform) =>
		createApiClient({ baseUrl: API_BASE_URL, transport: platform.session })
	);
	return started;
}
