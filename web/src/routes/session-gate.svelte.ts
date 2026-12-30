// 로그인이 필요한 화면의 세션 확인 문(#609, web-client-auth.md 2-2 12). 화면 11개가 같은 모양으로 쓴다.
// 확인의 끝은 셋: 로그인함(`in`) → 화면을 그린다, 401(`out`) → 웹 첫 주소로 replace, 확인 실패 → `failed`(그 화면의 오류 상태 + "다시 시도하기").
// 중단(문서가 내려감)은 `stayingHere()`가 거른다: 떠난 화면은 아무것도 하지 않는다.
// 기다림은 `run`이 직접 한다(`await` 한 번). 도우미를 더 겹치면 마이크로태스크가 늘어 목록 복귀 때 스크롤 복원이 먼저 일어난다.
import { untrack } from 'svelte';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { auth, recheckSession, releaseDeferredToast, setLeavingForAccount, settleSession } from '#lib/features/auth/index.js';
import { stayingHere } from './session-here';

interface GateOptions {
	/** 로그인했다고 확인된 뒤, 화면을 그리기 전에 할 일. false를 돌려주면 화면을 그리지 않는다(이미 다른 곳으로 보냈다) */
	onIn?: () => Promise<boolean | void> | boolean | void;
	/** 401이면 웹 첫 주소 대신 할 일. `retry`는 "다시 시도하기"로 온 길이다 */
	onOut?: (retry: boolean) => Promise<void> | void;
	/** 받아 둔 로그인이 있으면 처음부터 그린다(마당에서 돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544). 세션 확인은 그대로 돈다 */
	initialReady?: boolean;
	/**
	 * 화면을 그리는 사이 로그인한 계정이 바뀐 것을 알았을 때(#755, Q1-755a A). 기본 `seasons`: 문이 닫혀(`ready`가 거짓이 된다) 앞 계정의 화면을 그리지 않고 시즌 탭으로 replace.
	 * `stay`: 저장이 없는 보기 화면(시즌 탭·다이어리 목록·더보기)은 머문다. 위에 쌓인 시트 기록 칸을 돌아가 닫고, 문이 잠깐 닫혔다 열려 화면이 지금 계정으로 새로 만들어진다
	 * (그 화면이 연 계정에 묶인 쓰기 묶음도 새로 묶인다). 화면이 계정 id로 `{#key}`를 걸어 자료를 다시 받는 일은 그대로다
	 */
	onSwitch?: 'seasons' | 'stay';
}

/** 화면 위에 기록 한 칸을 더하는 `page.state` 키(app.d.ts). `yardFrom`·`manageFromYard`는 화면 자신의 기록 표시라 아니다 */
const OVERLAY_KEYS: ReadonlySet<string> = new Set(['stack', 'sheet', 'writer', 'login', 'code', 'confirm', 'reveal', 'contribute', 'answerPage', 'flip']);

/**
 * 계정이 바뀐 것을 안 화면이 시즌 탭으로 나가는 길(#755, Q1-755a A). 화면 위에 쌓인 시트·글쓰기 기록 칸을 하나씩 돌아간 뒤 시즌 탭으로 주소를 바꿔 넣는다.
 * 칸을 남기면 뒤로 가기가 앞 계정의 화면을 연다(명세 login-change-754 "뒤로 가도 앞 화면이 돌아오지 않는다").
 * 컴포넌트 안에서 만든다(효과 하나). 칸 하나를 돌아가면 `page.state`가 바뀌어 효과가 다시 돈다: popstate가 끝난 뒤를 보니 기다림 짐작이 없다.
 * 나가는 동안 "나갈까요?" 확인은 막지 않는다(`leavingForAccount`).
 */
export class AccountExit {
	#leaving = $state(false);
	/** 위 칸을 돌아가는가. 시트가 이 화면 자신의 기록 칸에 실려 있으면(`pushState`가 아니라 바꿔 넣은 상태) 돌아가지 않는다 */
	#pop = true;
	/** 시즌 탭으로 주소를 바꾸는 중 */
	#going = false;

