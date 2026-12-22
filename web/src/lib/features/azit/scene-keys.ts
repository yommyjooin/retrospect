// 장면 "봄" 표시의 기기 키(flows 11 "첫 책장", 도착 장면 표, #489). 둘러보기 말풍선 키와 같은 규칙(web-client.md 3-5, `features/yard/bubbles.ts`).
// - 첫 책장: `seen:furniture-bookshelf`
// - 기념품 도착: `seen:keepsake-tree-{서울 해}`(오브제 × 해마다 하나)
// 장면이 뜰 때 적는다. 적지 못하면 장면을 띄우지 않는다. 로그아웃·계정 삭제 때 이 키들과 쓰기 안내 숨김 키(`bubble-hint.ts`)만 지운다(다른 seen:*는 남긴다).
import { getPlatform, type SeenKey } from '#lib/platform/index.js';
import { HINT_KEY } from './bubble-hint';
import { AZIT_TAB_ON } from './tab-switch';

const SHELF_KEY: SeenKey = 'seen:furniture-bookshelf';
const keepsakeKey = (objectType: string, year: number): SeenKey => `seen:keepsake-${objectType}-${year}`;

/** 서울 날짜의 해(계약 azits.md "기념품 해"). 서울은 UTC+9 고정이다 */
export const seoulYear = (iso: string): number => new Date(Date.parse(iso) + 9 * 3_600_000).getUTCFullYear();

/**
 * 키가 없으면 적고 true. 이미 있거나, 읽지·적지 못하면 false(장면을 띄우지 않는다).
 * 설정이 꺼져 있으면 저장소를 건드리지 않고 false.
 */
async function claim(key: SeenKey): Promise<boolean> {
	if (!AZIT_TAB_ON) return false;
	try {
		const storage = (await getPlatform()).storage;
		if ((await storage.get(key)) !== null) return false;
		await storage.set(key, { v: 1, seenAt: new Date().toISOString() });
		return true;
	} catch {
		return false;
	}
}

/** 첫 책장 장면을 띄워도 되는가(뜰 때 키를 적는다) */
export const claimShelfScene = (): Promise<boolean> => claim(SHELF_KEY);

/** 그 해 기념품 도착 장면을 띄워도 되는가(뜰 때 키를 적는다). 오브제는 12/25에 트리 하나다 */
export const claimKeepsakeScene = (year: number): Promise<boolean> => claim(keepsakeKey('tree', year));

/** 로그아웃·계정 삭제: 장면 봄 표시와 쓰기 안내 숨김(12-22 #691)만 지운다. 둘러보기·첫 진입 안내 같은 다른 seen:*는 남긴다 */
export async function clearSceneKeys(): Promise<void> {
	try {
		const storage = (await getPlatform()).storage;
		const keys = await storage.keys('seen:');
		for (const k of keys) {
			if (k === SHELF_KEY || k === HINT_KEY || k.startsWith('seen:keepsake-')) await storage.remove(k).catch(() => undefined);
		}
	} catch {
		// 저장소를 읽지 못하면 지울 것도 없다
	}
}
