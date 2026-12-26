// 쓰기가 409 account_changed로 거절됐을 때(#755, flows login-change-754.md "저장이 409 account_changed로 거절됨"). `send()`가 부른다(lib/api/account.ts).
// 거절 응답에는 계정 id가 없어서 세션을 한 번 확인한다: 이미 도는 확인이 있으면 그것을 기다리고, 없으면 한 번 보낸다(`awaitRunningCheck`).
// 다른 계정이면 그 확인이 이미 "일어난 일 14"를 시작했다(`runCheck`의 `emitLogin(…, {replaced:true})`): 마당은 글·시트를 닫고 지금 계정의 마당으로,
// 마당 밖 화면은 `SessionGate`가 시즌 탭으로 보낸다. 여기서 더하는 것은 토스트 한 번뿐이다. 거절된 요청을 다시 보내지 않는다.
import { tick } from 'svelte';
import { AccountBinding, type AccountRefusal, type AccountSettled } from '#lib/api/index.js';
import { showNotice } from '#lib/ui/notice/notice.svelte.js';
import { messages } from './messages';
import { onLogin } from './events';
import { auth, awaitRunningCheck, sessionEpoch } from './state.svelte';

/** 시즌 탭으로 나가는 화면이 끝나면 띄울 토스트(나가는 동안 옛 화면에서 시간을 다 쓰지 않게) */
let deferred: string | null = null;

/**
 * 토스트 한 번. 계정이 바뀐 것을 안 효과들이 도는 것을 기다린 뒤(`tick`) 화면이 나가는 중이면 도착한 화면이 띄운다(`releaseDeferredToast`).
 * 나가지 않는 화면(마당)은 바로 띄운다
 */
async function announce(text: string): Promise<void> {
	await tick();
	if (leaving) deferred = text;
	else showNotice(text);
}

/** 나가기가 끝났다: 미룬 토스트를 도착한 화면에서 띄운다 */
export function releaseDeferredToast(): void {
	if (deferred === null) return;
	const text = deferred;
	deferred = null;
	showNotice(text);
}

/** 지금 이 탭이 아는 계정(로그인이 확인된 때만) */
export const knownAccount = (): string | null => (auth.status === 'in' ? auth.userId : null);

/** 화면·시트를 열 때 부른다(#755): 그때 아는 계정에 묶는다. 모르면 비어 있다가 로그인이 확인된 때 한 번 채워진다 */
export const bindAccount = (): AccountBinding => new AccountBinding(knownAccount());

/**
 * 머무는 화면(마당)이 로그인 알림을 받았을 때 쓴다(#755): 묶음이 비어 있으면 그 계정으로 채우고, 다른 계정이면 새로 묶는다.
 * 계정이 바뀌면 그 위의 시트는 닫히므로 앞 묶음으로 보낼 쓰기는 남지 않는다
 */
export function followAccount(binding: AccountBinding, id: string): AccountBinding {
	if (binding.id === null) {
		binding.fill(id);
		return binding;
	}
	return binding.id === id && !binding.ended ? binding : new AccountBinding(id);
}

/** 묶음이 비어 있고 지금 계정이 확인됐으면 채운다(불러오기를 시작할 때, #755) */
export function fillAccount(binding: AccountBinding): void {
	const now = knownAccount();
	if (now !== null) binding.fill(now);
}

/**
 * 묶은 계정이 아닌 다른 계정이 확인됐다(#755). 불러오는 사이 계정이 바뀌었으면 받은 자료는 앞 계정의 것이라 그리지 않는다.
 * 로그아웃·확인 중(계정을 모름)은 "다른 계정"이 아니다: 그때는 쓰기가 막고, 화면은 로그인 전 흐름이 다룬다
 */
export function accountMoved(binding: AccountBinding): boolean {
	const now = knownAccount();
	return now !== null && binding.id !== null && binding.id !== now;
}

/**
 * 지금 계정을 모를 때 정한다(`setAccountSource`의 둘째 함수, #755). 로그아웃이 확인됐으면 `out`, 아니면 도는 확인을 기다린다:
 * 계정을 알면 `id`, 확인이 실패하면 `failed`(로그인했는지 모른다. 로그아웃으로 읽지 않는다)
 */
export async function settleKnownAccount(): Promise<AccountSettled> {
	if (auth.status === 'out') return { kind: 'out' };
	const verdict = await awaitRunningCheck();
	if (verdict === 'in' && auth.userId !== null) return { kind: 'id', id: auth.userId };
	return verdict === 'out' ? { kind: 'out' } : { kind: 'failed' };
}

/**
 * 토스트를 띄운 세션 세대(`sessionEpoch`). 같은 세대의 거절은 같은 일이라 토스트가 한 번이다(확인이 끝난 뒤 늦게 도착한 거절도 포함).
 * 세대는 새 세션·다른 계정이 확인될 때만 오르므로, 계정이 또 바뀐 뒤의 거절은 새 일이라 다시 띄운다(#755 QA 5)
 */
let toastedEpoch = -1;
/** 함께 기다리는 거절 중에 저장을 누른 요청이 있었다(없으면 토스트가 없다) */
let anyLoud = false;
/** 도는 처리 하나(거절이 여럿이면 확인도 이동도 토스트도 한 번이라 같은 처리를 함께 기다린다) */
let running: Promise<AccountRefusal> | null = null;

async function settle(sent: string): Promise<AccountRefusal> {
	// 계정이 바뀐 것은 `GET /auth/me`만으로 정해진다(알림 `replaced`). 프로필 읽기가 늦어도 기다리지 않는다
	let off = (): void => undefined;
	const replaced = new Promise<'replaced'>((resolve) => {
		off = onLogin((_id, _from, extra) => {
			if (extra?.replaced === true) resolve('replaced');
		});
	});
	const first = await Promise.race([awaitRunningCheck(true), replaced]);
	off();
	if (first === 'out') return 'out';
	if (first === 'failed') return 'failed';
	if (first !== 'replaced' && auth.userId === sent) return 'same';
	if (anyLoud && toastedEpoch !== sessionEpoch()) {
		toastedEpoch = sessionEpoch();
		await announce(messages.accountChanged);
	}
	return 'other';
}

/** `setAccountChangedHandler`에 거는 처리 */
export function handleAccountChanged(sent: string, quiet: boolean): Promise<AccountRefusal> {
	if (!quiet) anyLoud = true;
	running ??= settle(sent).finally(() => {
		running = null;
		anyLoud = false;
	});
	return running;
}

/**
 * 계정이 바뀐 것을 알아 화면이 시즌 탭으로 나가는 중이다(`SessionGate`가 켠다). 쓰던 값이 있으면 막는 "나갈까요?" 확인(`beforeNavigate`)은 이때 막지 않는다:
 * 쓰던 값은 앞 계정의 것이고 이 화면은 이미 닫혔다(#755, 명세 "사라지는 것")
 */
let leaving = false;
export const leavingForAccount = (): boolean => leaving;
export function setLeavingForAccount(value: boolean): void {
	leaving = value;
}
