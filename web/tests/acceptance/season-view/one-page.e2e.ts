// 시즌 안 화면의 한 장 화면(#568): 목록 카드를 누르면 열린다. 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" — "한 장 화면" 표(여는 길, 몸, 본문 전체, 쪽 수 없음, 끝 장 줄 없음,
// 한마디 0, 입력 줄 하나, 쓰기 성공, 앞·뒤 장, 첫 장·끝 장, 답이 하나, 기록과 주소, 닫기, 돌아온 자리, 초점, 역할, 새로 고침),
// "두 화면이 다른 곳"(한 장 머리, 입력 줄 자리표시), "부르는 때" 7, 경계 표("내가 쓴 한마디를 한 장에서 지움").
// 07-after-reveal.md "쓰는 곳"(한 장 화면도 같은 입력 줄 하나, 토스트 "한마디를 썼어요"). features.json season-view-unified step 2.
// ❓Q11-568a(넘길 때 쓰던 글)는 정해지지 않아 보지 않는다.
import { expect, test, type Page } from "@playwright/test";
import { ME, POST_COMMENT, type ScreenId } from "./fake";
import {
  C_MINE,
  C_NEW,
  C_OLD,
  LONG_TAIL,
  OPEN_WORD,
  WROTE_TOAST,
  answers,
  card,
  cardButton,
  commentAt,
  expectShown,
  focusIsPageHeading,
  meMark,
  nextButton,
  onePage,
  openCard,
  openList,
  pageBack,
  pageInput,
  pageItems,
  pageSend,
  prevButton,
  shownQuestion,
  textAndLabelsOf,
  toast,
  twoOn,
  viewportTop,
  visibleInputs,
  visibleSends,
  withoutDates,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];

const historyLength = (page: Page) =>
  page.evaluate(() => window.history.length);
const pathOf = (page: Page) => decodeURIComponent(new URL(page.url()).pathname);

/**
 * 닫은 직후 한 번만 읽으면 앱이 닫기 뒤에 늦게 기록을 건드리는 것(늦은 back 한 번 더, 늦은 pushState)을 놓친다(#610).
 * 잠깐(300ms) 기다린 뒤 다시 본다: 한 장은 닫힌 채, 주소는 시즌 안 화면, 기록 수는 연 뒤의 값(닫기는 기록을 더하지 않는다).
 * 명세: flows 11 "한 장 화면" "기록과 주소"(한 장을 열면 기록 하나, 주소는 바꾸지 않음), "닫기"(←와 기기 뒤로 가기의 결과는 같다).
 */
async function expectClosedAndStill(
  page: Page,
  seasonPath: string,
  openedLength: number,
): Promise<void> {
  await page.waitForTimeout(300);
  expect(pathOf(page), "닫고 300ms 뒤에도 시즌 안 화면 주소").toBe(
    decodeURIComponent(seasonPath),
  );
  await expect(onePage(page), "닫고 300ms 뒤에도 한 장은 닫힌 채").toHaveCount(
    0,
  );
  expect(
    await historyLength(page),
    "닫고 300ms 뒤 기록 수는 연 뒤와 같다",
  ).toBe(openedLength);
}

/** 카드를 화면 가운데쯤에 둔다 */
async function centerCard(page: Page, q: string): Promise<void> {
  await card(page, q).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
}

