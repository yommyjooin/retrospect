// 시즌 만들기 1단계(/seasons/new) 질문 세트 카드 넷마다 픽셀 그림이 있다(이슈 #464).
// 명세: docs/design/system.md 7절 "질문 세트 카드 그림"(28 × 16칸, 칸 4px → 112 × 64, 그림 면 높이 84·아래 2px 먹 선,
// 가운데에 2px 먹 테두리, 하나가 넷 중 하나를 뜻함), design/current/small-ui-1216.md 3절(그림 넷 표, 그리는 법 aria-hidden,
// 카드 구조 표: 그림 면 84, 그림 112 × 64 + 테두리 = 바깥 116 × 68, 면 위아래 여백 8, 카드 높이 열마다 같음, 준비 중 그림 면 opacity .45,
// 읽기 이름 그대로·그림은 읽지 않음, 폭별 카드 폭), 그림 데이터 design/current/question-set-art-464.json.
// 가짜 API와 1단계 여는 손잡이는 ../flow-04/(고치지 않고 import).
import { expect, test, type Page } from "@playwright/test";
import { installApi } from "../flow-04/fake-api";
import { openStep1, setCard } from "../flow-04/helpers";
import {
  ART,
  CARDS,
  TOL,
  dist,
  fmt,
  hexToRgb,
  inspectCard,
  sampleCells,
  type CardArt,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const W = ART.cols * ART.cellPx; // 112
const H = ART.rows * ART.cellPx; // 64
const FRAME = 2;
const FACE_HEIGHT = 84;
const FACE_GAP = 8;
/** --ink #141414 */
const INK = "rgb(20, 20, 20)";

async function open(page: Page): Promise<void> {
  await installApi(page, { loggedIn: true });
  await openStep1(page);
  for (const c of CARDS) await expect(setCard(page, c.name)).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** 자리가 멈출 때까지(두 번 잰 그림 상자가 같을 때) 기다렸다가 잰다(골라짐의 눌림 움직임을 넘긴다) */
async function settledCard(page: Page, name: string): Promise<CardArt> {
  let last: CardArt | null = null;
  let out: CardArt | null = null;
  await expect
    .poll(
      async () => {
        const a = await inspectCard(setCard(page, name));
        const same =
          last !== null &&
          Math.abs(last.content.top - a.content.top) < 0.01 &&
          Math.abs(last.content.left - a.content.left) < 0.01 &&
          Math.abs(last.card.height - a.card.height) < 0.01;
        last = a;
        if (same) out = a;
        return same;
      },
      { timeout: 5_000, intervals: [100, 150, 250] },
    )
    .toBe(true);
  if (!out) throw new Error(`${name} 카드를 재지 못했다`);
  return out;
}

/** 7절·3절 크기: 그림 112 × 64, 2px 테두리 바깥 116 × 68, 그림 면 84, 면 가운데, 위아래 여백 8, 이름 줄은 면 아래 */
function expectArtGeometry(a: CardArt, name: string): void {
  const d = `${name}: 그림 ${fmt(a.content)} / 테두리 상자 ${fmt(a.frame)} / 면 ${fmt(a.face)} / 카드 ${fmt(a.card)}`;
  expect(a.pictureCount, `${d} 그림(svg·img·canvas)이 있다`).toBeGreaterThan(0);
  expect(Math.abs(a.content.width - W), `${d} 그림 폭 ${W}`).toBeLessThanOrEqual(TOL);
  expect(Math.abs(a.content.height - H), `${d} 그림 높이 ${H}`).toBeLessThanOrEqual(TOL);
  expect(a.frame, `${d} 그림을 두른 네 변 테두리가 없다`).not.toBeNull();
  if (a.frame && a.frameBorder) {
    expect(Math.abs(a.frame.width - (W + 2 * FRAME)), `${d} 바깥 폭 116`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(a.frame.height - (H + 2 * FRAME)), `${d} 바깥 높이 68`).toBeLessThanOrEqual(TOL);
    for (const w of a.frameBorder.widths) expect(w, `${d} 테두리 2px`).toBe(FRAME);
    expect(a.frameBorder.color, `${d} 테두리 --ink`).toBe(INK);
  }
  expect(a.face, `${d} 그림 면(아래 선이 있는 조상)이 없다`).not.toBeNull();
  if (a.face && a.faceBottom && a.frame) {
    expect(Math.abs(a.face.height - FACE_HEIGHT), `${d} 그림 면 높이 84`).toBeLessThanOrEqual(TOL);
    expect(a.faceBottom.width, `${d} 면 아래 선 2px`).toBe(2);
    expect(a.faceBottom.color, `${d} 면 아래 선 --ink`).toBe(INK);
    const cx = (r: { left: number; width: number }) => r.left + r.width / 2;
    expect(Math.abs(cx(a.frame) - cx(a.face)), `${d} 그림이 면 가로 가운데`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(a.frame.top - a.face.top - FACE_GAP), `${d} 면 위 여백 8`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(a.face.bottom - a.frame.bottom - FACE_GAP), `${d} 면 아래 여백 8`).toBeLessThanOrEqual(TOL);
    // 그림이 면 안에 다 든다(좁은 카드에서 잘리지 않는다)
    expect(a.frame.left, `${d} 그림 왼쪽이 면 안`).toBeGreaterThanOrEqual(a.face.left - TOL);
    expect(a.frame.right, `${d} 그림 오른쪽이 면 안`).toBeLessThanOrEqual(a.face.right + TOL);
    expect(a.frame.left, `${d} 그림 왼쪽이 카드 안`).toBeGreaterThanOrEqual(a.card.left - TOL);
    expect(a.frame.right, `${d} 그림 오른쪽이 카드 안`).toBeLessThanOrEqual(a.card.right + TOL);
    // 이름 줄은 그림 면 아래
    expect(a.nameText, `${d} 카드 이름 글`).not.toBeNull();
    if (a.nameText) expect(a.nameText.top, `${d} 이름이 면 아래`).toBeGreaterThanOrEqual(a.face.bottom - TOL);
  }
}

/** 그림 칸이 데이터와 같은 결: 같은 글자 칸은 같은 색, 색이 뚜렷이 다른 두 글자는 다르게 보인다 */
function expectSamePattern(cells: { letter: string; rgb: number[] }[], name: string): void {
  const byLetter = new Map<string, number[][]>();
  for (const c of cells) byLetter.set(c.letter, [...(byLetter.get(c.letter) ?? []), c.rgb]);
  const rep = new Map<string, number[]>();
  for (const [letter, list] of byLetter) {
    const first = list[0] ?? [0, 0, 0];
    rep.set(letter, first);
    const off = list.filter((x) => dist(x, first) > 6).length;
    expect(off, `${name}: 글자 "${letter}" 칸 ${list.length}개 중 ${off}개가 다른 색`).toBe(0);
  }
  const letters = [...rep.keys()];
  for (const a of letters) {
    for (const b of letters) {
      if (a >= b) continue;
      const pa = hexToRgb(ART.palette[a] ?? "#000000");
      const pb = hexToRgb(ART.palette[b] ?? "#000000");
      if (dist(pa, pb) < 40) continue;
      expect(
        dist(rep.get(a) ?? [], rep.get(b) ?? []),
        `${name}: 글자 "${a}"와 "${b}"가 같은 색으로 보인다`,
      ).toBeGreaterThan(10);
    }
  }
}

/** 그림 칸 색이 데이터 palette 색 그대로(±4). 흐리게 하지 않은 고를 수 있는 카드만 */
function expectExactColors(cells: { row: number; col: number; letter: string; rgb: number[] }[], name: string): void {
  const wrong = cells.filter((c) => dist(c.rgb, hexToRgb(ART.palette[c.letter] ?? "#000000")) > 4);
  expect(
    wrong.slice(0, 5).map((c) => `(${c.row},${c.col}) "${c.letter}" ${ART.palette[c.letter]} → rgb(${c.rgb.join(",")})`),
    `${name}: palette와 다른 칸 ${wrong.length}개`,
  ).toEqual([]);
}

const SIZES = [
  { id: "320", viewport: { width: 320, height: 740 } },
  { id: "390", viewport: { width: 390, height: 844 } },
  { id: "1280", viewport: { width: 1280, height: 800 } },
];

for (const size of SIZES) {
  test.describe(`step 1 set card art ${size.id}`, () => {
    test.use({ viewport: size.viewport });
    test.beforeEach(() => {
      test.skip(
        test.info().project.name === "chromium-360",
        "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
      );
    });

    test(`each_of_the_four_cards_has_a_112x64_picture_framed_2px_centered_in_an_84_high_face_${size.id}`, async ({
      page,
    }) => {
      await open(page);
      for (const c of CARDS) expectArtGeometry(await settledCard(page, c.name), c.name);
    });

    test(`all_four_cards_are_the_same_height_${size.id}`, async ({ page }) => {
      // 3절 "카드 높이 열마다 같다(그림 면이 높이를 정한다)"
      await open(page);
      const hs: number[] = [];
      for (const c of CARDS) hs.push((await settledCard(page, c.name)).card.height);
      expect(Math.max(...hs) - Math.min(...hs), `카드 높이 ${hs.map((h) => h.toFixed(1)).join(", ")}`).toBeLessThanOrEqual(TOL);
    });
  });
}

test.describe("art content and reading", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(() => {
    test.skip(
      test.info().project.name === "chromium-360",
      "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
    );
  });

  test("pictures_are_drawn_from_the_art_data_cell_by_cell_with_palette_colors", async ({ page }) => {
    // 데이터의 칸(28 × 16, 칸 4px)마다 가운데 점이 palette 색이다. 골라진 카드의 체크·준비 중 도장 아래 칸은 뺀다.
    // 처음 골라진 카드(연말 회고)는 관계 회고를 고른 뒤 잰다.
    await open(page);
    for (const c of CARDS.filter((x) => x.key === "relationship" || x.key === "custom")) {
      const a = await settledCard(page, c.name);
      expect(a.pictureCount, `${c.name} 그림이 있다`).toBeGreaterThan(0);
      const { cells, skipped } = await sampleCells(page, a, c.key);
      expect(skipped, `${c.name}: 겹친 요소 아래 뺀 칸 수`).toBeLessThan((ART.cols * ART.rows) / 2);
      expectExactColors(cells, c.name);
    }
    await setCard(page, "관계 회고").click();
    await expect(setCard(page, "관계 회고")).toBeChecked();
    const a = await settledCard(page, "연말 회고");
    expect(a.pictureCount, "연말 회고 그림이 있다").toBeGreaterThan(0);
    const { cells, skipped } = await sampleCells(page, a, "year_end");
    expect(skipped).toBeLessThan((ART.cols * ART.rows) / 2);
    expectExactColors(cells, "연말 회고");
  });

  test("preparing_n_day_challenge_picture_follows_the_art_data_and_its_face_is_dimmed_to_45_percent", async ({
    page,
  }) => {
    // 3절 "준비 중: 그림 면 opacity .45". 흐리게 해도 데이터의 칸 결은 그대로다
    await open(page);
    const a = await settledCard(page, "n일 챌린지");
    expect(a.pictureCount, "n일 챌린지 그림이 있다").toBeGreaterThan(0);
    expect(Math.abs(a.opacity - 0.45), `그림까지 곱한 opacity ${a.opacity}`).toBeLessThanOrEqual(0.03);
    const { cells, skipped } = await sampleCells(page, a, "n_day_challenge");
    expect(skipped).toBeLessThan((ART.cols * ART.rows) / 2);
    expectSamePattern(cells, "n일 챌린지");
  });

  test("available_cards_pictures_are_not_dimmed", async ({ page }) => {
    await open(page);
    for (const c of CARDS.filter((x) => x.key !== "n_day_challenge")) {
      const a = await settledCard(page, c.name);
      expect(a.pictureCount, `${c.name} 그림이 있다`).toBeGreaterThan(0);
      expect(a.opacity, `${c.name} 그림까지 곱한 opacity`).toBe(1);
    }
  });

  test("the_four_pictures_follow_their_own_art_data", async ({ page }) => {
    // 7절 "하나가 넷 중 하나를 뜻한다": 카드마다 자기 데이터의 칸 결을 따른다(다른 카드의 그림이 아니다)
    await open(page);
    await setCard(page, "직접 짓기").click();
    await expect(setCard(page, "직접 짓기")).toBeChecked();
    for (const c of CARDS.filter((x) => x.key !== "custom")) {
      const a = await settledCard(page, c.name);
      expect(a.pictureCount, `${c.name} 그림이 있다`).toBeGreaterThan(0);
      const { cells } = await sampleCells(page, a, c.key);
      expectSamePattern(cells, c.name);
    }
  });

  test("pictures_are_hidden_from_screen_readers_and_card_names_stay_the_same", async ({ page }) => {
    // 3절 "aria-hidden(카드 이름이 이미 말한다)", "읽기 이름 지금 그대로(n일 챌린지, 준비 중 포함). 그림은 읽지 않는다"
    await open(page);
    for (const c of CARDS) {
      const a = await settledCard(page, c.name);
      expect(a.hiddenFromReaders, `${c.name} 그림이 읽히지 않게 가려져 있다`).toBe(true);
    }
    await expect(setCard(page, "n일 챌린지")).toHaveAccessibleName(/^n일 챌린지, 준비 중/);
  });
});
