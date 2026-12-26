// 쓰기가 409 account_changed로 거절됐을 때(#755, flows login-change-754.md "저장이 409 account_changed로 거절됨"). `send()`가 부른다(lib/api/account.ts).
// 거절 응답에는 계정 id가 없어서 세션을 한 번 확인한다: 이미 도는 확인이 있으면 그것을 기다리고, 없으면 한 번 보낸다(`awaitRunningCheck`).
// 다른 계정이면 그 확인이 이미 "일어난 일 14"를 시작했다(`runCheck`의 `emitLogin(…, {replaced:true})`): 마당은 글·시트를 닫고 지금 계정의 마당으로,
// 마당 밖 화면은 `SessionGate`가 시즌 탭으로 보낸다. 여기서 더하는 것은 토스트 한 번뿐이다. 거절된 요청을 다시 보내지 않는다.
import { tick } from 'svelte';
import type { AccountRefusal } from '#lib/api/index.js';
import { showNotice } from '#lib/ui/notice/notice.svelte.js';
import { messages } from './messages';
import { auth, awaitRunningCheck } from './state.svelte';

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

/** 같은 계정으로 이미 토스트를 띄웠다(거절이 여럿이어도 토스트는 한 번이다). 같은 계정이 확인되면 비운다 */
let toastedFor: string | null = null;
/** 함께 기다리는 거절 중에 저장을 누른 요청이 있었다(없으면 토스트가 없다) */
let anyLoud = false;
/** 도는 처리 하나(거절이 여럿이면 확인도 이동도 토스트도 한 번이라 같은 처리를 함께 기다린다) */
let running: Promise<AccountRefusal> | null = null;

async function settle(sent: string): Promise<AccountRefusal> {
	// 이미 다른 계정으로 확인된 탭: 한 번 알린 뒤에는 다시 확인하지 않는다
	if (toastedFor === sent && auth.status === 'in' && auth.userId !== sent) return 'other';
	const end = await awaitRunningCheck(true);
	if (end === 'out') return 'out';
	if (end === 'failed') return 'failed';
	if (auth.userId === sent) {
		toastedFor = null;
		return 'same';
	}
	if (toastedFor !== sent && anyLoud) {
		toastedFor = sent;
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
