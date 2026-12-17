// 한마디 쓰기 거절·실패와 불러오기 실패(#481 최소 범위).
// 명세: docs/design/flows/07-after-reveal.md 한마디 경계 표("쓰는 중 그 답이 나만 보기가 됨·질문이 보관·지워짐",
// "쓰는 중 그 답을 쓴 사람이 답을 지움", "한마디 쓰기 서버 실패·네트워크 끊김"), 읽기 시트 Q7-19(불러오지 못함 → 한 줄 + "다시 시도하기"),
// 계약 contracts/comments.md(POST 404 not_found, 429 too_many_requests, GET 실패). 12-17: 내 답에 쓰기도 같은 거절("쓰기 거절 × 답 상태가 바뀜" 12-17판).
// 12-17 Q7-481b A: 개수 상한(409 comment_limit)은 없다. 대신 계정마다 60초에 10개, 넘으면 429 → 입력 줄 위 오류 줄(숫자 없음), "쓰기"는 막지 않는다.
// 거절 안내 문구는 명세에 "류"로만 있다(content-writer 미정). 테스트는 글을 단정하지 않고 알림(role=status·alert)이 뜨는지만 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME, q, type Reply } from "../flow-03/fake-api";
import { toast } from "../flow-03/helpers";
import { flipScreen, openQuestionFlip } from "../flow-03-flip/helpers";
import { GET_COMMENTS, POST_COMMENT } from "./fake-comments";
import {
  RETRY,
  WROTE_TOAST,
  commentInput,
  commentItem,
  commentItems,
  installHanmadi,
  myCommentInput,
  sendButton,
  waitForNotice,
} from "./helpers";
import { C, onMyAnswer, othersOnGaram, rateLimitedByMe } from "./scenarios";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "보내지 못해도 남아 있어야 하는 한마디";

/** 넘겨보기 화면 안 알림 줄(role=alert 또는 status). 쓰기 토스트·aria-live 문장은 뺀다 */
const errorLines = (page: Page) =>
  flipScreen(page)
    .locator('[role="alert"], [role="status"]')
    .filter({ hasText: /\S/ })
    .filter({ hasNotText: /님의 답\. / })
    .filter({ hasNotText: WROTE_TOAST });

/** 넘겨보기 화면 안, 입력칸 바로 위(120px 안)에 있는 오류 줄(role=alert 또는 status)이 보일 때까지 기다린다 */
async function expectErrorLineAbove(page: Page, input: Locator): Promise<void> {
  const lines = errorLines(page);
  await expect(lines.first()).toBeVisible({ timeout: 5_000 });
  await expect
    .poll(
      async () => {
        const ib = await input.boundingBox();
        if (!ib) return false;
        const n = await lines.count();
        for (let i = 0; i < n; i += 1) {
          const b = await lines.nth(i).boundingBox();
          if (b && b.height > 0 && b.y + b.height <= ib.y + 1 && b.y + b.height >= ib.y - 120) return true;
        }
        return false;
      },
      { timeout: 5_000, message: "입력 줄 바로 위에 오류 줄이 없다" },
    )
    .toBe(true);
}

test.describe("server refuses the comment", () => {
  test("answer_made_private_while_writing_shows_a_notice_and_keeps_the_draft", async ({ page }) => {
    const { api, comments } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await commentInput(page, "가람").fill(DRAFT);
    // 다른 기기에서 가람이 그 답을 나만 보기로 바꿨다 → 서버 404 not_found
    api.makePrivate("가람", q(0));
    await sendButton(page).click();
    await waitForNotice(page);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
    await expect(commentInput(page, "가람")).toHaveValue(DRAFT);
    await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
    await expect(commentItem(page, DRAFT)).toHaveCount(0);
  });

  test("answer_deleted_while_writing_shows_a_notice_and_keeps_the_draft", async ({ page }) => {
    const { api } = await installHanmadi(page, othersOnGaram());
    await openQuestionFlip(page, q(0), "가람");
    await commentInput(page, "가람").fill(DRAFT);
    const i = api.answers.findIndex((a) => a.by === "가람" && a.question_id === q(0).id);
    api.answers.splice(i, 1);
    await sendButton(page).click();
    await waitForNotice(page);
    await expect(commentInput(page, "가람")).toHaveValue(DRAFT);
    await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
  });
});

