// 시즌 안 화면 목록 카드의 높이 규칙(#587). 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "높이 규칙 (12-20 #587)" 표
// ("한마디를 받기 전과 받은 뒤(200)": 카드 높이·문서 높이 차이 1px 미만, 빈 목록·한마디 하나·섞여도 같다,
// "불러오기 실패": 카드 높이 그대로, 문서는 미리보기 실패 줄 높이 + 아래 여백만큼 는다,
// "줄이 생기거나 사라짐 × 스크롤이 맨 위가 아님": 보던 카드 위치 차이 1px 미만,
// "줄이 생기거나 사라짐 × 스크롤이 맨 위": 카드가 줄 높이 + 아래 여백만큼 내려간다).
// 받기 전 높이는 한마디 GET을 붙잡은 채(holdGet) 잰다. 붙잡았다는 증거(요청이 닿음, 띠가 "열기")를 먼저 단언하고, 기다리지 않고 바로 잰다.
import { expect, test, type Page, type Request } from "@playwright/test";
import { ME, type CommentSeed, type Hold, type Opened, type Reply, type ScreenId } from "./fake";
import {
  C_MINE,
  C_NEW,
  C_OLD,
  OPEN_WORD,
  RETRY,
  WROTE_TOAST,
  meMark,
  onePage,
  openCard,
  pageBack,
  pageInput,
  pageItems,
  pageSend,
  toast,
  twoOn,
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

    for (const [id, status, error] of [
      ["forbidden_403", 403, "not_participant"],
      ["not_found_404", 404, "not_found"],
    ] as const) {
      test(`an_answer_that_became_unreadable_${id}_keeps_card_heights_and_the_document_height`, async ({
        page,
      }) => {
        // "카드 아래 띠의 높이": 읽을 수 없게 된 답도 다른 상태와 같다
        const { o, holds, responses } = await openHeld(page, screen, twoOn(screen, 0));
        const before = await shape(page);
        for (const h of holds) h.release({ status, body: { error } });
        await expect.poll(responses, { timeout: 8_000 }).toBe(N);
        await expect(previewFailLine(page)).toHaveCount(0);
        await expect(card(page, o.questions[0] ?? "")).toContainText(OPEN_WORD);
        await frames(page);
        const after = await shape(page);
        expect(Math.abs(after.doc - before.doc), "문서 높이").toBeLessThan(1);
        for (let i = 0; i < N; i += 1)
          expect(
            Math.abs((after.cards[i] ?? 0) - (before.cards[i] ?? 0)),
            `카드 ${i} 높이 ${before.cards[i]} → ${after.cards[i]}`,
          ).toBeLessThan(1);
      });
    }

    for (const [id, body] of [
      ["two_hundred_characters", "별빛 아래 긴 산책 끝에 ".repeat(20).slice(0, 200)],
      ["no_spaces", "가".repeat(120) + "x".repeat(80)],
    ] as const) {
      test(`a_long_preview_${id}_stays_one_line_with_an_ellipsis_and_keeps_the_card_height`, async ({
        page,
      }) => {
        // "미리보기 글이 긺": 띠는 한 줄, 넘친 글은 …, 띠 높이는 짧은 글과 같다
        const seeds = [{ on: 0, by: "하늘", body, at: commentAt(screen, 0) }];
        const { o, holds, responses } = await openHeld(page, screen, seeds);
        const before = await shape(page);
        for (const h of holds) h.release();
        await expect.poll(responses, { timeout: 8_000 }).toBe(N);
        await expect(card(page, o.questions[0] ?? "")).not.toContainText(OPEN_WORD);
        await frames(page);
        const after = await shape(page);
        expect(
          Math.abs((after.cards[0] ?? 0) - (before.cards[0] ?? 0)),
          `긴 미리보기 카드 높이 ${before.cards[0]} → ${after.cards[0]}`,
        ).toBeLessThan(1);
        expect(Math.abs(after.doc - before.doc), "문서 높이").toBeLessThan(1);
        const line = await card(page, o.questions[0] ?? "").evaluate((el, head) => {
          /**
           * 글이 실제로 보이는 오른쪽 끝: 글 범위의 오른쪽을 글과 카드 사이 조상 가운데 넘침을 자르는(overflow-x ≠ visible) 것들의 오른쪽으로 자른다.
           * 그리고 그 끝이 넘지 말아야 할 곳: 카드 오른쪽 끝, 글 블록에서 카드까지 올라가며 만나는 오른쪽 형제 요소(꺾쇠 ›)의 왼쪽 끝.
           */
          function visibleEnd(text: Node, box: Element, cardEl: Element) {
            const range = document.createRange();
            range.selectNodeContents(text);
            let end = range.getBoundingClientRect().right;
            for (let a: Element | null = text.parentElement; a && a !== cardEl; a = a.parentElement) {
              const ox = getComputedStyle(a).overflowX;
              if (ox !== "visible") end = Math.min(end, a.getBoundingClientRect().right);
            }
            let limit = cardEl.getBoundingClientRect().right;
            for (let a: Element | null = box; a && a !== cardEl; a = a.parentElement) {
              for (let sib = a.nextElementSibling; sib; sib = sib.nextElementSibling) {
                const r = sib.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) limit = Math.min(limit, r.left);
              }
            }
            return { visibleRight: end, limitRight: limit };
          }
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!(n.textContent ?? "").includes(head)) continue;
            // 미리보기 글을 담은 블록(한 줄로 자르는 요소)
            let box = n.parentElement;
            while (box && getComputedStyle(box).display === "inline")
              box = box.parentElement;
            if (!box) return null;
            const cs = getComputedStyle(box);
            const lh =
              parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
            return {
              lines: box.getBoundingClientRect().height / lh,
              ellipsis: cs.textOverflow,
              cut: box.scrollWidth > box.clientWidth + 1,
              overflowX: cs.overflowX,
              ...visibleEnd(n, box, el),
            };
          }
          return null;
        }, body.slice(0, 12));
        expect(line, "미리보기 글이 카드에 있다").not.toBeNull();
        expect(line?.lines ?? 9, "띠의 미리보기는 한 줄").toBeLessThan(1.6);
        expect(line?.ellipsis, "넘친 글은 …").toBe("ellipsis");
        expect(line?.cut, "글이 잘려 있다").toBe(true);
        expect(
          ["hidden", "clip"],
          "미리보기 블록이 넘친 글을 자른다(overflow-x가 visible이면 …도 그려지지 않는다)",
        ).toContain(line?.overflowX);
        expect(
          (line?.visibleRight ?? 9999) - (line?.limitRight ?? 0),
          `보이는 글 끝(${line?.visibleRight})이 꺾쇠·카드 오른쪽 끝(${line?.limitRight})을 넘지 않는다`,
        ).toBeLessThanOrEqual(1);
      });
    }

    test("writing_and_deleting_on_a_page_keep_the_card_height_including_my_own_preview", async ({
      page,
    }) => {
      // "미리보기가 바뀜(쓰기, 지우기 …)": 목록 카드 높이가 바뀌지 않는다. 내 한마디("(나)")가 미리보기가 되는 경우를 넣는다
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: [{ on: 1, by: "하늘", body: C_OLD, at: commentAt(screen, 0) }],
      });
      const heightOf = (q: string) =>
        card(page, q).evaluate((el) => el.getBoundingClientRect().height);
      for (const [i, start] of [
        [0, OPEN_WORD],
        [1, C_OLD],
      ] as const) {
        const q = o.questions[i] ?? "";
        await expect(card(page, q)).toContainText(start);
        const h0 = await heightOf(q);
        await openCard(page, q);
        await pageInput(page, o).fill(C_MINE);
        await pageSend(page).click();
        await expect(toast(page, WROTE_TOAST)).toBeVisible();
        await pageBack(page).click();
        await expect(card(page, q)).toContainText(meMark(ME));
        await frames(page);
        expect(
          Math.abs((await heightOf(q)) - h0),
          `카드 ${i}: 내 한마디가 미리보기가 되어도 높이 그대로`,
        ).toBeLessThan(1);
        await openCard(page, q);
        await pageItems(page)
          .filter({ hasText: C_MINE })
          .getByRole("button", { name: /지우기/ })
          .click();
        await page
          .getByRole("dialog")
          .filter({ has: page.getByRole("button", { name: "지우기", exact: true }) })
          .filter({ hasNot: page.getByRole("button", { name: "뒤로", exact: true }) })
          .getByRole("button", { name: "지우기", exact: true })
          .click();
        await expect(pageItems(page).filter({ hasText: C_MINE })).toHaveCount(0);
        await pageBack(page).click();
        await expect(card(page, q)).toContainText(start);
        await frames(page);
        expect(
          Math.abs((await heightOf(q)) - h0),
          `카드 ${i}: 지운 뒤 높이 그대로`,
        ).toBeLessThan(1);
      }
    });

    test("a_preview_change_on_a_page_does_not_shift_the_spot_you_return_to", async ({
      page,
    }) => {
      // "한 장 화면을 닫고 돌아옴": 한 장에서 미리보기가 바뀌어도 돌아온 자리가 밀리지 않는다
      const all = Array.from({ length: 8 }, (_, i) => i);
      const o = await openList(page, screen, { answers: answers(8, all) });
      const q = o.questions[4] ?? "";
      await card(page, q).evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect.poll(() => o.comments.getsOf(o.ids[4] ?? "")).toBe(1);
      await expect.poll(() => o.comments.getsOf(o.ids[3] ?? "")).toBe(1);
      // 스크롤 위치가 두 프레임 동안 같을 때까지(스크롤이 멈춘 뒤에 잰다)
      await expect
        .poll(
          () =>
            page.evaluate(
              () =>
                new Promise<boolean>((r) => {
                  const y0 = window.scrollY;
                  requestAnimationFrame(() =>
                    requestAnimationFrame(() => r(window.scrollY === y0)),
                  );
                }),
            ),
          { message: "스크롤이 멈췄다" },
        )
        .toBe(true);
      const before = await viewportTop(card(page, q));
      await openCard(page, q);
      await pageInput(page, o).fill(C_MINE);
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      await pageBack(page).click();
      await expect(onePage(page)).toHaveCount(0);
      await expect(card(page, q)).toContainText(meMark(ME));
      await frames(page);
      expect(
        Math.abs((await viewportTop(card(page, q))) - before),
        "돌아온 자리",
      ).toBeLessThan(1);
    });

    test("the_failure_line_going_away_while_scrolled_down_keeps_the_card_being_read_in_place", async ({
      page,
    }) => {
      // "줄이 생기거나 사라짐 × 스크롤이 맨 위가 아님": 사라질 때도 보던 카드 위치 차이 1px 미만
      // 보던 카드 아래에 문서가 넉넉히 남게 둔다(문서 끝에 붙어 있으면 줄어든 높이만큼 스크롤이 저절로 줄어 변화를 가린다)
      const all = Array.from({ length: 20 }, (_, i) => i);
      const o = await openList(page, screen, {
        answers: answers(20, all),
        noGoto: true,
      });
      const lastId = o.ids[10] ?? "";
      const hold = o.comments.holdGet(lastId);
      await page.goto(o.path);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      const ref = card(page, o.questions[9] ?? "");
      await ref.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await expect.poll(() => hold.reached(), { timeout: 8_000 }).toBe(true);
      hold.release(S503);
      await expect(previewFailLine(page)).toHaveCount(1);
      await frames(page);
      const room = await page.evaluate(() => ({
        y: window.scrollY,
        below:
          (document.scrollingElement ?? document.documentElement).scrollHeight -
          window.scrollY -
          window.innerHeight,
      }));
      expect(room.y, "맨 위가 아니다").toBeGreaterThan(0);
      expect(room.below, "아래에 문서가 줄 높이보다 넉넉히 남았다").toBeGreaterThan(400);
      // 다시 시도는 성공한다(붙잡기 덮어쓰기를 걷는다). 단추는 화면 위로 지나가 있어 스크롤하지 않고 누른다
      o.comments.offAnswer(lastId);
      const topBefore = await viewportTop(ref);
      await previewFailLine(page)
        .getByRole("button", { name: RETRY, exact: true })
        .evaluate((b) => (b as HTMLButtonElement).click());
      await expect(previewFailLine(page)).toHaveCount(0);
      await frames(page);
      expect(o.comments.getsOf(lastId)).toBe(2);
      expect(
        Math.abs((await viewportTop(ref)) - topBefore),
        "줄이 사라져도 보던 카드는 그 자리",
      ).toBeLessThan(1);
    });

    test("the_failure_line_going_away_at_the_top_pulls_cards_up_by_the_line_and_its_gap", async ({
      page,
    }) => {
      // "줄이 생기거나 사라짐 × 스크롤이 맨 위": 줄이 사라지면 카드가 줄 높이 + 아래 여백만큼 올라간다
      const { o, holds, responses } = await openHeld(page, screen, []);
      for (const h of holds) h.release(S503);
      await expect.poll(responses, { timeout: 8_000 }).toBe(N);
      await expect(previewFailLine(page)).toHaveCount(1);
      await frames(page);
      const lineTop = await viewportTop(previewFailLine(page));
      const before = await shape(page);
      expect(before.scrollY).toBe(0);
      const grow = (before.tops[0] ?? 0) - lineTop;
      expect(grow).toBeGreaterThan(0);
      for (const id of o.ids) o.comments.offAnswer(id);
      await previewFailLine(page).getByRole("button", { name: RETRY, exact: true }).click();
      await expect(previewFailLine(page)).toHaveCount(0);
      await frames(page);
      const after = await shape(page);
      expect(after.scrollY, "맨 위 그대로").toBe(0);
      for (let i = 0; i < N; i += 1) {
        expect(
          Math.abs((before.tops[i] ?? 0) - (after.tops[i] ?? 0) - grow),
          `카드 ${i}는 ${grow}만큼 올라간다`,
        ).toBeLessThan(1);
        expect(
          Math.abs((after.cards[i] ?? 0) - (before.cards[i] ?? 0)),
          `카드 ${i} 높이`,
        ).toBeLessThan(1);
      }
    });
  });
}

