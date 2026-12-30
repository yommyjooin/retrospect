// 요청한 계정 확인(#755, 계약 auth "요청한 계정 확인 (X-Account)"). 로그인이 필요한 쓰기는 "화면·시트를 연 계정"을 `X-Account`로 싣는다.
// 서버는 세션 계정과 다르면 409 account_changed로 거절한다. 그보다 먼저 `send()`가 지금 계정과 견주어, 다르면 보내지 않는다(result.ts).
// 호출부는 헤더를 모른다: 쓰기 `send()`는 `AccountBinding`을 꼭 받는다(타입이 강제). 예외는 이름으로 둘: `/auth/*`(로그인 전의 요청)와 GET.
// `features/auth`가 앱 시작 때 세 가지를 건다(api는 features를 import하지 않는다): 지금 계정을 읽는 함수, 계정을 모를 때 정하는 함수, 거절 처리 함수.

/**
 * 화면·시트가 연 때의 계정. 규칙은 하나다: 비어 있으면 로그인이 확인된 때 한 번 채워지고(로그인 전에 쓰던 글, #754·#757),
 * 채워진 뒤에는 바뀌지 않는다. 머무는 화면은 계정이 바뀌면 새로 만들어져 새로 묶인다(`AccountKey`)
 */
export class AccountBinding {
	#id: string | null;

	constructor(id: string | null = null) {
		this.#id = id;
	}

	/** 묶인 계정 id. 비어 있으면 null */
	get id(): string | null {
		return this.#id;
	}

	/** 비어 있을 때만 채운다. 이미 있으면 바꾸지 않는다 */
	fill(id: string): void {
		this.#id ??= id;
	}
}

/** 계정을 정한 결과: id 로그인한 계정, out 로그아웃이 확인됨, failed 확인 실패(로그인했는지 모름) */
export type AccountSettled = { readonly kind: 'id'; readonly id: string } | { readonly kind: 'out' } | { readonly kind: 'failed' };

let read: () => string | null = () => null;
let settleFn: () => Promise<AccountSettled> = () => Promise.resolve({ kind: 'out' });

/** 지금 이 화면이 아는 계정 id를 읽는 함수와, 모를 때 확인을 거쳐 정하는 함수. 로그인했다고 확인된 때만 값이 있다 */
export function setAccountSource(now: () => string | null, settle: () => Promise<AccountSettled>): void {
	read = now;
	settleFn = settle;
}

export const currentAccount = (): string | null => read();
export const settleAccount = (): Promise<AccountSettled> => settleFn();

/** 거절 뒤 세션을 확인한 결과: other 다른 계정이다(화면은 이미 바뀌는 중), same 같은 계정, out 401, failed 확인 실패 */
export type AccountRefusal = 'other' | 'same' | 'out' | 'failed';

let onRefused: ((sent: string, quiet: boolean) => Promise<AccountRefusal>) | null = null;

/** 묶인 계정과 다르거나 `409 account_changed`를 받았을 때 부른다. `sent`는 묶인 계정, `quiet`는 저장을 누르지 않은 요청(토스트 없음) */
export function setAccountChangedHandler(fn: (sent: string, quiet: boolean) => Promise<AccountRefusal>): void {
	onRefused = fn;
}

export const accountChangedHandler = (): ((sent: string, quiet: boolean) => Promise<AccountRefusal>) | null => onRefused;

let onUnauthorized: ((left: boolean) => boolean) | null = null;

/** `X-Account`를 실은 요청이 401을 받았을 때 `send()`가 부른다. `left`: 요청을 보낸 화면이 이미 떠났다. 로그인 상태를 이번에 껐으면 true */
export function setUnauthorizedHandler(fn: ((left: boolean) => boolean) | null): void {
	onUnauthorized = fn;
}

export const unauthorizedHandler = (): ((left: boolean) => boolean) | null => onUnauthorized;

/** 지금 화면을 적어 두고, 나중에 아직 그 화면인지 묻는 함수를 돌려준다 */
type ScreenMark = () => () => boolean;
let markScreen: ScreenMark = () => () => true;
export function setScreenMark(fn: ScreenMark): void {
	markScreen = fn;
}
export const screenMark = (): (() => boolean) => markScreen();

const confirming = new Set<{ stayed: () => boolean }>();
/** 사람이 누른 쓰기가 계정 확인(`/auth/me`)을 기다리는 중이고 그 화면이 아직 떠 있다. 그 확인이 로그인을 끄면 그 쓰기가 401로 끝나 화면을 옮긴다(#755) */
export const writeConfirming = (): boolean => [...confirming].some((c) => c.stayed());
export async function whileConfirming<T>(run: () => Promise<T>, stayed: () => boolean = () => true): Promise<T> {
	const mine = { stayed };
	confirming.add(mine);
	try {
		return await run();
	} finally {
		confirming.delete(mine);
	}
}

const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 이 요청이 `X-Account`를 싣는가: 로그인이 필요한 쓰기. `/auth/*`, `/client-reports`, `GET`은 아니다(계약 "대상") */
export function carriesAccount(method: string, path: string): boolean {
	const bare = path.replace(/^\//, '');
	return WRITES.has(method) && !bare.startsWith('auth/') && bare !== 'client-reports';
}
