// 시즌 안 화면 목록 카드의 높이 규칙(#587). 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "높이 규칙 (12-20 #587)" 표
// ("한마디를 받기 전과 받은 뒤(200)": 카드 높이·문서 높이 차이 1px 미만, 빈 목록·한마디 하나·섞여도 같다,
// "불러오기 실패": 카드 높이 그대로, 문서는 미리보기 실패 줄 높이 + 아래 여백만큼 는다,
// "줄이 생기거나 사라짐 × 스크롤이 맨 위가 아님": 보던 카드 위치 차이 1px 미만,
// "줄이 생기거나 사라짐 × 스크롤이 맨 위": 카드가 줄 높이 + 아래 여백만큼 내려간다).
// 받기 전 높이는 한마디 GET을 붙잡은 채(holdGet) 잰다. 붙잡았다는 증거(요청이 닿음, 띠가 "열기")를 먼저 단언하고, 기다리지 않고 바로 잰다.
import { expect, test, type Page, type Request } from "@playwright/test";
import { type CommentSeed, type Hold, type Opened, type Reply, type ScreenId } from "./fake";
import {
  C_NEW,
  C_OLD,
  OPEN_WORD,
  answers,
  card,
  cards,
  commentAt,
  openList,
  previewFailLine,
  viewportTop,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
const N = 4;
const S503: Reply = { status: 503, body: { error: "service_unavailable" } };

interface Shape {
  doc: number;
  cards: number[];
  tops: number[];
  scrollY: number;
}

/** 문서 높이, 목록 카드 높이(목록 순서), 카드의 화면 위 끝, 세로 스크롤 */
async function shape(page: Page): Promise<Shape> {
  const list = cards(page);
  const n = await list.count();
  const boxes = await Promise.all(
    Array.from({ length: n }, (_, i) =>
      list.nth(i).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { h: r.height, top: r.top };
      }),
    ),
  );
  const { doc, scrollY } = await page.evaluate(() => ({
    doc: (document.scrollingElement ?? document.documentElement).scrollHeight,
    scrollY: window.scrollY,
  }));
  return {
    doc,
    cards: boxes.map((b) => b.h),
    tops: boxes.map((b) => b.top),
    scrollY,
  };
}

/** 한마디 GET 응답이 브라우저에 다 닿은 수(실패·끊김 포함) */
function watchCommentResponses(page: Page): () => number {
  let done = 0;
  const hit = (r: Request) => {
    if (r.method() === "GET" && /\/answers\/[^/]+\/comments$/.test(new URL(r.url()).pathname))
      done += 1;
  };
  page.on("requestfinished", hit);
  page.on("requestfailed", hit);
  return () => done;
}

/** 다음 그리기 두 번(응답을 받은 화면이 그려질 때까지) */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );

/** 모든 답의 GET을 붙잡고 연다. 붙잡힌 증거를 단언한 뒤 돌려준다 */
async function openHeld(
  page: Page,
  screen: ScreenId,
  seeds: readonly CommentSeed[],
): Promise<{ o: Opened; holds: Hold[]; responses: () => number }> {
  const o = await openList(page, screen, {
    answers: answers(N),
    comments: seeds,
    noGoto: true,
  });
  const holds = o.ids.map((id) => o.comments.holdGet(id));
  const responses = watchCommentResponses(page);
  await page.goto(o.path);
  await expect(card(page, o.questions[0] ?? "")).toBeVisible();
  await expect
    .poll(() => holds.map((h) => h.reached()), {
      message: "모든 답의 한마디 GET이 붙잡혀 있다(받기 전)",
      timeout: 8_000,
    })
    .toEqual(holds.map(() => true));
  for (const q of o.questions)
    await expect(card(page, q), "받기 전 띠는 \"열기\"").toContainText(OPEN_WORD);
  expect(responses(), "받기 전에는 응답이 하나도 닿지 않았다").toBe(0);
  return { o, holds, responses };
}

const KINDS: readonly {
  id: string;
  seeds: (s: ScreenId) => CommentSeed[];
  /** 받은 뒤 미리보기가 보일 답 번호(받았다는 화면 증거) */
  shown: number[];
}[] = [
  { id: "empty", seeds: () => [], shown: [] },
  {
    id: "one_comment_each",
    seeds: (s) =>
      Array.from({ length: N }, (_, i) => ({
        on: i,
        by: "하늘",
        body: C_OLD,
        at: commentAt(s, 0),
      })),
    shown: [0, 1, 2, 3],
  },
  {
    id: "mixed_even_answers_only",
    seeds: (s) => [
      { on: 0, by: "눈오리", body: C_NEW, at: commentAt(s, 1) },
      { on: 2, by: "하늘", body: C_OLD, at: commentAt(s, 0) },
    ],
    shown: [0, 2],
  },
];