test.describe("server refuses a comment on my own answer (12-17)", () => {
  test("my_answer_deleted_while_writing_shows_a_notice_and_keeps_the_draft", async ({ page }) => {
    const { api, comments } = await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await myCommentInput(page).fill(DRAFT);
    // 다른 기기에서 내 답을 다이어리에서 지웠다 → 서버 404 not_found
    const i = api.answers.findIndex((a) => a.by === ME && a.question_id === q(0).id);
    api.answers.splice(i, 1);
    await sendButton(page).click();
    await waitForNotice(page);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
    await expect(myCommentInput(page)).toHaveValue(DRAFT);
    await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
    await expect(commentItem(page, DRAFT)).toHaveCount(0);
  });

  test("my_answer_question_archived_while_writing_shows_a_notice_and_keeps_the_draft", async ({ page }) => {
    // 시즌 주인이 질문을 보관했다. 흐름 03 가짜에는 보관이 없어 계약의 응답(404 not_found)을 그대로 준다
    const { comments } = await installHanmadi(page, onMyAnswer());
    comments.on(POST_COMMENT, () => ({ status: 404, body: { error: "not_found" } }));
    await openQuestionFlip(page, q(0), ME);
    await myCommentInput(page).fill(DRAFT);
    await sendButton(page).click();
    await waitForNotice(page);
    await expect(myCommentInput(page)).toHaveValue(DRAFT);
    await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
  });

  test("my_answer_made_private_on_another_device_while_writing_is_not_refused", async ({ page }) => {
    const { api } = await installHanmadi(page, onMyAnswer());
    await openQuestionFlip(page, q(0), ME);
    await myCommentInput(page).fill(DRAFT);
    api.makePrivate(ME, q(0));
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page).first()).toContainText(DRAFT);
    await expect(myCommentInput(page)).toHaveValue("");
  });

  test("write_server_error_on_my_answer_shows_an_error_line_above_the_input_and_keeps_the_draft", async ({ page }) => {
    const { comments } = await installHanmadi(page, onMyAnswer());
    comments.on(POST_COMMENT, () => ({ status: 500, body: { error: "unavailable" } }));
    await openQuestionFlip(page, q(0), ME);
    const input = myCommentInput(page);
    await input.fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, input);
    await expect(input).toHaveValue(DRAFT);
  });
});

/** 429 응답(계약 POST 11단계): Retry-After 초는 화면에 나오면 안 된다 */
const TOO_MANY: Reply = { status: 429, body: { error: "too_many_requests" }, headers: { "retry-after": "37" } };

/** 오류 줄 글에 숫자·남은 초·개수가 없다 */
async function expectNoNumberInErrorLines(page: Page): Promise<void> {
  const texts = (await errorLines(page).allInnerTexts()).map((t) => t.trim());
  expect(texts.length).toBeGreaterThan(0);
  for (const t of texts) {
    expect(t).not.toMatch(/\d/);
    expect(t).not.toMatch(/초|개/);
  }
}

