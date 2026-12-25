// 시트 바깥 누르기(#714 1b R2·R3). 시트가 올라오는 움직임이 끝난 뒤(상자가 두 프레임 그대로) 시트 위쪽의 빈 자리를 고른다.
// 빈 자리: 그 점의 맨 위 요소가 시트 밖이고 단추·링크·입력이 아니다. 시간을 짐작하지 않고 상자가 멈추기를 조건으로 기다린다.
import { expect, type Locator, type Page } from "@playwright/test";

/** 시트 상자가 두 프레임 연속 같을 때까지 기다리고 그 상자를 돌려준다 */
export async function settledBox(
  page: Page,
  sheet: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  let box: { x: number; y: number; width: number; height: number } | null =
    null;
  await expect
    .poll(
      async () => {
        const a = await sheet.boundingBox();
        await page.evaluate(
          () =>
            new Promise<void>((r) =>
              requestAnimationFrame(() => requestAnimationFrame(() => r())),
            ),
        );
        const b = await sheet.boundingBox();
        box = b;
        return (
          a !== null &&
          b !== null &&
          Math.abs(a.y - b.y) < 0.5 &&
          Math.abs(a.height - b.height) < 0.5
        );
      },
      { message: "시트가 다 올라왔다(상자가 멈춤)" },
    )
    .toBe(true);
  if (!box) throw new Error("시트 상자가 없다");
  return box;
}

/** 시트 위쪽에서 누를 빈 자리(뷰포트 좌표) */
export async function outsidePoint(
  page: Page,
  sheet: Locator,
): Promise<{ x: number; y: number }> {
  const box = await settledBox(page, sheet);
  const handle = await sheet.elementHandle();
  const at = await page.evaluate(
    ({ top, el }) => {
      const w = window.innerWidth;
      const ys = [top - 12, top - 24, top - 40, top - 64].filter((y) => y > 4);
      const xs = [w / 2, w - 16, 16, w / 4, (3 * w) / 4];
      for (const y of ys)
        for (const x of xs) {
          const hit = document.elementFromPoint(x, y);
          if (!hit) continue;
          if (el && el.contains(hit)) continue;
          if (
            hit.closest(
              'button, a, input, textarea, select, [role="button"], [role="link"], [role="dialog"], [contenteditable="true"]',
            )
          )
            continue;
          return { x, y };
        }
      return null;
    },
    { top: box.y, el: handle },
  );
  if (!at) throw new Error("시트 위쪽에 누를 빈 자리가 없다");
  return at;
}
