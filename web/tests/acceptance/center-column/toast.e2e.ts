// 토스트는 가로 = 칸 안(이슈 #457). 명세: docs/design/system.md 10-1 "칸 안에 두는 것" 토스트 줄, "확인 기준" 표 토스트 상자.
// 토스트 하나: 더보기 → 로그아웃 → 웹 첫 주소 + "로그아웃했어요"(more-logout 폴더와 같은 길).
import { expect, test, type Page } from "@playwright/test";
import {
  COPY,
  openLogoutSheet,
  openMoreScreen,
  sheetConfirm,
  toast,
} from "../more-logout/helpers";
import {
  boxOf,
  columnFor,
  expectAllContentInColumn,
  expectInsideColumn,
  TOL,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

async function showLogoutToast(page: Page) {
  await openMoreScreen(page);
  await openLogoutSheet(page);
  await sheetConfirm(page).click();
  const t = toast(page, COPY.toastDone);
  await expect(t).toBeVisible();
  return t;
}

for (const [w, h] of [
  [1280, 800],
  [768, 1024],
  [390, 844],
] as const) {
  test.describe(`toast at ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test(`logout_toast_box_is_inside_the_column_${w}x${h}`, async ({
      page,
    }) => {
      const t = await showLogoutToast(page);
      await expectInsideColumn(t, "토스트 상자");
      const col = columnFor(w);
      expect((await boxOf(t)).width).toBeLessThanOrEqual(col.width + TOL);
    });
  });
}

test.describe("toast with the rest of the screen at 1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("landing_with_logout_toast_has_no_content_outside_the_column", async ({
    page,
  }) => {
    await showLogoutToast(page);
    await expectAllContentInColumn(page);
  });
});