test.describe("too many comment requests (429, Q7-481b A)", () => {
  test("too_many_requests_shows_an_error_line_above_the_input_without_numbers_and_keeps_the_draft", async ({
    page,
  }) => {
    // 60초 안에 이미 10개(가람·하늘·내 답에 나눠 씀) → 서버 429
    const { comments } = await installHanmadi(page, rateLimitedByMe());
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, input);
    await expectNoNumberInErrorLines(page);
    await expect(input).toHaveValue(DRAFT);
    await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
    await expect(commentItem(page, DRAFT)).toHaveCount(0);
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(1);
  });

  test("send_stays_enabled_after_too_many_requests_and_pressing_it_sends_again", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    let n = 0;
    comments.on(POST_COMMENT, () => (n++ === 0 ? TOO_MANY : undefined));
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, input);
    await expect(sendButton(page)).toBeEnabled();
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page).first()).toContainText(DRAFT);
    await expect(input).toHaveValue("");
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(2);
  });

  test("retry_after_seconds_are_never_shown_on_screen", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    comments.on(POST_COMMENT, () => TOO_MANY);
    await openQuestionFlip(page, q(0), "가람");
    await commentInput(page, "가람").fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, commentInput(page, "가람"));
    expect(await flipScreen(page).innerText()).not.toContain("37");
  });

  test("too_many_requests_on_my_answer_shows_the_same_error_line_and_keeps_the_draft", async ({ page }) => {
    await installHanmadi(page, rateLimitedByMe());
    await openQuestionFlip(page, q(0), ME);
    const input = myCommentInput(page);
    await input.fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, input);
    await expectNoNumberInErrorLines(page);
    await expect(input).toHaveValue(DRAFT);
    await expect(sendButton(page)).toBeEnabled();
  });
});

test.describe("server or network failure while writing", () => {
  for (const [id, fail] of [
    ["server_error", { status: 500, body: { error: "unavailable" } }],
    ["service_unavailable", { status: 503, body: { error: "unavailable" } }],
    ["network_lost", { status: 0, abort: true }],
  ] as const) {
    test(`write_${id}_shows_an_error_line_above_the_input_and_keeps_the_draft`, async ({ page }) => {
      const { comments } = await installHanmadi(page, othersOnGaram());
      comments.on(POST_COMMENT, () => fail);
      await openQuestionFlip(page, q(0), "가람");
      const input = commentInput(page, "가람");
      await input.fill(DRAFT);
      await sendButton(page).click();
      await expectErrorLineAbove(page, input);
      await expect(input).toHaveValue(DRAFT);
      await expect(toast(page, WROTE_TOAST)).toHaveCount(0);
      await expect(commentItems(page)).toHaveCount(2);
    });
  }

  test("pressing_send_again_after_a_failure_writes_the_comment", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    let n = 0;
    comments.on(POST_COMMENT, () => (n++ === 0 ? { status: 0, abort: true } : undefined));
    await openQuestionFlip(page, q(0), "가람");
    const input = commentInput(page, "가람");
    await input.fill(DRAFT);
    await sendButton(page).click();
    await expectErrorLineAbove(page, input);
    await expect(sendButton(page)).toBeEnabled();
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page).first()).toContainText(DRAFT);
    await expect(input).toHaveValue("");
    expect(comments.callsTo(POST_COMMENT)).toHaveLength(2);
    expect(comments.comments.filter((c) => c.body === DRAFT)).toHaveLength(1);
  });
});

test.describe("loading comments fails", () => {
  for (const [id, fail] of [
    ["server_error", { status: 500, body: { error: "unavailable" } }],
    ["network_lost", { status: 0, abort: true }],
  ] as const) {
    test(`load_${id}_shows_one_line_and_retry_then_retry_loads_the_comments`, async ({ page }) => {
      const { comments } = await installHanmadi(page, othersOnGaram());
      let failing = true;
      comments.on(GET_COMMENTS, () => (failing ? fail : undefined));
      await openQuestionFlip(page, q(0), "가람");
      const retry = flipScreen(page).getByRole("button", { name: RETRY, exact: true });
      await expect(retry).toBeVisible({ timeout: 10_000 });
      await expect(commentItem(page, C.skyOnGaram)).toHaveCount(0);
      failing = false;
      const before = comments.callsTo(GET_COMMENTS).length;
      await retry.click();
      await expect(commentItem(page, C.skyOnGaram)).toBeVisible();
      await expect(commentItems(page)).toHaveCount(2);
      await expect(retry).toHaveCount(0);
      expect(comments.callsTo(GET_COMMENTS).length).toBeGreaterThan(before);
    });
  }
});
