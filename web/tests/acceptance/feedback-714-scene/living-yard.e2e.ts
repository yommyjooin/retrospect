// #714 16: 살아 있는 마당 1단계를 공개 후 마당에서 본다. 공개 전 마당(#765, Q2-714j B)은 ../before-reveal-motion/ 이 자세히 본다.
// 명세: docs/design/flows/07-after-reveal.md "살아 있는 마당 (12-22 #714)" 규칙(1단계: 어디서·누름·금지 구역·이름표가 열림·멈춤·움직임 줄이기)과
// 시험 문장 4·5·6. 씨앗·순서·그림 수(시험 문장 1–3)는 living-yard.test.ts(순수 함수)가 본다.
// 시안 design/explorations/1222-714/azit-714-r2.md R2("자리", "성능 예산" 멈춤). 구현 코드를 보지 않았다.
// 살아 있는 마당은 README 공개 이름 [data-living-yard] 층만 보이게 찍어 잰다. 시간은 페이지 시계로만 옮긴다.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBefore } from "../flow-02/fake-api";
import { YARD_PATH as BEFORE_PATH, tree as beforeTree } from "../flow-02/helpers";
import { anyTree, anyNameTag, ornament, readSheet } from "../flow-03/helpers";
import {
  LIVING,
  NOTHING,
  aDrawnPoint,
  drawnInside,
  forbiddenZones,
  livingHashes,
  only,
  pauseButton,
  playButton,
  runUntil,
  runUntilVisible,
  shot,
  untilLivingChanges,
  viewportClip,
  type ZoneBox,
} from "./helpers";
import { BIG, FACE_NAMES, STAND, openYardFrozen } from "./yard";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 180_000 });

/** 사건 칸이 8–14초라 두 칸(건너뛴 칸 하나 포함)을 넉넉히 덮는 길이 */
const WATCH_MS = 45_000;
/** 금지 구역을 재는 간격(걸음 8fps의 두 칸) */
const STEP = 250;
/** 첫 진입 안내·트리 반짝 쉼·반짝 점이 끝난 뒤 */
const SETTLED = 8_000;

/** 지금부터 ms 동안 STEP마다 살아 있는 마당 층을 찍어 금지 구역 안에 그린 픽셀이 있는지 본다 */
async function watchZones(page: Page, zones: () => Promise<ZoneBox[]>, ms: number) {
  const clip = await viewportClip(page);
  await shot(page, clip, NOTHING, { scale: "css", keep: "lz-base" });
  let drawnShots = 0;
  const hits: string[] = [];
  for (let t = 0; t <= ms; t += STEP) {
    const z = await zones();
    await shot(page, clip, only(LIVING), { scale: "css", keep: "lz-now" });
    const r = await drawnInside(page, "lz-now", "lz-base", z);
    if (r.drawn > 0) drawnShots += 1;
    if (r.inside > 0) hits.push(`t=${t}ms ${r.inside}px (${r.first})`);
    if (t + STEP <= ms) await page.clock.runFor(STEP);
  }
  return { drawnShots, hits };
}

test.describe("where it lives (07 살아 있는 마당 '어디서')", () => {
  test("the_after_reveal_yard_has_living_layers_hidden_from_screen_readers", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const layers = page.locator(LIVING);
    expect(await layers.count(), `${LIVING} 요소`).toBeGreaterThan(0);
    for (const l of await layers.all()) {
      expect(await l.evaluate((e) => e.closest('[aria-hidden="true"]') !== null), "aria-hidden 안").toBe(true);
      expect((await l.evaluate((e) => e.textContent ?? "")).trim(), "글자 없음(숫자도 없음)").toBe("");
    }
  });

  test("something_in_the_after_reveal_yard_moves_within_45s", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const clip = await viewportClip(page);
    expect(await untilLivingChanges(page, clip, WATCH_MS), "살아 있는 마당 층이 바뀐다").not.toBeNull();
  });

  test("the_yard_before_reveal_has_living_layers_and_a_stop_button_too", async ({ page }) => {
    // 12-25 대표 #765(Q2-714j B, 시험 문장 12). 앞 판: 공개 전 마당에는 없다
    await installBefore(page, { others: ["몽글", "눈오리", "가람"] });
    await page.goto(BEFORE_PATH);
    await expect(beforeTree(page)).toBeVisible();
    await expect(page.locator(LIVING).first()).toBeAttached();
    await expect(pauseButton(page)).toHaveCount(1);
    await expect(playButton(page)).toHaveCount(0);
  });
});

