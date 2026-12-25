// #714 15: 공개 후 마당의 내 얼굴 공 = 칸 고리 + 처음 5초 반짝 점. 공 아래 "나" 글자·주황 테두리가 없다.
// 명세: docs/design/flows/06-reveal.md "트리 얼굴 공의 '나'" 표(모양·가로·세로 맞춤·반짝 점·움직임 줄이기·다시 돎·겹침·31명 이상·접근성·시험 문장),
// 07-after-reveal.md "마당 구성" 첫 줄. PM 판단 12-22 Q6-714m A: 반짝 점 8초 → 5초(트리 반짝 쉼과 같게, WCAG 2.2.2). 시간은 상수 하나(SPARKLE_MS).
// 시안 design/explorations/1222-714/azit-714-r2.md R1-C. 구현 코드를 보지 않았다.
// 시간은 페이지 시계로만 옮긴다. 고리는 그 층만 보이게 찍어 잰다(helpers.ts, README).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME } from "../flow-03/fake-api";
import { anyTree, myOrnament, ornament, readSheet } from "../flow-03/helpers";
import {
  ME_BALL,
  ME_RING,
  NOTHING,
  RING_MIN_AREA,
  SPARKLE_MS,
  clipAround,
  expectMeRing,
  fmtBox,
  keptShare,
  measureRing,
  naLetter,
  only,
  runUntil,
  runUntilVisible,
  shot,
} from "./helpers";
import { BIG, MID, STAND, openYardFrozen } from "./yard";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });
test.describe.configure({ timeout: 120_000 });

const OTHER_FACE = "가람";
/** 반짝 점을 재는 간격(시안: 0.3초마다 한 칸 반, 6장 1.8초) */
const SAMPLE = 200;

/** 지금부터 until ms까지 step마다 고리만 찍은 해시 */
async function ringHashes(page: Page, clipBox: Awaited<ReturnType<typeof clipAround>>, until: number, step = SAMPLE) {
  const out: string[] = [];
  for (let t = 0; t <= until; t += step) {
    out.push(await shot(page, clipBox, only(ME_RING)));
    if (t + step <= until) await page.clock.runFor(step);
  }
  return out;
}

/** 고리 둘레를 찍는 틀(고리 상자 + 8px) */
async function ringClip(page: Page) {
  const m = await measureRing(page);
  if (!m.ring) throw new Error(`고리 픽셀이 없다(${ME_RING})`);
  return clipAround(page, m.ring, 8);
}

/** 요소와 자손(고리 빼고)의 테두리·outline·그림자 목록. 다른 공과 견주어 "주황 테두리 없음"을 본다 */
async function decoration(l: Locator): Promise<string[]> {
  return l.evaluate((root, ringSel) => {
    const out: string[] = [];
    const els = [root, ...Array.from(root.querySelectorAll("*"))].filter(
      (e) => !e.closest(ringSel) && !e.matches(ringSel),
    );
    for (const el of els) {
      for (const pseudo of [null, "::before", "::after"] as const) {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === "none" || cs.content === "normal")) continue;
        if (cs.outlineStyle !== "none" && Number.parseFloat(cs.outlineWidth) > 0)
          out.push(`outline ${cs.outlineWidth} ${cs.outlineColor}`);
        for (const side of ["Top", "Right", "Bottom", "Left"] as const) {
          const style = cs.getPropertyValue(`border-${side.toLowerCase()}-style`);
          const width = Number.parseFloat(cs.getPropertyValue(`border-${side.toLowerCase()}-width`));
          const color = cs.getPropertyValue(`border-${side.toLowerCase()}-color`);
          if (style !== "none" && width > 0 && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(color))
            out.push(`border ${width} ${color}`);
        }
        if (cs.boxShadow !== "none") out.push(`shadow ${cs.boxShadow}`);
      }
    }
    return out.sort();
  }, ME_RING);
}

