// 가짜 비콘(#671, #787). 실제 비콘(beacon.min.js 2026.10.1, docs/ops/analytics.md "방식" 4)처럼
// 불러오기가 끝날 때와 탭이 숨을 때(문서를 떠날 때도 브라우저가 이 이벤트를 낸다) 그 순간의 location.pathname과 앞 문서를 보고한다.
// 보고는 네트워크로 보내지 않고 sessionStorage에 적는다: 문서를 떠날 때의 보고도 빠지지 않고, 진짜 Cloudflare로 나가는 요청이 없다.
import { expect, type Page, type Request } from '@playwright/test';
import { ALLOWED_PATHS } from './routes';

const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const REPORTS_KEY = '__test_beacon_reports';
const DOCS_KEY = '__test_documents';
const SCREEN_KEY = '__test_screen_at_beacon';

export interface Report {
	why: 'load' | 'hidden';
	location: string;
	referrer: string;
}

/** 가짜 비콘이 보고할 때 콘솔에 쓰는 글 */
export const REPORTED = '__test_beacon_reported';

const FAKE_BEACON = `(() => {
const report = (why) => {
	const all = JSON.parse(sessionStorage.getItem('${REPORTS_KEY}') ?? '[]');
	all.push({ why, location: location.pathname, referrer: document.referrer });
	sessionStorage.setItem('${REPORTS_KEY}', JSON.stringify(all));
	console.debug('${REPORTED}');
};
if (document.readyState === 'complete') report('load'); else window.addEventListener('load', () => report('load'));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') report('hidden'); }, true);
})();`;

export interface Beacon {
	/** 비콘 파일 요청(문서마다 하나) */
	requests: Request[];
	/** 비콘 파일 응답을 붙잡는다. 돌려준 함수를 부르면 놓는다 */
	hold: () => () => void;
}

/** 페이지를 열기 전에 부른다. 데모 빌드는 시험용 전역 __cwaToken이 있을 때만 비콘을 싣는다(docs/ops/analytics.md "방식" 7) */
export async function installBeacon(page: Page): Promise<Beacon> {
	const requests: Request[] = [];
	let gate: Promise<void> = Promise.resolve();
	await page.addInitScript(({ key, screenKey, src }) => {
		(globalThis as { __cwaToken?: string }).__cwaToken = 'e2e-token';
		if (window.top !== window) return;
		const docs = JSON.parse(sessionStorage.getItem(key) ?? '[]') as string[];
		docs.push(location.pathname);
		sessionStorage.setItem(key, JSON.stringify(docs));
		// 비콘 스크립트가 문서에 들어온 순간 로그인 화면이 보이는지 적는다
		const watch = new MutationObserver(() => {
			if (!document.querySelector(`script[src^="${src}"]`)) return;
			watch.disconnect();
			const shown = Array.from(document.querySelectorAll('button')).some(
				(b) => b.textContent?.trim() === '휴대폰 번호로 로그인' && b.getClientRects().length > 0
			);
			sessionStorage.setItem(screenKey, shown ? 'login' : 'other');
		});
		watch.observe(document, { childList: true, subtree: true });
	}, { key: DOCS_KEY, screenKey: SCREEN_KEY, src: BEACON });
	// Cloudflare로 가는 것은 모두 여기서 멈춘다
	await page.context().route(/^https:\/\/([^/]+\.)?cloudflareinsights\.com\//, async (route) => {
		if (route.request().url().split('?')[0] !== BEACON) return route.abort();
		requests.push(route.request());
		await gate;
		// 붙잡힌 동안 문서가 떠났으면 답할 곳이 없다
		await route.fulfill({ status: 200, contentType: 'text/javascript', body: FAKE_BEACON }).catch(() => undefined);
	});
	return {
		requests,
		hold: () => {
			let release = () => {};
			gate = new Promise((r) => (release = r));
			return release;
		}
	};
}

/** 읽는 사이 문서가 바뀌면 새 문서에서 다시 읽는다(적은 것은 탭에 남아 있다) */
async function readList<T>(page: Page, key: string): Promise<T[]> {
	for (;;) {
		try {
			return (await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k) ?? '[]') as unknown[], key)) as T[];
		} catch (e) {
			if (!(e instanceof Error) || !/Execution context was destroyed/.test(e.message)) throw e;
			await page.waitForLoadState('domcontentloaded');
		}
	}
}

export const reports = (page: Page) => readList<Report>(page, REPORTS_KEY);
/** 이 탭에서 새로 연 문서의 첫 경로(차례대로). 앱 안 이동은 늘리지 않는다 */
export const documents = async (page: Page) => (await readList<string>(page, DOCS_KEY)).map((p) => decodeURIComponent(p));
export const pathOf = (page: Page) => decodeURIComponent(new URL(page.url()).pathname);

/** 지금 문서에 비콘 스크립트가 있는가 */
const beaconInDocument = (page: Page) => page.locator(`script[src^="${BEACON}"]`).count();

/** 지금 문서가 비콘을 싣고 첫 보고까지 했다 */
export async function expectBeaconRan(page: Page, reportsBefore = 0): Promise<void> {
	await expect.poll(async () => (await reports(page)).length, '비콘의 첫 보고').toBeGreaterThan(reportsBefore);
	expect(await beaconInDocument(page)).toBe(1);
}

/** 요청이 가라앉은 뒤에도 지금 문서에 비콘이 없다 */
export async function expectNoBeaconHere(page: Page): Promise<void> {
	await page.waitForLoadState('networkidle');
	expect(await beaconInDocument(page), `${pathOf(page)} 문서에 비콘이 없다`).toBe(0);
}

/** 탭을 숨긴다(비콘이 있으면 이때 보고한다) */
export async function hideTab(page: Page): Promise<void> {
	await page.evaluate(() => {
		Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
		document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
	});
}

/** 비콘 스크립트가 들어온 순간의 화면. 비콘이 없었으면 null */
export const screenAtBeacon = (page: Page) => page.evaluate((k) => sessionStorage.getItem(k), SCREEN_KEY);

/** 지금까지의 모든 보고에서 경로와 우리 출처의 앞 문서가 목록에 있다. 다른 사이트의 앞 문서는 유입 경로라 막지 않는다 */
export async function expectOnlyListedPathsReported(page: Page): Promise<void> {
	const allowed: readonly string[] = ALLOWED_PATHS;
	const own = new URL(page.url()).origin;
	const closedReferrer = (referrer: string) => {
		if (referrer === '') return false;
		const url = new URL(referrer);
		return url.origin === own && !allowed.includes(url.pathname);
	};
	const leaked = (await reports(page)).filter((r) => !allowed.includes(r.location) || closedReferrer(r.referrer));
	expect(leaked, '목록에 없는 경로가 담긴 보고').toEqual([]);
}

/** 앱 안에 그 주소의 링크를 두고 누른다(앱 라우터가 받는 실제 링크 클릭) */
export async function clickAppLink(page: Page, path: string): Promise<void> {
	await page.evaluate((to) => {
		document.getElementById('test-app-link')?.remove();
		const a = document.createElement('a');
		a.href = to;
		a.id = 'test-app-link';
		a.textContent = '다른 화면';
		(document.querySelector('body > div') ?? document.body).appendChild(a);
		a.click();
	}, path);
}
