// 진짜 새로고침(#744). page.clock은 performance를 가짜로 바꾸고, 가짜 getEntriesByType은 빈 목록이다.
// 그러면 웹은 새로고침을 새 방문으로 읽어 열려 있던 것을 다시 열지 않는다. 시험이 진짜 브라우저와 다른 길을 본다.
// 그래서 시계를 깔기 전의 performance를 잡아 두고 getEntriesByType만 돌려놓는다. 시각(performance.now)은 가짜 그대로다.
import { expect, type BrowserContext, type Page } from "@playwright/test";

type Kept = Window & { __realPerformance?: Performance };

/** 시계를 까는 도우미(openTab 등)보다 먼저 부른다 */
export async function keepRealPerformance(
  context: BrowserContext,
): Promise<void> {
  await context.addInitScript(() => {
    (window as Kept).__realPerformance = performance;
  });
}

/** 시계를 깐 뒤, 페이지를 열기 전에 부른다 */
export async function restoreNavigationType(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const real = (window as Kept).__realPerformance;
    if (!real || real === performance) return;
    Object.defineProperty(performance, "getEntriesByType", {
      configurable: true,
      value: (type: string) => real.getEntriesByType(type),
    });
  });
}

/** 새로고침하고, 페이지도 그것을 새로고침으로 읽는지 확인한다 */
export async function realReload(page: Page): Promise<void> {
  await page.reload();
  expect(
    await page.evaluate(
      () => performance.getEntriesByType("navigation")[0]?.type,
    ),
    "페이지가 새로고침으로 읽는다",
  ).toBe("reload");
}
