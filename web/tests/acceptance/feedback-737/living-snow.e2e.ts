// #737 F7a: 공개 후 마당의 눈 내림 두 겹(화면). 공개 전 마당(#765)은 ../before-reveal-motion/ 이 자세히 본다. 순수 값(개수·바퀴·층·씨앗)은 living-yard-737.test.ts.
// 명세: docs/design/flows/07-after-reveal.md "마당 값 (12-24 #737 F7a)" 눈 내림 표·상황 표·절대 일어나지 않는다, 시험 문장 10·11·12. e31a11d6.
// 대표 원문(12-24 #737 7): "눈 오는 것도 넣어주고". 공개 이름 [data-living-snow]는 test-designer가 정했다(README).
// 시간은 ../feedback-714-scene처럼 페이지 시계로 옮긴다. 눈 겹의 움직임은 Web Animations(getAnimations)의 재생 상태로 본다
// (시안 7a "CSS transform 애니메이션", README 모호한 점).
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBefore } from "../flow-02/fake-api";
import {
  YARD_PATH as BEFORE_PATH,
  tree as beforeTree,
} from "../flow-02/helpers";
import { anyTree, readSheet } from "../flow-03/helpers";
import {
  pauseButton,
  playButton,
  runUntilVisible,
} from "../feedback-714-scene/helpers";
import { BIG, openYardFrozen } from "../feedback-714-scene/yard";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 120_000 });

const SNOW = "[data-living-snow]";

/** 눈 겹 안에서 재생 중인 애니메이션 수 */
const runningIn = (page: Page) =>
  page.evaluate((sel) => {
    let n = 0;
    for (const el of Array.from(document.querySelectorAll(sel)))
      for (const a of el.getAnimations({ subtree: true }))
        if (a.playState === "running") n += 1;
    return n;
  }, SNOW);

test.describe("snow in the after reveal yard (07 시험 10·11·12)", () => {
  test("the_after_reveal_yard_has_two_snow_layers_hidden_from_screen_readers_that_take_no_press", async ({
    page,
  }) => {
    // 10
    await openYardFrozen(page, BIG);
    const layers = page.locator(SNOW);
    await expect(layers).toHaveCount(2);
    const facts = await layers.evaluateAll((els) =>
      els.map((el) => ({
        hidden: !!el.closest('[aria-hidden="true"]'),
        pointer: getComputedStyle(el).pointerEvents,
        text: (el as HTMLElement).innerText.trim(),
        which: el.getAttribute("data-living-snow"),
      })),
    );
    expect(facts.map((f) => f.which).sort(), "뒤 겹·앞 겹").toEqual([
      "back",
      "front",
    ]);
    for (const f of facts) {
      expect(f.hidden, `${f.which}: aria-hidden`).toBe(true);
      expect(f.pointer, `${f.which}: 누름을 받지 않는다`).toBe("none");
      expect(f.text, `${f.which}: 글자·숫자 없음`).toBe("");
    }
  });

  test("pressing_the_tree_through_the_snow_opens_the_read_sheet", async ({
    page,
  }) => {
    // 10: 눈 위를 누르면 그 아래 트리가 눌린다
    await openYardFrozen(page, BIG);
    const t = await anyTree(page).boundingBox();
    if (!t) throw new Error("트리 상자가 없다");
    // 트리 상자 안 12px 격자의 모든 점에서 가장 위 요소가 눈 겹(안)이 아니다
    const onSnow = await page.evaluate((b) => {
      const hits: string[] = [];
      for (let px = b.x + 2; px < b.x + b.width; px += 12)
        for (let py = b.y + 2; py < b.y + b.height; py += 12) {
          const el = document.elementFromPoint(px, py);
          if (el?.closest("[data-living-snow]")) hits.push(`${px},${py}`);
        }
      return hits;
    }, t);
    expect(onSnow, "눈 겹이 누름을 받는 점").toEqual([]);
    await anyTree(page).click({ force: true });
    await runUntilVisible(page, readSheet(page), 3_000);
  });

  test("with_reduced_motion_there_is_no_snow", async ({ page }) => {
    // 11·15: 움직임 줄이기에서는 눈 겹이 보이지 않는다
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openYardFrozen(page, BIG);
    await expect(page.locator(SNOW).filter({ visible: true })).toHaveCount(0);
  });

  test("stop_freezes_the_snow_and_play_runs_it_again", async ({ page }) => {
    // 11: "정지" → 눈 겹 애니메이션이 멈춘 상태, "재생" → 다시 돈다
    await openYardFrozen(page, BIG);
    await runUntilVisible(page, pauseButton(page));
    await expect
      .poll(() => runningIn(page), { message: "처음에는 눈이 내린다" })
      .toBeGreaterThan(0);
    await pauseButton(page).click();
    await expect(playButton(page)).toBeVisible();
    await expect
      .poll(() => runningIn(page), {
        message: "정지 뒤 재생 중인 눈 애니메이션 0",
      })
      .toBe(0);
    await playButton(page).click();
    await expect(pauseButton(page)).toBeVisible();
    await expect
      .poll(() => runningIn(page), { message: "재생 뒤 다시 돈다" })
      .toBeGreaterThan(0);
  });

  test("the_snow_stops_while_the_read_sheet_covers_the_yard", async ({
    page,
  }) => {
    // 상황 표 "큰 시트가 덮음": 사건과 같게 선다
    await openYardFrozen(page, BIG);
    await anyTree(page).click({ force: true });
    await runUntilVisible(page, readSheet(page), 3_000);
    await expect.poll(() => runningIn(page)).toBe(0);
  });

  test("the_yard_before_reveal_has_two_snow_layers_too", async ({ page }) => {
    // 12: 12-25 대표 #765가 "공개 전 마당은 그대로"를 덮었다
    await installBefore(page);
    await page.goto(BEFORE_PATH);
    await expect(beforeTree(page)).toBeVisible();
    await expect(page.locator(SNOW)).toHaveCount(2);
  });
});
