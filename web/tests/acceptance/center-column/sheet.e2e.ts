// 시트는 가로 = 칸, 가로 가운데. 시트 가림막은 창 전체(이슈 #457).
// 명세: docs/design/system.md 10-1 "칸 안에 두는 것" 시트·시트 가림막 줄, "확인 기준" 표.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import { openSheet, openYard, questionSheet } from "../flow-02/helpers";
import {
  logoutSheet,
  openLogoutSheet,
  openMoreScreen,
} from "../more-logout/helpers";
import { expectAllContentInColumn, expectSpansColumn } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

async function openQuestionSheet(page: Page): Promise<void> {
  await installBeforeApi(page);
  await openYard(page);
  await openSheet(page);
}

for (const [w, h] of [
  [1280, 800],
  [768, 1024],
  [390, 844],
  [360, 740],
] as const) {
  test.describe(`sheet at ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });

    test(`question_sheet_spans_exactly_the_column_${w}x${h}`, async ({
      page,
    }) => {
      await openQuestionSheet(page);
      await expectSpansColumn(questionSheet(page), "질문 시트");
    });

    test(`logout_sheet_spans_exactly_the_column_${w}x${h}`, async ({
      page,
    }) => {
      await openMoreScreen(page);
      await openLogoutSheet(page);
      await expectSpansColumn(logoutSheet(page), "로그아웃 시트");
    });
  });
}

test.describe("sheet content at 1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("everything_in_the_open_question_sheet_stays_inside_the_column", async ({
    page,
  }) => {
    await openQuestionSheet(page);
    await expectSpansColumn(questionSheet(page), "질문 시트");
    await expectAllContentInColumn(page);
  });
});

// ---------------------------------------------------------------------------
// ❓ Q-457b(시트 가림막 범위) 추천안 "창 전체"로 쓴 테스트는 이 describe 하나에만 있다.
// 대표 답이 "칸만"으로 바뀌면 이 묶음만 고친다(README "대표 답 대기").
// 가림막은 역할·이름이 없어 자리로 찾는다: 시트가 열린 동안 칸 밖 점의 맨 위 요소.
// ---------------------------------------------------------------------------
test.describe("Q-457b backdrop covers the whole window", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  /** 시트가 열린 동안 칸 밖 (x, y)의 맨 위 요소 상자 */
  async function topBoxAt(page: Page, x: number, y: number) {
    return page.evaluate(
      ([px, py]) => {
        const el = document.elementFromPoint(px, py);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left,
          y: r.top,
          width: r.width,
          height: r.height,
          tag: el.tagName.toLowerCase(),
          background: getComputedStyle(el).backgroundColor,
        };
      },
      [x, y] as const,
    );
  }

  test("backdrop_box_is_the_whole_window_0_0_1280_800", async ({ page }) => {
    await openQuestionSheet(page);
    for (const [x, y] of [
      [100, 400],
      [1180, 400],
      [10, 10],
      [1270, 790],
    ] as const) {
      const b = await topBoxAt(page, x, y);
      expect(b, `(${x}, ${y})에 요소가 없다`).not.toBeNull();
      expect(
        [b!.x, b!.y, b!.width, b!.height].map(Math.round),
        `(${x}, ${y})의 맨 위 요소 <${b!.tag}>가 가림막(창 전체)이 아니다`,
      ).toEqual([0, 0, 1280, 800]);
      // 맨 위 요소가 어둡게 덮는 가림막 자신이다(색 rgba(0,0,0,.45) 그대로, 10-1 표). 투명한 감싸개가 아니다
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(b!.background);
      expect(m, `(${x}, ${y})의 맨 위 요소 바탕 ${b!.background}`).not.toBeNull();
      const [r, g, bl, a] = [m![1], m![2], m![3], m![4] ?? "1"].map(Number);
      expect(
        Math.max(r!, g!, bl!) <= 30 && a! >= 0.3 && a! <= 0.6,
        `(${x}, ${y})의 맨 위 요소 바탕 ${b!.background}가 가림막 색이 아니다`,
      ).toBe(true);
    }
  });

  test("tapping_outside_the_column_closes_the_sheet_like_the_backdrop", async ({
    page,
  }) => {
    await openQuestionSheet(page);
    await page.mouse.click(100, 400);
    await expect(questionSheet(page)).toBeHidden();
  });

  test("tapping_right_of_the_column_closes_the_logout_sheet", async ({
    page,
  }) => {
    await openMoreScreen(page);
    await openLogoutSheet(page);
    await page.mouse.click(1180, 300);
    await expect(logoutSheet(page)).toBeHidden();
  });
});