test.describe("card heights when the owner hides and unhides on the diary page", () => {
  test("hiding_and_unhiding_the_preview_comment_keep_the_card_height", async ({
    page,
  }) => {
    // "미리보기가 바뀜(… 숨기기, 다시 보이기)": 숨기기·다시 보이기는 답 주인(다이어리)에게만 있다
    const o = await openList(page, "diary", {
      answers: answers(2),
      comments: [{ on: 0, by: "하늘", body: C_OLD, at: commentAt("diary", 0) }],
    });
    const q = o.questions[0] ?? "";
    await expect(card(page, q)).toContainText(C_OLD);
    const heightOf = () =>
      card(page, q).evaluate((el) => el.getBoundingClientRect().height);
    const h0 = await heightOf();
    await openCard(page, q);
    await pageItems(page)
      .filter({ hasText: C_OLD })
      .getByRole("button", { name: /숨기기/ })
      .click();
    await expect(pageItems(page).filter({ hasText: C_OLD })).toHaveCount(0);
    await pageBack(page).click();
    await expect(card(page, q)).toContainText(OPEN_WORD);
    await frames(page);
    expect(Math.abs((await heightOf()) - h0), "숨긴 뒤").toBeLessThan(1);
    await openCard(page, q);
    await onePage(page).getByRole("button", { name: "숨긴 한마디 보기", exact: true }).click();
    await onePage(page).getByRole("button", { name: /다시 보이기/ }).first().click();
    await expect(pageItems(page).filter({ hasText: C_OLD }).first()).toBeVisible();
    await pageBack(page).click();
    await expect(card(page, q)).toContainText(C_OLD);
    await frames(page);
    expect(Math.abs((await heightOf()) - h0), "다시 보인 뒤").toBeLessThan(1);
  });
});
