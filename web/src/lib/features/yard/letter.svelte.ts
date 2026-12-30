// 마당 봉투 줄을 누른 뒤의 기다림(#871, flows reading-together-871 10-10 "줄이 뜨는 때"·"기다리는 동안").
// 상태는 기다림 표 하나다. 누른 때의 로그인 표를 담아, 로그아웃·계정 바뀜 뒤에는 저절로 낡는다(열지 않고 눌린 모양도 풀린다).
// 다른 것을 열거나 떠나는 쪽은 그 자리에서 `cancel()`을 부른다. 시간으로 풀지 않는다.
import { loginTicket } from '#lib/features/auth/index.js';

export interface LetterDoors {
	/** 내 답 목록을 지금 계정으로 받아 두었다 */
	ready(): boolean;
	/** 답 목록을 받는다(이미 받는 중이면 그 끝을 기다린다) */
	receive(): Promise<unknown>;
	/** 방금 받기의 답 목록이 401이었다 */
	refused(): boolean;
	logout(): void;
	/** 받지 못했다: 토스트 + 다시 시도 */
	failed(): void;
	/** 글쓰기를 연다. 기다림 뒤마다 `alive()`를 보고 거짓이면 그만둔다 */
	open(alive: () => boolean): Promise<void>;
}

export class LetterWait {
	#token = $state.raw<{ readonly ticket: string } | null>(null);

	get busy(): boolean {
		return this.#token !== null && this.#token.ticket === loginTicket();
	}

	cancel(): void {
		this.#token = null;
	}

	/** 줄을 눌렀다. 이 계정의 기다림이 이미 있으면 아무것도 하지 않는다 */
	async press(doors: LetterDoors): Promise<void> {
		if (this.busy) return;
		const token = { ticket: loginTicket() };
		this.#token = token;
		const alive = () => this.#token === token && token.ticket === loginTicket();
		try {
			if (!doors.ready()) {
				await doors.receive();
				if (!alive()) return;
				if (doors.refused()) return doors.logout();
				if (!doors.ready()) return doors.failed();
			}
			await doors.open(alive);
		} finally {
			if (this.#token === token) this.#token = null;
		}
	}
}
