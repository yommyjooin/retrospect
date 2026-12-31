// 마당이 로그인한 계정에 따라 받는 값(시즌 요약, 내 답, 남의 답)을 한 곳에 둔다(#754, 설계 메모 9절).
// - 값마다 받을 때의 로그인 표(`loginTicket()`)를 붙여 둔다. 읽을 때 표가 지금과 다르면 로그인 전 모습(없음)을 준다.
//   그래서 앞 계정의 값은 비우는 코드 없이도 화면에 나오지 않는다.
// - 늦은 응답은 `#commit` 한 곳에서 버린다: 표가 지금과 다르거나, 더 늦게 보낸 요청이 있으면 쓰지 않는다. 부르는 쪽은 규칙을 모른다.
// - 쓰기(남기기·고치기·지우기) 요청은 `write()`로 감싼다: 보내기 직전에 글의 주인을 견주고, 응답이 올 때 표를 견준다.
// 서버를 부르는 함수는 만들 때 받는다(기능 폴더 경계: yard는 season·answer의 구현을 import하지 않는다).
import { loginTicket, markLoggedOut } from '#lib/features/auth/index.js';
import type { OwnAnswer, ReadAnswer, SeasonAnswers } from '#lib/features/answer/index.js';
import type { SeasonViewer, ViewerResult } from '#lib/features/season/index.js';

export type AnswersState = 'ready' | 'loading' | 'failed';

export interface YardLoaders {
	loadViewer(code: string): Promise<ViewerResult>;
	/** `onUnauthorized`: 받지 못한 까닭이 401이면 부른다 */
	loadMyAnswers(code: string, onUnauthorized?: () => void): Promise<OwnAnswer[] | null>;
	loadSeasonAnswers(code: string, onUnauthorized?: () => void): Promise<SeasonAnswers | null>;
}

interface Box {
	readonly ticket: string;
	readonly viewer: SeasonViewer | null;
	readonly myAnswers: OwnAnswer[];
	readonly readable: ReadAnswer[];
	readonly answersState: AnswersState;
	/** 이 표로 내 답 목록을 한 번이라도 받았다. `answersState`는 첫 목록이 오기 전에도 'ready'라 이것을 따로 둔다(#871) */
	readonly listed: boolean;
}

const empty = (ticket: string): Box => ({ ticket, viewer: null, myAnswers: [], readable: [], answersState: 'ready', listed: false });
/** 로그인 표가 다를 때 읽는 쪽이 보는 값: 로그인 전 모습 */
const NONE = empty('anon');

/** 쓰기 요청의 결과. stale이면 보낸 때와 응답 때 로그인 표가 다르다(sameAccount: 그래도 같은 계정이다) */
export type WriteResult<T> =
	| { readonly kind: 'done'; readonly value: T }
	| { readonly kind: 'stale'; readonly sameAccount: boolean }
	| { readonly kind: 'blocked' };

export class YardData {
	#box = $state.raw<Box>(NONE);
	#seq = 0;
	#latest: Promise<boolean> = Promise.resolve(false);
	/** 화면이 읽는다($derived): 받는 중인지 알려면 반응형이어야 한다(#293) */
	#inflight = $state.raw<{ readonly ticket: string; readonly promise: Promise<boolean> } | null>(null);
	/** 가장 늦게 나간 `refresh`의 순서 */
	#lastRefresh = 0;
	#lastSummary = $state<'ok' | 'offline' | 'not_found' | 'unauthorized' | null>(null);
	readonly #loaders: YardLoaders;

	constructor(loaders: YardLoaders) {
		this.#loaders = loaders;
	}

