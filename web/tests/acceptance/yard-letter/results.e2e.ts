// 우체통에서 연 글쓰기에서 남기기·고치기·지우기의 결과(#871 10-10 "편지지가 열린 뒤" 표, 문장 15, 16, 18).
import { expect, test, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { realReload } from "../clock";
import { deviceDraftHas, expectReadOnlyWriter } from "../closed-season/helpers";
import { LEAVE_FAILED, privateSheet } from "../flow-03/helpers";
import { watchStatusText } from "../history-entries/helpers";
import {
  DELETED,
  GONE,
  openDeleteWindow,
  windowConfirm,
} from "../madang-delete/fixtures";
import {
  alreadyBand,
  alreadyLink,
  appendText,
  expectReadMode,
  leaveAgainIn,
  leaveIn,
  paper,
  saveIn,
  tapToEdit,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import {
  PAST_ON_EDIT,
  PAST_ON_LEAVE,
  expectFocusSomewhere,
  setSeason,
} from "../past-season-yard-293/helpers";
import { loginSheet, phoneLoginInSheet } from "../read-sheet-login/helpers";
import {
  DRAFT,
  LEAVE,
  LEFT,
  LETTER,
  LIST_FAILURES,
  MINE,
  CLOSES,
  anyMailbox,
  closeBy,
  enter,
  expectBackOnMailbox,
  expectMailbox,
  expectNewWriter,
  expectNoMailbox,
  expectNoSheet,
  expectYardOnly,
  gateList,
  goBack,
  goForward,
  install,
  letNoticesPass,
  mailbox,
  notices,
  openYard,
  watchLooks,
  withMine,
  type Yard,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CLOSED_WHILE_WRITING =
  "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";
const PATCH = "PATCH /answers/{answer_id}";
const bodies = (y: Yard, body: string) =>
  y.api.answers.filter((a) => a.body === body);

async function write(page: Page): Promise<void> {
  await mailbox(page).click();
  await paper(page).fill(DRAFT);
  await expect.poll(() => deviceDraftHas(page, DRAFT)).toBe(true);
}

for (const f of LIST_FAILURES) {
  test(`s15_mailbox_opens_my_new_answer_even_when_the_list_cannot_be_read_again__${f}`, async ({
    page,
  }) => {
    const y = await install(page);
    const gate = gateList(y.api);
    await enter(page, y);
    await write(page);
    gate.fail(f);
    const looks = await watchLooks(page);
    await leaveIn(page).click();
    await expect(toastExactly(page, LEFT)).toBeVisible();
    await settle(page, y.tracker);
    await expectYardOnly(page);
    await expectMailbox(page, "letter");
    expect(await looks(), "빈 우체통이나 깃발로 돌아가지 않는다").toEqual([
      "flag",
      "letter",
    ]);
    await mailbox(page).click();
    await expectReadMode(page, DRAFT);
    await expectNoSheet(page);
    expect(bodies(y, DRAFT)).toHaveLength(1);
  });
}

test("s16_login_after_401_leaves_the_answer_once_and_returns_to_the_mailbox", async ({
  page,
}) => {
  const said = await watchStatusText(page, "__left871", LEFT);
  const y = await openYard(page);
  await write(page);
  y.api.loggedIn = false;
  await leaveIn(page).click();
  await expect(loginSheet(page).last()).toBeVisible();
  expect(bodies(y, DRAFT)).toHaveLength(0);
  await phoneLoginInSheet(page);
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await settle(page, y.tracker);
  await expectYardOnly(page);
  await expectMailbox(page, "letter");
  await expectFocusSomewhere(page);
  expect(bodies(y, DRAFT)).toHaveLength(1);
  expect(y.api.callsTo(LEAVE), "401 하나, 성공 하나").toHaveLength(2);
  expect(said()).toBe(1);
});

for (const c of [
  { id: "closed", next: { closed: true }, said: CLOSED_WHILE_WRITING },
  { id: "past", next: { stage: "past" }, said: PAST_ON_LEAVE },
] as const) {
  test(`s18_new_answer_refused_because_the_season_is_${c.id}_goes_to_the_yard_without_the_mailbox`, async ({
    page,
  }) => {
    const said = await watchStatusText(page, "__refused871", c.said);
    const left = await watchStatusText(page, "__left871", LEFT);
    const y = await openYard(page);
    // 우체통은 새 단계를 받거나 거절될 때까지 있다. 누르면 열린다
    setSeason(y.api, c.next);
    await write(page);
    await leaveIn(page).click();
    await expect(toastExactly(page, c.said)).toBeVisible();
    await expectYardOnly(page);
    await expect(mailbox(page)).toHaveCount(0);
    await letNoticesPass(page, y);
    await expectNoMailbox(page);
    await expectYardOnly(page);
    await expectFocusSomewhere(page);
    expect(said(), "한 번만 말한다").toBe(1);
    expect(left()).toBe(0);
    expect(y.api.callsTo(LEAVE)).toHaveLength(1);
    expect(bodies(y, DRAFT)).toHaveLength(0);
    expect(await deviceDraftHas(page, DRAFT)).toBe(true);
  });
}

for (const c of [
  { id: "closed", next: { closed: true }, said: CLOSED_WHILE_WRITING },
  { id: "past", next: { stage: "past" }, said: PAST_ON_EDIT },
] as const) {
  test(`edit_refused_because_the_season_is_${c.id}_turns_read_only_and_closing_returns_to_the_letter`, async ({
    page,
  }) => {
    const y = await openYard(page, { seeds: withMine() });
    await mailbox(page).click();
    await tapToEdit(page);
    await appendText(page, " 더");
    setSeason(y.api, c.next);
    await saveIn(page).click();
    await expect(toastExactly(page, c.said)).toBeVisible();
    await expectReadOnlyWriter(page, MINE);
    await settle(page, y.tracker);
    await closeBy(page, "close_button");
    await expectBackOnMailbox(page);
    await expectMailbox(page, "letter");
  });
}

test("failed_leave_stays_in_the_writer_with_the_text_and_can_be_sent_again", async ({
  page,
}) => {
  const y = await openYard(page);
  await write(page);
  const usual = y.api.overrides.get(LEAVE);
  y.api.on(LEAVE, () => ({ status: 503, body: { error: "unavailable" } }));
  await leaveIn(page).click();
  await expect(page.getByText(LEAVE_FAILED)).toBeVisible();
  await expect(paper(page)).toHaveValue(DRAFT);
  await expect(toastExactly(page, LEFT)).toHaveCount(0);
  if (usual) y.api.on(LEAVE, usual);
  await leaveIn(page).click();
  await expect(toastExactly(page, LEFT)).toBeVisible();
  await expectBackOnMailbox(page);
  expect(bodies(y, DRAFT)).toHaveLength(1);
});

for (const how of CLOSES) {
  test(`s21_closing_after_a_failed_leave_shows_the_flag_again__${how}`, async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName === "webkit" && how === "esc",
      "#896: WebKit에서 남기기가 실패한 뒤 Esc로 글쓰기가 닫히지 않는다",
    );
    const y = await openYard(page);
    await write(page);
    y.api.on(LEAVE, () => ({ status: 503, body: { error: "unavailable" } }));
    await leaveIn(page).click();
    await expect(page.getByText(LEAVE_FAILED)).toBeVisible();
    await closeBy(page, how);
    await expectBackOnMailbox(page);
    await expectMailbox(page, "flag");
  });
}

test("answer_already_left_on_another_device_keeps_the_writer_with_the_band", async ({
  page,
}) => {
  const y = await openYard(page);
  await write(page);
  y.api.answers.push({
    id: "00000000-0000-4000-8000-0000000008b1",
    question_id: y.api.questions.find((x) => x.text === LETTER)?.id ?? "",
    by: "털실",
    created_at: "2026-12-26T02:00:00.000Z",
    body: MINE,
    is_private: false,
  });
  await leaveIn(page).click();
  await expect(alreadyBand(page)).toBeVisible();
  await expect(alreadyLink(page)).toBeVisible();
  await expect(toastExactly(page, LEFT)).toHaveCount(0);
  await alreadyLink(page).click();
  await expectReadMode(page, MINE);
  expect(bodies(y, DRAFT)).toHaveLength(0);
});

/** 남기지 못한 글이 이 기기에 있으면 다시 볼 수 있다(PM 판단 12-30, 10-10 "새로고침 × 새 답 쓰기") */
for (const way of ["reload", "back_and_forward"] as const) {
  test(`text_refused_because_an_answer_is_already_left_is_shown_again__${way}`, async ({
    page,
  }) => {
    const y = await openYard(page);
    await write(page);
    y.api.answers.push({
      id: "00000000-0000-4000-8000-0000000008b2",
      question_id: y.api.questions.find((x) => x.text === LETTER)?.id ?? "",
      by: "털실",
      created_at: "2026-12-26T02:00:00.000Z",
      body: MINE,
      is_private: false,
    });
    await leaveIn(page).click();
    await expect(alreadyBand(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(DRAFT);
    await expect.poll(() => deviceDraftHas(page, DRAFT)).toBe(true);
    if (way === "reload") {
      await realReload(page);
      await settle(page, y.tracker);
    } else {
      await goBack(page, y.tracker);
      await expectYardOnly(page);
      await goForward(page, y.tracker);
    }
    await expect(paper(page)).toHaveValue(DRAFT);
    await expect(paper(page)).toBeEditable();
    await expectNoSheet(page);
    expect(await deviceDraftHas(page, DRAFT)).toBe(true);
    expect(bodies(y, DRAFT)).toHaveLength(0);
    expect(bodies(y, MINE)).toHaveLength(1);
  });
}

test.describe("my answer opened from the line", () => {
  for (const c of [
    {
      id: "saving_an_edit",
      isPrivate: false,
      said: "고쳐 남겼어요",
      act: async (page: Page) => {
        await tapToEdit(page);
        await appendText(page, " 더");
        await saveIn(page).click();
      },
      next: `${MINE} 더`,
    },
    {
      id: "saving_an_edit_of_a_private_answer",
      isPrivate: true,
      said: "나만 보기로 저장했어요",
      act: async (page: Page) => {
        await tapToEdit(page);
        await appendText(page, " 더");
        await saveIn(page).click();
      },
      next: `${MINE} 더`,
    },
    {
      id: "making_it_private",
      isPrivate: false,
      said: null,
      act: async (page: Page) => {
        await toPrivateIn(page).click();
        await privateSheet(page)
          .getByRole("button", { name: "나만 보기", exact: true })
          .click();
      },
      next: MINE,
    },
    {
      id: "leaving_it_again",
      isPrivate: true,
      said: "다시 남겼어요",
      act: async (page: Page) => {
        await leaveAgainIn(page).click();
      },
      next: MINE,
    },
  ] as const) {
    test(`${c.id}_returns_to_the_mailbox_with_a_toast`, async ({ page }) => {
      const y = await openYard(page, { seeds: withMine(c.isPrivate) });
      await letNoticesPass(page, y);
      await mailbox(page).click();
      await expectReadMode(page, MINE);
      await c.act(page);
      await expect.poll(() => y.api.callsTo(PATCH).length).toBe(1);
      if (c.said === null) await expect(notices(page).first()).toBeVisible();
      else await expect(toastExactly(page, c.said)).toBeVisible();
      await expectBackOnMailbox(page);
      await settle(page, y.tracker);
      await expectBackOnMailbox(page);
      await expectMailbox(page, "letter");
      await mailbox(page).click();
      await expectReadMode(page, c.next);
    });
  }

  test("deleting_it_returns_to_the_yard_and_the_mailbox_opens_a_new_answer", async ({
    page,
  }) => {
    const y = await openYard(page, { seeds: withMine() });
    await mailbox(page).click();
    await openDeleteWindow(page);
    await windowConfirm(page).click();
    await expect(toastExactly(page, DELETED)).toBeVisible();
    await expectYardOnly(page);
    await settle(page, y.tracker);
    expect(bodies(y, MINE)).toHaveLength(0);
    await expectBackOnMailbox(page);
    await expectMailbox(page, "flag");
    await mailbox(page).click();
    await expectNewWriter(page);
  });

  for (const [id, o] of [
    ["closed", { closed: true }],
    ["past", { stage: "past" }],
  ] as const) {
    test(`s21_deleting_it_in_a_${id}_season_takes_the_mailbox_away`, async ({
      page,
    }) => {
      const y = await openYard(page, { ...o, seeds: withMine() });
      await mailbox(page).click();
      await openDeleteWindow(page);
      await windowConfirm(page).click();
      await expect(toastExactly(page, DELETED)).toBeVisible();
      await expectYardOnly(page);
      await expect(anyMailbox(page)).toHaveCount(0);
      await letNoticesPass(page, y);
      await expectNoMailbox(page);
      await expectFocusSomewhere(page);
      expect(bodies(y, MINE)).toHaveLength(0);
    });
  }

  test("saving_an_answer_deleted_elsewhere_returns_to_the_yard_and_the_mailbox_opens_a_new_answer", async ({
    page,
  }) => {
    const y = await openYard(page, { seeds: withMine() });
    await mailbox(page).click();
    await tapToEdit(page);
    await appendText(page, " 더");
    y.api.answers.splice(
      y.api.answers.findIndex((a) => a.body === MINE),
      1,
    );
    await saveIn(page).click();
    await expect(page.getByText(GONE).first()).toBeVisible();
    await expectYardOnly(page);
    await settle(page, y.tracker);
    await expectMailbox(page, "flag");
    await mailbox(page).click();
    await expectNewWriter(page);
  });
});
