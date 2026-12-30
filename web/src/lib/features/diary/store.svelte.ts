// 다이어리 화면이 두 곳(시즌 목록 화면 `/diary`, 시즌 안 화면 `/diary/{시즌 id}`)이라 받은 시즌을 한 곳에 둔다(flows 11절 "다이어리 두 단계").
// 서버가 먼저다: 여기 값은 `GET /me/diary`로 받은 것의 복사일 뿐이고, 동작의 결과는 서버 응답으로만 바꾼다.
// 다시 부르는 규칙(flows 11절 "다시 부르기", "더 불러온 묶음" B):
//  - 시즌 목록 화면으로 돌아올 때: 시즌 안에서 서버 상태를 바꾼 동작이나 다시 부름이 있었으면(`dirty`) 지금까지 받은 시즌 수 N만큼 처음부터 다시 받는다(받는 동안 옛 목록을 그리지 않고 점을 보인다, #714)
//    (limit = N을 20–50으로, 50 넘으면 next_cursor로 이어 받음). 없었으면 받은 목록을 그대로 보인다.
//  - 시즌 안 화면의 다시 부름: 처음부터 limit 50으로 받아 그 시즌 id를 찾고 찾으면 멈춘다.
import { SvelteMap } from 'svelte/reactivity';
import { listTicket, listTicketValid, type ListTicket } from '#lib/api/index.js';
import type { LoadFailure } from '#lib/ui/messages.js';
import { answerSends } from '#lib/features/answer/index.js';
import { onLogin, onLogout } from '#lib/features/auth/index.js';
import { loadDiaryPage } from './api';
import { mergeSeasons, patchAnswer, removeAnswer, type DiarySeason } from './model';

/** 한 번에 받는 묶음 수의 끝(계약 diary.md limit 1–50) */
const MIN_LIMIT = 20;
const MAX_LIMIT = 50;

export type Status = 'idle' | 'loading' | 'failed' | 'ready';
export type Settled = 'ok' | 'login' | 'failed';
export type SeasonFetch = 'found' | 'missing' | 'login' | 'failed';

class DiaryStore {
	seasons = $state<DiarySeason[]>([]);
	nextCursor = $state<string | null>(null);
	status = $state<Status>('idle');
	failure = $state<LoadFailure>('server');
	moreState = $state<'idle' | 'loading' | 'failed'>('idle');
	/** 사람이 누른 해 머리(키 → 펼침). 없는 키는 처음 규칙(shelf.ts `isOpen`) */
	toggled = $state<Record<string, boolean>>({});
	/** 시즌 안에서 서버 상태를 바꿨거나 다시 불렀다: 목록으로 돌아올 때 다시 받는다 */
	dirty = false;
	/** 목록을 그린 마지막 높이(px). 바꾼 뒤 다시 받는 동안 옛 목록 없이 이 높이를 비워 둔다 */
	listHeight = 0;
	/** 시즌 목록 화면에서 눌러 이 시즌 안 화면에 왔다(← 가 기록을 되돌려 보던 자리로 돌아간다). 길 이름 표시는 routes가 `setFromList`로 한다 */
	fromList = false;
	/** 시즌 안 화면에서 목록으로 가는 중이다: 목록이 받은 값을 그대로 쓴다 */
	reuse = false;
	/** 마당에서 돌아왔다(←·브라우저 뒤로): 이 시즌 안 화면이 이 시즌을 다시 받는다(flows 11 "마당 ← (12-17 #544)" 돌아온 화면). routes가 afterNavigate에서 켜고 화면이 받으면 끈다 */
	refreshOnReturn = $state(false);
	/** 답 동작 메뉴가 열려 있다(뒤로 가기는 메뉴만 닫는다, AnswerMenu) */
	menuOpen = false;
	/** 처음부터 다시 받을 때마다 올린다. 늦게 온 옛 응답을 버린다 */
	private generation = 0;
	/**
	 * 목록 캐시(#714, `api/list-cache.ts`): 지금 받은 목록을 받기 시작한 때의 표. 그 뒤로 비워지지도(로그아웃·401·답 쓰기 같은 바꾸는 요청) 세션이 바뀌지도 않았으면
	 * 다른 탭에 갔다 돌아와도 받은 목록을 바로 보이고 뒤에서 다시 받는다. 없으면 점을 보이고 처음부터 받는다.
	 */
	private ticket: ListTicket | null = null;
	/** 다이어리 밖(마당)에서 성공한 쓰기의 수와, 시즌마다 그것을 몇 번까지 안 때에 받았는지. 뒤진 시즌은 열 때 다시 받는다(#454) */
	private writes = $state(0);
	private readonly receivedAt = new SvelteMap<string, number>();

