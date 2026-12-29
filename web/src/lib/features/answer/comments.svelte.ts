// 카드 하나의 한마디 상태(#481). 넘겨보기 카드마다 하나 만들고, 목록(카드 안)과 입력 줄(카드 밖)이 같이 쓴다.
// 서버 응답이 정한다: 목록은 서버가 준 것만, 숨김은 서버가 준 is_hidden(답 주인에게만 값)으로 가른다.
import type { AccountBinding, CommentItemWire } from '#lib/api/index.js';
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { auth, markLoggedOut, sessionEpoch } from '#lib/features/auth/index.js';
import { COMMENT_MAX, deleteComment, isBlankComment, loadComments, postComment, setCommentHidden, writeFailure, type WriteNote } from './comments';
import { messages } from './messages';

export type CommentsStatus = 'loading' | 'ready' | 'failed' | 'gone';

/** 최신순: created_at 내림차순, 같으면 id 내림차순(계약 comments GET과 같다) */
export function newestFirst(list: readonly CommentItemWire[]): CommentItemWire[] {
	return [...list].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/**
 * 세션이 끝났다(어느 한마디 요청이든 401): 웹 첫 주소로 한 번만 간다(앱의 다른 화면과 같은 길: markLoggedOut + goto('/')).
 * 토스트·문장 없음. 여러 요청이 함께 401을 받아도, 여러 카드가 있어도 이동은 한 번이다.
 */
/** 쓰기의 401이 로그인을 끈 것인가: `send()`가 껐거나, 그 쓰기가 기다린 계정 확인이 껐다 */
const endedBy = (res: { readonly error: string; readonly endedSession?: true }): boolean =>
	res.endedSession === true || res.error === 'account_changed';
let leaving = false;
/** 한마디 401로 웹 첫 주소로 가는 중이다. 마당은 그 이동을 기록 되돌리기로 덮지 않는다(계약 13) */
export const leavingForFirstAddress = (): boolean => leaving;
function leaveForFirstAddress(): void {
	if (leaving) return;
	leaving = true;
	markLoggedOut();
	void goto(resolve('/'), { replaceState: true }).finally(() => {
		leaving = false;
	});
}

export class CardComments {
	items = $state<CommentItemWire[]>([]);
	status = $state<CommentsStatus>('loading');
	/** 쓰기 성공 횟수: 목록이 새 한마디(맨 위)로 스크롤하는 신호 */
	sentTick = $state(0);
	/** 입력 줄 글. 쓰기에 실패하면 그대로 남는다 */
	draft = $state('');
	sending = $state(false);
	/** 입력 줄 위 오류 줄 */
	sendNote = $state<WriteNote | null>(null);
	/** 지우기 확인 시트가 가리키는 한마디 */
	deleting = $state<CommentItemWire | null>(null);
	deleteBusy = $state(false);
	/** 지우기 실패 한 문장(시트 안) */
	deleteError = $state<string | null>(null);
	/** "숨긴 한마디 보기"를 펼쳤는가 */
	showHidden = $state(false);
	/** 숨기기·다시 보이기가 도는 한마디 */
	busyId = $state<string | null>(null);

	constructor(
		readonly answerId: string,
		/** 내 답 카드인가(12-17): 남이 쓴 한마디에 숨기기·다시 보이기가 있다. 입력 줄은 어느 카드든 있다 */
		readonly isMine: boolean,
		private readonly notify: (text: string) => void,
		/** 이 화면을 연 계정(#755). 쓰기·지우기·숨기기는 이 계정으로 보낸다 */
		private readonly account: AccountBinding
	) {}

	/** 이 카드의 화면을 사람이 닫았다(넘겨보기 닫기). 있으면 401은 첫 주소 대신 이것을 부른다(계약 15, PM 12-30) */
	whenLeft: (() => void) | null = null;

	/** 보이는 목록: 답 주인에게는 숨기지 않은 것만, 그 밖에는 서버가 준 그대로 */
	readonly shown = $derived(this.items.filter((c) => c.is_hidden !== true));
	readonly hidden = $derived(this.items.filter((c) => c.is_hidden === true));
	readonly canSend = $derived(!this.sending && !isBlankComment(this.draft));

	/** 진행 중인 GET. 같은 답의 요청은 하나로 묶어 결과를 같이 쓴다(목록 "다시 시도하기"와 한 장 "다시 시도하기"가 겹쳐도 요청은 하나, #568) */
	private inflight: Promise<void> | null = null;

	load(): Promise<void> {
		this.inflight ??= this.fetch().finally(() => {
			this.inflight = null;
		});
		return this.inflight;
	}

	private async fetch(): Promise<void> {
		if (this.items.length === 0) this.status = 'loading';
		const epoch = sessionEpoch();
		const res = await loadComments(this.answerId);
		if (!res.ok) {
			if (res.error === 'stale_session') return;
			// 읽기의 401: 이 요청이 로그인을 끄는 때만 옮긴다. 이미 꺼져 있으면 끈 쪽이 화면을 맡았다
			if (res.status === 401) return this.expire(epoch, auth.status !== 'out');
			// 볼 수 없게 된 답(403·404): 받은 목록이 있었어도 지우고 한 줄만. 다시 시도 없음
			if (res.status === 403 || res.status === 404) {
				this.items = [];
				this.status = 'gone';
				return;
			}
			if (this.items.length === 0) this.status = 'failed';
			return;
		}
		this.items = newestFirst(res.data.items);
		this.status = 'ready';
	}

	setDraft(value: string): void {
		this.draft = value.length > COMMENT_MAX ? value.slice(0, COMMENT_MAX) : value;
		this.sendNote = null;
	}

	async send(): Promise<void> {
		if (!this.canSend) return;
		const text = this.draft;
		this.sending = true;
		this.sendNote = null;
		const epoch = sessionEpoch();
		const res = await postComment(this.answerId, text, this.account);
		this.sending = false;
		if (!res.ok) {
			if (res.error === 'stale_session') return;
			if (res.status === 401) return this.expire(epoch, endedBy(res));
			this.sendNote = writeFailure(res);
			return;
		}
		// 최신순(12-17): 새 한마디가 맨 위
		this.items = newestFirst([...this.items, res.data]);
		this.sentTick += 1;
		// 보내는 사이 더 쓴 글이 있으면 그 글은 남긴다
		if (this.draft === text) this.draft = '';
		this.notify(messages.commentWrote);
	}

	/**
	 * 401: 요청을 보낸 뒤 세션이 바뀌었으면(다시 로그인했거나 이미 로그아웃 처리됨) 옛 세션의 늦은 401이라 무시한다.
	 * `ended`: 이 요청이 로그인을 끈 것인가. 다른 요청·다른 탭이 먼저 껐으면 끈 쪽이 화면을 맡으므로 아무것도 하지 않는다(#755).
	 * 아니면 열린 지우기 시트를 닫고, 이 부품의 쓴 글·받은 한마디를 비운 뒤(방어용) 첫 주소로 간다.
	 */
	private expire(epoch: number, ended: boolean): void {
		if (epoch !== sessionEpoch() || !ended) return;
		if (this.whenLeft) return this.whenLeft();
		this.deleting = null;
		this.deleteError = null;
		this.draft = '';
		this.items = [];
		leaveForFirstAddress();
	}

	askDelete(item: CommentItemWire): void {
		this.deleting = item;
		this.deleteError = null;
	}

	cancelDelete(): void {
		if (this.deleteBusy) return;
		this.deleting = null;
		this.deleteError = null;
	}

	async confirmDelete(): Promise<void> {
		const target = this.deleting;
		if (!target || this.deleteBusy) return;
		this.deleteBusy = true;
		this.deleteError = null;
		const epoch = sessionEpoch();
		const res = await deleteComment(target.id, this.account);
		this.deleteBusy = false;
		if (!res.ok && res.error === 'stale_session') {
			// 옛 세션의 늦은 401: 아무것도 하지 않는다(#485 "무시"). 지우기 시트는 그대로
			return;
		}
		if (!res.ok && res.status === 401) return this.expire(epoch, endedBy(res));
		// 이미 지워진 한마디(404)도 목록에서 뺀다
		if (!res.ok && res.status !== 404) {
			this.deleteError = messages.deleteCommentFailed;
			return;
		}
		this.items = this.items.filter((c) => c.id !== target.id);
		this.deleting = null;
	}

	async setHidden(item: CommentItemWire, hidden: boolean): Promise<void> {
		if (this.busyId !== null) return;
		this.busyId = item.id;
		const epoch = sessionEpoch();
		const res = await setCommentHidden(item.id, hidden, this.account);
		this.busyId = null;
		if (!res.ok) {
			if (res.error === 'stale_session') return;
			if (res.status === 401) return this.expire(epoch, endedBy(res));
			this.notify(hidden ? messages.hideFailed : messages.unhideFailed);
			return;
		}
		// 다시 보이게 한 한마디는 쓴 시각의 자리로 돌아간다
		this.items = newestFirst(this.items.map((c) => (c.id === item.id ? res.data : c)));
		// 숨긴 것이 하나도 없으면 "숨긴 한마디 보기"가 사라지므로 펼침도 접는다
		if (!this.items.some((c) => c.is_hidden === true)) this.showHidden = false;
	}
}
