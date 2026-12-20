// 시즌 안 화면(#568) 한마디 실패. 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" — "미리보기 실패 줄 (12-18 안 A)" 표(줄 하나, 실패한 답의 카드,
// 실패 0, "다시 시도하기"는 실패한 답만, 다시 부르는 동안, 다시 부른 결과, 줄이 생겨도 보던 카드가 움직이지 않음, 읽을 수 없게 된 답),
// "한 장 화면" 표("한마디 불러오기 실패", "입력 줄": 429·쓰기 실패·401은 7절 표 그대로), 경계 표("여러 한마디 요청이 401").
// 07-after-reveal.md "한마디 요청 결과"(시즌 안 화면 목록의 GET 결과, 409 not_revealed는 실패와 같음, 403·404 = GONE_LINE). features.json step 5.
import { expect, test } from "@playwright/test";
import { watchArrivals } from "../hanmadi/request-results";
import { GET_COMMENTS, type Opened, type Reply, type ScreenId } from "./fake";
import {
  C_NEW,
  GONE_LINE,
  LONG_TAIL,
  SHORT_BODIES,
  expectShown,
  nextButton,
  OPEN_WORD,
  PREVIEW_FAIL,
  RETRY,
  answers,
  card,
  onePage,
  openCard,
  openList,
  pageBack,
  pageInput,
  pageItems,
  pageSend,
  previewFailLine,
  settle,
  twoOn,
  viewportTop,
  visibleFailTexts,
  visibleRetries,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
const S503: Reply = { status: 503, body: { error: "service_unavailable" } };
const gets = (o: Opened) => o.ids.map((id) => o.comments.getsOf(id));

/** 목록 GET이 이 답들에서 실패하게 둔다(GET만) */
function failGets(
  o: Opened,
  which: readonly number[],
  reply: Reply = S503,
): void {
  for (const i of which) {
    const id = o.ids[i];
    if (id)
      o.comments.onAnswer(id, (c) => (c.method === "GET" ? reply : undefined));
  }
}

for (const screen of SCREENS) {
  test.describe(`comment failures on ${screen} season page`, () => {
    test("five_failed_previews_show_one_line_and_one_retry_above_the_first_card", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(5),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      failGets(o, [0, 1, 2, 3, 4]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expect(visibleRetries(page)).toHaveCount(1);
      await expect(visibleFailTexts(page)).toHaveCount(1);
      // 자리: 첫 목록 카드 위
      const line = await previewFailLine(page).boundingBox();
      const first = await card(page, o.questions[0] ?? "").boundingBox();
      expect((line?.y ?? 0) + (line?.height ?? 0)).toBeLessThanOrEqual(
        (first?.y ?? 0) + 1,
      );
      for (const q of o.questions)
        await expect(card(page, q)).toContainText(OPEN_WORD);
      // 실패한 카드도 열린다
      await openCard(page, o.questions[2] ?? "");
      await expect(pageInput(page, o)).toBeVisible();
    });

    test("no_failure_means_no_line", async ({ page }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 0),
      });
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      await expect(previewFailLine(page)).toHaveCount(0);
      await expect(visibleRetries(page)).toHaveCount(0);
    });

    test("retry_fetches_only_the_failed_answers_and_the_line_goes_away", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(5),
        comments: twoOn(screen, 1),
        noGoto: true,
      });
      failGets(o, [1, 3]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1, 1, 1]);
      o.comments.offAnswer(o.ids[1] ?? "").offAnswer(o.ids[3] ?? "");
      await visibleRetries(page).click();
      await expect.poll(() => gets(o)).toEqual([1, 2, 1, 2, 1]);
      await expect(previewFailLine(page)).toHaveCount(0);
      await expect(card(page, o.questions[1] ?? "")).toContainText(C_NEW);
      await settle(page);
      expect(gets(o)).toEqual([1, 2, 1, 2, 1]);
    });

    test("while_retrying_the_line_stays_and_the_button_cannot_send_twice", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        noGoto: true,
      });
      failGets(o, [1]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      o.comments.offAnswer(o.ids[1] ?? "");
      const hold = o.comments.holdGet(o.ids[1] ?? "");
      const retry = visibleRetries(page);
      await retry.click();
      await expect.poll(() => hold.reached()).toBe(true);
      await expect(previewFailLine(page)).toHaveCount(1);
      await retry.click({ force: true, timeout: 2_000 }).catch(() => undefined);
      await retry.click({ force: true, timeout: 2_000 }).catch(() => undefined);
      await settle(page, 500);
      expect(
        o.comments.getsOf(o.ids[1] ?? ""),
        "다시 부르는 동안 같은 요청을 둘로 보내지 않는다",
      ).toBe(2);
      hold.release();
      await expect(previewFailLine(page)).toHaveCount(0);
    });

    test("a_retry_that_fails_again_keeps_the_line", async ({ page }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        noGoto: true,
      });
      failGets(o, [0, 2]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await visibleRetries(page).click();
      await expect.poll(() => gets(o)).toEqual([2, 1, 2]);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expect(visibleRetries(page)).toHaveCount(1);
    });

    test("forbidden_or_not_found_previews_show_no_failure_line", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 2),
        noGoto: true,
      });
      failGets(o, [0], { status: 403, body: { error: "not_participant" } });
      failGets(o, [1], { status: 404, body: { error: "not_found" } });
      await page.goto(o.path);
      await expect(card(page, o.questions[2] ?? "")).toContainText(C_NEW);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      await settle(page, 500);
      await expect(previewFailLine(page)).toHaveCount(0);
      await expect(visibleRetries(page)).toHaveCount(0);
      await expect(card(page, o.questions[0] ?? "")).toContainText(OPEN_WORD);
      await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
      // 한 장: 읽을 수 없게 된 답 한 줄, 다시 시도 없음, 본문과 입력 줄은 그대로
      await openCard(page, o.questions[0] ?? "");
      await expect(onePage(page)).toContainText(GONE_LINE);
      await expect(
        onePage(page).getByRole("button", { name: RETRY, exact: true }),
      ).toHaveCount(0);
      await expect(onePage(page)).toContainText(answers(3)[0]?.body ?? "");
      await expect(pageInput(page, o)).toBeVisible();
    });

    test("not_revealed_409_and_a_dropped_connection_count_as_failures", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        noGoto: true,
      });
      failGets(o, [0], { status: 409, body: { error: "not_revealed" } });
      failGets(o, [1], { status: 0, abort: true });
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expect(visibleRetries(page)).toHaveCount(1);
    });

    test("a_retry_answered_with_404_leaves_the_failures_and_the_card_says_open", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        noGoto: true,
      });
      failGets(o, [1]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      failGets(o, [1], { status: 404, body: { error: "not_found" } });
      await visibleRetries(page).click();
      await expect.poll(() => o.comments.getsOf(o.ids[1] ?? "")).toBe(2);
      await expect(previewFailLine(page)).toHaveCount(0);
      await expect(card(page, o.questions[1] ?? "")).toContainText(OPEN_WORD);
    });

    test("the_line_appearing_does_not_move_the_card_being_read", async ({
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
      await expect.poll(() => hold.reached(), { timeout: 5_000 }).toBe(true);
      await page.waitForTimeout(300);
      const before = await viewportTop(ref);
      hold.release(S503);
      await expect(previewFailLine(page)).toHaveCount(1);
      await page.waitForTimeout(300);
      const after = await viewportTop(ref);
      expect(
        Math.abs(after - before),
        "맨 위에 줄이 생겨도 보던 카드는 그 자리",
      ).toBeLessThanOrEqual(2);
    });

    test("a_failed_page_shows_one_line_and_retries_only_that_answer", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      failGets(o, [0]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      await openCard(page, o.questions[0] ?? "");
      await expect(onePage(page)).toContainText(PREVIEW_FAIL);
      const retry = onePage(page).getByRole("button", {
        name: RETRY,
        exact: true,
      });
      await expect(retry).toHaveCount(1);
      await expect(pageInput(page, o)).toBeVisible();
      o.comments.offAnswer(o.ids[0] ?? "");
      await retry.click();
      await expect(pageItems(page)).toHaveCount(2);
      expect(gets(o)).toEqual([2, 1, 1]);
      await pageBack(page).click();
      await expect(previewFailLine(page)).toHaveCount(0);
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    });

    test("a_write_failure_on_a_page_keeps_the_text_and_shows_an_alert_above_the_input", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on("POST /answers/{answer_id}/comments", () => S503);
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill("보내지 못할 한마디");
      await pageSend(page).click();
      const alert = onePage(page).getByRole("alert").filter({ hasText: /\S/ });
      await expect(alert.first()).toBeVisible();
      const a = await alert.first().boundingBox();
      const i = await pageInput(page, o).boundingBox();
      expect((a?.y ?? 0) + (a?.height ?? 0)).toBeLessThanOrEqual(
        (i?.y ?? 0) + 1,
      );
      await expect(pageInput(page, o)).toHaveValue("보내지 못할 한마디");
    });

    test("too_many_requests_on_a_page_shows_a_status_without_numbers", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on("POST /answers/{answer_id}/comments", () => ({
        status: 429,
        body: { error: "too_many_requests" },
        headers: { "retry-after": "37" },
      }));
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill("너무 빨리 쓴 한마디");
      await pageSend(page).click();
      await expect
        .poll(
          () => o.comments.callsTo("POST /answers/{answer_id}/comments").length,
        )
        .toBe(1);
      const line = onePage(page).getByRole("status").filter({ hasText: /\S/ });
      await expect(line.first()).toBeVisible();
      await expect(
        onePage(page).getByRole("alert").filter({ hasText: /\S/ }),
      ).toHaveCount(0);
      await expect(line.first()).not.toContainText(/\d|초|개/);
      await expect(pageInput(page, o)).toHaveValue("너무 빨리 쓴 한마디");
      await expect(pageSend(page)).toBeEnabled();
    });

    test("the_failure_line_scrolls_with_the_list_and_is_not_pinned", async ({
      page,
    }) => {
      // flows 11 "미리보기 실패 줄" "스크롤": 줄은 목록과 함께 스크롤된다(고정하지 않는다)
      const all = Array.from({ length: 8 }, (_, i) => i);
      const o = await openList(page, screen, {
        answers: answers(8, all),
        noGoto: true,
      });
      failGets(o, [0]);
      await page.goto(o.path);
      await expect(previewFailLine(page)).toHaveCount(1);
      await page.waitForTimeout(300);
      const lineBefore = await viewportTop(previewFailLine(page));
      const cardBefore = await viewportTop(card(page, o.questions[0] ?? ""));
      const y0 = await page.evaluate(() => window.scrollY);
      await page.evaluate(() => window.scrollBy(0, 200));
      await page.waitForTimeout(300);
      const moved = (await page.evaluate(() => window.scrollY)) - y0;
      expect(moved, "목록이 200px 내려갔다").toBeGreaterThan(150);
      const lineAfter = await viewportTop(previewFailLine(page));
      const cardAfter = await viewportTop(card(page, o.questions[0] ?? ""));
      expect(
        Math.abs(lineBefore - lineAfter - moved),
        "줄은 스크롤만큼 같이 올라간다",
      ).toBeLessThan(1);
      expect(
        Math.abs(lineAfter - lineBefore - (cardAfter - cardBefore)),
        "줄과 첫 카드가 같이 움직인다",
      ).toBeLessThan(1);
    });

    test("tapping_a_card_while_offline_opens_the_page_and_keeps_received_comments", async ({
      page,
    }) => {
      // flows 11 경계 "네트워크가 끊긴 채 카드를 누름": 한 장이 열린다(본문은 이미 있다). 받은 한마디는 그대로
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 0),
      });
      const q0 = o.questions[0] ?? "";
      await expect(card(page, q0)).toContainText(C_NEW);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      o.comments.on(GET_COMMENTS, () => ({ status: 0, abort: true }));
      await openCard(page, q0);
      await expect(onePage(page)).toContainText(SHORT_BODIES[0]);
      await expect(pageItems(page)).toHaveCount(2);
      await expect(onePage(page)).not.toContainText(PREVIEW_FAIL);
      await settle(page, 600);
      expect(gets(o), "받은 답은 다시 부르지 않는다").toEqual([1, 1, 1]);
    });

    test("tapping_through_to_an_unloaded_answer_while_offline_loads_it_once_and_shows_the_page_failure_line", async ({
      page,
    }) => {
      // 같은 경계 줄: 부르지 않음이면 부르고, 실패하면 한마디 자리 실패 한 줄(+ "다시 시도하기")
      const all = Array.from({ length: 14 }, (_, i) => i);
      const o = await openList(page, screen, { answers: answers(14, all) });
      const last = o.ids[13] ?? "";
      await settle(page, 600);
      expect(o.comments.getsOf(last), "끝 답은 아직 부르지 않았다").toBe(0);
      o.comments.on(GET_COMMENTS, () => ({ status: 0, abort: true }));
      await openCard(page, o.questions[0] ?? "");
      for (let i = 1; i <= 13; i += 1) {
        await nextButton(page).click();
        await expectShown(page, o.questions, o.questions[i] ?? "");
      }
      await expect(onePage(page)).toContainText(LONG_TAIL);
      await expect(onePage(page)).toContainText(PREVIEW_FAIL);
      await expect(
        onePage(page).getByRole("button", { name: RETRY, exact: true }),
      ).toHaveCount(1);
      await expect(pageInput(page, o)).toBeVisible();
      await settle(page, 600);
      expect(o.comments.getsOf(last)).toBe(1);
    });

    test("many_comment_requests_answered_401_go_to_the_web_front_once", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(5),
        noGoto: true,
      });
      o.comments.on(GET_COMMENTS, () => ({
        status: 401,
        body: { error: "unauthorized" },
        headers: { "www-authenticate": "Bearer" },
      }));
      const arrivals = await watchArrivals(page);
      await page.goto(o.path);
      await expect.poll(() => arrivals(), { timeout: 8_000 }).toBe(1);
      await settle(page, 1_500);
      expect(arrivals()).toBe(1);
      await expect(previewFailLine(page)).toHaveCount(0);
    });
  });
}