	#now(): Box {
		return this.#box.ticket === loginTicket() ? this.#box : NONE;
	}

	get viewer(): SeasonViewer | null {
		return this.#now().viewer;
	}
	get myAnswers(): OwnAnswer[] {
		return this.#now().myAnswers;
	}
	/**
	 * 읽을 수 있는 답. 내 답의 원본은 `myAnswers` 하나다: 받아 둔 목록의 내 답은 그 값으로 읽고(없어졌으면 빠진다), 새로 남긴 답은 뒤에 붙인다.
	 * 그래서 남기기·고치기·지우기는 `myAnswers`만 고치면 된다(#870)
	 */
	get readable(): ReadAnswer[] {
		const { readable, myAnswers } = this.#now();
		const kept = readable.flatMap((a): ReadAnswer[] => (a.isMine ? myAnswers.filter((m) => m.id === a.id) : [a]));
		return [...kept, ...myAnswers.filter((m) => !readable.some((a) => a.id === m.id))];
	}
	get answersState(): AnswersState {
		return this.#now().answersState;
	}

	/** 내 답 목록을 지금 계정으로 한 번이라도 받았다. 참일 때만 "내 답이 없다"를 믿는다. 다시 받는 중이거나 다시 받기가 실패해도 그대로다(#871) */
	get listed(): boolean {
		return this.#now().listed;
	}

	/** 마지막 답 목록 받기가 401이었던 로그인 표 */
	#refusedTicket: string | null = null;

	/** 지금 계정의 마지막 답 목록 받기가 401이었다 */
	get listRefused(): boolean {
		return this.#refusedTicket === loginTicket();
	}

	/** 지금 로그인 표 */
	ticket(): string {
		return loginTicket();
	}

	/** 마당이 사라졌다. 그 뒤에 온 응답은 화면을 옮기지 않는다 */
	#disposed = false;
	dispose(): void {
		this.#disposed = true;
	}

	/** 다른 마당으로 옮겼거나 처음부터 다시 연다: 앞서 나간 요청의 응답은 모두 버리고 값을 비운다 */
	reset(): void {
		this.#seq += 1;
		this.#box = empty(loginTicket());
	}

	/** 응답이 아직 쓸 만한가: 표가 같고 더 늦게 보낸 요청이 없다 */
	#live(ticket: string, seq: number): boolean {
		return ticket === loginTicket() && seq === this.#seq;
	}

	/** 값을 바꾸는 유일한 길. 표가 지금과 다르면 아무것도 하지 않는다 */
	#commit(ticket: string, change: (box: Box) => Partial<Box>): boolean {
		if (ticket !== loginTicket()) return false;
		const base = this.#box.ticket === ticket ? this.#box : empty(ticket);
		this.#box = { ...base, ...change(base), ticket };
		return true;
	}

	/** 부분 고침(남기기 성공 뒤 목록에 끼우기 등). 보낼 때의 표를 줘야 한다 */
	patch(ticket: string, change: (box: Readonly<Box>) => Partial<Omit<Box, 'ticket'>>): boolean {
		return this.#commit(ticket, change);
	}

	/** [질문] 칸을 다시 받는 중 */
	setLoading(): void {
		this.#commit(loginTicket(), () => ({ answersState: 'loading' }));
	}

	/**
	 * 요약과 내 답을 다시 받는다. 돌려주는 값: 이 계정의 요약을 받아 썼다(true). 못 받았거나 버려졌다(false). keep이면(해낸 뒤 새로 받기) 실패해도 지금 값을 둔다.
	 * 더 늦게 나간 요청이 있거나 그사이 로그인 표가 바뀌었으면 응답 전체를 버린다(상태 코드와 상관없이)
	 */
	refresh(code: string, opts: { revealed: boolean; keep?: boolean; join?: boolean }): Promise<boolean> {
		const ticket = loginTicket();
		// join: 같은 로그인 표로 이미 나간 요청이 있으면 새로 보내지 않고 그 끝을 기다린다(로그인 효과와 로그인 끝의 요청이 하나가 되게)
		if (opts.join === true && this.#inflight !== null && this.#inflight.ticket === ticket) return this.#inflight.promise;
		const run = this.#refresh(code, opts);
		this.#latest = run;
		const mine = { ticket, promise: run };
		this.#inflight = mine;
		const done = () => {
			if (this.#inflight === mine) this.#inflight = null;
		};
		void run.then(done, done);
		return run;
	}

	/** 마당 값을 받아 둔 계정의 id(로그인 전 값이면 null). 로그인이 바뀐 직후에도 앞 계정의 id다: 계정이 바뀌었나를 알 때 쓴다 */
	get accountId(): string | null {
		const t = this.#box.ticket;
		return t === 'anon' ? null : (t.split('|')[1] ?? null);
	}

	/** 이 마당의 값이 지금 로그인 표로 받은 것이 아니다(앞 계정 것이거나 아직 못 받았다). `$derived`·`$effect`가 추적한다 */
	get stale(): boolean {
		return this.#box.ticket !== loginTicket();
	}

	/** 마지막으로 쓴 `refresh`의 요약 결과. 못 받은 까닭을 화면이 가른다(끊김은 토스트, 404는 링크 오류 화면) */
	get lastSummary(): 'ok' | 'offline' | 'not_found' | 'unauthorized' | null {
		return this.#lastSummary;
	}

	/** 지금 로그인 표로 나간 `refresh`가 돌고 있다 */
	get loading(): boolean {
		return this.#inflight !== null && this.#inflight.ticket === loginTicket();
	}

	/** 더 늦게 나간 요청 때문에 버려졌으면 그 요청이 끝나기를 기다린다(진입이 지금 계정의 값으로 끝나게). 표가 바뀐 것이면 기다릴 것이 없다 */
	#joinLatest(ticket: string, seq: number): Promise<boolean> {
		return ticket === loginTicket() && this.#lastRefresh !== seq ? this.#latest : Promise.resolve(false);
	}

	async #refresh(code: string, opts: { revealed: boolean; keep?: boolean }): Promise<boolean> {
		const ticket = loginTicket();
		const seq = ++this.#seq;
		this.#lastRefresh = seq;
		if (ticket === 'anon') {
			this.#box = empty(ticket);
			return false;
		}
		const keep = opts.keep === true;
		const v = await this.#loaders.loadViewer(code);
		if (!this.#live(ticket, seq)) return this.#joinLatest(ticket, seq);
		this.#lastSummary = v.kind === 'ok' ? 'ok' : v.kind === 'offline' ? 'offline' : v.kind;
		if (v.kind === 'unauthorized') {
			markLoggedOut();
			return false;
		}
		if (v.kind !== 'ok') {
			// 요약을 못 받아도 마당은 그린다(로그인 전과 같은 모습). 내 답을 모르니 [질문] 칸은 불러오지 못함
			if (!keep) this.#commit(ticket, () => ({ answersState: 'failed' }));
			return false;
		}
		const viewer = v.value;
		this.#commit(ticket, () => ({ viewer }));
		const reads = opts.revealed && (viewer.isParticipant || viewer.isOwner);
		this.#refusedTicket = null;
		const refused = () => (this.#refusedTicket = ticket);
		if (reads) {
			// 공개 후 읽는 사람: 내 답과 남의 공개된 답을 한 번에(#201). 실패하면 읽기 시트에 Q7-19
			const all = await this.#loaders.loadSeasonAnswers(code, refused);
			if (!this.#live(ticket, seq)) return this.#joinLatest(ticket, seq);
			if (all !== null) this.#commit(ticket, () => ({ myAnswers: all.mine, readable: all.all, answersState: 'ready', listed: true }));
			else if (!keep) this.#commit(ticket, () => ({ answersState: 'failed' }));
			return true;
		}
		// 함께한 사람이 아니어도(나만 보는 답만 있어도) 로그인했으면 내 답을 받는다(answer_list_scope "mine", #420 P7)
		if (!viewer.isParticipant) this.#commit(ticket, () => ({ readable: [] }));
		const list = await this.#loaders.loadMyAnswers(code, refused);
		if (!this.#live(ticket, seq)) return this.#joinLatest(ticket, seq);
		if (list !== null) this.#commit(ticket, () => ({ myAnswers: list, answersState: 'ready', listed: true }));
		else if (!keep) this.#commit(ticket, () => ({ answersState: 'failed' }));
		return true;
	}

	/**
	 * 혼자 시즌 마당의 요약·내 답을 받아 놓는다(#431). 요약을 이미 받았다(summary). 요약을 못 받으면 내 답을 모르니 [질문] 칸은 불러오지 못함.
	 * 요약 응답의 표는 `ticket`(요약을 보내기 전에 잡은 값)이다
	 */
	async applySolo(
		code: string,
		ticket: string,
		summary: ViewerResult,
		base: SeasonViewer,
		revealed: boolean
	): Promise<void> {
		if (ticket !== loginTicket()) return;
		const seq = ++this.#seq;
		if (summary.kind !== 'ok') {
			this.#commit(ticket, (b) => ({ viewer: base, myAnswers: b.listed ? b.myAnswers : [], answersState: 'failed' }));
			return;
		}
		const sv = summary.value;
		// 요약이 알려 준 내 답 표시·함께한 사람 여부를 따른다. 혼자 시즌 주인도 답이 있으면 [질문] 칸이 "내 답"이다(#424)
		const viewer: SeasonViewer = {
			...base,
			isParticipant: sv.isParticipant,
			answered: sv.answered,
			hasNewAnswers: sv.hasNewAnswers,
			revealSeen: sv.revealSeen
		};
		this.#commit(ticket, () => ({ viewer }));
		this.#refusedTicket = null;
		const mineList = await this.#loaders.loadMyAnswers(code, () => (this.#refusedTicket = ticket));
		if (!this.#live(ticket, seq)) return;
		// 받지 못했으면 앞서 받아 안 내 답은 그대로 둔다
		this.#commit(ticket, (b) => ({
			myAnswers: mineList ?? (b.listed ? b.myAnswers : []),
			answersState: mineList === null ? 'failed' : 'ready',
			listed: b.listed || mineList !== null
		}));
		// 공개 뒤: 읽기 시트·넘겨보기가 쓰는 답 목록(주인은 내 답뿐이다)
		if (revealed && mineList !== null) {
			const all = await this.#loaders.loadSeasonAnswers(code);
			if (!this.#live(ticket, seq)) return;
			if (all !== null) this.#commit(ticket, () => ({ myAnswers: all.mine, readable: all.all }));
			else this.#commit(ticket, () => ({ answersState: 'failed' }));
		}
	}

	/**
	 * 쓰기 요청(남기기·고치기·나만 보기·지우기)을 보낸다. 보내기 직전에 `blocked()`가 참이면(글의 주인이 지금 계정이 아니다) 보내지 않는다.
	 * 응답이 올 때 로그인 표가 보낼 때와 다르면 결과를 `stale`로 돌려준다: 부르는 쪽은 화면·토스트·띠·이동을 하지 않는다.
	 * `checkedOut`: 이 결과가 계정 거절 뒤 확인이 로그인 전으로 끝났다는 뜻이다(#755). 로그인 표가 달라졌어도 `stale`이 아니라 그대로 돌려준다.
	 * 쓰기가 성공하면(`succeeded`, 기본은 항상) 그 전에 나간 읽기 응답은 버린다(방금 쓴 답이 사라지지 않는다)
	 */
	async write<T>(
		run: () => Promise<T>,
		opts: { blocked?: () => boolean; succeeded?: (value: T) => boolean; checkedOut?: (value: T) => boolean } = {}
	): Promise<WriteResult<T>> {
		if (opts.blocked?.() === true) return { kind: 'blocked' };
		const ticket = loginTicket();
		const value = await run();
		const now = loginTicket();
		// 떠난 마당의 쓰기가 끝났는데 로그인이 꺼져 있다: 결과는 버린다. 어디로 갈지는 `send()`가 이미 지금 화면에 맡겼다(계약 15)
		if (this.#disposed && ticket !== now && now === 'anon') return { kind: 'stale', sameAccount: false };
		// 계정 거절 뒤 세션 확인이 401로 끝나 이 탭이 로그인 전이 됐다(#755): 보낸 계정의 응답을 그대로 받는다. 9(로그인 시트)로 가는 줄이다
		if (ticket !== now && now === 'anon' && opts.checkedOut?.(value) === true) return { kind: 'done', value };
		if (ticket !== now) {
			// 같은 계정으로 다시 로그인했는가는 세대를 뺀 계정 id로 안다
			return { kind: 'stale', sameAccount: ticket !== 'anon' && now !== 'anon' && ticket.split('|')[1] === now.split('|')[1] };
		}
		// 성공이면 이 쓰기 전에 나간 읽기는 낡았다. 실패면 서버는 그대로라 읽기를 버리지 않는다
		if (opts.succeeded?.(value) ?? true) this.#seq += 1;
		return { kind: 'done', value };
	}
}
