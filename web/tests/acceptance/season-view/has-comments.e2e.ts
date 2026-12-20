// 목록 카드 질문 단추의 설명 "한마디 있음"(Q11-590a 정함 B, 12-20 대표 "b"). 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "이 절의 ❓ (#590)" Q11-590a 표
// (받음 × 미리보기할 한마디 있음 → 설명 "한마디 있음" 하나, 그 밖 상태(한마디 0, 모두 숨김, 불러오는 중, 실패, 부르지 않음, 읽을 수 없게 된 답) → aria-describedby 없음,
// 미리보기가 생김·없어짐 → 붙이고 뗌, 알리지 않음(띠·질문 단추에 aria-live·role="status" 없음), 띠는 그대로 aria-hidden, 카드 aria-label 그대로).
// 구현 전(2026-12-20): 이 파일의 "있음" 쪽 시험은 지금 실패한다. 구현은 frontend-dev가 PR #559 머지 뒤에 한다(README "Q11-590a").
import { expect, test, type Locator, type Page } from "@playwright/test";
import { type CommentSeed, type Opened, type Reply, type ScreenId } from "./fake";
import {
  C_HIDDEN,
  C_MINE,
  C_NEW,
  OPEN_WORD,
  answers,
  card,
  cardButton,
  commentAt,
  openCard,
  openList,
  pageBack,
  pageInput,
  pageItems,
  pageSend,
  previewFailLine,
  toast,
  twoOn,
  WROTE_TOAST,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
/** 설명 글(Q11-590a B. 글은 content-writer가 바꿀 수 있다. 바뀌면 이 값만 고친다) */
const HAS_COMMENTS = "한마디 있음";
/** 카드 aria-label(두 세계 모두 답을 남긴 날이 서울 12월 1일) */
const CARD_LABEL = "12월 1일에 남긴 답";
const S503: Reply = { status: 503, body: { error: "service_unavailable" } };

/** 설명이 "한마디 있음" 하나이고 읽는 이름은 질문 글 그대로 */
async function expectDescribed(page: Page, q: string): Promise<void> {
  const b = cardButton(page, q);
  await expect(b).toHaveAccessibleName(q);
  await expect(b).toHaveAccessibleDescription(HAS_COMMENTS);
}

/** 설명이 없다: aria-describedby 속성이 없고 읽히는 설명도 없다 */
async function expectNotDescribed(page: Page, q: string): Promise<void> {
  const b = cardButton(page, q);
  await expect(b).toHaveAccessibleName(q);
  await expect(b).not.toHaveAttribute("aria-describedby");
  await expect(b).toHaveAccessibleDescription("");
}

/** 띠는 aria-hidden 그대로, 카드·띠·질문 단추에 aria-live·role=status 없음, 카드 이름 그대로 */
async function expectQuietCard(c: Locator, previewText: string): Promise<void> {
  await expect(c).toHaveAccessibleName(CARD_LABEL);
  expect(
    await c.evaluate((el, t) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        if ((n.textContent ?? "").includes(t))
          return n.parentElement?.closest('[aria-hidden="true"]') !== null;
      return null;
    }, previewText),
    "미리보기 글은 aria-hidden 띠 안",
  ).toBe(true);
  expect(
    await c.evaluate(
      (el) =>
        el.matches('[aria-live], [role="status"]') ||
        el.querySelector('[aria-live], [role="status"]') !== null,
    ),
    "카드 안에 aria-live·role=status 없음",
  ).toBe(false);
}

async function open(
  page: Page,
  screen: ScreenId,
  comments: readonly CommentSeed[],
  n = 2,
): Promise<Opened> {
  return openList(page, screen, { answers: answers(n), comments });
}