	/** 이 화면에 온 길이 시즌 목록 화면인가(routes가 afterNavigate에서 알린다. 시즌 안 화면 덩어리는 늦게 와서 스스로 알 수 없다) */
	setFromList(value: boolean): void {
		this.fromList = value;
	}

	reset(): void {
		this.generation += 1;
		this.ticket = null;
		this.receivedAt.clear();
		this.seasons = [];
		this.nextCursor = null;
		this.status = 'idle';
		this.moreState = 'idle';
		this.toggled = {};
		this.dirty = false;
		this.listHeight = 0;
		this.reuse = false;
		this.refreshOnReturn = false;
	}

	/** 다른 화면의 쓰기가 성공했다: 받아 둔 값은 옛 것일 수 있다 */
	outdate(): void {
		this.writes += 1;
		this.ticket = null;
	}

	outdated(id: string): boolean {
		return (this.receivedAt.get(id) ?? 0) < this.writes;
	}

	/** `at`: 요청을 보낼 때의 `writes`(응답을 기다리는 사이 성공한 쓰기는 담기지 않았을 수 있다) */
	private received(seasons: readonly DiarySeason[], at: number): void {
		for (const s of seasons) this.receivedAt.set(s.id, at);
	}

	season(id: string): DiarySeason | undefined {
		return this.seasons.find((s) => s.id === id);
	}

	/** 시즌 목록 화면이 열릴 때(컴포넌트 처음, 그리기 전): 돌아오는 길이면 받은 것을 쓰고, 아니면 처음부터 받는다 */
	enterList(): Promise<Settled> {
		if (this.reuse && this.status === 'ready') {
			this.reuse = false;
			// 시즌 안에서 바꾼 뒤에는 고치기 전 목록을 보이지 않고, 기다림 점 뒤에 새 목록을 보인다(flows 00 "이 탭에서 바꾼 뒤", #714)
			return this.dirty ? this.loadFirst(true, true) : Promise.resolve('ok');
		}
		this.reuse = false;
		// 목록 캐시: 받은 목록이 아직 믿을 만하면 보이는 채로 뒤에서 다시 받는다(실패해도 알리지 않는다)
		if (this.status === 'ready' && this.ticket !== null && listTicketValid(this.ticket)) return this.loadFirst(true);
		return this.loadFirst(false);
	}

