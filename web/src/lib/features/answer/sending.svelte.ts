// 보내는 요청의 목록(#454). "보내는 중"은 값 하나가 아니라 나가 있는 요청의 목록에서 키마다 파생한다.
// 요청 하나가 항목 하나를 만들고 자기 항목만 바꾸고 지운다: 늦게 누른 요청이 앞 요청의 막음을 덮거나 풀 수 없다.
// 목록은 앱에 하나다(`answerSends`): 마당과 다이어리가 함께 쓴다. 화면을 떠났다 돌아와도, 다른 화면에서 같은 답을 눌러도 같은 목록이 막는다.
import { SvelteSet } from 'svelte/reactivity';
import { loginTicket } from '#lib/features/auth/index.js';

export type SendKind = string;

/** 항목의 키: 답이 있으면 답 id, 아직 없으면(새 답) 질문 id. 마당과 다이어리가 같은 답을 같은 키로 부른다 */
export function answerKey(answerId: string | null | undefined, questionId: string): string {
	return answerId ? `a:${answerId}` : `q:${questionId}`;
}

type Entry = {
	readonly id: number;
	readonly key: string;
	readonly kind: SendKind;
	readonly sent: boolean;
	/** 항목이 든 로그인 표. 다른 계정의 항목은 지금 계정의 화면을 막지 않는다 */
	readonly ticket: string;
	readonly owner: object | null;
};

/** 성공한 요청의 알림: 요청을 낸 화면이 이미 떠났을 수 있어, 지금 화면이 열려 있는 글쓰기를 닫고 목록을 맞추는 데 쓴다 */
export type SendDone = { readonly n: number; readonly key: string; readonly ticket: string; readonly owner: object | null };

/** 서버가 거절한 요청의 알림. 떠난 화면이 낸 요청의 거절을 지금 화면이 열려 있는 글쓰기·시즌 모양에 맞추는 데 쓴다 */
export type SendRefused = SendDone & { readonly error: string };

/** 요청 하나가 들고 다니는 것: 자기 키, 누른 때의 로그인 표, 항목을 바꾸고 지우는 길 */
export type Send = {
	readonly key: string;
	readonly kind: SendKind;
	/** 항목이 든 로그인 표(`loginTicket()`). 응답이 올 때 지금 표와 다르면 앞 계정의 응답이다 */
	readonly ticket: string;
	/** 요청이 서버로 나갔다(응답·20초를 기다리는 중). 보내기 전 기다림은 아니다 */
	leave(): void;
	/** 응답이 왔다: 서버로 나가 있지 않다. 항목은 남는다(성공 뒤 글쓰기가 닫힐 때까지 다시 눌리지 않게) */
	arrived(): void;
	/** 자기 항목을 지운다 */
	end(): void;
	/** 로그인이 끝나 요청을 보내려는 때: 항목의 표를 지금 표로 맞춘다(누른 때는 로그인 전이었다) */
	rebind(): void;
	/** 성공했다고 알린다(항목은 그대로). 다른 화면이 연 같은 답의 글쓰기를 닫게 한다 */
	succeeded(): void;
	/** 서버가 `error`로 거절했다고 알린다 */
	refused(error: string): void;
	/** 지금 로그인 표가 항목의 표와 같다 */
	sameLogin(): boolean;
};

export class SendLedger {
	#items = $state.raw<readonly Entry[]>([]);
	#done = $state.raw<SendDone | null>(null);
	#refused = $state.raw<SendRefused | null>(null);
	/** 서버로 나갔고 성공하지 않은 키(이 문서 안에서만) */
	#unsettled = new SvelteSet<string>();
	#seq = 0;
	#listeners: ((d: SendDone) => void)[] = [];

	/** 성공 알림을 화면 밖(받아 둔 목록의 저장소)에서 듣는다. 화면은 효과에서 `done`을 읽는다 */
	onDone(listener: (d: SendDone) => void): () => void {
		this.#listeners = [...this.#listeners, listener];
		return () => void (this.#listeners = this.#listeners.filter((l) => l !== listener));
	}

	begin(key: string, kind: SendKind, owner: object | null = null): Send {
		const id = (this.#seq += 1);
		// 항목을 지운 뒤에도(`end` 뒤의 `succeeded`·`sameLogin`) 마지막 표를 안다
		let ticket = loginTicket();
		this.#items = [...this.#items, { id, key, kind, sent: false, ticket, owner }];
		const set = (patch: Partial<Entry>) => {
			this.#items = this.#items.map((e) => (e.id === id ? { ...e, ...patch } : e));
		};
		return {
			key,
			kind,
			get ticket() {
				return ticket;
			},
			leave: () => {
				this.#unsettled.add(key);
				set({ sent: true });
			},
			arrived: () => set({ sent: false }),
			end: () => {
				this.#items = this.#items.filter((e) => e.id !== id);
			},
			rebind: () => {
				ticket = loginTicket();
				set({ ticket });
			},
			succeeded: () => {
				const done = { n: (this.#done?.n ?? 0) + 1, key, ticket, owner };
				this.#unsettled.delete(key);
				this.#done = done;
				for (const l of this.#listeners) l(done);
			},
			refused: (error) => {
				this.#refused = { n: (this.#refused?.n ?? 0) + 1, key, ticket, owner, error };
			},
			sameLogin: () => loginTicket() === ticket
		};
	}

	/** 지금 계정의 항목인가. 로그인 전에 누른 항목('anon')은 그 누름이 로그인을 기다리는 중이라 지금 계정의 것으로 센다 */
	#counts(e: Entry): boolean {
		return e.ticket === 'anon' || e.ticket === loginTicket();
	}

	/** 그 키로 보내는 중(보내기 전 기다림 포함)인 요청이 있다 */
	busy(key: string | null | undefined): boolean {
		return key != null && this.#items.some((e) => e.key === key && this.#counts(e));
	}
	/** 그 키의 요청이 서버로 나가 응답을 기다린다 */
	sending(key: string | null | undefined): boolean {
		return key != null && this.#items.some((e) => e.key === key && e.sent && this.#counts(e));
	}
	/** 그 키의 가장 나중 요청의 종류 */
	kind(key: string | null | undefined): SendKind | null {
		if (key == null) return null;
		for (let i = this.#items.length - 1; i >= 0; i -= 1) {
			const e = this.#items[i]!;
			if (e.key === key && this.#counts(e)) return e.kind;
		}
		return null;
	}
	get any(): boolean {
		return this.#items.some((e) => this.#counts(e));
	}
	/** 그 키로 보낸 글이 아직 남긴 글이 되지 않았다(보내는 중이거나 거절·실패). 그 고치던 글은 다시 열 때 지우지 않는다 */
	unsettled(key: string): boolean {
		return this.#unsettled.has(key);
	}
	get refused(): SendRefused | null {
		return this.#refused;
	}
	/** 가장 나중에 성공한 요청(없으면 `null`). `n`이 늘 때마다 새 알림이다 */
	get done(): SendDone | null {
		return this.#done;
	}
}

/** 앱에 하나인 목록 */
export const answerSends = new SendLedger();