test.describe("blocked zones (07 시험 문장 4, 금지 구역·이름표가 열림 줄)", () => {
  test("living_things_never_cross_the_tree_balls_chip_head_or_buttons_fifteen_or_fewer", async ({ page }) => {
    await openYardFrozen(page, BIG);
    await page.clock.runFor(SETTLED);
    const { drawnShots, hits } = await watchZones(page, () => forbiddenZones(page, FACE_NAMES), WATCH_MS);
    expect(hits, "금지 구역 안에 그린 때").toEqual([]);
    expect(drawnShots, "재는 동안 그린 것이 있다").toBeGreaterThan(0);
  });

  test("with_a_name_tag_open_living_things_keep_going_and_stay_off_the_tag", async ({ page }) => {
    await openYardFrozen(page, BIG);
    await page.clock.runFor(SETTLED);
    await ornament(page, "가람").click();
    await runUntilVisible(page, anyNameTag(page));
    const { drawnShots, hits } = await watchZones(page, () => forbiddenZones(page, FACE_NAMES), WATCH_MS);
    expect(hits, "금지 구역(이름표 포함) 안에 그린 때").toEqual([]);
    expect(drawnShots, "이름표가 열려도 사건은 계속된다").toBeGreaterThan(0);
  });

  test("with_forty_people_living_things_never_cross_the_people_on_the_path_or_the_sign", async ({ page }) => {
    await openYardFrozen(page, STAND);
    await page.clock.runFor(SETTLED);
    const { drawnShots, hits } = await watchZones(page, () => forbiddenZones(page, FACE_NAMES), WATCH_MS);
    expect(hits, "금지 구역(눈길 사람·팻말 포함) 안에 그린 때").toEqual([]);
    expect(drawnShots, "40명 마당에서도 재는 동안 그린 것이 있다").toBeGreaterThan(0);
  });
});