	/**
	 * 처음부터 받는다. keep이면 지금 받은 시즌 수 N만큼 받고(20–50, 50 넘으면 next_cursor로 이어 받는다),
	 * 다 받은 뒤 한 번에 바꾼다(받는 동안 보이는 시즌 줄을 지우지 않는다, #425 C-414a)
	 */
	async loadFirst(keep: boolean, hide = false): Promise<Settled> {
		const gen = ++this.generation;
		const sent = listTicket();
		const at = this.writes;
		const want = keep ? this.seasons.length : 0;
		// hide: 받은 시즌 수만큼 다시 받되(keep) 그동안 목록을 그리지 않는다(점)
		if (!keep || hide) {
			this.status = 'loading';
			this.ticket = null;
		}
		this.moreState = 'idle';
		let res = await loadDiaryPage(null, keep ? Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, want)) : undefined);
		if (gen !== this.generation) return 'ok';
		let got: DiarySeason[] = res.kind === 'ok' ? res.seasons : [];
		while (res.kind === 'ok' && res.nextCursor !== null && got.length < want) {
			res = await loadDiaryPage(res.nextCursor, Math.min(MAX_LIMIT, Math.max(1, want - got.length)));
			if (gen !== this.generation) return 'ok';
			if (res.kind === 'ok') got = mergeSeasons(got, res.seasons);
		}
		if (res.kind === 'ok') {
			// 뒤에서 다시 받는 동안 목록을 바꾸는 요청이 있었다면 이 응답은 옛 값일 수 있다: 쓰지 않고 다음에 처음부터 받는다
			if (keep && !hide && !listTicketValid(sent)) {
				this.ticket = null;
				return 'ok';
			}
			this.received(got, at);
			this.seasons = mergeSeasons([], got);
			this.nextCursor = res.nextCursor;
			this.status = 'ready';
			this.dirty = false;
			this.ticket = sent;
			return 'ok';
		}
		if (res.kind === 'login') return 'login';
		if (!keep || hide) {
			this.failure = res.reason;
			this.status = 'failed';
		}
		return 'failed';
	}

	/** 목록 끝에서 다음 시즌들을 받는다 */
	async loadMore(): Promise<Settled> {
		if (this.nextCursor === null || this.moreState === 'loading') return 'ok';
		const gen = this.generation;
		this.moreState = 'loading';
		const at = this.writes;
		const res = await loadDiaryPage(this.nextCursor);
		if (gen !== this.generation) return 'ok';
		if (res.kind === 'ok') {
			this.received(res.seasons, at);
			this.seasons = mergeSeasons(this.seasons, res.seasons);
			this.nextCursor = res.nextCursor;
			this.moreState = 'idle';
			return 'ok';
		}
		this.moreState = res.kind === 'login' ? 'idle' : 'failed';
		return res.kind === 'login' ? 'login' : 'failed';
	}

	/**
	 * 시즌 안 화면이 그 시즌을 받는다(주소로 바로 엶, 또는 서버 거절 뒤 다시 부름).
	 * 처음부터 limit 50으로 받아 그 시즌 id를 찾고 찾으면 멈춘다. 이미 받은 목록에 그 시즌이 있으면 그 자리만 새 값으로 바꾼다.
	 * 목록에 없던 시즌이면 받은 것으로 목록을 새로 채운다(다음 쪽은 next_cursor).
	 */
	async fetchSeason(id: string, seen = false): Promise<SeasonFetch> {
		const gen = ++this.generation;
		this.moreState = 'idle';
		const had = this.season(id) !== undefined;
		const at = this.writes;
		// 아직 보이지 않은 낡은 시즌을 받는다: 옛 값은 그리지 않으니 처음 받을 때처럼 불러오는 중이고, 못 받으면 실패 모양이다. 이미 본 목록(`seen`)은 그대로 둔다
		const blank = !had || (!seen && this.outdated(id));
		if (blank && (had || this.status !== 'ready')) this.status = 'loading';
		let got: DiarySeason[] = [];
		let cursor: string | null = null;
		let found: DiarySeason | undefined;
		let next: string | null;
		for (;;) {
			const res = await loadDiaryPage(cursor, MAX_LIMIT);
			if (gen !== this.generation) return 'failed';
			if (res.kind === 'login') return 'login';
			if (res.kind === 'failed') {
				if (blank) {
					this.failure = res.reason;
					this.status = 'failed';
				}
				return 'failed';
			}
			got = mergeSeasons(got, res.seasons);
			next = res.nextCursor;
			found = got.find((s) => s.id === id);
			if (found || next === null) break;
			cursor = next;
		}
		this.dirty = true;
		this.received(had ? (found ? [found] : []) : got, at);
		if (had) {
			// 받은 목록에서 그 시즌만 바꾼다. 없어졌으면 목록에서도 뺀다
			this.seasons = found
				? this.seasons.map((s) => (s.id === id ? found : s))
				: this.seasons.filter((s) => s.id !== id);
		} else {
			this.seasons = got;
			this.nextCursor = next;
		}
		this.status = 'ready';
		return found ? 'found' : 'missing';
	}

	/** 고치기·나만 보기·다시 남기기가 성공한 값을 넣는다 */
	patch(answerId: string, value: { body: string; isPrivate: boolean }): void {
		this.seasons = patchAnswer(this.seasons, answerId, value);
		this.dirty = true;
	}

	/** 지운 답을 뺀다. 그 시즌의 마지막 답이면 시즌도 뺀다 */
	remove(answerId: string): void {
		this.seasons = removeAnswer(this.seasons, answerId);
		this.dirty = true;
	}

	/** 닫힘으로 바로 둔다(목록을 다시 받지 못해도 고칠 수 있는 채로 남지 않게) */
	markClosed(seasonId: string): void {
		this.seasons = this.seasons.map((s) => (s.id === seasonId ? { ...s, isClosed: true } : s));
	}

	/** 지난 시즌으로 바로 둔다(서버 409 season_past, 목록을 다시 받지 못해도 고칠 수 있는 채로 남지 않게, #293) */
	markPast(seasonId: string): void {
		this.seasons = this.seasons.map((s) => (s.id === seasonId ? { ...s, isPast: true } : s));
	}

	toggle(key: string, open: boolean): void {
		this.toggled = { ...this.toggled, [key]: open };
	}
}

export const diary = new DiaryStore();
// 마당에서 보낸 요청의 성공은 이 저장소를 고치지 않는다(다이어리 화면이 낸 요청은 그 화면이 값을 넣는다: `patchesDiary`)
answerSends.onDone((d) => {
	if (!(d.owner !== null && 'patchesDiary' in d.owner)) diary.outdate();
});

// 로그아웃·계정이 바뀐 로그인 때 받은 답을 비운다. 안 비우면 뒤로 가기로 앞 계정의 답이 서버 요청 없이 보인다(web-client-auth.md 2-2~2-4)
onLogout(() => diary.reset());
onLogin(() => diary.reset());
