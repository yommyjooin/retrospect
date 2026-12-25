// #737 F 문구(대표 12-24 #730 확정 이름): 시즌 관리 화면의 "답 받는 기간", "답 받기 멈추기", "답 다시 받기", 꼬리표 "답 받기 멈춤",
// 질문 "보관하기" 설명 줄, 질문 지우기 확인 설명.
// 명세: docs/design/flows/10-season-manage.md "화면 이름 (12-24 #730)" 표 1–21·29–31과 아래 줄들, 10-C 화면 순서 2(확인 창 공개 전·후),
// "절대 일어나지 않는다". 문구 원본 docs/content/737f-season-manage-copy.md A절(다르면 문구 파일이 이긴다).
// 가짜 API는 ../flow-04/fake-api.ts(시계 2026-12-08 10:00 서울, 공개일 기본 2026-12-25 19:00).
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  q,
  type FakeApi,
  type SeedSeason,
} from "../flow-04/fake-api";
import {
  dialog,
  manageRow,
  questionCard,
  setDateTime,
} from "../flow-04/helpers";
import { settled } from "../my-answer/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const REVEALED_AT = "2026-12-01T19:00:00+09:00";

/** 문구 파일 A절 번호 그대로 */
const COPY = {
  1: "답 받는 기간",
  3: "언제까지 답을 받을까요?",
  4: "이 시각이 지나면 답을 남길 수 없고, 지난 시즌으로 보여요.",
  5: "공개일 다음 날부터 90일 안으로 골라 주세요.",
  6: "답 받는 기간을 바꿨어요",
  7: "공개일을 바꾸면 답 받는 기간도 같이 바뀌어요.",
  8: "답 받기 멈추기",
  9: "답 받기를 멈출까요?",
  10: "새 답을 남길 수 없게 돼요. 받은 답과 공개일은 그대로예요. 공개일 전에는 다시 받을 수 있어요.",
  11: "새 답을 남길 수 없게 돼요. 받은 답은 그대로예요. 공개 뒤에는 다시 받을 수 없어요.",
  13: "그대로",
  14: "답 받기를 멈췄어요",
  15: "그사이 남긴 답이 생겨서 지울 수 없어요. 대신 답 받기를 멈출 수 있어요.",
  16: "답 다시 받기",
  17: "답을 다시 받을까요?",
  18: "새 답을 다시 남길 수 있어요.",
  19: "답 받기를 다시 시작했어요",
  20: "답 받기 멈춤",
  21: "답 받기를 멈춘 시즌이라 고칠 수 없어요.",
  29: '보관하면 마당과 질문 목록에서 빠지고, 새 답을 받지 않아요. 이미 남긴 답은 쓴 사람의 다이어리에 남아요. "다시 보이기"로 언제든 되돌릴 수 있어요.',
  30: "이 질문에 남긴 답은 쓴 사람의 다이어리에만 남아요. 지우면 되돌릴 수 없어요.",
  31: "지우면 되돌릴 수 없어요.",
} as const;

/** 관리 화면에 나오면 안 되는 옛 이름(절대 일어나지 않는다) */
const OLD_MANAGE = [
  "시즌 닫기",
  "다시 열기",
  "지난 시즌으로",
  "닫힌 시즌",
  "시즌을 닫",
  "시즌을 다시 열",
] as const;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);
const toastExactly = (p: Page, t: string) =>
  p.getByRole("status").filter({ hasText: exactly(t) });
const sheetNamed = (p: Page, name: string) =>
  p
    .getByRole("dialog", { name, exact: true })
    .or(p.getByRole("alertdialog", { name, exact: true }));
const transitionRow = (p: Page) =>
  p.getByRole("button", { name: new RegExp(`^${COPY[1]}`) });
const closeButton = (p: Page) =>
  p.getByRole("button", { name: COPY[8], exact: true });
const reopenButton = (p: Page) =>
  p.getByRole("button", { name: COPY[16], exact: true });

async function openManage(page: Page, seed: SeedSeason): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, seasons: [seed] });
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
  return api;
}

async function expectNoOldNames(page: Page): Promise<void> {
  const text = await page.evaluate(() => document.body.innerText);
  for (const old of OLD_MANAGE)
    expect(text, `관리 화면에 "${old}" 없음`).not.toContain(old);
}

