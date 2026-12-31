import type { KakaoReturn, TabStorageAdapter } from '../types';
import { browserStore } from './safe-store';

const ACTIONS = new Set(['hang', 'login', 'create', 'account_delete']);
const FIELDS = new Set(['v', 'action', 'from', 'code', 'questionId', 'sent', 'account']);

/** 시작한 곳 경로: 같은 출처의 '/'로 시작하는 경로만(//host, 쿼리·조각, 공백 없음) */
export function isLocalPath(v: unknown): v is string {
	return typeof v === 'string' && /^\/(?!\/)[^?#\s\\]*$/.test(v) && v.length <= 512;
}

/** 모양이 맞는 값만 KakaoReturn으로 본다. 다른 칸(토큰·번호·본문 등)이 있으면 받지 않는다 */
export function isKakaoReturn(v: unknown): v is KakaoReturn {
	if (typeof v !== 'object' || v === null) return false;
	const o = v as Record<string, unknown>;
	if (Object.keys(o).some((k) => !FIELDS.has(k))) return false;
	if (o.v !== 1 || typeof o.action !== 'string' || !ACTIONS.has(o.action) || !isLocalPath(o.from)) return false;
	if (o.code !== undefined && (typeof o.code !== 'string' || !/^[0-9A-Z-]{1,16}$/.test(o.code))) return false;
	if (o.questionId !== undefined && (typeof o.questionId !== 'string' || o.questionId.length > 64)) return false;
	if (o.sent !== undefined && typeof o.sent !== 'boolean') return false;
	// 계정 id(UUID 모양)만. 계정 삭제 다시 확인에서만 둔다(#755)
	if (o.account !== undefined && (o.action !== 'account_delete' || typeof o.account !== 'string' || !/^[0-9a-fA-F-]{8,64}$/.test(o.account)))
		return false;
	return true;
}

/**
 * 웹 탭 저장: sessionStorage(이 탭만, 탭을 닫으면 사라진다). 키는 kakaoReturn 하나다(web-client.md 3-3 카카오).
 * 실행 중에도 다른 키와 모양이 다른 값을 거절한다(토큰·번호·글 본문이 들어오지 않게).
 */
export function createWebTab(store: Storage = browserStore(() => sessionStorage)): TabStorageAdapter {
	const check = (key: string) => {
		if (key !== 'kakaoReturn') throw new Error('tab: key not allowed');
	};
	return {
		// eslint-disable-next-line @typescript-eslint/require-await -- 기기 저장과 같은 비동기 인터페이스다.
		async get(key) {
			check(key);
			const raw = store.getItem(key);
			if (raw === null) return null;
			try {
				const v: unknown = JSON.parse(raw);
				if (isKakaoReturn(v)) return v;
			} catch {
				// 깨진 값은 아래에서 지운다
			}
			store.removeItem(key);
			return null;
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
		async set(key, value) {
			check(key);
			if (!isKakaoReturn(value)) throw new Error('tab: value not allowed');
			store.setItem(key, JSON.stringify(value));
		},
		// eslint-disable-next-line @typescript-eslint/require-await -- 위와 같다.
		async remove(key) {
			check(key);
			store.removeItem(key);
		}
	};
}