test.describe("my ball wears a pixel ring, not a 나 letter (06 '트리 얼굴 공의 나' 모양)", () => {
  for (const c of [
    { id: "big", o: BIG },
    { id: "mid", o: MID },
  ] as const) {
    test(`my_ball_has_a_ring_around_it_and_no_na_letter_below_it_${c.id}`, async ({ page }) => {
      await openYardFrozen(page, c.o);
      await page.clock.runFor(SPARKLE_MS + 1_000);
      const ring = await expectMeRing(page, c.id);
      const m = await measureRing(page);
      if (!m.ball) throw new Error(`내 공 픽셀이 없다(${ME_BALL})`);
      // 둘레: 고리 상자가 공 상자를 품는다
      expect(ring.left, `고리 ${fmtBox(ring)} / 공 ${fmtBox(m.ball)}`).toBeLessThan(m.ball.left);
      expect(ring.right).toBeGreaterThan(m.ball.right);
      expect(ring.top).toBeLessThan(m.ball.top);
      expect(ring.bottom).toBeGreaterThan(m.ball.bottom);
    });
  }

  test("my_ball_has_no_orange_border_and_is_dressed_like_the_other_balls", async ({ page }) => {
    await openYardFrozen(page, BIG);
    await page.clock.runFor(SPARKLE_MS + 1_000);
    await page.mouse.move(1, 1);
    await expect(myOrnament(page, ME)).toBeVisible();
    await expect(ornament(page, OTHER_FACE)).toBeVisible();
    expect(await decoration(myOrnament(page, ME)), "내 공의 테두리·outline·그림자 = 남의 공과 같다(고리 빼고)").toEqual(
      await decoration(ornament(page, OTHER_FACE)),
    );
  });

  test("the_ring_is_hidden_from_screen_readers_and_my_ball_still_reads_as_me", async ({ page }) => {
    await openYardFrozen(page, BIG);
    const rings = page.locator(ME_RING);
    expect(await rings.count()).toBeGreaterThan(0);
    for (const r of await rings.all()) {
      expect(await r.evaluate((e) => e.closest('[aria-hidden="true"]') !== null), "고리는 aria-hidden 안").toBe(true);
      expect((await r.evaluate((e) => e.textContent ?? "")).trim(), "고리에 글자 없음").toBe("");
    }
    await expect(myOrnament(page, ME), '버튼 이름 "{닉네임}(나)" 그대로').toHaveCount(1);
    await expect(naLetter(page)).toHaveCount(0);
  });

  test("my_ring_sits_above_neighbouring_balls_mid", async ({ page }) => {
    // 06 "겹침": 공끼리 가까우면 내 고리가 이웃 공 위에 놓인다(내 공이 맨 위 층)
    await openYardFrozen(page, MID);
    await page.clock.runFor(SPARKLE_MS + 1_000);
    const clip = await ringClip(page);
    await shot(page, clip, NOTHING, { keep: "nb-base" });
    await shot(page, clip, only(ME_RING), { keep: "nb-ring" });
    await shot(page, clip, "", { keep: "nb-scene" });
    expect(await keptShare(page, "nb-scene", "nb-ring", "nb-base"), "장면에서도 고리 픽셀이 그대로 보이는 몫").toBeGreaterThanOrEqual(0.9);
  });

  test("with_forty_people_my_figure_on_the_path_has_a_ring_under_it_and_no_na_letter", async ({ page }) => {
    // 06 "31명 이상": 트리에 공이 없다. 눈길의 내 사람은 연출 고리와 같은 발밑 고리
    await openYardFrozen(page, STAND);
    await page.clock.runFor(SPARKLE_MS + 1_000);
    const ring = await expectMeRing(page, "stand");
    const me = await myOrnament(page, ME).boundingBox();
    if (!me) throw new Error("눈길의 내 사람 버튼이 없다");
    const meCx = me.x + me.width / 2;
    expect(Math.abs(ring.cx - meCx), `고리 ${fmtBox(ring)} / 내 사람 버튼 가운데 x ${meCx.toFixed(2)}`).toBeLessThanOrEqual(3);
    expect(ring.cy, "발밑: 고리가 내 사람 버튼 아래 절반 또는 그 아래").toBeGreaterThanOrEqual(me.y + me.height / 2);
  });
});

