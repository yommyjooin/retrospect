// 요청한 계정 확인(#755, 계약 auth "요청한 계정 확인 (X-Account)"). 쓰기 요청에는 "누른 순간 화면이 아는 계정"을 `X-Account`로 싣는다.
// 서버는 세션 계정과 다르면 409 account_changed로 거절한다. 값 읽기와 거절 처리는 `send()` 한 곳이 한다(result.ts): 호출부는 헤더를 모른다.
// `features/auth`가 앱 시작 때 두 가지를 건다(api는 features를 import하지 않는다): 지금 화면이 아는 계정을 읽는 함수, 거절을 처리하는 함수.

let read: () => string | null = () => null;

/** 지금 이 화면이 아는 계정 id. 로그인했다고 확인된 때만 값이 있다(없으면 null: 헤더를 싣지 않는다) */
export function setAccountReader(fn: () => string | null): void {
	read = fn;
}

export const currentAccount = (): string | null => read();

/** 거절 뒤 세션을 확인한 결과: other 다른 계정이다(화면은 이미 바뀌는 중), same 같은 계정, out 401, failed 확인 실패 */
export type AccountRefusal = 'other' | 'same' | 'out' | 'failed';

let onRefused: ((sent: string, quiet: boolean) => Promise<AccountRefusal>) | null = null;

/** `409 account_changed`를 받았을 때 부른다. `sent`는 그 요청이 실은 계정, `quiet`는 저장을 누르지 않은 요청(토스트 없음) */
export function setAccountChangedHandler(fn: (sent: string, quiet: boolean) => Promise<AccountRefusal>): void {
	onRefused = fn;
}

export const accountChangedHandler = (): ((sent: string, quiet: boolean) => Promise<AccountRefusal>) | null => onRefused;

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 이 요청이 `X-Account`를 싣는가: 로그인이 필요한 쓰기. `/auth/*`와 `GET`은 아니다(계약 "대상") */
export function carriesAccount(method: string, path: string): boolean {
	return WRITES.has(method) && !path.replace(/^\//, '').startsWith('auth/');
}
