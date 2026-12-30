// 시즌 안 화면(남의 아지트·다이어리, #568)의 답마다 한마디 상태 묶음.
// 목록 카드와 한 장 화면이 같은 상태를 쓴다(flows 11 "시즌 안 화면 공통" "부르는 때" 5·7). 쓰던 글은 상태(`CardComments.draft`)에 답마다 화면 메모리로만 있다.
// 이 묶음은 화면(컴포넌트)이 만들고 화면이 사라지면 같이 사라진다. 기기 저장소에는 아무것도 쓰지 않는다.
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { AccountBinding, CommentItemWire } from '#lib/api/index.js';
import { CardComments } from './comments.svelte';

export type ThreadTarget = {
	readonly id: string;
	/** 한마디를 부르는 답인가(flows 11 "한마디를 부르는 답"). 아니면 상태를 만들지 않는다 */
	readonly commentable: boolean;
	/** 내 답(다이어리): 남이 쓴 한마디에 숨기기 */
	readonly isMine: boolean;
};

export class SeasonThreads {
	private map = new SvelteMap<string, CardComments>();
	/** 한 번 부르기로 한 답. 다시 부르는 길은 `retryFailed`와 한 장의 "다시 시도하기"뿐이다 */
	private requested = new SvelteSet<string>();
	/** 미리보기 실패 줄의 "다시 시도하기"가 도는 중 */
	retrying = $state(false);

	constructor(
		private readonly notify: (text: string) => void,
		/** 이 화면을 연 계정(#755) */
		private readonly account: AccountBinding,
		/** 돌아온 화면이 남겨 둔 한마디(#544). 먼저 보이고, 화면 근처에 오면 한 번 다시 받는다 */
		private readonly initial?: ReadonlyMap<string, readonly CommentItemWire[]>
	) {}

	/** 답 목록이 바뀌었다: 새 답의 상태를 만들고 빠진 답의 상태(쓰던 글 포함)를 버린다 */
	sync(targets: readonly ThreadTarget[]): void {
		const keep = new SvelteSet<string>();
		for (const t of targets) {
			if (!t.commentable) continue;
			keep.add(t.id);
			if (!this.map.has(t.id)) {
				const c = new CardComments(t.id, t.isMine, this.notify, this.account);
				const kept = this.initial?.get(t.id);
				if (kept) {
					c.items = [...kept];
					c.status = 'ready';
				}
				this.map.set(t.id, c);
			}
		}
		for (const id of [...this.map.keys()]) if (!keep.has(id)) this.map.delete(id);
		for (const id of [...this.requested]) if (!keep.has(id)) this.requested.delete(id);
	}

	get(id: string): CardComments | null {
		return this.map.get(id) ?? null;
	}

	/** 한마디를 부르지 않은 답이면 한 번 부른다. 불러오는 중이거나 받은 답은 다시 부르지 않는다 */
	request(id: string): void {
		const t = this.map.get(id);
		if (!t || this.requested.has(id)) return;
		this.requested.add(id);
		void t.load();
	}

	/** 받아 둔 한마디(마당 길을 누를 때 남긴다, #544) */
	comments(): Map<string, CommentItemWire[]> {
		const out = new SvelteMap<string, CommentItemWire[]>();
		for (const [id, t] of this.map) if (t.status === 'ready') out.set(id, t.items);
		return out;
	}

	/** 불러오기 실패 상태인 답이 있다 */
	readonly failed = $derived([...this.map.values()].some((t) => t.status === 'failed'));

	/** 미리보기 실패 줄을 보이나: 실패한 답이 있거나 다시 부르는 중 */
	readonly showFailLine = $derived(this.failed || this.retrying);

	/** 실패한 답만 다시 부른다. 도는 중에는 다시 보내지 않는다 */
	async retryFailed(): Promise<void> {
		if (this.retrying) return;
		const failed = [...this.map.values()].filter((t) => t.status === 'failed');
		if (failed.length === 0) return;
		this.retrying = true;
		try {
			await Promise.all(failed.map((t) => t.load()));
		} finally {
			this.retrying = false;
		}
	}

	/** 지우기 확인 시트가 가리키는 한마디가 있는 답의 상태(화면에 하나) */
	deleting(): CardComments | null {
		for (const t of this.map.values()) if (t.deleting) return t;
		return null;
	}
}
