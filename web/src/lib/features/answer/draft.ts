// 쓰던 글(web-client-parts.md 2절). 기기 저장은 platform.storage를 거친다(localStorage를 직접 쓰지 않는다).
// 저장 시점: 바뀌고 0.5초 뒤, 화면이 숨을 때 바로(lifecycle.onHide), 남기기 직전 바로(flush).
// 저장에 실패하면(저장 공간 없음) 메모리의 글로 계속한다. 화면에 알리지 않는다(2-3 추천).
import type { Draft, DraftKey, LifecycleAdapter, StorageAdapter } from '#lib/platform/index.js';

export const DRAFT_DEBOUNCE_MS = 500;
export const DRAFT_MAX_AGE_MS = 30 * 86_400_000;

/** edit: 내 답 고치기(#479)의 고치던 글. 같은 질문의 새 답 쓰던 글과 다른 칸이다(03 "새 답 쓰던 글과 따로"). 키는 `draft:{code}:{questionId}~edit`: 기기 저장소가 `:` 둘로 나뉜 키만 받아 `:`을 쓰지 않는다 */
export type DraftAt = { code: string; questionId: string; edit?: boolean };
export type DraftEdit = DraftAt & {
	body: string;
	ownerUserId: string | null;
	baseAnswerId: string | null;
	/** 불러온 고치기(#458): [불러와 고치기]로 연 고치기의 글 */
	loaded?: boolean;
};

/** 마지막으로 고친 때부터 30일이 지났다(깨진 날짜도 지난 것으로 본다) */
export function draftExpired(d: Draft, now = Date.now()): boolean {
	const at = Date.parse(d.updatedAt);
	return Number.isNaN(at) || now - at > DRAFT_MAX_AGE_MS;
}

export interface DraftStore {
	/** 글이 바뀔 때마다 부른다. 0.5초 뒤 저장한다. */
	edit(e: DraftEdit): void;
	/** 이 문서에서 그 칸의 글을 적었거나 입력칸에 채운 적이 있다(지운 뒤에는 아니다). 같은 탭에서 다시 여는 것은 새 방문이 아니다 */
	writtenHere(at: DraftAt): boolean;
	/** 저장된 글을 입력칸에 채웠다(새로고침으로 되살아난 고치던 글): 이 문서의 글이 된다 */
	markHere(at: DraftAt): void;
	/** 기다리는 저장을 바로 한다(남기기를 눌러 로그인 시트를 열기 직전). 실패해도 던지지 않는다. */
	flush(): Promise<void>;
	/** 메모리(저장 전 글 포함) → 기기 저장 순으로 찾는다. */
	load(at: DraftAt): Promise<Draft | null>;
	/** 남기기 성공(201) 뒤 그 글만 지운다. */
	discard(at: DraftAt): Promise<void>;
	/**
	 * 남긴 글의 저장분을 지운다(#454): 지우는 순간 기기에 있는 글이 `sent` 중 하나일 때만. 다른 탭이 그사이 쓴 글은 남기고, 이 탭의 옛 메모리는 잊는다.
	 * 이 탭에서 아직 기기에 적지 못한 새 글이 있으면 아무것도 지우지 않는다. `answerId`를 주면 다른 답에 이어 쓴 글은 남긴다. 앞뒤 공백은 떼고 견준다(서버가 다듬어 돌려주므로)
	 */
	discardSent(at: DraftAt, sent: string[], answerId?: string): Promise<void>;
	/** 로그아웃·계정 삭제: draft:*와 iconDraft를 모두 지운다. seen:*는 남긴다. */
	clearAll(): Promise<void>;
	/**
	 * 그 글에 이 계정을 붙인다(#458: 로그인 전에 쓴 글이 409로 임시 저장된 글이 될 때). 고친 때는 그대로라 30일을 다시 세지 않는다.
	 * 글이 없으면 아무것도 하지 않는다
	 */
	adopt(at: DraftAt, userId: string): Promise<void>;
	/** 로그인 성공: 주인이 null도 아니고 이 계정도 아닌 글을 지운다. 지운 글의 자리는 메모리에 적어 둔다(droppedByLogin). 던지지 않는다 */
	onLogin(userId: string): Promise<void>;
	/**
	 * 이 자리의 글이 방금 로그인 때 다른 계정의 글이라서 지워졌나(#757). 메모리에만 있다(기기에 저장하지 않는다).
	 * 메모리(`memory`, 불러온 글의 주인)에서 안 사실로 바로 답한다. 던지지 않고 기기 저장을 기다리지 않는다.
	 * 메모리가 빈 새 문서(카카오로 돌아옴)만 `fromStorage: true`로 기기 저장을 읽은 결과를 기다린다. 그 자리에 다시 쓰거나 지우면 사라진다
	 */
	droppedByLogin(at: DraftAt, opts?: { fromStorage?: boolean }): Promise<boolean>;
	/**
	 * 이 자리의 글의 주인을 메모리에서 바로 답한다(#754 보내기 직전 견주기). 계정 id, 주인이 없는 글은 null, 글이 없거나 비었으면 undefined.
	 * 기기 저장을 읽지 않는다: 이 탭이 불러오거나 쓴 글만 안다
	 */
	ownerOfDraft(at: DraftAt): string | null | undefined;
	/** 앱 시작 때: 30일 넘게 고치지 않은 글을 지운다. */
	purgeExpired(): Promise<void>;
	/** lifecycle 듣기와 타이머를 멈춘다. */
	dispose(): void;
}

