// 마당 장면의 배율은 창이 아니라 칸으로 정한다(이슈 #457).
// 명세: docs/design/system.md 10-1 "칸 안에 두는 것" 마당 장면 줄("배율 S·칸 크기·좌표는 창이 아니라 칸의 clientWidth로"),
// "확인 기준" 아래 문장("칸 너비가 같은 두 창(예: 480 칸을 가진 900과 1280)에서 같다").
// 배율은 그림에서 잰다: 트리 높이(별 위끝 ~ 잎 아래끝)와 별의 가로 자리. 창 높이를 크게(1200) 두어 높이가 배율을 막지 않게 한다.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import { openYard } from "../flow-02/helpers";
import { installApi as installAfterApi } from "../flow-03/fake-api";
import { openYard as openRevealedYard, readTree } from "../flow-03/helpers";
import {
  askStatus,
  freeze,
  myLightButton,
  openRevealing,
  revealScene,
  stepUntil,
} from "../flow-03-reveal/helpers";
import {
  boxOf,
  columnFor,
  measureTree,
  sceneBox,
  TOL,
  type TreeMark,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR", deviceScaleFactor: 1 });

test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

/** 창 크기를 바꾸고 마당을 다시 연 뒤 트리를 잰다. 가짜 API는 처음 한 번만 단다 */
async function treeAt(
  page: Page,
  width: number,
  height: number,
  revealed = false,
): Promise<TreeMark> {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (revealed) await openRevealedYard(page);
  else await openYard(page);
  await page.reload();
  await expect(
    revealed
      ? readTree(page)
      : page.getByRole("button", { name: "트리: 질문 보기" }),
  ).toBeVisible();
  let mark: TreeMark | string = "";
  await expect
    .poll(
      async () => {
        mark = await measureTree(page);
        return typeof mark === "string" ? mark : "ok";
      },
      { timeout: 5_000 },
    )
    .toBe("ok");
  return mark as unknown as TreeMark;
}

test("scene_canvas_stays_inside_the_column_on_a_wide_tall_window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1200 });
  await installBeforeApi(page);
  await openYard(page);
  const col = columnFor(1920);
  const b = await sceneBox(page);
  expect(b.x, `장면 canvas 왼쪽 ${b.x}`).toBeGreaterThanOrEqual(col.x - TOL);
  expect(
    b.x + b.width,
    `장면 canvas 오른쪽 ${b.x + b.width}`,
  ).toBeLessThanOrEqual(col.x + col.width + TOL);
});

for (const [a, b, colW] of [
  [900, 1280, 480],
  [1280, 1920, 480],
  [441, 768, 440],
] as const) {
  test(`same_column_${colW}_same_scene_at_window_${a}_and_${b}`, async ({
    page,
  }) => {
    await installBeforeApi(page);
    const ta = await treeAt(page, a, 1200);
    const tb = await treeAt(page, b, 1200);
    // 캔버스 픽셀 너비 = 장면 상자 × dpr(1) = 칸
    expect(
      Math.abs(ta.canvasPixelWidth - colW),
      `창 ${a}의 canvas 픽셀 너비`,
    ).toBeLessThanOrEqual(TOL);
    expect(
      Math.abs(tb.canvasPixelWidth - colW),
      `창 ${b}의 canvas 픽셀 너비`,
    ).toBeLessThanOrEqual(TOL);
    // 같은 배율이면 트리 그림 높이와 별 자리가 같다
    expect(
      Math.abs(ta.treeHeight - tb.treeHeight),
      `트리 높이 ${ta.treeHeight} / ${tb.treeHeight}`,
    ).toBeLessThanOrEqual(TOL);
    expect(
      Math.abs(ta.starCenterFromLeft - tb.starCenterFromLeft),
      `별 가로 자리 ${ta.starCenterFromLeft} / ${tb.starCenterFromLeft}`,
    ).toBeLessThanOrEqual(TOL);
  });
}

test("revealed_yard_same_column_480_same_scene_at_window_900_and_1280", async ({
  page,
}) => {
  await installAfterApi(page);
  const ta = await treeAt(page, 900, 1200, true);
  const tb = await treeAt(page, 1280, 1200, true);
  expect(Math.abs(ta.canvasPixelWidth - 480)).toBeLessThanOrEqual(TOL);
  expect(Math.abs(tb.canvasPixelWidth - 480)).toBeLessThanOrEqual(TOL);
  expect(
    Math.abs(ta.treeHeight - tb.treeHeight),
    `트리 높이 ${ta.treeHeight} / ${tb.treeHeight}`,
  ).toBeLessThanOrEqual(TOL);
  expect(
    Math.abs(ta.starCenterFromLeft - tb.starCenterFromLeft),
    `별 가로 자리 ${ta.starCenterFromLeft} / ${tb.starCenterFromLeft}`,
  ).toBeLessThanOrEqual(TOL);
});

test("wider_column_draws_the_tree_larger_than_the_phone", async ({ page }) => {
  // 칸이 480이면 배율이 390 창보다 크다(62·S ≤ 칸: 칸 480 → S 7, 390 → S 6). 장면을 390 그림 그대로 두거나 줄이지 않는다
  await installBeforeApi(page);
  const phone = await treeAt(page, 390, 1200);
  const wide = await treeAt(page, 1280, 1200);
  expect(
    wide.treeHeight,
    `트리 높이 1280 ${wide.treeHeight} / 390 ${phone.treeHeight}`,
  ).toBeGreaterThan(phone.treeHeight + TOL);
});

/** 연출 4단계까지 가서 "내 불빛" 버튼 가운데를 장면 상자 왼쪽 위에서 잰다 */
async function myLightInScene(
  page: Page,
  width: number,
  height: number,
): Promise<{ x: number; y: number }> {
  await page.setViewportSize({ width, height });
  await openRevealing(page);
  await freeze(page);
  expect(await stepUntil(page, askStatus(page), 20_000)).not.toBeNull();
  await expect(myLightButton(page)).toBeVisible();
  const scene = await boxOf(revealScene(page));
  const b = await boxOf(myLightButton(page));
  return {
    x: b.x + b.width / 2 - scene.x,
    y: b.y + b.height / 2 - scene.y,
  };
}

test("reveal_stage_places_people_the_same_in_the_same_column_at_900_and_1280", async ({
  browser,
}, testInfo) => {
  // 연출의 배율·자리도 창이 아니라 칸으로 정한다(10-1 공개일 연출 줄, 구현 메모 RevealStage). 연출은 처음 한 번만 열려 창마다 새 기기로 연다
  const out: { x: number; y: number }[] = [];
  for (const width of [900, 1280]) {
    const ctx = await browser.newContext({
      ...testInfo.project.use,
      baseURL: testInfo.project.use.baseURL,
      deviceScaleFactor: 1,
      timezoneId: "Asia/Seoul",
      locale: "ko-KR",
    });
    try {
      const page = await ctx.newPage();
      await installAfterApi(page, { revealSeenAt: null });
      out.push(await myLightInScene(page, width, 1200));
    } finally {
      await ctx.close();
    }
  }
  const [a, b] = out;
  expect(
    Math.abs(a!.x - b!.x),
    `내 불빛 버튼 x(장면 기준) 900 ${a!.x} / 1280 ${b!.x}`,
  ).toBeLessThanOrEqual(TOL);
  expect(
    Math.abs(a!.y - b!.y),
    `내 불빛 버튼 y(장면 기준) 900 ${a!.y} / 1280 ${b!.y}`,
  ).toBeLessThanOrEqual(TOL);
});
