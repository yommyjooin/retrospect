// 브라우저 기록 하나인 화면(이슈 #411, #409) 손잡이. 셀렉터는 역할·접근 가능한 이름·정한 문구만 쓴다(README "구현이 맞춰야 할 공개 이름").
// 가짜 API는 다른 폴더의 것을 그대로 쓴다(고치지 않는다): 공개 후는 ../read-sheet-login/helpers.ts installReadSheetApi(흐름 03 가짜 API + 로그인),
// 더보기는 ../more-logout/helpers.ts installMoreApi(nickname-change 가짜 API + 계약 모양 GET /auth/me).
import { expect, type Locator, type Page } from '@playwright/test';

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

export const pathOf = (page: Page) => new URL(page.url()).pathname;

/** 글이 정확히 text인 role=status(토스트) */
export const statusExactly = (p: Page, text: string) => p.getByRole('status').filter({ hasText: exactly(text) });

/**
 * 페이지보다 먼저 심는 감시: 상태 알림(role=status·alert, aria-live)에 글 text(앞뒤 빈칸 빼고 정확히)가 나타난 횟수를 센다.
 * - 한 번 = DOM 변화 한 묶음에서 그 글을 담은 노드가 알림 안에 새로 들어오거나 글이 바뀌어 알림 글이 text가 된 일.
 *   같은 알림 자리에 같은 토스트를 다시 그려도(노드를 새로 넣어도) 한 번 더 센다.
 * - 가장 안쪽 알림만 센다: 알림 상자(aria-live) 안의 role=status 하나는 한 번으로 센다(두 겹을 두 번 세지 않는다).
 * - 잠깐 떴다 사라진 토스트도 센다. 새로고침·주소 이동을 지나도 센 수가 남는다(테스트 쪽 함수로 보낸다).
 * name은 페이지에 심는 함수 이름(한 페이지에 감시를 둘 이상 심을 때 다르게).
 */
export async function watchStatusText(page: Page, name: string, text: string): Promise<() => number> {
	let seen = 0;
	await page.exposeBinding(name, (_source, n: number) => {
		seen += n;
	});
	await page.addInitScript(
		([bindingName, t]) => {
			const SELECTOR = '[role="status"], [role="alert"], [aria-live]';
			const has = (el: Element) => (el.textContent ?? '').trim() === t;
			/** 노드 n이 닿는 가장 안쪽 알림 가운데 글이 t인 것 */
			const regionsOf = (n: Node): Element[] => {
				const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement;
				if (!el || !(n.textContent ?? '').includes(t)) return [];
				const inside = [el, ...Array.from(el.querySelectorAll(SELECTOR))].filter(
					(c) => c.matches(SELECTOR) && has(c) && !Array.from(c.querySelectorAll(SELECTOR)).some(has)
				);
				if (inside.length > 0) return inside;
				const up = el.closest(SELECTOR);
				return up && has(up) ? [up] : [];
			};
			new MutationObserver((records) => {
				const hits = new Set<Element>();
				for (const rec of records) {
					const nodes = rec.type === 'childList' ? Array.from(rec.addedNodes) : [rec.target];
					for (const n of nodes) for (const r of regionsOf(n)) hits.add(r);
				}
				if (hits.size > 0) {
					(window as unknown as Record<string, (n: number) => void>)[bindingName]?.(hits.size);
				}
			}).observe(document, { childList: true, subtree: true, characterData: true });
		},
		[name, text] as const
	);
	return () => seen;
}

/** timeoutMs(실제 시간) 안에 loc이 한 번이라도 보이는가 */
export async function appearsWithin(loc: Locator, timeoutMs: number): Promise<boolean> {
	return loc
		.first()
		.waitFor({ state: 'visible', timeout: timeoutMs })
		.then(
			() => true,
			() => false
		);
}

/** 지금 주소가 기대한 경로가 될 때까지 */
export async function expectPath(page: Page, path: string): Promise<void> {
	await expect.poll(() => pathOf(page), `주소가 ${path}이다(지금 ${page.url()})`).toBe(path);
}

const DOC_MARK = '__heSameDocumentMark';

/**
 * 지금 문서(window)에 표시를 심는다. 같은 문서 안의 기록 이동(pushState 칸 사이 뒤로·앞으로, popstate)에는 남고,
 * 문서를 다시 불러오거나 다른 문서(bfcache로 돌아온 앞 문서 포함)로 가면 없다. 표시 값을 돌려준다.
 */
export async function markDocument(page: Page): Promise<string> {
	const mark = `doc-${Date.now()}-${Math.random()}`;
	await page.evaluate(
		([key, value]) => {
			(window as unknown as Record<string, string>)[key] = value;
		},
		[DOC_MARK, mark] as const
	);
	return mark;
}

/** markDocument로 심은 표시가 그대로다: 그 뒤의 이동이 같은 문서 안에서 일어났다(문서를 다시 불러오지 않았다) */
export async function expectSameDocument(page: Page, mark: string, when: string): Promise<void> {
	const now = await page.evaluate((key) => (window as unknown as Record<string, string | undefined>)[key] ?? null, DOC_MARK);
	expect(now, `${when}: 같은 문서 안에서 닫혔다(문서를 다시 불러오지 않았다, 지금 ${page.url()})`).toBe(mark);
}