const keyOf = (at: DraftAt): DraftKey => `draft:${at.code}:${at.questionId}${at.edit ? '~edit' : ''}`;

export function createDraftStore(deps: {
	storage: StorageAdapter;
	lifecycle: LifecycleAdapter;
}): DraftStore {
	const { storage, lifecycle } = deps;
	/** 이 탭에서 쓴 글. 저장에 실패해도 여기 남는다. */
	const memory = new Map<DraftKey, Draft>();
	const timers = new Map<DraftKey, ReturnType<typeof setTimeout>>();
	/** 메모리의 글을 아직 기기에 적지 못한 자리(저장 대기 또는 저장 실패) */
	const unsaved = new Set<DraftKey>();
	/** 마지막 로그인 때 다른 계정의 글이라 지운 자리(#757). 메모리에만 둔다 */
	let dropped = new Set<DraftKey>();
	/** 마지막 로그인 때 기기 저장을 읽어 다른 계정의 글을 찾는 일. 던지지 않는다(카카오로 돌아온 길만 기다린다) */
	let loginScan: Promise<void> = Promise.resolve();
	/** 기기 저장에서 불러온 글의 주인(#757). 이어 쓸 때 계정이 없어도(401 뒤) 그 글의 주인을 잇는다. 글을 지우면 잊는다 */
	const storedOwners = new Map<DraftKey, string>();

	const written = new Set<DraftKey>();
	const isBlank = (body: string): boolean => body.trim() === '';

	/**
	 * 이 글의 주인. 계정이 있으면 그 계정이다. 계정이 없으면(401 뒤) 앞 주인을 잇는다. 글이 비었으면 이어 갈 글이 없으니 주인도 없다(PM 12-25)
	 */
	function ownerOf(key: DraftKey, e: { ownerUserId: string | null; body: string }): string | null {
		if (e.ownerUserId !== null) {
			// 주인이 있는 비지 않은 글(메모리든 기기에서 불러온 글이든)의 주인은 다른 계정으로 다시 적지 않는다(#755, PM 12-26): 쓰는 중에 계정이 바뀐 글쓰기는 보낼 수 없다.
			// 글을 비우면 새로 쓴 사람의 글이다(#757)
			const held = memory.get(key);
			const keep = isBlank(e.body)
				? null
				: held !== undefined
					? isBlank(held.body)
						? null
						: held.ownerUserId
					: (storedOwners.get(key) ?? null);
			storedOwners.delete(key);
			return keep ?? e.ownerUserId;
		}
		// 이어 갈 글(앞 값)이 비었거나 지금 글이 비었으면 주인을 잇지 않는다: 새로 쓰는 글이다
		const prev = memory.get(key);
		if (isBlank(e.body) || (prev !== undefined && isBlank(prev.body))) {
			storedOwners.delete(key);
			return null;
		}
		return prev?.ownerUserId ?? storedOwners.get(key) ?? null;
	}

	async function save(key: DraftKey): Promise<void> {
		const t = timers.get(key);
		if (t !== undefined) clearTimeout(t);
		timers.delete(key);
		const draft = memory.get(key);
		if (!draft) return;
		try {
			await storage.set(key, draft);
			if (memory.get(key) === draft) unsaved.delete(key);
		} catch {
			// 저장 공간 없음 등. 메모리의 글로 계속한다.
		}
	}

	async function flush(): Promise<void> {
		await Promise.all([...timers.keys()].map((k) => save(k)));
	}

	function forget(key: DraftKey): void {
		written.delete(key);
		storedOwners.delete(key);
		const t = timers.get(key);
		if (t !== undefined) clearTimeout(t);
		timers.delete(key);
		memory.delete(key);
		unsaved.delete(key);
	}

	async function removeQuietly(key: DraftKey | 'iconDraft'): Promise<void> {
		try {
			await storage.remove(key);
		} catch {
			// 지우지 못해도 다음 시작 때 purgeExpired·onLogin이 다시 본다.
		}
	}

	async function storedDrafts(): Promise<[DraftKey, Draft | null][]> {
		const keys = (await storage.keys('draft:')) as DraftKey[];
		return Promise.all(
			keys.map(async (k): Promise<[DraftKey, Draft | null]> => [k, await storage.get(k).catch(() => null)])
		);
	}

	const stopHide = lifecycle.onHide(() => void flush());

	return {
		writtenHere: (at) => written.has(keyOf(at)),
		markHere: (at) => void written.add(keyOf(at)),
		edit(e) {
			const key = keyOf(e);
			written.add(key);
			dropped.delete(key);
			memory.set(key, {
				v: 1,
				body: e.body,
				updatedAt: new Date().toISOString(),
				// 세션이 끝난 뒤(401)에도 이 탭에서 이어 쓴 글은 처음 쓴 계정의 글이다. 로그인 전부터 쓴 글(주인 없음)은 그대로 주인이 없다
				ownerUserId: ownerOf(key, e),
				baseAnswerId: e.baseAnswerId,
				...(e.loaded ? { loaded: true } : {})
			});
			unsaved.add(key);
			const t = timers.get(key);
			if (t !== undefined) clearTimeout(t);
			timers.set(
				key,
				setTimeout(() => void save(key), DRAFT_DEBOUNCE_MS)
			);
		},
		flush,
		async load(at) {
			const key = keyOf(at);
			const mem = memory.get(key);
			if (mem) return mem;
			try {
				const d = await storage.get(key);
				// 빈 글의 주인은 잇지 않는다: 이어 갈 글이 아니다
				if (d?.ownerUserId && !isBlank(d.body)) storedOwners.set(key, d.ownerUserId);
				return d;
			} catch {
				return null;
			}
		},
		async discard(at) {
			const key = keyOf(at);
			dropped.delete(key);
			forget(key);
			await removeQuietly(key);
		},
		async discardSent(at, sent, answerId) {
			const key = keyOf(at);
			// 그사이 다른 답(지워지고 새로 생긴 답)의 글이 된 칸은 글이 같아도 남긴다
			const sameAnswer = (d: Draft) => answerId === undefined || d.baseAnswerId === null || d.baseAnswerId === answerId;
			const isSent = (d: Draft) => sameAnswer(d) && sent.some((b) => d.body.trim() === b.trim());
			let device: Draft | null;
			try {
				device = await storage.get(key);
			} catch {
				device = memory.get(key) ?? null; // 읽지 못하면 이 탭이 아는 글로 견준다
			}
			// 읽은 뒤에 본다: 읽는 사이 이 탭에서 쓴 글도 남긴다
			const mem = memory.get(key);
			if (mem && unsaved.has(key) && !isSent(mem)) return;
			if (device !== null && !isSent(device)) {
				forget(key); // 다른 탭의 글이다. 이 탭의 옛 글이 덮거나 대신 읽히지 않게 한다
				return;
			}
			dropped.delete(key);
			forget(key);
			await removeQuietly(key);
		},
		async clearAll() {
			dropped = new Set();
			storedOwners.clear();
			written.clear();
			for (const k of [...memory.keys()]) forget(k);
			const keys = (await storage.keys('draft:')) as DraftKey[];
			await Promise.all([...keys.map((k) => removeQuietly(k)), removeQuietly('iconDraft')]);
		},
		async adopt(at, userId) {
			const key = keyOf(at);
			const mem = memory.get(key);
			let d: Draft | null = mem ?? null;
			if (d === null) {
				try {
					d = await storage.get(key);
				} catch {
					d = null;
				}
			}
			if (d === null || d.ownerUserId === userId) return;
			const next: Draft = { ...d, ownerUserId: userId };
			if (mem) memory.set(key, next);
			try {
				await storage.set(key, next);
			} catch {
				// 저장 공간 없음 등. 메모리의 글로 계속한다.
			}
		},
		async onLogin(userId) {
			const foreignOwner = (owner: string | null | undefined) => typeof owner === 'string' && owner !== userId;
			// 빈 글은 다른 계정의 글로 치지 않는다(지울 글이 없다)
			const foreignDraft = (d: Draft) => !isBlank(d.body) && foreignOwner(d.ownerUserId);
			const now = new Set<DraftKey>();
			dropped = now;
			// 메모리에서 아는 것은 기기 저장을 기다리지 않고 바로 정한다(남기기가 저장소에 묶이지 않는다)
			const known: DraftKey[] = [];
			for (const [k, d] of [...memory]) {
				if (foreignDraft(d)) {
					forget(k);
					now.add(k);
					known.push(k);
				}
			}
			for (const [k, owner] of [...storedOwners]) {
				if (foreignOwner(owner)) {
					storedOwners.delete(k);
					now.add(k);
					known.push(k);
				}
			}
			// 기기에 있는 그 밖의 글: 읽고 적은 뒤에 지운다. 읽지 못하면 적을 것이 없다
			const found = (async (): Promise<DraftKey[]> => {
				try {
					const keys: DraftKey[] = [];
					for (const [k, d] of await storedDrafts()) {
						if (d !== null && foreignDraft(d)) {
							now.add(k);
							keys.push(k);
						}
					}
					return keys;
				} catch {
					return [];
				}
			})();
			loginScan = found.then(() => undefined);
			// 메모리로 이미 아는 글은 목록 읽기를 기다리지 않고 먼저 지운다
			const knownGone = Promise.all(known.map((k) => removeQuietly(k)));
			for (const k of await found) {
				storedOwners.delete(k);
				await removeQuietly(k);
			}
			await knownGone;
		},
		async droppedByLogin(at, opts) {
			const key = keyOf(at);
			if (dropped.has(key)) return true;
			// 메모리에서 안 것으로 답한다. 메모리가 비어 있는 길(카카오로 돌아온 새 문서)만 기기 저장을 읽은 결과를 기다린다
			if (opts?.fromStorage !== true) return false;
			await loginScan;
			return dropped.has(key);
		},
		ownerOfDraft(at) {
			const key = keyOf(at);
			const d = memory.get(key);
			if (d !== undefined) return isBlank(d.body) ? undefined : (d.ownerUserId ?? storedOwners.get(key) ?? null);
			return storedOwners.get(key);
		},
		async purgeExpired() {
			const now = Date.now();
			const old = (d: Draft | null) => d !== null && draftExpired(d, now);
			for (const [k, d] of await storedDrafts()) {
				if (old(d) && !memory.has(k)) await removeQuietly(k);
			}
		},
		dispose() {
			stopHide();
			for (const t of timers.values()) clearTimeout(t);
			timers.clear();
		}
	};
}
