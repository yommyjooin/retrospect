// 로그인이 필요한 화면의 세션 확인 문(#609, web-client-auth.md 2-2 12). 화면 11개가 같은 모양으로 쓴다.
// 확인의 끝은 셋: 로그인함(`in`) → 화면을 그린다, 401(`out`) → 웹 첫 주소로 replace, 확인 실패 → `failed`(그 화면의 오류 상태 + "다시 시도하기").
// 중단(문서가 내려감)은 `stayingHere()`가 거른다: 떠난 화면은 아무것도 하지 않는다.
// 기다림은 `run`이 직접 한다(`await` 한 번). 도우미를 더 겹치면 마이크로태스크가 늘어 목록 복귀 때 스크롤 복원이 먼저 일어난다.
import { untrack } from 'svelte';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { auth, recheckSession, settleSession } from '#lib/features/auth/index.js';
import { stayingHere } from './session-here';

interface GateOptions {
	/** 로그인했다고 확인된 뒤, 화면을 그리기 전에 할 일. false를 돌려주면 화면을 그리지 않는다(이미 다른 곳으로 보냈다) */
	onIn?: () => Promise<boolean | void> | boolean | void;
	/** 401이면 웹 첫 주소 대신 할 일. `retry`는 "다시 시도하기"로 온 길이다 */
	onOut?: (retry: boolean) => Promise<void> | void;
	/** 받아 둔 로그인이 있으면 처음부터 그린다(마당에서 돌아온 화면이 보던 스크롤 자리를 잃지 않게, #544). 세션 확인은 그대로 돈다 */
	initialReady?: boolean;
}

export class SessionGate {
	/** 로그인이 확인되어 화면을 그린다 */
	ready = $state(false);
	/** 세션 확인 실패: 화면은 자기 오류 상태를 그린다 */
	failed = $state(false);
	readonly #options: GateOptions;

	/** 컴포넌트 안에서 만든다(효과 둘을 건다) */
	constructor(options: GateOptions = {}) {
		this.#options = options;
		this.ready = options.initialReady ?? false;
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
			return (async () => {
				const go = await onIn();
				if (go === false || !here()) return;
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
