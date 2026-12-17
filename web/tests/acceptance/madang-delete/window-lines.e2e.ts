// 마당 내 답 지우기(#525): 마지막 보이는 답, 확인 창의 한 줄(한마디 판정)과 기념품 줄, 숫자 없음.
// 명세: docs/design/flows/03-answer.md "내 답 읽기의 [지우기]" 분기표, "확인 창"(한 줄·기념품 줄·줄 순서·숫자),
// "실패와 경계"(409 last_visible_answer, 판정을 받지 못함), "절대 일어나지 않는다" 1·2·4·5·13. 문구 my-answer-read-edit-copy.md "#525" W4–W6.
// PM 결정(대표 확인 전): Q3-525b B — 한마디 판정이 끝나야 "지우기"를 보낸다. 판정 실패면 실패 문장, 다시 누르면 판정부터 다시.
// 기념품 판정: GET /me/azit의 sole_answer_id가 그 답이면 줄(다이어리와 같은 함수). 실패면 줄 없이 창은 그대로(PM 결정 12-17).
import { expect, test } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import {
  q as qAfter,
  seedsWithoutMe,
  standardSeeds,
  ME,
  BODY,
} from "../flow-03/fake-api";
import { received, upcoming } from "../azit-tab/fake-api";
import { AZIT_TAB_ON } from "../azit-tab/helpers";
import { writer, textOf } from "../my-answer/helpers";
import {
  anyKeepsakeLine,
  chooseDelete,
  CONFIRM,
  DELETED,
  deleteWindow,
  FAILED,
  installLinkAfter,
  installLinkBefore,
  installSolo,
  keepsakeLine,
  LAST_VISIBLE,
  LINE,
  LINE_WITH_COMMENTS,
  openDeleteWindow,
  openMineAfter,
  openMineBefore,
  soloQ,
  toast,
  windowConfirm,
  windowText,
  type DeleteLayer,
} from "./fixtures";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";

/** 공개 후 링크 시즌: 나(털실)는 질문 0·1에 보이는 답 둘(standardSeeds) */
function myId(
  api: { answers: { id: string; by: string; question_id: string }[] },
  i: number,
): string {
  const a = api.answers.find(
    (x) => x.by === ME && x.question_id === qAfter(i).id,
  );
  if (!a) throw new Error(`내 질문 ${i} 답이 없다`);
  return a.id;
}

/** 판정이 끝날 틈(창을 연 뒤 요청이 나가고 답이 올 때까지) */
async function judged(
  page: import("@playwright/test").Page,
  d: DeleteLayer,
  kind: "comments" | "azit",
): Promise<void> {
  const count = () =>
    kind === "comments" ? d.commentCalls().length : d.azitCalls().length;
  await expect.poll(count, `${kind} 판정 요청`).toBeGreaterThan(0);
  await page.waitForTimeout(500);
}

