// 마당 내 답 지우기(#525): 실패와 경계 — 404(다른 기기에서 이미 지움), 503·끊김(창에 머묾 + 실패 문장), 401(로그인 시트, 이어 보내지 않음).
// 명세: docs/design/flows/03-answer.md "내 답 읽기의 [지우기]" "실패와 경계" 표, "`401` 뒤 이어 보내지 않음"(B), "절대 일어나지 않는다" 11·12.
// 문구 my-answer-read-edit-copy.md "#525" W7(실패 한 문장)·W8(404 문장).
import { expect, test, type Page } from "@playwright/test";
import { settle, trackApi } from "../auth-late-check/helpers";
import { q } from "../flow-02/fake-api";
import { questionSheet } from "../flow-02/helpers";
import { mineRow, textOf, writer } from "../my-answer/helpers";
import {
  addAccounts,
  closeLoginSheet,
  expectLoginSheet,
  loginDialog,
  phoneLoginInSheet,
} from "../my-answer/session";
import {
  chooseDelete,
  DELETED,
  deleteWindow,
  FAILED,
  GONE,
  installLinkBefore,
  openDeleteWindow,
  openMineBefore,
  toast,
  windowConfirm,
  writeRowIn,
} from "./fixtures";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];

test.describe("404: already deleted on another device", () => {
  test("not_found_closes_the_window_and_the_writer_shows_the_gone_sentence_and_the_row_becomes_write", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    // 다른 기기(다이어리)에서 이미 지움
    d.yard.remove(api.mineFor(q(0))?.id ?? "");
    const before = Date.now();
    await windowConfirm(page).click();
    await expect(
      page.getByText(GONE, { exact: true }).filter({ visible: true }).first(),
      '"이 답은 이제 없어요"',
    ).toBeVisible();
    await expect(deleteWindow(page)).toHaveCount(0);
    await expect(writer(page), "글쓰기가 닫힌다").toHaveCount(0);
    await expect(toast(page, DELETED), "지운 토스트가 아니다").toHaveCount(0);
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
    await expect(questionSheet(page)).toBeVisible();
    await expect(writeRowIn(page, q(0))).toBeVisible();
    await expect(mineRow(page, q(0))).toHaveCount(0);
  });
});