for (const screen of SCREENS) {
  test.describe(`one page on ${screen} season page`, () => {
    test("a_page_shows_the_full_body_all_comments_and_exactly_one_input", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3, [0]),
        comments: [
          ...twoOn(screen, 0),
          { on: 0, by: ME, body: C_MINE, at: commentAt(screen, 2) },
        ],
      });
      await openCard(page, o.questions[0] ?? "");
      await expectShown(page, o.questions, o.questions[0] ?? "");
      await expect(onePage(page)).toContainText(LONG_TAIL);
      await expect(pageItems(page)).toHaveCount(3);
      const texts = await pageItems(page).allInnerTexts();
      expect(texts[0]).toContain(C_MINE);
      expect(texts[1]).toContain(C_NEW);
      expect(texts[2]).toContain(C_OLD);
      await expect(visibleInputs(page)).toHaveCount(1);
      await expect(pageInput(page, o)).toBeVisible();
      await expect(visibleSends(page)).toHaveCount(1);
    });

    test("the_long_body_is_not_folded_on_the_page", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(1, [0]) });
      await openCard(page, o.questions[0] ?? "");
      const tail = onePage(page).getByText(LONG_TAIL, { exact: false });
      await tail.scrollIntoViewIfNeeded();
      await expect(tail).toBeInViewport();
      await expect(
        onePage(page).getByRole("button", { name: /더 읽기|펼치기/ }),
      ).toHaveCount(0);
    });

    test("a_page_without_comments_has_no_comment_area_and_no_empty_sentence_but_has_the_input", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
      });
      await openCard(page, o.questions[1] ?? "");
      await expectShown(page, o.questions, o.questions[1] ?? "");
      await expect(pageItems(page)).toHaveCount(0);
      await expect(onePage(page)).not.toContainText(/아직|없어요/);
      await expect(pageInput(page, o)).toBeVisible();
    });

    test("a_page_has_no_page_number_and_no_end_of_flip_rows", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await openCard(page, o.questions[1] ?? "");
      const t = withoutDates(await textAndLabelsOf(onePage(page)));
      expect(t).not.toMatch(/\d+\s*\/\s*\d+/);
      expect(t).not.toMatch(/\d/);
      await nextButton(page).click();
      await expectShown(page, o.questions, o.questions[2] ?? "");
      await expect(
        onePage(page).getByRole("button", {
          name: /다음 사람|질문 보고 쓰기|목록으로 돌아가기/,
        }),
      ).toHaveCount(0);
    });

    test("the_page_head_shows_the_owner_or_the_season_name", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await expect(
        onePage(page)
          .getByRole("heading")
          .filter({ hasText: o.pageHead })
          .first(),
      ).toBeVisible();
    });

    test("prev_and_next_follow_the_list_order_and_do_not_wrap", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      const [q0, q1, q2] = o.questions as [string, string, string];
      await openCard(page, q0);
      await expectShown(page, o.questions, q0);
      await expect(prevButton(page), "첫 장에는 앞 단추가 없다").toBeHidden();
      await expect(nextButton(page)).toBeVisible();
      await nextButton(page).click();
      await expectShown(page, o.questions, q1);
      await expect(prevButton(page)).toBeVisible();
      await nextButton(page).click();
      await expectShown(page, o.questions, q2);
      await expect(nextButton(page), "끝 장에는 뒤 단추가 없다").toBeHidden();
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(400);
      expect(
        await shownQuestion(page, o.questions),
        "끝에서 처음으로 돌지 않는다",
      ).toBe(q2);
      await prevButton(page).click();
      await expectShown(page, o.questions, q1);
    });

    test("opening_from_the_middle_card_starts_on_that_card", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(4) });
      await openCard(page, o.questions[2] ?? "");
      await expectShown(page, o.questions, o.questions[2] ?? "");
      await prevButton(page).click();
      await expectShown(page, o.questions, o.questions[1] ?? "");
    });

    test("a_single_answer_has_neither_prev_nor_next", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(1) });
      await openCard(page, o.questions[0] ?? "");
      await expect(prevButton(page)).toBeHidden();
      await expect(nextButton(page)).toBeHidden();
    });

    test("swiping_sideways_moves_between_pages", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      const [q0, q1] = o.questions as [string, string];
      await openCard(page, q0);
      const box = await onePage(page).boundingBox();
      if (!box) throw new Error("한 장이 보이지 않는다");
      const y = box.y + box.height * 0.4;
      const drag = async (from: number, to: number) => {
        await page.mouse.move(from, y);
        await page.mouse.down();
        await page.mouse.move(to, y, { steps: 12 });
        await page.mouse.up();
      };
      await drag(box.x + box.width * 0.8, box.x + box.width * 0.15);
      await expectShown(page, o.questions, q1);
      await drag(box.x + box.width * 0.15, box.x + box.width * 0.8);
      await expectShown(page, o.questions, q0);
      // 첫 장에서 앞으로 쓸어도 그대로
      await drag(box.x + box.width * 0.15, box.x + box.width * 0.8);
      await page.waitForTimeout(400);
      expect(await shownQuestion(page, o.questions)).toBe(q0);
    });

    test("opening_adds_one_history_entry_flipping_adds_none_and_the_address_stays", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      const before = await historyLength(page);
      await openCard(page, o.questions[0] ?? "");
      expect(pathOf(page)).toBe(decodeURIComponent(o.path));
      await expect.poll(() => historyLength(page)).toBe(before + 1);
      await nextButton(page).click();
      await nextButton(page).click();
      await expectShown(page, o.questions, o.questions[2] ?? "");
      expect(await historyLength(page)).toBe(before + 1);
      expect(pathOf(page)).toBe(decodeURIComponent(o.path));
    });

    test("device_back_closes_the_page_and_the_next_back_leaves_the_season", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        viaParent: true,
      });
      const before = await historyLength(page);
      await openCard(page, o.questions[1] ?? "");
      await expect.poll(() => historyLength(page)).toBe(before + 1);
      await nextButton(page).click();
      await page.goBack();
      await expect(onePage(page)).toHaveCount(0);
      expect(pathOf(page)).toBe(decodeURIComponent(o.path));
      await expectClosedAndStill(page, o.path, before + 1);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await page.goBack();
      await expect
        .poll(() => pathOf(page))
        .toBe(decodeURIComponent(o.parentPath));
    });

    test("the_arrow_back_gives_the_same_result_as_device_back", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        viaParent: true,
      });
      const before = await historyLength(page);
      await openCard(page, o.questions[1] ?? "");
      await expect.poll(() => historyLength(page)).toBe(before + 1);
      await pageBack(page).click();
      await expect(onePage(page)).toHaveCount(0);
      expect(pathOf(page)).toBe(decodeURIComponent(o.path));
      await expectClosedAndStill(page, o.path, before + 1);
      // ←로 닫은 뒤 기기 뒤로 가기는 한 장을 다시 열지 않고 앞 화면으로 간다
      await page.goBack();
      await expect
        .poll(() => pathOf(page))
        .toBe(decodeURIComponent(o.parentPath));
      await expect(onePage(page)).toHaveCount(0);
    });

    test("closing_without_flipping_returns_to_the_same_scroll_spot", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(8, [0, 1, 2, 3, 4, 5, 6, 7]),
      });
      const q = o.questions[4] ?? "";
      for (const close of ["arrow", "device"] as const) {
        await centerCard(page, q);
        const before = await viewportTop(card(page, q));
        await openCard(page, q);
        if (close === "arrow") await pageBack(page).click();
        else await page.goBack();
        await expect(onePage(page)).toHaveCount(0);
        await page.waitForTimeout(300);
        const after = await viewportTop(card(page, q));
        expect(
          Math.abs(after - before),
          `${close}: 연 때의 자리`,
        ).toBeLessThanOrEqual(2);
      }
    });

    test("after_flipping_closing_shows_the_last_seen_card_and_focuses_it", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(8, [0, 1, 2, 3, 4, 5, 6, 7]),
      });
      const [q1, q3] = [o.questions[1] ?? "", o.questions[3] ?? ""];
      await openCard(page, q1);
      await nextButton(page).click();
      await nextButton(page).click();
      await expectShown(page, o.questions, q3);
      await pageBack(page).click();
      await expect(onePage(page)).toHaveCount(0);
      await expect(card(page, q3)).toBeInViewport();
      await expect(cardButton(page, q3)).toBeFocused();
    });

    test("focus_goes_to_the_page_heading_on_open_and_back_to_the_card_on_close", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      const q = o.questions[1] ?? "";
      await openCard(page, q);
      await expect.poll(() => focusIsPageHeading(page)).toBe(true);
      await expect(onePage(page)).toHaveAttribute("aria-modal", "true");
      await pageBack(page).click();
      await expect(cardButton(page, q)).toBeFocused();
    });

    test("reloading_with_a_page_open_shows_the_list_from_the_top", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(8, [0, 1, 2, 3, 4, 5, 6, 7]),
      });
      await openCard(page, o.questions[6] ?? "");
      await page.reload();
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await expect(onePage(page)).toHaveCount(0);
      expect(pathOf(page)).toBe(decodeURIComponent(o.path));
      await expect(card(page, o.questions[0] ?? "")).toBeInViewport();
    });

    test("writing_on_a_page_puts_it_on_top_and_into_the_card_band", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
      });
      const q = o.questions[1] ?? "";
      await expect(card(page, q)).toContainText(OPEN_WORD);
      await openCard(page, q);
      await pageInput(page, o).fill("한 장에서 쓴 한마디");
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      await expect(pageItems(page).first()).toContainText(
        "한 장에서 쓴 한마디",
      );
      await expect(pageInput(page, o)).toHaveValue("");
      expect(o.comments.callsTo(POST_COMMENT).map((c) => c.id)).toEqual([
        o.ids[1],
      ]);
      await pageBack(page).click();
      await expect(card(page, q)).toContainText("한 장에서 쓴 한마디");
      await expect(card(page, q)).toContainText(meMark(ME));
      await expect(card(page, q)).not.toContainText(OPEN_WORD);
    });

    test("the_single_input_writes_to_the_page_now_shown", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await openCard(page, o.questions[0] ?? "");
      await nextButton(page).click();
      await expectShown(page, o.questions, o.questions[1] ?? "");
      await pageInput(page, o).fill("넘긴 장에 쓴 한마디");
      await pageInput(page, o).press("Enter");
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      expect(o.comments.callsTo(POST_COMMENT).map((c) => c.id)).toEqual([
        o.ids[1],
      ]);
      await pageBack(page).click();
      await expect(card(page, o.questions[1] ?? "")).toContainText(
        "넘긴 장에 쓴 한마디",
      );
      await expect(card(page, o.questions[0] ?? "")).not.toContainText(
        "넘긴 장에 쓴 한마디",
      );
    });

    test("deleting_my_newest_comment_on_a_page_shows_the_next_one_in_the_band", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: [
          { on: 0, by: "하늘", body: C_OLD, at: commentAt(screen, 0) },
          { on: 0, by: ME, body: C_MINE, at: commentAt(screen, 2) },
        ],
      });
      const q = o.questions[0] ?? "";
      await expect(card(page, q)).toContainText(C_MINE);
      await openCard(page, q);
      const mine = pageItems(page).filter({ hasText: C_MINE });
      await mine.getByRole("button", { name: /지우기/ }).click();
      const sheet = page
        .getByRole("dialog")
        .filter({
          has: page.getByRole("button", { name: "지우기", exact: true }),
        })
        .filter({
          hasNot: page.getByRole("button", { name: "뒤로", exact: true }),
        });
      await sheet.getByRole("button", { name: "지우기", exact: true }).click();
      await expect(pageItems(page).filter({ hasText: C_MINE })).toHaveCount(0);
      await pageBack(page).click();
      await expect(card(page, q)).toContainText(C_OLD);
      await expect(card(page, q)).not.toContainText(C_MINE);
    });
  });
}
