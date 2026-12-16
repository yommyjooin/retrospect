// 칸 너비 표의 경계(이슈 #457): W < 900이면 min(W, 440), W ≥ 900이면 480, 칸은 가로 가운데.
// 휴대폰(360, 390)은 칸 = 창이라 지금 모양이 바뀌지 않는다(반례 검사).
// 명세: docs/design/system.md 10-1 "칸 너비" 표, "확인 기준" 표(390×844, 360×740, 768×1024 줄).
import { expect, test } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import { openYard } from "../flow-02/helpers";
import { openDiary, yearEnd } from "../diary/helpers";
import {
  boxOf,
  columnFor,
  expectAllContentInColumn,
  expectSceneSpansColumn,
  expectSpansColumn,
  sceneBox,
  tabBar,
  tabBarBandOutsideColumn,
  TOL,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

test("column_rule_table_values", () => {
  // 표 그대로: 잣대 함수 자체가 명세와 같은지
  expect(columnFor(360)).toEqual({ x: 0, width: 360 });
  expect(columnFor(390)).toEqual({ x: 0, width: 390 });
  expect(columnFor(440)).toEqual({ x: 0, width: 440 });
  expect(columnFor(441)).toEqual({ x: 0.5, width: 440 });
  expect(columnFor(768)).toEqual({ x: 164, width: 440 });
  expect(columnFor(899)).toEqual({ x: 229.5, width: 440 });
  expect(columnFor(900)).toEqual({ x: 210, width: 480 });
  expect(columnFor(1280)).toEqual({ x: 400, width: 480 });
});

/** 창 너비마다 기대하는 탭 막대 (x, 너비). 확인 기준 표 값과 경계 */
const TAB_BAR_CASES = [
  { w: 360, h: 740, x: 0, width: 360 },
  { w: 390, h: 844, x: 0, width: 390 },
  { w: 440, h: 844, x: 0, width: 440 },
  { w: 441, h: 844, x: 0.5, width: 440 },
  { w: 768, h: 1024, x: 164, width: 440 },
  { w: 899, h: 800, x: 229.5, width: 440 },
  { w: 900, h: 800, x: 210, width: 480 },
  { w: 1280, h: 800, x: 400, width: 480 },
  { w: 1920, h: 1080, x: 720, width: 480 },
] as const;

for (const c of TAB_BAR_CASES) {
  test.describe(`tab bar at ${c.w}x${c.h}`, () => {
    test.use({ viewport: { width: c.w, height: c.h } });

    test(`diary_tab_bar_is_x_${String(c.x).replace(".", "_")}_width_${c.width}_at_${c.w}x${c.h}`, async ({
      page,
    }) => {
      await openDiary(page, { seasons: [yearEnd()] });
      await expect(tabBar(page)).toBeVisible();
      const b = await boxOf(tabBar(page));
      expect(Math.abs(b.x - c.x), `탭 막대 x ${b.x}`).toBeLessThanOrEqual(TOL);
      expect(
        Math.abs(b.width - c.width),
        `탭 막대 너비 ${b.width}`,
      ).toBeLessThanOrEqual(TOL);
      expect(await tabBarBandOutsideColumn(page)).toBeNull();
      await expectAllContentInColumn(page);
    });
  });
}

test.describe("phone shape does not change", () => {
  test.describe("390x844", () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test("tab_bar_is_the_full_window_width_390_on_a_phone", async ({
      page,
    }) => {
      await openDiary(page, { seasons: [yearEnd()] });
      const b = await boxOf(tabBar(page));
      expect(Math.round(b.x)).toBe(0);
      expect(Math.round(b.width)).toBe(390);
    });

    test("yard_scene_box_is_the_full_window_width_390_on_a_phone", async ({
      page,
    }) => {
      await installBeforeApi(page);
      await openYard(page);
      const b = await sceneBox(page);
      expect(Math.round(b.x)).toBe(0);
      expect(Math.round(b.width)).toBe(390);
    });
  });

  test.describe("360x740", () => {
    test.use({ viewport: { width: 360, height: 740 } });

    test("tab_bar_is_the_full_window_width_360_on_a_phone", async ({
      page,
    }) => {
      await openDiary(page, { seasons: [yearEnd()] });
      await expectSpansColumn(tabBar(page), "아래 탭 막대");
      expect(Math.round((await boxOf(tabBar(page))).width)).toBe(360);
    });

    test("yard_scene_box_is_the_full_window_width_360_on_a_phone", async ({
      page,
    }) => {
      await installBeforeApi(page);
      await openYard(page);
      await expectSceneSpansColumn(page);
      expect(Math.round((await sceneBox(page)).width)).toBe(360);
    });
  });
});

test.describe("tablet 768x1024", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test("yard_scene_box_is_x_164_width_440_at_768", async ({ page }) => {
    await installBeforeApi(page);
    await openYard(page);
    await expectSceneSpansColumn(page);
    const b = await sceneBox(page);
    expect(Math.round(b.x)).toBe(164);
    expect(Math.round(b.width)).toBe(440);
    await expectAllContentInColumn(page);
  });
});