test.describe("503 and network drop stay in the window (절대 12)", () => {
  for (const c of [
    {
      id: "server_503",
      reply: { status: 503, body: { error: "unavailable" } },
      words: FAILED,
    },
    // 12-26 #454 acceptance-change: 끊김은 W-454f 문장. 앞 판은 FAILED
    {
      id: "network_drop",
      reply: { status: 0, abort: true },
      words: "지워졌는지 확인하지 못했어요. 한 번 더 눌러도 괜찮아요.",
    },
  ]) {
    test(`delete_${c.id}_stays_in_the_window_with_the_failure_line_and_the_answer_stays`, async ({
      page,
    }) => {
      const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
      await openMineBefore(page, q(0));
      await openDeleteWindow(page);
      d.deleteReply = () => c.reply;
      await windowConfirm(page).click();
      await expect(
        deleteWindow(page).getByText(c.words),
        "버튼 위 한 문장",
      ).toBeVisible();
      await expect(deleteWindow(page), "창에 머문다").toBeVisible();
      await expect(toast(page, DELETED)).toHaveCount(0);
      await expect(writer(page), "답은 화면에서 없어지지 않는다").toBeVisible();
      expect(api.mineFor(q(0))?.body).toBe(MY_Q0);
      expect(d.deletes()).toHaveLength(1);
    });

    test(`after_${c.id}_pressing_confirm_again_sends_again_and_deletes`, async ({
      page,
    }) => {
      const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
      await openMineBefore(page, q(0));
      await openDeleteWindow(page);
      d.deleteReply = () => c.reply;
      await windowConfirm(page).click();
      await expect(deleteWindow(page).getByText(c.words)).toBeVisible();
      d.deleteReply = undefined;
      await windowConfirm(page).click();
      await expect(toast(page, DELETED)).toBeVisible();
      expect(d.deletes()).toHaveLength(2);
      expect(api.mineFor(q(0))).toBeUndefined();
    });
  }

  test("after_a_failure_closing_the_window_keeps_read_mode_with_the_server_body", async ({
    page,
  }) => {
    const { d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    d.deleteReply = () => ({ status: 503, body: { error: "unavailable" } });
    await windowConfirm(page).click();
    await expect(deleteWindow(page).getByText(FAILED)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(deleteWindow(page)).toHaveCount(0);
    await expect(writer(page)).toBeVisible();
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
  });
});

test.describe("401 does not continue the delete (03 '`401` 뒤 이어 보내지 않음' B, 절대 11)", () => {
  for (const who of ["same", "other"] as const) {
    test(`session_end_closes_the_window_opens_login_and_after_${who}_account_login_no_delete_is_sent`, async ({
      page,
    }) => {
      const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
      const accounts = addAccounts(api);
      accounts.nextLogin = who;
      const id = api.mineFor(q(0))?.id ?? "";
      await openMineBefore(page, q(0));
      await openDeleteWindow(page);
      accounts.cut();
      await windowConfirm(page).click();
      await expectLoginSheet(page);
      await expect(deleteWindow(page), "창이 닫힌다").toHaveCount(0);
      expect(d.deletes(), "401을 받은 한 번").toHaveLength(1);
      await phoneLoginInSheet(page);
      await expect.poll(() => accounts.logins()).toBe(1);
      await page.waitForTimeout(1_500);
      expect(d.deletes(), "로그인 뒤 이어 보내지 않는다").toHaveLength(1);
      await expect(toast(page, DELETED)).toHaveCount(0);
      const kept =
        who === "same"
          ? api.mine.find((a) => a.id === id)
          : accounts.previousMine.find((a) => a.id === id);
      expect(kept?.body, "앞 계정의 답은 그대로").toBe(MY_Q0);
    });
  }

  test("after_same_account_login_the_read_mode_stays_and_pressing_delete_again_judges_and_asks_again", async ({
    page,
  }) => {
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    const accounts = addAccounts(api);
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    accounts.cut();
    await windowConfirm(page).click();
    await expectLoginSheet(page);
    await phoneLoginInSheet(page);
    await expect.poll(() => accounts.logins()).toBe(1);
    await expect(
      writer(page),
      "번호 로그인은 내 답 읽기에 머문다",
    ).toBeVisible();
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    expect(d.deletes()).toHaveLength(2);
    expect(d.windowShownAtDelete).toEqual([true, true]);
  });
});

// login-change-754.md #755 "보내기 직전에 견준다": 로그아웃이 확인됨 → 보내지 않는다. 로그인 뒤 이어 보내지 않는 것은 위와 같다(03 B, 절대 11)
test.describe("delete pressed again after its 401 and the login sheet was closed (#755)", () => {
  /** 지우기가 401을 받아 뜬 로그인 시트를 닫고 다시 지운다. 확인 창을 거치는지는 정하지 않는다. 로그인 시트가 열릴 때까지 */
  async function deleteAgainAfter401(page: Page, who: "same" | "other") {
    const tracker = trackApi(page);
    const { api, d } = await installLinkBefore(page, { mine: TWO_VISIBLE });
    const accounts = addAccounts(api);
    accounts.nextLogin = who;
    await openMineBefore(page, q(0));
    await openDeleteWindow(page);
    accounts.cut();
    await windowConfirm(page).click();
    await closeLoginSheet(page, "close_button");
    await expect(writer(page), "내 답 읽기에 머문다").toBeVisible();
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
    expect(d.deletes(), "401을 받은 한 번").toHaveLength(1);

    await chooseDelete(page);
    await expect(deleteWindow(page).or(loginDialog(page))).toBeVisible();
    if ((await deleteWindow(page).count()) > 0)
      await windowConfirm(page).click();
    await expectLoginSheet(page);
    await expect(deleteWindow(page)).toHaveCount(0);
    expect(d.deletes(), "로그아웃이 확인된 뒤에는 보내지 않는다").toHaveLength(
      1,
    );
    return { api, d, accounts, tracker };
  }

  test("delete_again_after_the_401_opens_login_without_sending_and_the_same_account_deletes_once_by_pressing_again", async ({
    page,
  }) => {
    const { api, d, accounts, tracker } = await deleteAgainAfter401(
      page,
      "same",
    );
    await phoneLoginInSheet(page);
    await expect.poll(() => accounts.logins()).toBe(1);
    await expect(loginDialog(page)).toHaveCount(0);
    await settle(page, tracker);
    expect(d.deletes(), "저절로 이어 보내지 않는다").toHaveLength(1);
    await expect.poll(() => textOf(page)).toBe(MY_Q0);
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toast(page, DELETED)).toBeVisible();
    await settle(page, tracker);
    expect(d.deletes(), "사람이 다시 누른 한 번").toHaveLength(2);
    expect(api.mine.map((a) => a.body)).toEqual([MY_Q1]);
  });

  test("delete_again_after_the_401_then_another_account_login_sends_nothing_and_keeps_the_answer", async ({
    page,
  }) => {
    const { d, accounts, tracker } = await deleteAgainAfter401(page, "other");
    await phoneLoginInSheet(page);
    await expect.poll(() => accounts.logins()).toBe(1);
    await expect(writer(page), "앞 계정의 답을 닫는다").toHaveCount(0);
    await settle(page, tracker);
    expect(d.deletes()).toHaveLength(1);
    await expect(toast(page, DELETED)).toHaveCount(0);
    expect(accounts.previousMine.map((a) => a.body)).toEqual([MY_Q0, MY_Q1]);
  });
});
