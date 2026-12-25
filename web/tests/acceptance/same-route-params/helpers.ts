// 같은 라우트에서 주소 인자만 바뀔 때(#625)의 손잡이.
// 계약: docs/architecture/web-client-auth.md 2-2 "늦은 세션 확인" 12(세션 확인의 끝, 로그인이 필요한 화면)·15(떠난 화면의 늦은 401),
// 2-3 "`401 unauthorized`" 줄. flows 01-entry 12절 분기표 "떠난 화면이 보낸 요청의 늦은 `401`" 줄,
// 10-season-manage "주인이 관리 화면을 연 채 다른 기기에서 계정을 지움", 11-azit-diary 남의 아지트 경계 `401` 줄·다이어리 `401` 줄.
//
// 가짜 서버는 각 화면 폴더의 것(flow-04, diary, azit-visit)을 그대로 쓴다. 더하는 것은 page 길(page.route)뿐이다.
// 고정 시간 기다림은 쓰지 않는다. 순서는 붙잡기·놓기와 요청이 빌 때까지 기다리기(settle)로 정한다.
import { expect, type Page } from '@playwright/test';
import { API_ORIGIN } from '../flow-04/fake-api';

export { delayRequests, expectFirstAddress, type Delayed } from '../auth-check-failure/helpers';
export { settle, trackApi } from '../auth-late-check/helpers';

/** 지금 주소의 경로(URL 디코딩) */
export const pathname = (p: Page) => decodeURIComponent(new URL(p.url()).pathname);

/**
 * 앱 안에서(새로 고침 없이) `to`로 간다: 같은 출처 `<a>`를 붙이고 누른다. SvelteKit은 이 누르기를 가로채
 * 문서를 다시 불러오지 않고 옮긴다(앱 안 링크와 같은 길). 붙이기·누르기·떼기는 한 번의 evaluate 안에서 한다(#631).
 * 화면의 불러오기 요청이 붙잡혀 있어도 쓴다(요청이 빌 때까지 기다리지 않는다). 문서가 그대로인지 함께 본다.
 */
export async function appNavigate(page: Page, to: string): Promise<void> {
	await page.evaluate(() => {
		(window as unknown as { __sameDoc625?: boolean }).__sameDoc625 = true;
	});
	await page.evaluate((href) => {
		const host = document.querySelector('main') ?? document.body;
		const a = document.createElement('a');
		a.href = href;
		a.textContent = 'go-625';
		host.appendChild(a);
		a.click();
		a.remove();
	}, to);
	await expect.poll(() => pathname(page), { message: `앱 안 이동: ${to}` }).toBe(decodeURIComponent(to));
	await expectSameDocument(page);
}

/** appNavigate 뒤로 문서가 다시 불리지 않았다(앱 안 이동이었다) */
export async function expectSameDocument(page: Page): Promise<void> {
	expect(
		await page.evaluate(() => (window as unknown as { __sameDoc625?: boolean }).__sameDoc625),
		'문서를 다시 불러오지 않았다'
	).toBe(true);
}

/** 기기 뒤로·앞으로 가기를 여러 칸 한 번에(브라우저 뒤로 버튼을 길게 눌러 기록에서 고르기). 문서는 그대로다 */
export async function historyGo(page: Page, delta: number, to: string): Promise<void> {
	await page.evaluate((d) => history.go(d), delta);
	await expect.poll(() => pathname(page), { message: `기록 이동 ${delta}` }).toBe(decodeURIComponent(to));
	await expectSameDocument(page);
}

/** 화면에 보이는 글(innerText) */
export async function visibleText(page: Page): Promise<string> {
	return page.evaluate(() => document.body.innerText);
}

const matches = (text: string, x: string | RegExp) => (typeof x === 'string' ? text.includes(x) : x.test(text));

/** 이 글들이 지금 화면에 하나도 보이지 않는다 */
export async function expectNoneVisible(page: Page, list: readonly (string | RegExp)[], why: string): Promise<void> {
	const text = await visibleText(page);
	expect(
		list.filter((x) => matches(text, x)).map(String),
		why
	).toEqual([]);
}

/**
 * 이 탭의 API GET 요청을 차례로 적는다(경로 + 검색 줄, URL 디코딩). mark()로 자리를 잡고 since(m)로 그 뒤 것만 본다.
 * 같은 화면을 두 번 불러오지 않았는지 볼 때 쓴다.
 */
export function recordGets(page: Page): { mark: () => number; since: (m: number) => string[] } {
	const list: string[] = [];
	page.on('request', (r) => {
		const u = new URL(r.url());
		if (u.origin !== API_ORIGIN || r.method() !== 'GET') return;
		list.push(decodeURIComponent(u.pathname + u.search));
	});
	return { mark: () => list.length, since: (m) => list.slice(m) };
}

/** 두 번 이상 나온 요청 */
export function repeated(list: readonly string[]): string[] {
	const n = new Map<string, number>();
	for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
	return [...n].filter(([, c]) => c > 1).map(([x, c]) => `${x} ×${c}`);
}

/**
 * 화면에 한 번이라도 나온 글을 적는 감시(페이지보다 먼저 심는다). 주소와 함께 적는다.
 * 늦은 응답이 잠깐이라도 그려졌는지 본다(diary/accounts.ts textWatch와 같은 방법).
 */
export async function watchTexts(page: Page, texts: readonly string[]): Promise<void> {
	await page.addInitScript((list: readonly string[]) => {
		const seen: string[] = [];
		Object.defineProperty(window, '__seen625', { value: seen });
		const scan = () => {
			const t = document.body ? document.body.innerText : '';
			for (const x of list) if (t.includes(x)) seen.push(`${decodeURIComponent(location.pathname)} ${x}`);
		};
		new MutationObserver(scan).observe(document, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true
		});
		document.addEventListener('DOMContentLoaded', scan);
	}, texts);
}

/** watchTexts가 `path`에서 본 글 */
export async function seenOn(page: Page, path: string): Promise<string[]> {
	const all = await page.evaluate(() => (window as unknown as { __seen625: string[] }).__seen625.slice());
	const p = decodeURIComponent(path);
	return [...new Set(all.filter((x) => x.startsWith(`${p} `)))];
}
