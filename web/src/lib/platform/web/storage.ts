import type { StorageAdapter, StorageKey } from '../types';
import { browserStore } from './safe-store';

const ALLOWED = /^(draft:[^:]+:[^:]+|seen:[^:]+|iconDraft|hasLoggedIn)$/;

function check(key: string): void {
	if (!ALLOWED.test(key)) throw new Error('storage: key not allowed');
}

/**
 * 웹 기기 저장: localStorage(web-client.md 3-1). 키는 draft:*, seen:*, iconDraft, hasLoggedIn(값은 참뿐)만 받는다.
 * 저장소를 읽을 수 없으면 이 문서의 메모리에만 둔다(safe-store.ts).
 * 타입이 먼저 막고, 실행 중에도 다른 키를 거절한다(토큰·번호·서버 데이터가 들어오지 않게).
 */
export function createWebStorage(store: Storage = browserStore(() => localStorage)): StorageAdapter {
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
			// 로그인 표시에는 계정·시각이 들어갈 자리가 없다(#120)
			if (key === 'hasLoggedIn' && value !== true) throw new Error('storage: value not allowed');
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