	constructor() {
		// 화면이 사라지면 나가는 중 표시를 되돌린다(막지 않을 "나갈까요?" 확인이 계속 열려 있지 않게)
		$effect(() => () => setLeavingForAccount(false));
		$effect(() => {
			if (!this.#leaving) return;
			const stacked = this.#pop && Object.keys(page.state).some((k) => OVERLAY_KEYS.has(k));
			untrack(() => {
				if (stacked) {
					history.back();
					return;
				}
				// 주소를 바꾸는 동안에도 나가는 중이다: 앞 화면이 시트를 다시 그리지 않는다(`active`). 주소가 바뀌면 `page.state`가 바뀌어 효과가 또 돌므로 한 번만 보낸다
				if (this.#going) return;
				this.#going = true;
				void goto(resolve('/seasons'), { replaceState: true }).finally(() => {
					this.#going = false;
					this.#leaving = false;
					setLeavingForAccount(false);
					releaseDeferredToast();
				});
			});
		});
	}

	/** 나가는 중이다 */
	get active(): boolean {
		return this.#leaving;
	}

	start(pop = true): void {
		this.#pop = pop;
		setLeavingForAccount(true);
		this.#leaving = true;
	}
}

/**
 * `{#key}`에 거는 계정 값(#755). 다른 계정이 확인됐을 때만 바뀐다: 로그아웃으로 `userId`가 null이 될 때는 마지막 계정 값을 그대로 둔다.
 * 그래야 로그아웃에 화면을 새로 만들어 목록을 한 번 더 받고 401을 받는 일이 없다. 컴포넌트 안에서 만든다
 */
export class AccountKey {
	#last = $state<string | null>(auth.userId);

	constructor() {
		$effect.pre(() => {
			if (auth.userId !== null) this.#last = auth.userId;
		});
	}

	get value(): string | null {
		return auth.userId ?? this.#last;
	}
}

export class SessionGate {
	readonly #exit = new AccountExit();
	#open = $state(false);
	/** 문을 연 때의 계정. 화면을 그리는 동안 `auth.userId`가 이 값에서 달라지면 문은 닫힌 것으로 본다 */
	#account = $state<string | null>(null);
	/**
	 * 로그인이 확인되어 화면을 그린다. 계정이 바뀐 것을 안 순간 같은 읽기에서 거짓이 된다: 효과를 기다리지 않으므로
	 * 앞 계정의 화면이 새 계정의 자료로 한 번도 다시 그려지지 않는다(#755)
	 */
	get ready(): boolean {
		return this.#open && !this.#moved && !this.#settling;
	}
	set ready(value: boolean) {
		// 문이 닫힌 뒤 늦게 끝난 `run()`이 다시 열지 않는다(나가는 중)
		if (value && this.#exit.active) return;
		this.#open = value;
		this.#account = value && auth.status === 'in' ? auth.userId : null;
	}
	get #switched(): boolean {
		return this.#options.onSwitch !== 'stay' && this.#moved;
	}
	/** 문을 연 계정과 다른 계정이 확인됐다 */
	get #moved(): boolean {
		return this.#account !== null && auth.status === 'in' && auth.userId !== null && auth.userId !== this.#account;
	}
	/** `stay` 화면이 새 계정으로 다시 열리는 중: 위 시트 기록 칸을 돌아가는 동안 화면을 그리지 않는다 */
	#settling = $state(false);
	/** 세션 확인 실패: 화면은 자기 오류 상태를 그린다 */
	failed = $state(false);
	readonly #options: GateOptions;

	/** 컴포넌트 안에서 만든다(효과 둘을 건다) */
	constructor(options: GateOptions = {}) {
		this.#options = options;
		this.ready = options.initialReady ?? false;
		// 계정이 바뀐 것을 알았다(#755): 문을 닫고 시즌 탭으로 나간다
		$effect(() => {
			if (!this.#switched) return;
			untrack(() => {
				this.#open = false;
				this.#account = null;
				this.#exit.start();
			});
		});
		// 머무는 화면(#755): 계정이 바뀌면 위 시트를 닫고(기록 칸을 하나씩 돌아감) 지금 계정으로 새로 연다
		$effect(() => {
			if (this.#options.onSwitch !== 'stay' || !this.#open) return;
			// `#settling`은 이 효과가 쓰는 값이라 읽어도 의존으로 잡지 않는다(잡으면 기록 칸을 돌아가기 전에 효과가 또 돌아 두 칸을 돌아간다). 칸 하나를 돌아가면 `page.state`가 바뀌어 효과가 다시 돈다
			const settling = untrack(() => this.#settling);
			if (!settling && !this.#moved) return;
			const stacked = Object.keys(page.state).some((k) => OVERLAY_KEYS.has(k));
			untrack(() => {
				if (stacked) {
					this.#settling = true;
					history.back();
					return;
				}
				this.#account = auth.userId;
				this.#settling = false;
			});
		});
		// 오류 상태에서 늦은 401이 오면(20초 뒤 늦은 응답) 웹 첫 주소로(계약 12 "20초 뒤 늦은 응답의 화면")
		$effect(() => {
			if (this.failed && auth.status === 'out') void goto(resolve('/'), { replaceState: true, state: {} });
		});
		// 오류 상태에서 다른 탭이 로그인했다: 그 화면을 불러온다(flows 1-C "오류 상태 × 다른 탭에서 로그인")
		let seen = auth.tabLogins;
		$effect(() => {
			const n = auth.tabLogins;
			if (n === seen) return;
			seen = n;
			untrack(() => {
				if (this.failed && auth.status === 'in') void this.#decide(stayingHere(), false);
			});
		});
	}

	/** 화면을 열 때. `retry`면 앞 결과를 쓰지 않고 세션 확인부터 다시 한다("다시 시도하기") */
	async run(retry = false): Promise<void> {
		if (retry) this.failed = false;
		const here = stayingHere();
		await (retry ? recheckSession() : settleSession());
		if (!here()) return;
		const rest = this.#decide(here, retry);
		if (rest) await rest;
	}

	/** 기다림이 없는 갈래는 같은 마이크로태스크 안에서 끝낸다(목록 복귀 때 스크롤 복원보다 화면이 먼저 그려져야 한다) */
	#decide(here: () => boolean, retry: boolean): Promise<void> | void {
		if (auth.status === 'in') {
			this.failed = false;
			const onIn = this.#options.onIn;
			if (!onIn) {
				this.ready = true;
				return;
			}
			// 불러오는 사이 다른 계정이 확인됐다: 불러온 것은 앞 계정의 자료다. 열지 않고 지금 계정으로 나간다(시즌 탭) 또는 다시 연다(머무는 화면)(#755)
			const started = auth.userId;
			return (async () => {
				const go = await onIn();
				if (go === false || !here()) return;
				if (auth.status === 'in' && auth.userId !== null && auth.userId !== started) {
					if (this.#options.onSwitch === 'stay') return this.#decide(here, retry);
					this.#exit.start();
					return;
				}
				this.ready = true;
			})();
		}
		if (auth.status === 'out') {
			this.failed = false;
			return this.#options.onOut ? this.#options.onOut(retry) : goto(resolve('/'), { replaceState: true });
		}
		this.failed = true;
	}
}
