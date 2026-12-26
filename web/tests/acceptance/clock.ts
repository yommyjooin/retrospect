// 브라우저 시계를 고정하는 시험은 page.clock.install·setSystemTime 대신 이 파일의 것으로 시계를 깐다(#744).
// Playwright의 가짜 시계는 performance를 통째로 바꾸고, 가짜 getEntriesByType은 늘 빈 목록이다.
// 그러면 웹은 새로고침을 새 방문으로 읽어, 열려 있던 시트·글쓰기를 다시 열지 않는다. 시험이 진짜 브라우저와 다른 길을 본다.
// 그래서 시계를 깔기 전의 performance를 잡아 두고 getEntriesByType만 돌려놓는다. performance.now는 가짜 그대로다.
import { expect, type BrowserContext, type Page } from "@playwright/test";

type Kept = Window & { __realPerformance?: Performance };

/** set이 시계를 까는 앞뒤에 스크립트를 넣는다. 문서마다 넣은 차례로 돈다: 잡기 → 가짜 시계 → 돌려놓기 */
async function keepNavigationType(
  context: BrowserContext,
  set: () => Promise<void>,
): Promise<void> {
  await context.addInitScript(() => {
    (window as Kept).__realPerformance ??= performance;
  });
  await set();
  await context.addInitScript(() => {
    const real = (window as Kept).__realPerformance;
    if (!real || real === performance) return;
    Object.defineProperty(performance, "getEntriesByType", {
      configurable: true,
      value: (type: string) => real.getEntriesByType(type),
    });
  });
}

/** page.clock.install과 같다. 페이지를 열기 전에 부른다 */
export const installClock = (
  page: Page,
  options?: Parameters<Page["clock"]["install"]>[0],
): Promise<void> =>
  keepNavigationType(page.context(), () => page.clock.install(options));

/** context.clock.setSystemTime과 같다. 시계를 아직 깔지 않은 context에서 부른다 */
export const startClockAt = (
  context: BrowserContext,
  time: Date,
): Promise<void> =>
  keepNavigationType(context, () => context.clock.setSystemTime(time));

/** 새로고침하고, 페이지도 그것을 새로고침으로 읽는지 확인한다 */
export async function realReload(page: Page): Promise<void> {
  await page.reload();
  expect(
    await page.evaluate(() => {
      const [entry] = performance.getEntriesByType("navigation");
      return entry instanceof PerformanceNavigationTiming ? entry.type : null;
    }),
    "페이지가 새로고침으로 읽는다",
  ).toBe("reload");
}