test.describe("presses go through (07 시험 문장 5, 누름 줄)", () => {
  test("no_point_of_a_living_layer_takes_a_press", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const takers = await page.evaluate((living) => {
      const out: string[] = [];
      for (const el of Array.from(document.querySelectorAll(living))) {
        const r = el.getBoundingClientRect();
        for (let y = Math.max(0, r.top + 2); y < Math.min(window.innerHeight, r.bottom); y += 12)
          for (let x = Math.max(0, r.left + 2); x < Math.min(window.innerWidth, r.right); x += 12) {
            const hit = document.elementFromPoint(x, y);
            if (hit?.closest(living)) out.push(`${Math.round(x)},${Math.round(y)}`);
          }
      }
      return out;
    }, LIVING);
    expect(takers.slice(0, 5), "살아 있는 마당이 누름을 받는 자리").toEqual([]);
  });

  test("pressing_on_a_moving_figure_reaches_the_thing_below_it", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const clip = await viewportClip(page);
    await shot(page, clip, NOTHING, { scale: "css", keep: "pt-base" });
    let point: { x: number; y: number } | null = null;
    const found = await runUntil(
      page,
      async () => {
        await shot(page, clip, only(LIVING), { scale: "css", keep: "pt-now" });
        point = await aDrawnPoint(page, "pt-now", "pt-base");
        return point !== null;
      },
      WATCH_MS,
      STEP,
    );
    expect(found, "살아 있는 마당이 무엇인가 그린다").not.toBeNull();
    const p = point as { x: number; y: number } | null;
    if (!p) throw new Error("그린 점이 없다");
    // 살아 있는 마당을 치운 화면에서 그 점의 요소 = 누름을 받아야 할 것
    const below = await page.evaluate(
      ({ living, x, y }) => {
        const s = document.createElement("style");
        s.textContent = `${living}{display:none !important}`;
        document.head.appendChild(s);
        const el = document.elementFromPoint(x, y);
        s.remove();
        (window as unknown as { __below?: Element | null }).__below = el;
        (window as unknown as { __got?: Element | null }).__got = null;
        document.addEventListener(
          "click",
          (e) => {
            (window as unknown as { __got?: Element | null }).__got = e.target as Element;
          },
          { capture: true, once: true },
        );
        return el ? el.tagName : null;
      },
      { living: LIVING, x: p.x, y: p.y },
    );
    expect(below, "그 점 아래 장면 요소").not.toBeNull();
    await page.mouse.click(p.x, p.y);
    const same = await page.evaluate(() => {
      const w = window as unknown as { __below?: Element | null; __got?: Element | null };
      return !!w.__got && !!w.__below && (w.__got === w.__below || w.__below.contains(w.__got) || w.__got.contains(w.__below));
    });
    expect(same, `(${p.x}, ${p.y})를 누르면 아래 장면 요소가 누름을 받는다`).toBe(true);
  });

  test("pressing_the_tree_through_the_living_layers_opens_the_read_sheet", async ({ page }) => {
    await openYardFrozen(page, BIG);
    await page.clock.runFor(SETTLED);
    const t = await anyTree(page).boundingBox();
    if (!t) throw new Error("트리 버튼이 없다");
    // 트리 상자와 살아 있는 마당 층 상자가 겹치는 점(없으면 트리 가운데)
    const p = await page.evaluate(
      ({ living, t }) => {
        for (const el of Array.from(document.querySelectorAll(living))) {
          const r = el.getBoundingClientRect();
          const left = Math.max(r.left, t.x);
          const right = Math.min(r.right, t.x + t.width);
          const top = Math.max(r.top, t.y);
          const bottom = Math.min(r.bottom, t.y + t.height);
          if (right - left > 4 && bottom - top > 4) return { x: (left + right) / 2, y: (top + bottom) / 2 };
        }
        return { x: t.x + t.width / 2, y: t.y + t.height / 2 };
      },
      { living: LIVING, t },
    );
    await page.mouse.click(p.x, p.y);
    expect(await runUntil(page, () => readSheet(page).isVisible(), 3_000), "읽기 시트가 열린다").not.toBeNull();
  });
});

test.describe("holds still (07 멈춤 줄, 시험 문장 6)", () => {
  test("living_yard_holds_still_while_the_read_sheet_covers_it", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const clip = await viewportClip(page);
    expect(await untilLivingChanges(page, clip, WATCH_MS), "열기 전에는 바뀐다").not.toBeNull();
    await anyTree(page).click({ force: true });
    await runUntilVisible(page, readSheet(page));
    await page.clock.runFor(1_000);
    const hashes = await livingHashes(page, clip, 30_000, 500);
    expect(new Set(hashes).size, "읽기 시트가 덮는 동안 살아 있는 마당이 멈춘다").toBe(1);
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("with_reduced_motion_the_yard_picture_stays_the_same_over_time", async ({ page }) => {
      await openYardFrozen(page, BIG);
      await page.clock.runFor(SETTLED);
      const clip = await viewportClip(page);
      const a = await shot(page, clip, "", { scale: "css" });
      await page.clock.runFor(13_000);
      const b = await shot(page, clip, "", { scale: "css" });
      await page.clock.runFor(29_000);
      const c = await shot(page, clip, "", { scale: "css" });
      expect(b, "8초와 21초의 장면").toBe(a);
      expect(c, "8초와 50초의 장면").toBe(a);
    });

    test("with_reduced_motion_one_still_figure_and_footprints_are_drawn", async ({ page }) => {
      await openYardFrozen(page, BIG);
      await page.clock.runFor(SETTLED);
      const clip = await viewportClip(page);
      await shot(page, clip, NOTHING, { scale: "css", keep: "rm-b" });
      await shot(page, clip, only(LIVING), { scale: "css", keep: "rm-l" });
      expect(await aDrawnPoint(page, "rm-l", "rm-b"), "정지 그림이 있다").not.toBeNull();
      const hashes = await livingHashes(page, clip, 20_000, 1_000);
      expect(new Set(hashes).size, "정지 그림이 그대로").toBe(1);
    });
  });
});
