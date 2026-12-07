import type { StorageAdapter, StorageKey } from '../types';

const ALLOWED = /^(draft:[^:]+:[^:]+|seen:[^:]+|iconDraft)$/;

function check(key: string): void {
	if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
}

/**
 * 웹 기기 저장: localStorage(web-client.md 3-1). 키는 draft:*, seen:*, iconDraft만 받는다.
 * 타입이 먼저 막고, 실행 중에도 다른 키를 거절한다(토큰·번호·서버 데이터가 들어오지 않게).
 */
export function createWebStorage(store: Storage = localStorage): StorageAdapter {
	return {
		// eslint-disable-next-line @typescript-eslint/require-await -- 앱 Preferences와 같은 비동기 인터페이스다.
		async get(key) {
			check(key);
			const raw = store.getItem(key);
			if (raw === null) return null;
			try {
				return JSON.parse(raw) as never;
			} catch {
				store.removeItem(key);
				return null;
			}
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
		async set(key, value) {
			check(key);
			store.setItem(key, JSON.stringify(value));
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
		async remove(key) {
			check(key);
			store.removeItem(key);
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
		async keys(prefix) {
			const out: StorageKey[] = [];
			for (let i = 0; i < store.length; i += 1) {
				const k = store.key(i);
				if (k !== null && k.startsWith(prefix) && ALLOWED.test(k)) out.push(k as StorageKey);
			}
			return out;
		}
	};
}
