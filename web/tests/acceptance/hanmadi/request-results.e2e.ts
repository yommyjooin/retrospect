// 넘겨보기 카드의 한마디 요청 결과(flows 7 "한마디 요청 결과 (12-17 #546 #545)").
// 같은 테스트를 남의 아지트 시즌 안 화면에도 돌린다(../azit-hanmadi/request-results.e2e.ts). 두 화면의 결과 견주기는 ../azit-hanmadi/parity-results.e2e.ts.
// 여기에만 있는 것: PATCH 401(숨기기는 내 답 카드에만 있다), 숨기기와 지우기가 함께 401, 목록이 있던 카드에서 다시 부른 GET 404, 내 답 카드 POST 404.
import { expect, test } from "@playwright/test";
import { ME, q } from "../flow-03/fake-api";
import { flipScreen, nextAnswer, openQuestionFlip, prevAnswer } from "../flow-03-flip/helpers";
import { DELETE_COMMENT, GET_COMMENTS, PATCH_COMMENT, POST_COMMENT } from "./fake-comments";
import {
  GONE_LINE,
  commentItem,
  commentItems,
  confirmDelete,
  deleteIn,
  hideIn,
  installHanmadi,
  myCommentInput,
  sendButton,
} from "./helpers";
import {
  DRAFT,
  UNAUTHORIZED,
  defineRequestResultTests,
  endSession,
  expectFirstAddressOnce,
  expectLineAbove,
  getsOf,
  watchArrivals,
} from "./request-results";
import { C, onMyAnswer, othersOnGaram, withMineOnMyAnswer } from "./scenarios";
import { flipSurface } from "./surface";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

defineRequestResultTests(flipSurface);

test.describe("flip card only", () => {
  test("get_404_on_a_card_that_already_showed_comments_replaces_the_list_with_the_gone_line", async ({ page }) => {
    const { comments } = await installHanmadi(page, othersOnGaram());
    const garam = comments.answerIdOf("가람", 0);
    let gone = false;
    comments.on(GET_COMMENTS, (call) =>
      gone && call.path === `/answers/${garam}/comments` ? { status: 404, body: { error: "not_found" } } : undefined,
    );
    await openQuestionFlip(page, q(0), "가람");
    await expect(commentItem(page, C.skyOnGaram)).toBeVisible();
    // 다른 기기에서 가람이 그 답을 나만 보기로 바꿨다. 다음 카드로 갔다가 돌아오면 그 카드의 GET을 다시 부른다(README 모호한 점 23)
    gone = true;
    const before = getsOf(comments, garam);
    await nextAnswer(page).click();
    await prevAnswer(page).click();
    await expect
      .poll(() => getsOf(comments, garam), { timeout: 5_000, message: "돌아온 카드에서 GET을 다시 부르지 않았다" })
      .toBeGreaterThan(before);
    await expect(page.getByText(GONE_LINE, { exact: true })).toBeVisible();
    await expect(commentItems(page)).toHaveCount(0);
    await expect(commentItem(page, C.skyOnGaram)).toHaveCount(0);
  });

  test("post_404_on_my_answer_card_shows_the_gone_line_above_the_input", async ({ page }) => {
    // 시즌 주인이 그 질문을 보관했다(계약: 보관 질문은 답 주인도 404)
    const { comments } = await installHanmadi(page, onMyAnswer());
    comments.on(POST_COMMENT, () => ({ status: 404, body: { error: "not_found" } }));
    await openQuestionFlip(page, q(0), ME);
    const input = myCommentInput(page);
    await input.fill(DRAFT);
    await sendButton(page).click();
    expect(await expectLineAbove(flipScreen(page), input, "alert")).toContain(GONE_LINE);
    await expect(input).toHaveValue(DRAFT);
  });

  test("patch_401_goes_to_the_first_address_once_without_toast_or_alert", async ({ page }) => {
    const { api, comments } = await installHanmadi(page, onMyAnswer());
    const arrivals = await watchArrivals(page);
    await openQuestionFlip(page, q(0), ME);
    comments.on(PATCH_COMMENT, () => {
      endSession(api);
      return undefined;
    });
    await hideIn(commentItem(page, C.skyOnMe)).click();
    await expectFirstAddressOnce(page, arrivals);
    expect(comments.comments.find((c) => c.body === C.skyOnMe)?.isHidden).toBe(false);
  });

  test("a_hide_and_a_delete_refused_with_401_at_the_same_time_go_to_the_first_address_once", async ({ page }) => {
    // 숨기기는 하나씩만 돈다(system.md 8-5 aria-disabled). 그래서 숨기기 하나와 지우기 하나를 함께 401로 받는다
    const { api, comments } = await installHanmadi(page, withMineOnMyAnswer());
    const arrivals = await watchArrivals(page);
    await openQuestionFlip(page, q(0), ME);
    const late401 = () => {
      endSession(api);
      return { ...UNAUTHORIZED, delayMs: 1_000 };
    };
    comments.on(PATCH_COMMENT, late401);
    comments.on(DELETE_COMMENT, late401);
    await hideIn(commentItem(page, C.skyOnMe)).click();
    await deleteIn(commentItem(page, C.meOnMe)).click();
    await confirmDelete(page).click();
    await expect.poll(() => comments.callsTo(PATCH_COMMENT).length + comments.callsTo(DELETE_COMMENT).length).toBe(2);
    await expectFirstAddressOnce(page, arrivals);
  });
});