for (const screen of SCREENS) {
  test.describe(`has-comments description on ${screen} cards`, () => {
    test("a_card_with_a_preview_has_the_description_and_nothing_else_is_read", async ({
      page,
    }) => {
      const o = await open(page, screen, twoOn(screen, 0));
      const q0 = o.questions[0] ?? "";
      await expect(card(page, q0)).toContainText(C_NEW);
      await expectDescribed(page, q0);
      await expectQuietCard(card(page, q0), C_NEW);
    });

    test("a_card_without_comments_has_no_description", async ({ page }) => {
      const o = await open(page, screen, twoOn(screen, 0));
      const q1 = o.questions[1] ?? "";
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
      await expect(card(page, q1)).toContainText(OPEN_WORD);
      await expect.poll(() => o.comments.getsOf(o.ids[1] ?? "")).toBe(1);
      await expectNotDescribed(page, q1);
    });

    test("a_card_while_loading_has_no_description_and_gets_it_when_the_preview_arrives", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      const hold = o.comments.holdGet(o.ids[0] ?? "");
      await page.goto(o.path);
      const q0 = o.questions[0] ?? "";
      await expect(card(page, q0)).toBeVisible();
      await expect.poll(() => hold.reached()).toBe(true);
      await expect(card(page, q0)).toContainText(OPEN_WORD);
      await expectNotDescribed(page, q0);
      hold.release();
      await expect(card(page, q0)).toContainText(C_NEW);
      await expectDescribed(page, q0);
      await expectQuietCard(card(page, q0), C_NEW);
    });

    test("a_card_whose_comments_failed_to_load_has_no_description", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      o.comments.onAnswer(o.ids[0] ?? "", (c) =>
        c.method === "GET" ? S503 : undefined,
      );
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expectNotDescribed(page, o.questions[0] ?? "");
    });

    for (const [id, status] of [
      ["forbidden_403", 403],
      ["not_found_404", 404],
    ] as const) {
      test(`a_card_whose_answer_became_unreadable_${id}_has_no_description`, async ({
        page,
      }) => {
        const o = await openList(page, screen, {
          answers: answers(2),
          comments: twoOn(screen, 0),
          noGoto: true,
        });
        o.comments.onAnswer(o.ids[0] ?? "", (c) =>
          c.method === "GET"
            ? {
                status,
                body: { error: status === 403 ? "not_participant" : "not_found" },
              }
            : undefined,
        );
        await page.goto(o.path);
        await expect.poll(() => o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
        await page.waitForTimeout(300);
        await expect(card(page, o.questions[0] ?? "")).toContainText(OPEN_WORD);
        await expectNotDescribed(page, o.questions[0] ?? "");
      });
    }

    test("a_card_not_yet_loaded_far_below_has_no_description", async ({
      page,
    }) => {
      const all = Array.from({ length: 14 }, (_, i) => i);
      const o = await openList(page, screen, {
        answers: answers(14, all),
        comments: [{ on: 13, by: "하늘", body: C_NEW, at: commentAt(screen, 0) }],
      });
      await page.waitForTimeout(800);
      expect(o.comments.getsOf(o.ids[13] ?? ""), "끝 카드는 아직 부르지 않았다").toBe(0);
      await expectNotDescribed(page, o.questions[13] ?? "");
    });

    test("writing_the_first_comment_adds_the_description_and_deleting_it_removes_it", async ({
      page,
    }) => {
      const o = await open(page, screen, []);
      const q0 = o.questions[0] ?? "";
      await expect.poll(() => o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
      await expectNotDescribed(page, q0);
      await openCard(page, q0);
      await pageInput(page, o).fill(C_MINE);
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      await pageBack(page).click();
      await expect(card(page, q0)).toContainText(C_MINE);
      await expectDescribed(page, q0);
      await expectQuietCard(card(page, q0), C_MINE);
      // 내 하나뿐인 한마디를 지우면 미리보기할 한마디가 없어 설명을 뗀다
      await openCard(page, q0);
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
      await expect(pageItems(page)).toHaveCount(0);
      await pageBack(page).click();
      await expect(card(page, q0)).toContainText(OPEN_WORD);
      await expectNotDescribed(page, q0);
    });
  });
}

test.describe("has-comments description on diary cards only", () => {
  test("a_card_whose_comments_are_all_hidden_has_no_description", async ({
    page,
  }) => {
    const o = await open(page, "diary", [
      { on: 0, by: "하늘", body: C_HIDDEN, at: commentAt("diary", 0), hidden: true },
    ]);
    const q0 = o.questions[0] ?? "";
    await expect.poll(() => o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
    await page.waitForTimeout(300);
    await expect(card(page, q0)).toContainText(OPEN_WORD);
    await expectNotDescribed(page, q0);
  });

  test("hiding_the_only_preview_comment_removes_the_description", async ({
    page,
  }) => {
    const o = await open(page, "diary", [
      { on: 0, by: "하늘", body: C_NEW, at: commentAt("diary", 0) },
    ]);
    const q0 = o.questions[0] ?? "";
    await expect(card(page, q0)).toContainText(C_NEW);
    await expectDescribed(page, q0);
    await openCard(page, q0);
    await pageItems(page)
      .filter({ hasText: C_NEW })
      .getByRole("button", { name: /숨기기/ })
      .click();
    await expect(pageItems(page).filter({ hasText: C_NEW })).toHaveCount(0);
    await pageBack(page).click();
    await expect(card(page, q0)).toContainText(OPEN_WORD);
    await expectNotDescribed(page, q0);
  });

  test("a_new_newest_comment_keeps_the_same_description", async ({ page }) => {
    const o = await open(page, "diary", twoOn("diary", 0));
    const q0 = o.questions[0] ?? "";
    await expect(card(page, q0)).toContainText(C_NEW);
    await openCard(page, q0);
    await pageInput(page, o).fill(C_MINE);
    await pageSend(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await pageBack(page).click();
    await expect(card(page, q0)).toContainText(C_MINE);
    await expectDescribed(page, q0);
  });
});