test.describe("ring position (06 가로·세로 맞춤: 고리 가운데와 내 공 가운데 차이 각 1px 이하)", () => {
  for (const dpr of [2, 3] as const) {
    test.describe(`dpr ${dpr}`, () => {
      test.use({ deviceScaleFactor: dpr });
      for (const c of [
        { id: "big", o: BIG },
        { id: "mid", o: MID },
      ] as const) {
        test(`ring_is_centered_on_my_ball_within_1px_${c.id}_dpr${dpr}`, async ({ page }) => {
          test.skip(test.info().project.name !== "chromium-390", "dpr를 정한 시험은 chromium-390에서만");
          await openYardFrozen(page, c.o);
          await page.clock.runFor(SPARKLE_MS + 1_000);
          const m = await measureRing(page);
          expect(m.ringCount).toBeGreaterThanOrEqual(RING_MIN_AREA);
          if (!m.ring || !m.ball) throw new Error(`고리 ${fmtBox(m.ring)} / 공 ${fmtBox(m.ball)}`);
          const msg = `고리 ${fmtBox(m.ring)} / 공 ${fmtBox(m.ball)}`;
          expect(Math.abs(m.ring.cx - m.ball.cx), `가로 ${msg}`).toBeLessThanOrEqual(1);
          expect(Math.abs(m.ring.cy - m.ball.cy), `세로 ${msg}`).toBeLessThanOrEqual(1);
        });
      }
    });
  }
});

test.describe("sparkle (06 반짝 점·다시 돎, 시험 문장)", () => {
  test("the_sparkle_changes_the_ring_picture_within_the_first_5s_after_the_yard_shows", async ({ page }) => {
    const moved = await openYardFrozen(page, BIG);
    const clip = await ringClip(page);
    const hashes = await ringHashes(page, clip, SPARKLE_MS - moved - SAMPLE);
    expect(new Set(hashes).size, "처음 5초 안에 고리 그림이 바뀐다(반짝 점이 자리를 바꿈)").toBeGreaterThan(1);
  });

  test("from_5s_plus_1s_two_measured_ring_pictures_are_the_same", async ({ page }) => {
    const moved = await openYardFrozen(page, BIG);
    const clip = await ringClip(page);
    await page.clock.runFor(SPARKLE_MS + 1_000 - moved);
    const a = await shot(page, clip, only(ME_RING));
    await page.clock.runFor(1_900);
    const b = await shot(page, clip, only(ME_RING));
    await page.clock.runFor(2_300);
    const c = await shot(page, clip, only(ME_RING));
    expect(b, "6초와 7.9초").toBe(a);
    expect(c, "6초와 10.2초").toBe(a);
    const m = await measureRing(page);
    expect(m.ringCount, "멈춘 뒤에도 정지 고리가 있다").toBeGreaterThanOrEqual(RING_MIN_AREA);
  });

  test("the_sparkle_does_not_start_again_after_the_read_sheet_opens_and_closes", async ({ page }) => {
    const moved = await openYardFrozen(page, BIG);
    const clip = await ringClip(page);
    await page.clock.runFor(SPARKLE_MS + 1_000 - moved);
    const still = await shot(page, clip, only(ME_RING));
    await anyTree(page).click({ force: true });
    await runUntilVisible(page, readSheet(page));
    await readSheet(page).getByRole("button", { name: "닫기", exact: true }).click();
    expect(await runUntil(page, async () => !(await readSheet(page).isVisible()), 5_000), "시트가 닫힌다").not.toBeNull();
    const after = await ringHashes(page, clip, SPARKLE_MS, 250);
    expect(after.filter((h) => h !== still), "같은 페이지에서 다시 돌지 않는다").toEqual([]);
  });

  test("reopening_the_page_runs_the_sparkle_again", async ({ page }) => {
    const moved = await openYardFrozen(page, BIG);
    await page.clock.runFor(SPARKLE_MS + 1_000 - moved);
    await page.reload();
    const again = await runUntilVisible(page, anyTree(page));
    await runUntil(page, async () => (await page.locator(ME_RING).count()) > 0, 3_000);
    const clip = await ringClip(page);
    const hashes = await ringHashes(page, clip, SPARKLE_MS - again - SAMPLE * 2);
    expect(new Set(hashes).size, "다음 진입에 다시 돈다").toBeGreaterThan(1);
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });
    test("with_reduced_motion_the_ring_is_still_from_the_start", async ({ page }) => {
      await openYardFrozen(page, BIG);
      const clip = await ringClip(page);
      const hashes = await ringHashes(page, clip, SPARKLE_MS, 500);
      expect(new Set(hashes).size, "처음부터 두 번 잰 그림이 같다").toBe(1);
      const m = await measureRing(page);
      expect(m.ringCount, "정지 고리").toBeGreaterThanOrEqual(RING_MIN_AREA);
    });
  });
});