for (const screen of SCREENS) {
  test.describe(`card heights on ${screen} season page`, () => {
    for (const k of KINDS) {
      test(`receiving_comments_${k.id}_changes_neither_card_heights_nor_the_document_height`, async ({
        page,
      }) => {
        const { o, holds, responses } = await openHeld(page, screen, k.seeds(screen));
        // 기다리지 않고 바로 잰다(받기 전)
        const before = await shape(page);
        expect(before.cards).toHaveLength(N);
        for (const h of holds) h.release();
        await expect.poll(responses, { timeout: 8_000 }).toBe(N);
        for (const i of k.shown)
          await expect(card(page, o.questions[i] ?? "")).not.toContainText(
            OPEN_WORD,
          );
        await frames(page);
        const after = await shape(page);
        expect(
          Math.abs(after.doc - before.doc),
          `문서 높이 ${before.doc} → ${after.doc}`,
        ).toBeLessThan(1);
        for (let i = 0; i < N; i += 1)
          expect(
            Math.abs((after.cards[i] ?? 0) - (before.cards[i] ?? 0)),
            `카드 ${i} 높이 ${before.cards[i]} → ${after.cards[i]}`,
          ).toBeLessThan(1);
      });
    }

    test("a_failure_at_the_top_keeps_card_heights_and_pushes_cards_down_by_the_line_and_its_gap", async ({
      page,
    }) => {
      const { o, holds, responses } = await openHeld(page, screen, []);
      const before = await shape(page);
      expect(before.scrollY, "맨 위").toBe(0);
      for (const h of holds) h.release(S503);
      await expect.poll(responses, { timeout: 8_000 }).toBe(N);
      await expect(previewFailLine(page)).toHaveCount(1);
      await frames(page);
      const after = await shape(page);
      expect(after.scrollY, "맨 위에서는 스크롤 자리를 맞추지 않는다").toBe(0);
      for (let i = 0; i < N; i += 1)
        expect(
          Math.abs((after.cards[i] ?? 0) - (before.cards[i] ?? 0)),
          `카드 ${i} 높이 ${before.cards[i]} → ${after.cards[i]}`,
        ).toBeLessThan(1);
      // 줄 높이 + 아래 여백 = 첫 카드 위 끝 - 줄 위 끝
      const lineTop = await viewportTop(previewFailLine(page));
      const firstTop = await viewportTop(card(page, o.questions[0] ?? ""));
      const grow = firstTop - lineTop;
      expect(grow, "줄이 첫 카드 위에 있다").toBeGreaterThan(0);
      expect(
        Math.abs(after.doc - before.doc - grow),
        `문서는 줄 높이 + 아래 여백(${grow})만큼만 는다: ${before.doc} → ${after.doc}`,
      ).toBeLessThan(1);
      for (let i = 0; i < N; i += 1)
        expect(
          Math.abs((after.tops[i] ?? 0) - (before.tops[i] ?? 0) - grow),
          `카드 ${i}는 ${grow}만큼 내려간다`,
        ).toBeLessThan(1);
    });

    test("a_failure_while_scrolled_down_keeps_the_card_being_read_in_place_and_its_height", async ({
      page,
    }) => {
      const all = Array.from({ length: 14 }, (_, i) => i);
      const o = await openList(page, screen, {
        answers: answers(14, all),
        noGoto: true,
      });
      const lastId = o.ids[13] ?? "";
      const hold = o.comments.holdGet(lastId);
      await page.goto(o.path);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      const ref = card(page, o.questions[12] ?? "");
      await ref.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await expect
        .poll(() => hold.reached(), {
          message: "끝 답의 GET이 붙잡혀 있다",
          timeout: 8_000,
        })
        .toBe(true);
      await expect(card(page, o.questions[13] ?? "")).toContainText(OPEN_WORD);
      await expect(previewFailLine(page)).toHaveCount(0);
      const y0 = await page.evaluate(() => window.scrollY);
      expect(y0, "스크롤이 맨 위가 아니다").toBeGreaterThan(0);
      const topBefore = await viewportTop(ref);
      const hBefore = await ref.evaluate((el) => el.getBoundingClientRect().height);
      hold.release(S503);
      await expect(previewFailLine(page)).toHaveCount(1);
      await frames(page);
      const topAfter = await viewportTop(ref);
      const hAfter = await ref.evaluate((el) => el.getBoundingClientRect().height);
      expect(
        Math.abs(topAfter - topBefore),
        `보던 카드 위치 ${topBefore} → ${topAfter}`,
      ).toBeLessThan(1);
      expect(Math.abs(hAfter - hBefore), "보던 카드 높이").toBeLessThan(1);
    });
  });
}