test.describe("last visible answer (03 분기표 첫 줄, 절대 2)", () => {
  test("before_reveal_last_visible_answer_shows_the_toast_without_a_window_or_delete", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, {
      mine: [{ question: 0, body: MY_Q0 }],
    });
    await openMineBefore(page, q(0));
    await chooseDelete(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(deleteWindow(page), "확인 창을 열지 않는다").toHaveCount(0);
    expect(d.deletes(), "서버에 보내지 않는다").toEqual([]);
    await expect(writer(page), "내 답 읽기에 머문다").toBeVisible();
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
    expect(api.mineFor(q(0))?.body).toBe(MY_Q0);
  });

  test("before_reveal_last_visible_answer_with_a_private_answer_beside_it_still_shows_the_toast", async ({
    page,
  }) => {
    const { d } = await installLinkBefore(page, {
      mine: [
        { question: 0, body: MY_Q0 },
        { question: 1, body: MY_Q1, is_private: true },
      ],
    });
    await openMineBefore(page, q(0));
    await chooseDelete(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteWindow(page)).toHaveCount(0);
    expect(d.deletes()).toEqual([]);
  });

  test("after_reveal_last_visible_answer_shows_the_toast_without_a_window_or_delete", async ({
    page,
  }) => {
    const seeds = [
      ...seedsWithoutMe(),
      { by: ME, q: 0, body: BODY.meQ0, at: "2026-12-02T01:00:00Z" },
    ];
    const { d } = await installLinkAfter(page, { seeds });
    await openMineAfter(page, qAfter(0));
    await chooseDelete(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await page.waitForTimeout(500);
    await expect(deleteWindow(page)).toHaveCount(0);
    expect(d.deletes()).toEqual([]);
    expect(d.commentCalls(), "창을 열지 않으면 판정도 하지 않는다").toEqual([]);
  });

  test("closed_season_last_visible_answer_shows_the_toast_without_a_window_or_delete", async ({
    page,
  }) => {
    const { d } = await installLinkBefore(page, {
      mine: [{ question: 0, body: MY_Q0 }],
      closed: true,
    });
    await openMineBefore(page, q(0));
    await chooseDelete(page);
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteWindow(page)).toHaveCount(0);
    expect(d.deletes()).toEqual([]);
  });

  test("the_last_visible_toast_has_no_numbers", async ({ page }) => {
    await installLinkBefore(page, { mine: [{ question: 0, body: MY_Q0 }] });
    await openMineBefore(page, q(0));
    await chooseDelete(page);
    const t = toast(page, LAST_VISIBLE);
    await expect(t).toBeVisible();
    expect((await t.innerText()).match(/[0-9]/g)).toBeNull();
  });

  test("server_last_visible_refusal_closes_the_window_shows_the_toast_stays_in_read_mode_and_refetches_my_answers", async ({
    page,
  }) => {
    // 03 실패와 경계 첫 줄: 창을 연 사이 다른 기기에서 다른 보이는 답을 나만 보기로 바꿈 → 409 last_visible_answer
    const { api, d } = await installLinkBefore(page, {
      mine: [
        { question: 0, body: MY_Q0 },
        { question: 1, body: MY_Q1 },
      ],
    });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    d.yard.makePrivate(api.mineFor(q(1))?.id ?? "");
    const before = Date.now();
    await windowConfirm(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(deleteWindow(page), "창이 닫힌다").toHaveCount(0);
    await expect(writer(page), "내 답 읽기에 머문다").toBeVisible();
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
    await expect(toast(page, DELETED)).toHaveCount(0);
    expect(d.deletes()).toHaveLength(1);
    expect(api.mineFor(q(0))?.body, "답은 그대로").toBe(MY_Q0);
    await expect
      .poll(
        () =>
          d.log.filter(
            (c) =>
              c.method === "GET" &&
              /^\/invites\/[^/]+\/answers$/.test(c.path) &&
              c.at >= before,
          ).length,
        "내 답 목록을 다시 받는다",
      )
      .toBeGreaterThan(0);
  });

  test("solo_season_single_answer_is_not_a_last_visible_answer_and_opens_the_window", async ({
    page,
  }) => {
    const s = await installSolo(page, {
      revealed: false,
      seeds: [{ q: 0, body: MY_Q0 }],
    });
    await openMineBefore(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await expect(toast(page, LAST_VISIBLE)).toHaveCount(0);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(s.d.deletes().map((c) => c.path)).toEqual([`/answers/${s.idOf(0)}`]);
  });
});

test.describe("comment judgment (03 확인 창 '한 줄', 절대 4·5)", () => {
  test("before_reveal_the_line_is_plain_and_no_comments_request_is_sent", async ({
    page,
  }) => {
    const { d } = await installLinkBefore(page, {
      mine: [
        { question: 0, body: MY_Q0 },
        { question: 1, body: MY_Q1 },
      ],
    });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    await expect(windowText(page, LINE)).toBeVisible();
    await page.waitForTimeout(800);
    await expect(windowText(page, LINE_WITH_COMMENTS)).toHaveCount(0);
    expect(d.commentCalls(), "공개 전에는 한마디를 묻지 않는다").toEqual([]);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.commentCalls()).toEqual([]);
  });

  test("solo_season_before_reveal_line_is_plain_and_no_comments_request_is_sent", async ({
    page,
  }) => {
    const s = await installSolo(page, {
      revealed: false,
      seeds: [{ q: 0, body: MY_Q0 }],
    });
    await openMineBefore(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await expect(windowText(page, LINE)).toBeVisible();
    await page.waitForTimeout(800);
    expect(s.d.commentCalls()).toEqual([]);
  });

  test("after_reveal_answer_with_comments_shows_the_comment_line_instead_of_the_plain_line", async ({
    page,
  }) => {
    const { api, d } = await installLinkAfter(page, { seeds: standardSeeds() });
    const id = myId(api, 1);
    d.comments.set(id, [{ by: "가람", body: "따뜻한 아침이네요" }]);
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await expect(windowText(page, LINE_WITH_COMMENTS)).toBeVisible();
    await expect(
      windowText(page, LINE),
      "한마디 문장은 기존 줄을 바꾼 한 줄",
    ).toHaveCount(0);
    expect(d.commentCalls().map((c) => c.path)).toContain(
      `/answers/${id}/comments`,
    );
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(
      d.commentLineShownAtDelete,
      "한마디 문장을 보인 뒤에 지운다",
    ).toEqual([true]);
  });

  test("after_reveal_answer_without_comments_shows_the_plain_line", async ({
    page,
  }) => {
    const { d } = await installLinkAfter(page, { seeds: standardSeeds() });
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await judged(page, d, "comments");
    await expect(windowText(page, LINE)).toBeVisible();
    await expect(windowText(page, LINE_WITH_COMMENTS)).toHaveCount(0);
  });

  for (const c of [
    {
      id: "hidden_comment",
      seed: { by: "하늘", body: "숨긴 한마디", hidden: true },
    },
    {
      id: "my_own_comment",
      seed: { by: ME, body: "내가 단 한마디", mine: true },
    },
  ]) {
    test(`after_reveal_${c.id}_counts_as_a_comment`, async ({ page }) => {
      const { api, d } = await installLinkAfter(page, {
        seeds: standardSeeds(),
      });
      d.comments.set(myId(api, 1), [c.seed]);
      await openMineAfter(page, qAfter(1));
      await openDeleteWindow(page);
      await expect(windowText(page, LINE_WITH_COMMENTS)).toBeVisible();
    });
  }

  test("after_reveal_private_answer_with_comments_shows_the_comment_line", async ({
    page,
  }) => {
    // 분기표 "링크 시즌 × 나만 보는 답": 나만 보기 전에 달린 한마디가 남아 있을 수 있다
    const seeds = standardSeeds().map((x) =>
      x.by === ME && x.q === 1 ? { ...x, private: true } : x,
    );
    const { api, d } = await installLinkAfter(page, { seeds });
    d.comments.set(myId(api, 1), [
      { by: "가람", body: "나만 보기 전에 단 한마디" },
    ]);
    await openMineAfter(page, qAfter(1), { private: true });
    await openDeleteWindow(page);
    await expect(windowText(page, LINE_WITH_COMMENTS)).toBeVisible();
    await expect(
      anyKeepsakeLine(page),
      "나만 보는 답은 근거 답이 아니다",
    ).toHaveCount(0);
  });

  test("window_and_toast_show_no_comment_count", async ({ page }) => {
    const { api, d } = await installLinkAfter(page, { seeds: standardSeeds() });
    d.comments.set(myId(api, 1), [
      { by: "가람", body: "하나" },
      { by: "하늘", body: "둘" },
      { by: "눈오리", body: "셋" },
    ]);
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await expect(windowText(page, LINE_WITH_COMMENTS)).toBeVisible();
    expect(
      (await deleteWindow(page).innerText()).match(/[0-9]/g),
      "창에 숫자 없음",
    ).toBeNull();
    await windowConfirm(page).click();
    const t = toast(page, DELETED);
    await expect(t).toBeVisible();
    expect(
      (await t.innerText()).match(/[0-9]/g),
      "토스트에 숫자 없음",
    ).toBeNull();
  });
});

test.describe("comment judgment must finish before delete (Q3-525b B)", () => {
  for (const c of [
    {
      id: "server_503",
      reply: { status: 503, body: { error: "unavailable" } },
    },
    { id: "network_drop", reply: { status: 0, abort: true } },
  ]) {
    test(`when_the_comment_judgment_fails_${c.id}_confirm_shows_the_failure_line_and_sends_no_delete`, async ({
      page,
    }) => {
      const { api, d } = await installLinkAfter(page, {
        seeds: standardSeeds(),
      });
      d.commentsReply = () => c.reply;
      await openMineAfter(page, qAfter(1));
      await openDeleteWindow(page);
      await judged(page, d, "comments");
      await windowConfirm(page).click();
      await expect(
        deleteWindow(page).getByText(FAILED),
        "실패 문장",
      ).toBeVisible();
      await expect(deleteWindow(page), "창에 머문다").toBeVisible();
      await page.waitForTimeout(500);
      expect(d.deletes(), "판정 없이 지우지 않는다").toEqual([]);
      expect(api.answers.some((a) => a.id === myId(api, 1))).toBe(true);
    });
  }

  test("pressing_confirm_again_after_a_failed_judgment_judges_again_then_sends_one_delete", async ({
    page,
  }) => {
    const { d } = await installLinkAfter(page, { seeds: standardSeeds() });
    d.commentsReply = () => ({ status: 503, body: { error: "unavailable" } });
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await judged(page, d, "comments");
    await windowConfirm(page).click();
    await expect(deleteWindow(page).getByText(FAILED)).toBeVisible();
    const asked = d.commentCalls().length;
    d.commentsReply = undefined;
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.commentCalls().length, "판정부터 다시").toBeGreaterThan(asked);
    expect(d.deletes()).toHaveLength(1);
  });

  test("when_the_judgment_retry_finds_comments_the_comment_line_is_shown_before_any_delete", async ({
    page,
  }) => {
    const { api, d } = await installLinkAfter(page, { seeds: standardSeeds() });
    d.commentsReply = () => ({ status: 503, body: { error: "unavailable" } });
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await judged(page, d, "comments");
    await windowConfirm(page).click();
    await expect(deleteWindow(page).getByText(FAILED)).toBeVisible();
    d.comments.set(myId(api, 1), [{ by: "가람", body: "그사이 보인 한마디" }]);
    d.commentsReply = undefined;
    await windowConfirm(page).click();
    await expect(
      windowText(page, LINE_WITH_COMMENTS).or(toast(page, DELETED)).first(),
    ).toBeVisible();
    await page.waitForTimeout(800);
    expect(
      d.commentLineShownAtDelete.every((x) => x),
      "한마디가 있는 답은 한마디 문장 없이 지워지지 않는다",
    ).toBe(true);
  });

  test("confirm_pressed_while_the_judgment_is_pending_waits_for_it_before_sending_delete", async ({
    page,
  }) => {
    const { d } = await installLinkAfter(page, { seeds: standardSeeds() });
    d.commentsReply = () => ({
      status: 200,
      body: { items: [] },
      delayMs: 2_000,
    });
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible({ timeout: 10_000 });
    const del = d.deletes()[0];
    const answered = d.commentsAnsweredAt[0];
    expect(del, "판정이 끝난 뒤 보낸다").toBeDefined();
    expect(answered).toBeDefined();
    expect(
      (del?.at ?? 0) >= (answered ?? Infinity),
      "DELETE는 판정 응답 뒤",
    ).toBe(true);
    expect(d.deletes()).toHaveLength(1);
  });
});