/** 1월 8일 꼴 날짜(시각이 붙어도 된다) 뒤에 "까지"로 끝나는 값. 요일은 없다(12-24 #737 PM 결정) */
const untilValue = (m: number, d: number) =>
  new RegExp(`${m}월\\s*${d}일(?![^\\n]*요일)[^\\n]*까지\\s*$`);

test.describe("answer receiving period row (#737 copy 1-7)", () => {
  test("the_row_is_named_answer_receiving_period_and_its_value_ends_with_until", async ({
    page,
  }) => {
    await openManage(page, {});
    await expect(transitionRow(page)).toHaveCount(1);
    const text = (await transitionRow(page).innerText())
      .replace(/›/g, "")
      .trim();
    const [label, ...rest] = text
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    expect(label).toBe(COPY[1]);
    expect(rest.join(" "), '값 = 기본 전환 2027-01-08 19:00 + "까지"').toMatch(
      untilValue(1, 8),
    );
    await expectNoOldNames(page);
  });

  test("the_sheet_asks_until_when_with_the_new_line_and_saving_toasts_the_new_name", async ({
    page,
  }) => {
    const api = await openManage(page, {});
    await transitionRow(page).click();
    const sheet = sheetNamed(page, COPY[3]);
    await expect(sheet, `시트 제목 "${COPY[3]}"`).toBeVisible();
    await expect(sheet).toContainText(COPY[4]);
    await expect(sheet).not.toContainText("넘어가는 날");
    await setDateTime(sheet, "2027-01-20", "19:00");
    await sheet.getByRole("button", { name: "저장", exact: true }).click();
    await expect
      .poll(() => api.callsTo("PUT /seasons/{id}/past-season-at").length)
      .toBe(1);
    await expect(toastExactly(page, COPY[6])).toBeVisible();
    await expect(transitionRow(page)).toContainText(untilValue(1, 20));
  });

  test("the_reveal_sheet_says_the_receiving_period_changes_too", async ({
    page,
  }) => {
    await openManage(page, {});
    await manageRow(page, "공개일").click();
    await expect(dialog(page)).toContainText(COPY[7]);
    await expect(dialog(page)).not.toContainText("넘어가는 날");
  });

  test("a_closed_season_still_shows_the_period_value_with_until_and_the_tag", async ({
    page,
  }) => {
    await openManage(page, { closed: true, others: ["귤껍질"] });
    await expect(
      page.getByText(COPY[1], { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(untilValue(1, 8)).first()).toBeVisible();
    await expect(
      page.getByText(COPY[20], { exact: true }).first(),
      `꼬리표 "${COPY[20]}"`,
    ).toBeVisible();
    await expectNoOldNames(page);
  });

  test("a_past_season_shows_the_period_value_with_until_and_no_arrow_button", async ({
    page,
  }) => {
    await openManage(page, {
      revealAt: "2026-11-20T19:00:00+09:00",
      pastSeasonAt: "2026-12-04T19:00:00+09:00",
      others: ["귤껍질"],
    });
    await expect(
      transitionRow(page),
      "넘어간 뒤 바꿀 수 없다(단추 없음)",
    ).toHaveCount(0);
    await expect(
      page.getByText(COPY[1], { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(untilValue(12, 4)).first()).toBeVisible();
  });
});

test("the_period_value_is_exactly_year_date_time_and_until_without_a_weekday", async ({
  page,
}) => {
  // 12-24 #737 PM 결정: 요일을 빼 390에서 한 줄에 든다(한 줄은 ../feedback-730/manage-table-rows.e2e.ts)
  await openManage(page, {
    revealAt: "2027-11-28T19:53:00+09:00",
    pastSeasonAt: "2027-12-25T19:53:00+09:00",
  });
  const text = (await transitionRow(page).innerText())
    .replace(/›/g, "")
    .replace(/\s+/g, " ")
    .trim();
  expect(text).toBe(`${COPY[1]} 2027년 12월 25일 저녁 7시 53분까지`);
});

test.describe("stop receiving answers (#737 copy 8-15)", () => {
  async function openCloseConfirm(
    page: Page,
    seed: SeedSeason,
  ): Promise<{ api: FakeApi; sheet: Locator }> {
    const api = await openManage(page, { others: ["귤껍질"], ...seed });
    await expect(closeButton(page), `맨 아래 "${COPY[8]}"`).toBeVisible();
    await expectNoOldNames(page);
    await closeButton(page).click();
    const sheet = sheetNamed(page, COPY[9]);
    await expect(sheet, `확인 창 제목 "${COPY[9]}"`).toBeVisible();
    return { api, sheet };
  }

  test("before_reveal_confirm_says_it_can_be_reopened_before_the_reveal_date", async ({
    page,
  }) => {
    const { sheet } = await openCloseConfirm(page, {});
    await expect(sheet).toContainText(COPY[10]);
    await expect(sheet).not.toContainText(COPY[11]);
    await expect(
      sheet.getByRole("button", { name: COPY[8], exact: true }),
      "확인 단추 = 연 단추와 같은 이름",
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: COPY[13], exact: true }),
      '취소 단추 "그대로"',
    ).toBeVisible();
    await expect(
      sheet.getByRole("button", { name: "그대로 두기", exact: true }),
    ).toHaveCount(0);
    await expect(
      sheet.getByRole("button", { name: "시즌 닫기", exact: true }),
    ).toHaveCount(0);
  });

  test("after_reveal_confirm_says_it_cannot_be_reopened_and_never_mentions_before_the_reveal_date", async ({
    page,
  }) => {
    const { sheet } = await openCloseConfirm(page, { revealAt: REVEALED_AT });
    await expect(sheet).toContainText(COPY[11]);
    await expect(
      sheet,
      '공개 후 확인 창에 "공개일 전에는 다시 받을 수 있어요" 없음',
    ).not.toContainText("공개일 전에는 다시 받을 수 있어요");
  });

  test("keep_sends_nothing_and_confirm_closes_then_toasts_on_the_yard", async ({
    page,
  }) => {
    const { api, sheet } = await openCloseConfirm(page, {});
    await sheet.getByRole("button", { name: COPY[13], exact: true }).click();
    await expect(sheet).toHaveCount(0);
    expect(api.callsTo("POST /seasons/{id}/close")).toHaveLength(0);
    await closeButton(page).click();
    await sheetNamed(page, COPY[9])
      .getByRole("button", { name: COPY[8], exact: true })
      .click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/close").length)
      .toBe(1);
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(`/i/${api.season.invite_code}`);
    await expect(
      toastExactly(page, COPY[14]),
      `토스트 "${COPY[14]}"`,
    ).toBeVisible();
  });

  test("someone_answering_while_deleting_explains_with_the_new_words_and_offers_stop_receiving", async ({
    page,
  }) => {
    const api = await openManage(page, {});
    api.on("DELETE /seasons/{id}", () => ({
      status: 409,
      body: { error: "others_answered" },
    }));
    await page
      .getByRole("button", { name: "시즌 지우기", exact: true })
      .click();
    await dialog(page)
      .getByRole("button", { name: "지우기", exact: true })
      .click();
    await expect(
      page.getByText(COPY[15]).first(),
      `거절 문장 "${COPY[15]}"`,
    ).toBeVisible();
    await expect(
      dialog(page).getByRole("button", { name: COPY[8], exact: true }),
    ).toBeVisible();
    await expect(page.getByText("지우는 대신 닫을 수 있어요")).toHaveCount(0);
  });
});

test.describe("receive answers again (#737 copy 16-20)", () => {
  test("a_closed_before_reveal_season_offers_receive_again_with_its_confirm_and_toast", async ({
    page,
  }) => {
    const api = await openManage(page, { closed: true, others: ["귤껍질"] });
    await expect(
      page.getByText(COPY[20], { exact: true }).first(),
      `꼬리표 "${COPY[20]}"`,
    ).toBeVisible();
    await expectNoOldNames(page);
    await expect(reopenButton(page)).toBeVisible();
    await reopenButton(page).click();
    const sheet = sheetNamed(page, COPY[17]);
    await expect(sheet, `확인 제목 "${COPY[17]}"`).toBeVisible();
    await expect(sheet).toContainText(COPY[18]);
    await sheet.getByRole("button", { name: COPY[16], exact: true }).click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/reopen").length)
      .toBe(1);
    await expect(
      toastExactly(page, COPY[19]),
      `토스트 "${COPY[19]}"`,
    ).toBeVisible();
    await expect(page.getByText(COPY[20], { exact: true })).toHaveCount(0);
    await expect(closeButton(page)).toBeVisible();
  });

  test("a_closed_after_reveal_season_has_no_receive_again_button", async ({
    page,
  }) => {
    await openManage(page, {
      closed: true,
      revealAt: REVEALED_AT,
      others: ["귤껍질"],
    });
    await expect(
      page.getByText(COPY[20], { exact: true }).first(),
    ).toBeVisible();
    await expect(reopenButton(page)).toHaveCount(0);
    await expectNoOldNames(page);
  });
});

test.describe("question sheet lines (#737 copy 21, 29-31)", () => {
  async function openQuestions(page: Page): Promise<void> {
    await manageRow(page, "질문").click();
    await expect(
      page.getByRole("heading", { name: "질문 목록", exact: true }),
    ).toBeVisible();
  }

  test("the_question_sheet_explains_archiving_above_the_archive_and_delete_buttons", async ({
    page,
  }) => {
    const x = q("보관을 설명할 질문은?", "past");
    await openManage(page, { questions: [x, q("다른 질문은?", "present")] });
    await openQuestions(page);
    await questionCard(page, x.text).click();
    const sheet = dialog(page);
    const line = sheet.getByText(COPY[29], { exact: true });
    await expect(line, "보관하기 설명 한 줄").toBeVisible();
    const archive = sheet.getByRole("button", { name: /보관하기/ }).first();
    await expect(archive, '단추 이름 "보관하기" 그대로').toBeVisible();
    // 시트가 올라오는 중에 재면 두 상자를 잰 때가 달라 어긋난다(WebKit): 움직임이 끝난 뒤 잰다
    await settled(sheet);
    const lineBox = await line.boundingBox();
    const archiveBox = await archive.boundingBox();
    expect(
      (lineBox?.y ?? 0) + (lineBox?.height ?? 0),
      "설명 줄은 단추 위",
    ).toBeLessThanOrEqual((archiveBox?.y ?? 0) + 0.5);
  });

  test("archiving_still_happens_at_once_without_a_confirmation", async ({
    page,
  }) => {
    const x = q("바로 보관할 질문은?", "past");
    await openManage(page, { questions: [x, q("다른 질문은?", "present")] });
    await openQuestions(page);
    await questionCard(page, x.text).click();
    await dialog(page)
      .getByRole("button", { name: /보관하기/ })
      .first()
      .click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: /질문을 보관했어요/ })
        .first(),
      '토스트 "질문을 보관했어요" 그대로',
    ).toBeVisible();
  });

  test("deleting_an_answered_question_warns_it_cannot_be_undone", async ({
    page,
  }) => {
    const answered = q("답이 달린 질문은?", "past", { has_answers: true });
    await openManage(page, {
      questions: [answered, q("다른 질문은?", "present")],
    });
    await openQuestions(page);
    await questionCard(page, answered.text).click();
    await dialog(page)
      .getByRole("button", { name: /지우기/ })
      .first()
      .click();
    const confirm = dialog(page).filter({
      has: page.getByRole("button", { name: "지우기", exact: true }),
    });
    await expect(confirm).toContainText(COPY[30]);
  });

  test("deleting_an_unanswered_question_warns_it_cannot_be_undone", async ({
    page,
  }) => {
    const fresh = q("아직 답이 없는 질문은?", "past");
    await openManage(page, {
      questions: [fresh, q("다른 질문은?", "present")],
    });
    await openQuestions(page);
    await questionCard(page, fresh.text).click();
    await dialog(page)
      .getByRole("button", { name: /지우기/ })
      .first()
      .click();
    const confirm = dialog(page).filter({
      has: page.getByRole("button", { name: "지우기", exact: true }),
    });
    await expect(confirm).toContainText(COPY[31]);
    await expect(confirm).not.toContainText("다이어리에만 남아요");
  });

  test("a_closed_season_question_sheet_says_editing_is_locked_with_the_new_name", async ({
    page,
  }) => {
    const x = q("잠긴 질문은?", "past");
    await openManage(page, {
      closed: true,
      others: ["귤껍질"],
      questions: [x, q("다른 질문은?", "present")],
    });
    await openQuestions(page);
    await questionCard(page, x.text).click();
    await expect(dialog(page)).toContainText(COPY[21]);
    await expect(dialog(page)).not.toContainText("닫힌 시즌이라");
  });
});
