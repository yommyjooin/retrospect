// 시트 바깥 누르기(#714 1b R2·R3). 시트의 움직임이 끝난 순간(../when-still.ts) 시트 위쪽의 빈 자리를 고른다.
// 빈 자리: 그 점의 맨 위 요소가 시트 밖이고 단추·링크·입력이 아니다. 시트 위끝 재기와 점 고르기는 evaluate 한 번에서 한다.
import type { Locator } from "@playwright/test";
import { whenStill } from "../when-still";

/** 시트 위쪽에서 누를 빈 자리(뷰포트 좌표) */
export async function outsidePoint(
  sheet: Locator,
): Promise<{ x: number; y: number }> {
  const { top, at } = await whenStill(sheet, (el) => {
    const top = el.getBoundingClientRect().y;
    const w = window.innerWidth;
    const ys = [top - 12, top - 24, top - 40, top - 64].filter((y) => y > 4);
    const xs = [w / 2, w - 16, 16, w / 4, (3 * w) / 4];
    for (const y of ys)
      for (const x of xs) {
        const hit = document.elementFromPoint(x, y);
        if (!hit) continue;
        if (el.contains(hit)) continue;
        if (
          hit.closest(
            'button, a, input, textarea, select, [role="button"], [role="link"], [role="dialog"], [contenteditable="true"]',
          )
        )
          continue;
        return { top, at: { x, y } };
      }
    return { top, at: null };
  });
  if (!at)
    throw new Error(`시트 위쪽에 누를 빈 자리가 없다(시트 위끝 ${top})`);
  return at;
}