test.describe("keepsake line (03 확인 창 '기념품 줄', 11절 기념품이 빠지는 지우기)", () => {
  const ON = () =>
    test.skip(!AZIT_TAB_ON, "AZIT_TAB_ON 꺼짐(대비책): 기념품 줄이 없다");

  test("solo_season_after_reveal_sole_answer_shows_the_keepsake_line_after_the_line", async ({
    page,
  }) => {
    ON();
    const s = await installSolo(page, {
      revealed: true,
      seeds: [
        { q: 0, body: MY_Q0 },
        { q: 1, body: MY_Q1 },
      ],
    });
    s.d.azit = () => [received(2026, s.idOf(0))];
    await openMineAfter(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await expect(windowText(page, keepsakeLine())).toBeVisible();
    await expect(anyKeepsakeLine(page)).toHaveCount(1);
    const main = windowText(page, LINE).or(
      windowText(page, LINE_WITH_COMMENTS),
    );
    await expect(main).toBeVisible();
    const a = await main.boundingBox();
    const b = await windowText(page, keepsakeLine()).boundingBox();
    expect((b?.y ?? 0) > (a?.y ?? 0), "한 줄 → 기념품 줄").toBe(true);
    await expect(windowConfirm(page)).toBeVisible();
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(s.d.deletes().map((c) => c.path)).toEqual([`/answers/${s.idOf(0)}`]);
  });

  for (const c of [
    { id: "sole_answer_id_null", sole: "null" as const },
    { id: "sole_answer_id_of_another_answer", sole: "other" as const },
    { id: "only_upcoming_keepsake", sole: "upcoming" as const },
  ]) {
    test(`solo_season_after_reveal_${c.id}_has_no_keepsake_line`, async ({
      page,
    }) => {
      ON();
      const s = await installSolo(page, {
        revealed: true,
        seeds: [
          { q: 0, body: MY_Q0 },
          { q: 1, body: MY_Q1 },
        ],
      });
      s.d.azit = () =>
        c.sole === "null"
          ? [received(2026, null)]
          : c.sole === "other"
            ? [received(2026, s.idOf(1))]
            : [upcoming("2027-12-25T19:00:00+09:00")];
      await openMineAfter(page, soloQ(s, 0), { path: `/i/${s.code}` });
      await openDeleteWindow(page);
      await judged(page, s.d, "azit");
      await expect(anyKeepsakeLine(page)).toHaveCount(0);
    });
  }

  test("solo_season_before_reveal_has_no_keepsake_line", async ({ page }) => {
    ON();
    const s = await installSolo(page, {
      revealed: false,
      seeds: [{ q: 0, body: MY_Q0 }],
    });
    s.d.azit = () => [upcoming("2026-12-25T19:00:00+09:00")];
    await openMineBefore(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await page.waitForTimeout(800);
    await expect(anyKeepsakeLine(page)).toHaveCount(0);
  });

  test("link_season_keepsake_line_follows_the_server_and_is_not_filtered_by_season_kind", async ({
    page,
  }) => {
    // 03 "웹은 이 읽기로 줄을 거르지 않는다. 다이어리와 같은 판정 함수를 늘 부른다"
    ON();
    const { api, d } = await installLinkAfter(page, { seeds: standardSeeds() });
    d.azit = () => [received(2026, myId(api, 1))];
    await openMineAfter(page, qAfter(1));
    await openDeleteWindow(page);
    await expect(windowText(page, keepsakeLine())).toBeVisible();
  });

  for (const c of [
    {
      id: "server_503",
      reply: { status: 503, body: { error: "unavailable" } },
    },
    { id: "network_drop", reply: { status: 0, abort: true } },
  ]) {
    test(`when_the_azit_request_fails_${c.id}_the_window_opens_without_the_line_and_delete_works`, async ({
      page,
    }) => {
      ON();
      const s = await installSolo(page, {
        revealed: true,
        seeds: [
          { q: 0, body: MY_Q0 },
          { q: 1, body: MY_Q1 },
        ],
      });
      s.d.azit = c.reply;
      await openMineAfter(page, soloQ(s, 0), { path: `/i/${s.code}` });
      await openDeleteWindow(page);
      await judged(page, s.d, "azit");
      await expect(anyKeepsakeLine(page)).toHaveCount(0);
      await expect(
        deleteWindow(page).getByRole("button", { name: CONFIRM, exact: true }),
      ).toBeVisible();
      await windowConfirm(page).click();
      await expect(toast(page, DELETED)).toBeVisible();
      expect(s.d.deletes()).toHaveLength(1);
    });
  }

  test("fallback_shows_no_keepsake_line_and_does_not_ask_the_azit", async ({
    page,
  }) => {
    test.skip(AZIT_TAB_ON, "AZIT_TAB_ON 켜짐: 대비책 판이 아니다");
    const s = await installSolo(page, {
      revealed: true,
      seeds: [{ q: 0, body: MY_Q0 }],
    });
    s.d.azit = () => [received(2026, s.idOf(0))];
    await openMineAfter(page, soloQ(s, 0), { path: `/i/${s.code}` });
    await openDeleteWindow(page);
    await page.waitForTimeout(800);
    await expect(anyKeepsakeLine(page)).toHaveCount(0);
    expect(s.d.azitCalls()).toEqual([]);
  });
});
