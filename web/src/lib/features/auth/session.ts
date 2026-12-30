// 세션 시작(web-client.md 2-2, web-client-auth.md 4절).
// platform.session을 api 클라이언트에 넘기는 자리다. routes는 platform을 모르므로 여기서 한다.
import {
	API_BASE_URL,
	createApiClient,
	setAccountChangedHandler,
	setAccountSource,
	setSessionEpochReader,
	setScreenMark,
	setUnauthorizedHandler,
	writeConfirming,
	type ApiClient
} from '#lib/api/index.js';
import { getPlatform } from '#lib/platform/index.js';
import { handleAccountChanged, knownAccount, settleKnownAccount } from './account-changed';
import { followLeftLogout, markScreen } from './after-logout';
import { auth, markLoggedOut, sessionEpoch, setWriteConfirmingReader } from './state.svelte';

let started: Promise<ApiClient> | null = null;

/** 앱이 시작할 때 routes/+layout.ts가 한 번 부른다. 두 번 불러도 같은 클라이언트다. */
export function startSession(): Promise<ApiClient> {
	// 모든 요청의 401이 "보낸 뒤 새 세션"인지 가린다(계약 15, `lib/api/result.ts`)
	setSessionEpochReader(sessionEpoch);
	// 쓰기는 화면·시트를 연 계정을 `X-Account`로 싣고 지금 계정과 다르면 보내지 않는다. 거절(409 account_changed)도 한 곳에서 확인한다(#755, `lib/api/result.ts`)
	setAccountSource(knownAccount, settleKnownAccount);
	setAccountChangedHandler(handleAccountChanged);
	setWriteConfirmingReader(writeConfirming);
	// 로그인이 필요한 쓰기의 401은 메모리 상태를 끈다(web-client-auth.md 2-3). 화면은 그 화면의 일(시트, 이동)만 한다
	// `left`(보낸 화면이 떠났다): "누른 쪽이 옮긴다"가 아니다. 지금 화면이 정한다(계약 15)
	setScreenMark(markScreen);
	setUnauthorizedHandler((left) => {
		const turnedOff = auth.status !== 'out';
		if (turnedOff) markLoggedOut(!left);
		if (left) followLeftLogout();
		return turnedOff;
	});
	started ??= getPlatform().then((platform) =>
		createApiClient({ baseUrl: API_BASE_URL, transport: platform.session })
	);
	return started;
}
