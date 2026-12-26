// 보내는 요청의 목록(#454). "보내는 중"은 값 하나가 아니라 나가 있는 요청의 목록에서 키(질문 id·답 id)마다 파생한다.
// 요청 하나가 항목 하나를 만들고 자기 항목만 바꾸고 지운다: 늦게 누른 요청이 앞 요청의 막음을 덮거나 풀 수 없다.
// 마당(키 = 질문 id)과 다이어리(키 = 답 id)가 같은 클래스를 쓴다.
import { loginTicket } from '#lib/features/auth/index.js';

export type SendKind = string;

type Entry = { readonly id: number; readonly key: string; readonly kind: SendKind; readonly sent: boolean };

/** 요청 하나가 들고 다니는 것: 자기 키, 누른 때의 로그인 표, 항목을 바꾸고 지우는 길 */
export type Send = {
	readonly key: string;
	readonly kind: SendKind;
	/** 누른 때의 로그인 표(`loginTicket()`). 응답이 올 때 지금 표와 다르면 앞 계정의 응답이다 */
	readonly ticket: string;
	/** 요청이 서버로 나갔다(응답·20초를 기다리는 중). 보내기 전 기다림은 아니다 */
	leave(): void;
	/** 응답이 왔다: 서버로 나가 있지 않다. 항목은 남는다(성공 뒤 글쓰기가 닫힐 때까지 다시 눌리지 않게) */
	arrived(): void;
	/** 자기 항목을 지운다 */
	end(): void;
	/** 지금 로그인 표가 누른 때와 같다 */
	sameLogin(): boolean;
};

export class SendLedger {
	#items = $state.raw<readonly Entry[]>([]);
	#seq = 0;

	begin(key: string, kind: SendKind): Send {
		const id = (this.#seq += 1);
		const ticket = loginTicket();
		this.#items = [...this.#items, { id, key, kind, sent: false }];
		const set = (sent: boolean) => {
			this.#items = this.#items.map((e) => (e.id === id ? { ...e, sent } : e));
		};
		return {
			key,
			kind,
			ticket,
			leave: () => set(true),
			arrived: () => set(false),
			end: () => {
				this.#items = this.#items.filter((e) => e.id !== id);
			},
			sameLogin: () => loginTicket() === ticket
		};
	}

	/** 그 키로 보내는 중(보내기 전 기다림 포함)인 요청이 있다 */
	busy(key: string | null | undefined): boolean {
		return key != null && this.#items.some((e) => e.key === key);
	}
	/** 그 키의 요청이 서버로 나가 응답을 기다린다 */
	sending(key: string | null | undefined): boolean {
		return key != null && this.#items.some((e) => e.key === key && e.sent);
	}
	/** 그 키의 가장 나중 요청의 종류 */
	kind(key: string | null | undefined): SendKind | null {
		if (key == null) return null;
		for (let i = this.#items.length - 1; i >= 0; i -= 1) if (this.#items[i]!.key === key) return this.#items[i]!.kind;
		return null;
	}
	get any(): boolean {
		return this.#items.length > 0;
	}
}
