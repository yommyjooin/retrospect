// 둘러보기 말풍선 안 버튼(이슈 #476): "다음"·"알겠어요"는 보이는 높이 32의 면(테두리 없음), "건너뛰기"는 글자 버튼(400, 밑줄),
// 둘은 한 줄(왼쪽 건너뛰기, 오른쪽 다음), 버튼 요소(누르는 영역)는 48 × 48 이상이고 말풍선 밖으로 나가지 않는다.
// 명세: docs/design/system.md 5-1 "말풍선 안 버튼"(표, 줄, "폭과 줄 규칙", 불변 조건 (a)–(e), "Tab 순서", "테스트가 재는 값" (1)–(3)),
// 9-5 둘러보기 말풍선 "구조"·"자리"(트리 말풍선 폭 식, 바닥 148),
// docs/design/flows/02-yard-before.md "둘러보기 말풍선"(공개 전 판 1·2·3), 07-after-reveal.md(공개 후 판 1·2).
// 가짜 API는 ../flow-02/fake-api.ts(공개 전), ../flow-03/fake-api.ts(공개 후)를 tourSeen: false로 쓴다(고치지 않음).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi as installBefore } from "../flow-02/fake-api";
import { openYard as openBeforeYard } from "../flow-02/helpers";
import { installApi as installAfter } from "../flow-03/fake-api";
import { openYard as openAfterYard } from "../flow-03/helpers";
import {
  AFTER,
  BEFORE,
  expectBubble,
  gotItButton,
  nextButton,
  skipButton,
  tour,
} from "../yard-tour/helpers";
import {
  TOL,
  buttonGeometry,
  centerX,
  centerY,
  focusRing,
  fmt,
  grow,
  outside,
  overlaps,
  type ButtonGeometry,
  type Rect,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 5-1 표의 값 */
const FACE_HEIGHT = 32;
const MIN_TARGET = 48;
const LABEL_SIZE = 14;
/** --ink #141414, --meta #565C66(system.md 2절 면 토큰) */
const INK = "rgb(20, 20, 20)";
const META = "rgb(86, 92, 102)";

async function enterBefore(page: Page): Promise<void> {
  await installBefore(page, {
    tourSeen: false,
    mine: [{ question: 0, body: "뜨개질" }],
    others: ["몽글", "눈오리", "가람"],
  });
  await openBeforeYard(page);
  await expectBubble(page, BEFORE.tree);
}

async function enterAfter(page: Page): Promise<void> {
  await installAfter(page, { tourSeen: false });
  await openAfterYard(page);
  await expectBubble(page, AFTER.treeReader);
}

/** 말풍선의 (끝이 있는) 애니메이션이 끝나기를 기다린다 */
async function animationsDone(page: Page): Promise<void> {
  await tour(page).evaluate((el) =>
    Promise.all(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ).then(() => undefined),
  );
}

/** 말풍선이 자리 잡을 때까지(같은 순간에 잰 버튼 상자들이 세 번 연속 같을 때) 기다렸다가 함께 잰다 */
async function settled(page: Page, buttons: Locator[]): Promise<ButtonGeometry[]> {
  for (const b of buttons) await expect(b).toBeVisible();
  await animationsDone(page);
  const key = (gs: ButtonGeometry[]) =>
    gs.map((g) => `${g.element.left.toFixed(2)},${g.element.top.toFixed(2)},${g.bubble.height.toFixed(2)}`).join("|");
  let last = "";
  let streak = 0;
  let out: ButtonGeometry[] | null = null;
  await expect
    .poll(
      async () => {
        const gs = await Promise.all(buttons.map((b) => buttonGeometry(b)));
        const k = key(gs);
        streak = k === last ? streak + 1 : 0;
        last = k;
        if (streak >= 2) out = gs;
        return streak >= 2;
      },
      { timeout: 5_000, intervals: [100] },
    )
    .toBe(true);
  if (!out) throw new Error("버튼을 재지 못했다");
  return out;
}

/** "다음"·"알겠어요": 작은 면 버튼 */
function expectFaceButton(g: ButtonGeometry, name: string): void {
  const d = `${name}: 요소 ${fmt(g.element)} / 보이는 모양 ${fmt(g.painted)}`;
  // (1) 누르는 영역 48 × 48 이상
  expect(g.element.height, `${d} 요소 높이 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  expect(g.element.width, `${d} 요소 폭 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  // (2) 보이는 면 높이 32 ± 1. 버튼 요소 자체가 칠해져 있으면 보이는 모양이 48이 되어 걸린다
  expect(g.painted, `${d} 보이는 면이 없다`).not.toBeNull();
  if (!g.painted) return;
  expect(Math.abs(g.painted.height - FACE_HEIGHT), `${d} 보이는 면 높이 32`).toBeLessThanOrEqual(TOL);
  // 테두리 없음(5-1 "테두리 없음")
  expect(g.borderedCount, `${d} 테두리 있는 상자 수`).toBe(0);
  // 면은 버튼 요소 안에서 세로 가운데(위아래로 8씩 넘친다)
  expect(Math.abs(centerY(g.painted) - centerY(g.element)), `${d} 면이 요소 세로 가운데`).toBeLessThanOrEqual(TOL);
  // 글자 --t-label 700 14, 색 --ink
  expect(g.text.fontSize, d).toBe(LABEL_SIZE);
  expect(g.text.fontWeight, d).toBe(700);
  expect(g.text.color, d).toBe(INK);
}

/** "건너뛰기": 글자 버튼 */
function expectTextButton(g: ButtonGeometry): void {
  const d = `건너뛰기: 요소 ${fmt(g.element)} / 보이는 모양 ${fmt(g.painted)}`;
  expect(g.element.height, `${d} 요소 높이 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  expect(g.element.width, `${d} 요소 폭 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
  // 글자만: 바탕·테두리·그림자를 칠한 상자가 없다
  expect(g.painted, `${d} 글자 버튼은 칠한 상자가 없다`).toBeNull();
  expect(g.text.underlined, `${d} 밑줄`).toBe(true);
  expect(g.text.fontSize, d).toBe(LABEL_SIZE);
  expect(g.text.fontWeight, d).toBe(400);
  expect(g.text.color, d).toBe(META);
}

/** (3) 한 줄: 세로 가운데가 같고 왼쪽 건너뛰기, 오른쪽 다음. (4) 두 요소가 말풍선 안 */
function expectOneRowInsideBubble(skip: ButtonGeometry, next: ButtonGeometry): void {
  const d = `건너뛰기 ${fmt(skip.element)} / 다음 ${fmt(next.element)}`;
  expect(Math.abs(centerY(skip.element) - centerY(next.element)), `${d} 세로 가운데가 같다`).toBeLessThanOrEqual(TOL);
  expect(skip.element.right, `${d} 건너뛰기가 다음의 왼쪽`).toBeLessThanOrEqual(next.element.left + TOL);
  expect(Math.abs(skip.bubble.left - next.bubble.left) + Math.abs(skip.bubble.top - next.bubble.top), "두 버튼이 같은 말풍선 안").toBeLessThanOrEqual(TOL);
  expect(outside(skip.element, skip.bubbleInner), `건너뛰기 요소 ${fmt(skip.element)} / 말풍선 안쪽 ${fmt(skip.bubbleInner)}`).toEqual([]);
  expect(outside(next.element, next.bubbleInner), `다음 요소 ${fmt(next.element)} / 말풍선 안쪽 ${fmt(next.bubbleInner)}`).toEqual([]);
}

/** 마지막 말풍선: "알겠어요" 하나, 오른쪽, 말풍선 안 */
function expectLastRow(got: ButtonGeometry): void {
  expectFaceButton(got, "알겠어요");
  expect(outside(got.element, got.bubbleInner), `알겠어요 요소 ${fmt(got.element)} / 말풍선 안쪽 ${fmt(got.bubbleInner)}`).toEqual([]);
  expect(centerX(got.element), `알겠어요가 오른쪽: ${fmt(got.element)} / 말풍선 ${fmt(got.bubble)}`).toBeGreaterThan(centerX(got.bubble));
}

async function settledOne(page: Page, button: Locator): Promise<ButtonGeometry> {
  const [g] = await settled(page, [button]);
  if (!g) throw new Error("버튼을 재지 못했다");
  return g;
}

async function checkMiddleBubble(page: Page): Promise<void> {
  const [next, skip] = await settled(page, [nextButton(page), skipButton(page)]);
  if (!next || !skip) throw new Error("버튼 둘을 재지 못했다");
  expectFaceButton(next, "다음");
  expectTextButton(skip);
  expectOneRowInsideBubble(skip, next);
}

for (const size of [
  { id: "390", viewport: { width: 390, height: 844 } },
  { id: "1280", viewport: { width: 1280, height: 800 } },
]) {
  test.describe(`tour bubble buttons ${size.id}`, () => {
    test.use({ viewport: size.viewport });
    test.beforeEach(() => {
      test.skip(
        test.info().project.name === "chromium-360",
        "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
      );
    });

    test(`before_tree_bubble_next_is_a_32_high_face_and_skip_is_a_text_button_on_one_row_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await checkMiddleBubble(page);
    });

    test(`before_person_bubble_keeps_the_same_button_row_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.personFront);
      await checkMiddleBubble(page);
    });

    test(`before_last_chip_bubble_got_it_is_a_32_high_face_on_the_right_inside_the_bubble_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.personFront);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.chip);
      expectLastRow(await settledOne(page, gotItButton(page)));
    });

    test(`after_reveal_tree_bubble_has_the_same_button_row_${size.id}`, async ({
      page,
    }) => {
      await enterAfter(page);
      await checkMiddleBubble(page);
    });

    test(`after_reveal_last_face_bubble_got_it_is_a_32_high_face_inside_the_bubble_${size.id}`, async ({
      page,
    }) => {
      await enterAfter(page);
      await nextButton(page).click();
      await expectBubble(page, AFTER.faceReader);
      expectLastRow(await settledOne(page, gotItButton(page)));
    });
  });
}

test("narrow_360_bubble_still_keeps_skip_and_next_on_one_row_with_48_targets_inside", async ({
  page,
}) => {
  // 5-1 "폭과 줄 규칙": 360은 바닥 148이라 한 줄. 가장 좁은 프로젝트 폭(360). chromium-360에서만 돈다
  test.skip(test.info().project.name !== "chromium-360", "360 폭 프로젝트에서만");
  await enterBefore(page);
  await checkMiddleBubble(page);
});

// ---------------------------------------------------------------------------
// 5-1 "폭과 줄 규칙"(12-16, QA 1차 반려 뒤): 불변 조건 (a)–(e), 말풍선 폭, 포커스 점선, Tab 순서.
// 320·390·1280은 창 크기를 테스트가 정한다(chromium-360에서 건너뛴다). 360은 chromium-360에서만 돈다.
// ---------------------------------------------------------------------------

/** 5-1 "틈 6": 한쪽 포커스 점선(바깥 5)이 다른 쪽 글자에 닿지 않는 최소 틈 */
const MIN_GAP = 6;
/** 포커스 점선: 3px 점선 --ink, 간격 2 → 보이는 면(글자 버튼은 글자) 바깥 5 */
const RING_WIDTH = 3;
const RING_OFFSET = 2;
const RING_OUT = RING_WIDTH + RING_OFFSET;
/** 글자 폭을 잰 값은 소수점이 생긴다. 틈 6과 ROW_MIN 비교에만 쓰는 반올림 여유 */
const SUBPX = 0.5;

/** 트리 말풍선 폭(테두리 포함, 5-1 표·9-5 "바닥 148") */
const TREE_BUBBLE_WIDTH: Record<string, number> = { "320": 120, "360": 148, "390": 149, "1280": 176 };

type Size = { id: string; viewport: { width: number; height: number } };
const S320: Size = { id: "320", viewport: { width: 320, height: 740 } };
const S390: Size = { id: "390", viewport: { width: 390, height: 844 } };
const S1280: Size = { id: "1280", viewport: { width: 1280, height: 800 } };

function rowsOf(skip: ButtonGeometry, next: ButtonGeometry): "one" | "two" {
  return Math.abs(centerY(skip.element) - centerY(next.element)) <= TOL ? "one" : "two";
}

/** 5-1 "ROW_MIN = S + 틈 6 + G": 실제로 잰 "건너뛰기" 글자 폭과 "다음" 면 폭으로 */
function rowMin(skip: ButtonGeometry, next: ButtonGeometry): number {
  return skip.glyphs.width + MIN_GAP + (next.painted?.width ?? Number.NaN);
}

const intersects = (a: Rect, b: Rect) => overlaps(a, b);

/** 불변 조건 (a)–(e). where는 실패 문장에 붙는 자리 이름 */
function expectInvariants(skip: ButtonGeometry, next: ButtonGeometry, where: string): void {
  const d = `${where}: 건너뛰기 요소 ${fmt(skip.element)} 글자 ${fmt(skip.glyphs)} / 다음 요소 ${fmt(next.element)} 면 ${fmt(next.painted)} 글자 ${fmt(next.glyphs)} / 말풍선 글 칸 ${fmt(next.bubbleContent)}`;
  expect(next.painted, `${d} "다음"의 보이는 면이 없다`).not.toBeNull();
  if (!next.painted) return;
  const face = next.painted;

  // (a) 보이는 면은 자기 누름 요소 안에 가로로 들어간다. 글자 버튼은 글자가 요소 안에 든다
  expect(face.left, `${d} (a) 다음 면 왼쪽이 요소 안`).toBeGreaterThanOrEqual(next.element.left - TOL);
  expect(face.right, `${d} (a) 다음 면 오른쪽이 요소 안`).toBeLessThanOrEqual(next.element.right + TOL);
  expect(skip.glyphs.left, `${d} (a) 건너뛰기 글자 왼쪽이 요소 안`).toBeGreaterThanOrEqual(skip.element.left - TOL);
  expect(skip.glyphs.right, `${d} (a) 건너뛰기 글자 오른쪽이 요소 안`).toBeLessThanOrEqual(skip.element.right + TOL);

  // (b) 보이는 면과 포커스 점선(바깥 5)은 다른 버튼의 글자와 겹치지 않는다. 누름 요소끼리도 겹치지 않는다
  expect(intersects(face, skip.glyphs), `${d} (b) 다음 면이 건너뛰기 글자를 덮는다`).toBe(false);
  expect(intersects(grow(face, RING_OUT), skip.glyphs), `${d} (b) 다음의 포커스 점선 자리(면 바깥 5)가 건너뛰기 글자에 닿는다`).toBe(false);
  expect(intersects(grow(skip.glyphs, RING_OUT), next.glyphs), `${d} (b) 건너뛰기의 포커스 점선 자리(글자 바깥 5)가 다음 글자에 닿는다`).toBe(false);
  expect(intersects(skip.element, next.element), `${d} (b) 누름 요소끼리 겹친다`).toBe(false);

  // (c) 누름 요소는 둘 다 48 × 48 이상이고 말풍선 안쪽(테두리 안)에 든다
  for (const [name, g] of [["건너뛰기", skip], ["다음", next]] as const) {
    expect(g.element.width, `${d} (c) ${name} 요소 폭 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
    expect(g.element.height, `${d} (c) ${name} 요소 높이 ≥ 48`).toBeGreaterThanOrEqual(MIN_TARGET - 0.01);
    expect(outside(g.element, g.bubbleInner), `${d} (c) ${name} 요소가 말풍선 안쪽 ${fmt(g.bubbleInner)} 밖`).toEqual([]);
  }

  // (e) 말풍선 안쪽 폭 ≥ ROW_MIN이면 한 줄, 아니면 두 줄. 어느 쪽이든 글자가 줄(글 칸) 밖으로 나가지 않는다
  const content = next.bubbleContent;
  const need = rowMin(skip, next);
  const want = content.width >= need - SUBPX ? "one" : "two";
  expect(rowsOf(skip, next), `${d} (e) 안쪽 폭 ${content.width.toFixed(1)} / ROW_MIN ${need.toFixed(1)}(잰 값)`).toBe(want);
  for (const [name, r] of [["건너뛰기 글자", skip.glyphs], ["다음 면", face], ["다음 글자", next.glyphs]] as const) {
    expect(r.left, `${d} (e) ${name} 왼쪽이 글 칸 안`).toBeGreaterThanOrEqual(content.left - TOL);
    expect(r.right, `${d} (e) ${name} 오른쪽이 글 칸 안`).toBeLessThanOrEqual(content.right + TOL);
  }
  expect(outside(next.glyphs, face), `${d} (e) 다음 글자가 면 밖`).toEqual([]);

  if (want === "one") {
    // (b) 한 줄: "건너뛰기" 글자 오른쪽 끝과 "다음" 면 왼쪽 끝의 틈 ≥ 6
    const gap = face.left - skip.glyphs.right;
    expect(gap, `${d} (b) 글자–면 틈 ${gap.toFixed(2)} ≥ 6`).toBeGreaterThanOrEqual(MIN_GAP - SUBPX);
    // (d) 한 줄: 세로 가운데가 같고 면 높이 32 ± 1
    expect(Math.abs(centerY(skip.element) - centerY(next.element)), `${d} (d) 세로 가운데`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(face.height - FACE_HEIGHT), `${d} (d) 면 높이 32`).toBeLessThanOrEqual(TOL);
    // 한 줄 가로 배치: 건너뛰기 글자가 글 왼쪽 선, 다음 면 오른쪽 끝이 글 오른쪽 선
    expect(Math.abs(skip.glyphs.left - content.left), `${d} 건너뛰기 글자가 글 왼쪽 선`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(face.right - content.right), `${d} 다음 면이 글 오른쪽 선`).toBeLessThanOrEqual(TOL);
  } else {
    // 두 줄: 위 줄 오른쪽 "다음", 아래 줄 왼쪽 "건너뛰기". 요소 높이 48로 쌓아 겹치지 않는다
    expect(next.element.bottom, `${d} 두 줄: 다음이 위 줄`).toBeLessThanOrEqual(skip.element.top + TOL);
    expect(Math.abs(face.right - content.right), `${d} 두 줄: 다음 면이 글 오른쪽 선`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(skip.glyphs.left - content.left), `${d} 두 줄: 건너뛰기 글자가 글 왼쪽 선`).toBeLessThanOrEqual(TOL);
  }
}

async function measureRow(page: Page): Promise<{ next: ButtonGeometry; skip: ButtonGeometry }> {
  const [next, skip] = await settled(page, [nextButton(page), skipButton(page)]);
  if (!next || !skip) throw new Error("버튼 둘을 재지 못했다");
  return { next, skip };
}

async function expectTreeBubbleWidth(page: Page, id: string): Promise<void> {
  const { next } = await measureRow(page);
  const want = TREE_BUBBLE_WIDTH[id];
  if (want === undefined) throw new Error(`폭 기준이 없다: ${id}`);
  expect(Math.abs(next.bubble.width - want), `트리 말풍선 폭 ${next.bubble.width.toFixed(1)} / 기준 ${want}(${id})`).toBeLessThanOrEqual(TOL);
}

/** 글자 둘레 점선의 세로 여유: 글자 상자(Range)는 줄 높이보다 낮아, 글 줄 상자에 그린 점선은 위아래로 조금 더 나간다 */
const TEXT_LINE_SLACK = 4;

/**
 * 포커스 점선 하나: 3px 점선 --ink, 간격 2, 그 바깥 끝이 around를 사방 5만큼 넓힌 상자(±1).
 * kind "text"(글자 버튼)는 가로만 ±1이고, 세로는 글자에서 5 이상 5 + TEXT_LINE_SLACK 이하.
 */
async function expectRing(button: Locator, around: Rect, name: string, kind: "face" | "text" = "face"): Promise<Rect> {
  // 프로그램 포커스. Tab은 말풍선 밖으로 나가면 둘러보기를 끝내므로(02 접근성 5) 쓰지 않는다
  await button.evaluate((b) => (b as HTMLElement).focus({ preventScroll: true, focusVisible: true }));
  const ring = await focusRing(button);
  expect(ring.focused, `${name}에 포커스가 가지 않았다`).toBe(true);
  expect(ring.focusVisible, `${name}: 포커스 표시(:focus-visible)를 켜지 못했다(측정 전제)`).toBe(true);
  expect(ring.outlines.length, `${name}: 포커스 점선(outline)이 없다`).toBeGreaterThan(0);
  const o = ring.outlines.find((x) => x.style === "dotted") ?? ring.outlines[0];
  if (!o) throw new Error("outline 없음");
  const d = `${name}: outline ${o.style} ${o.width}px offset ${o.offset} ${o.color} 바깥 끝 ${fmt(o.rect)} / 기준 ${fmt(grow(around, RING_OUT))}`;
  expect(o.style, `${d} 점선`).toBe("dotted");
  expect(Math.abs(o.width - RING_WIDTH), `${d} 3px`).toBeLessThanOrEqual(0.01);
  expect(Math.abs(o.offset - RING_OFFSET), `${d} 간격 2`).toBeLessThanOrEqual(0.01);
  expect(o.color, `${d} --ink`).toBe(INK);
  const want = grow(around, RING_OUT);
  const exact = kind === "face" ? (["left", "top", "right", "bottom"] as const) : (["left", "right"] as const);
  for (const k of exact) {
    expect(Math.abs(o.rect[k] - want[k]), `${d} ${k}`).toBeLessThanOrEqual(TOL);
  }
  if (kind === "text") {
    const up = around.top - o.rect.top;
    const down = o.rect.bottom - around.bottom;
    for (const [k, v] of [["위", up], ["아래", down]] as const) {
      expect(v, `${d} ${k} 글자 바깥 ${v.toFixed(1)} ≥ 5`).toBeGreaterThanOrEqual(RING_OUT - TOL);
      expect(v, `${d} ${k} 글자 바깥 ${v.toFixed(1)} ≤ 5 + ${TEXT_LINE_SLACK}`).toBeLessThanOrEqual(RING_OUT + TEXT_LINE_SLACK);
    }
  }
  return o.rect;
}

/** 포커스 점선: "다음"은 보이는 면 둘레, "건너뛰기"는 글자 둘레. 점선이 다른 버튼의 글자와 겹치지 않는다((b)) */
async function checkFocusRings(page: Page): Promise<void> {
  const { next, skip } = await measureRow(page);
  if (!next.painted) throw new Error("다음 면이 없다");
  const nextRing = await expectRing(nextButton(page), next.painted, "다음");
  expect(intersects(nextRing, skip.glyphs), `(b) 다음 포커스 점선 ${fmt(nextRing)}이 건너뛰기 글자 ${fmt(skip.glyphs)}에 닿는다`).toBe(false);
  const skipRing = await expectRing(skipButton(page), skip.glyphs, "건너뛰기", "text");
  expect(intersects(skipRing, next.glyphs), `(b) 건너뛰기 포커스 점선 ${fmt(skipRing)}이 다음 글자 ${fmt(next.glyphs)}에 닿는다`).toBe(false);
  // 프로그램 포커스로 둘러보기가 끝나지 않았다
  await expect(tour(page)).toBeVisible();
}

/** Tab 순서 = 화면 순서. 한 줄: 건너뛰기 → 다음, 두 줄: 다음 → 건너뛰기 */
async function checkTabOrder(page: Page, browserName: string): Promise<void> {
  const { next, skip } = await measureRow(page);
  const rows = rowsOf(skip, next);
  const skipFirst = await skipButton(page).evaluate(
    (s, n) => Boolean(s.compareDocumentPosition(n as Node) & Node.DOCUMENT_POSITION_FOLLOWING),
    await nextButton(page).elementHandle(),
  );
  expect(skipFirst, `문서 순서: ${rows === "one" ? "한 줄이면 건너뛰기 → 다음" : "두 줄이면 다음 → 건너뛰기"}`).toBe(rows === "one");
  // 키보드로도 확인한다. WebKit은 Tab이 버튼에 닿지 않아(시스템 설정) Chromium에서만
  if (browserName !== "chromium") return;
  // 처음 포커스는 "다음"(02 접근성 2)
  await expect(nextButton(page)).toBeFocused();
  if (rows === "one") {
    await page.keyboard.press("Shift+Tab");
    await expect(skipButton(page), "한 줄: 다음에서 Shift+Tab이 건너뛰기로 간다").toBeFocused();
    await page.keyboard.press("Tab");
    await expect(nextButton(page), "한 줄: 건너뛰기에서 Tab이 다음으로 간다").toBeFocused();
  } else {
    await page.keyboard.press("Tab");
    await expect(skipButton(page), "두 줄: 다음에서 Tab이 건너뛰기로 간다").toBeFocused();
  }
  await expect(tour(page), "말풍선 안에서 옮긴 포커스는 둘러보기를 끝내지 않는다").toBeVisible();
}

for (const size of [S320, S390, S1280]) {
  test.describe(`tour bubble width and row rules ${size.id}`, () => {
    test.use({ viewport: size.viewport });
    test.beforeEach(() => {
      test.skip(
        test.info().project.name === "chromium-360",
        "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
      );
    });

    test(`tree_bubble_width_follows_the_floor_148_and_cap_176_rule_${size.id}`, async ({ page }) => {
      await enterBefore(page);
      await expectTreeBubbleWidth(page, size.id);
    });

    test(`before_tree_bubble_buttons_keep_invariants_a_to_e_${size.id}`, async ({ page }) => {
      await enterBefore(page);
      const { next, skip } = await measureRow(page);
      expectInvariants(skip, next, `공개 전 트리 ${size.id}`);
      if (size.id === "320") {
        expect(rowsOf(skip, next), "320: 안쪽 폭 88 < 116이라 두 줄").toBe("two");
      } else {
        expect(rowsOf(skip, next), `${size.id}: 한 줄`).toBe("one");
      }
    });

    test(`before_person_bubble_buttons_keep_invariants_a_to_e_${size.id}`, async ({ page }) => {
      await enterBefore(page);
      await nextButton(page).click();
      await expectBubble(page, BEFORE.personFront);
      const { next, skip } = await measureRow(page);
      expectInvariants(skip, next, `공개 전 사람 ${size.id}`);
    });

    test(`after_reveal_tree_bubble_buttons_keep_invariants_a_to_e_${size.id}`, async ({ page }) => {
      await enterAfter(page);
      const { next, skip } = await measureRow(page);
      expectInvariants(skip, next, `공개 후 트리 ${size.id}`);
    });

    test(`focus_ring_is_a_3px_dotted_ink_outline_5px_outside_the_face_or_text_and_never_touches_the_other_label_${size.id}`, async ({
      page,
    }) => {
      await enterBefore(page);
      await checkFocusRings(page);
    });

    test(`tab_order_follows_screen_order_${size.id === "320" ? "next_then_skip_on_two_rows" : "skip_then_next_on_one_row"}_${size.id}`, async ({
      page,
      browserName,
    }) => {
      await enterBefore(page);
      await checkTabOrder(page, browserName);
    });
  });
}

test.describe("tour bubble last button focus ring", () => {
  test.use({ viewport: S390.viewport });
  test("last_bubble_got_it_focus_ring_is_a_3px_dotted_ink_outline_5px_outside_its_face_390", async ({ page }) => {
    test.skip(test.info().project.name === "chromium-360", "창 크기를 테스트가 정한다");
    await enterBefore(page);
    // 넘기기는 키보드로(02 접근성 3: Enter는 다음 말풍선). 마우스 누름 뒤에는 WebKit이 프로그램 포커스에 포커스 표시를 켜지 않는다
    await expect(nextButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expectBubble(page, BEFORE.personFront);
    await expect(nextButton(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expectBubble(page, BEFORE.chip);
    const got = await settledOne(page, gotItButton(page));
    if (!got.painted) throw new Error("알겠어요 면이 없다");
    await expectRing(gotItButton(page), got.painted, "알겠어요");
    expect(outside(got.painted, got.element), `알겠어요 면 ${fmt(got.painted)}이 요소 ${fmt(got.element)} 밖`).toEqual([]);
  });
});

test.describe("tour bubble 360 floor", () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "chromium-360", "360 폭 프로젝트에서만");
  });

  test("tree_bubble_width_is_raised_to_the_floor_148_at_360", async ({ page }) => {
    await enterBefore(page);
    await expectTreeBubbleWidth(page, "360");
  });

  test("before_tree_bubble_buttons_keep_invariants_a_to_e_at_360_where_the_gap_is_exactly_the_minimum", async ({
    page,
  }) => {
    // QA 1차 반려 자리: 360에서 "다음" 면이 "건너뛰기" 글자를 덮었다
    await enterBefore(page);
    const { next, skip } = await measureRow(page);
    expectInvariants(skip, next, "공개 전 트리 360");
    expect(rowsOf(skip, next), "360: 바닥 148이라 한 줄").toBe("one");
  });

  test("before_person_bubble_buttons_keep_invariants_a_to_e_at_360", async ({ page }) => {
    await enterBefore(page);
    await nextButton(page).click();
    await expectBubble(page, BEFORE.personFront);
    const { next, skip } = await measureRow(page);
    expectInvariants(skip, next, "공개 전 사람 360");
  });

  test("after_reveal_tree_bubble_buttons_keep_invariants_a_to_e_at_360", async ({ page }) => {
    await enterAfter(page);
    const { next, skip } = await measureRow(page);
    expectInvariants(skip, next, "공개 후 트리 360");
  });

  test("focus_ring_is_a_3px_dotted_ink_outline_5px_outside_the_face_or_text_and_never_touches_the_other_label_at_360", async ({
    page,
  }) => {
    await enterBefore(page);
    await checkFocusRings(page);
  });

  test("tab_order_follows_screen_order_skip_then_next_on_one_row_at_360", async ({ page, browserName }) => {
    await enterBefore(page);
    await checkTabOrder(page, browserName);
  });
});
