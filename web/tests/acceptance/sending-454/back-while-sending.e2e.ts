// 보내는 중의 브라우저 뒤로(#454, #744 3). 명세: 03-answer.md "보내는 중의 뒤로"와 거절 표.
import { expect, test, type Page } from "@playwright/test";
import { installClock } from "../clock";
import { q } from "../flow-02/fake-api";
import {
  ALREADY_BAND,
  alreadyLink,
  answerElsewhere,
  browserBack,
  closeNew,
  discardSheet,
  loginSheet,
  mineRow,
  newRow,
  toastExactly,
} from "../my-answer/helpers";
import { loginDialog } from "../my-answer/session";
import {
  AGAIN,
  E401,
  E500,
  EDIT,
  EDITED,
  FAILED_LEAVE,
  FAILED_SAVE,
  GONE,
  IN_SHEET,
  LIMIT_MS,
  NEW,
  NEW_BODY,
  REMOVE,
  REPLACE,
  TO_PRIVATE,
  deviceHas,
  expectBusy,
  expectCloseDimmed,
  expectCloseUsual,
  expectIdle,
  letFramesPass,
  line,
  paper,
  pressable,
  questionSheet,
  sending,
  writer,
  type Outcome,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SECOND = "둘째 질문에 쓰던 글";
const SEASON_CLOSED = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";

/** 뒤로 한 번에 글쓰기가 닫히고 연 시트가 보인다 */
async function backToSheet(page: Page): Promise<void> {
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
  await expect(questionSheet(page)).toBeVisible();
  await expect(discardSheet(page)).toHaveCount(0);
}

const ENDS: { id: string; outcome: Outcome; text: (s: Send) => string }[] = [
  { id: "server_error", outcome: E500, text: (s) => s.failed },
  { id: "cut", outcome: "cut", text: (s) => s.unsure },
  { id: "unauthorized", outcome: E401, text: (s) => s.failed },
];

for (const s of [NEW, AGAIN]) {
  test(`${s.id}_back_closes_the_writer_and_success_is_told_on_the_sheet`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    await backToSheet(page);
    expect(wire.ended(), "요청을 취소하지 않는다").toBe(0);
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await expect(questionSheet(page)).toBeVisible();
    await expect(mineRow(page, q(0))).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    expect(wire.sent).toHaveLength(1);
  });

  for (const e of ENDS)
    test(`${s.id}_back_then_${e.id}_is_told_and_opens_nothing`, async ({
      page,
    }) => {
      const { wire } = await sending(page, s);
      await backToSheet(page);
      wire.release(e.outcome);
      await expect(line(page, e.text(s))).toBeVisible();
      await letFramesPass(page);
      await expect(loginDialog(page)).toHaveCount(0);
      await expect(loginSheet(page)).toHaveCount(0);
      await expect(writer(page)).toHaveCount(0);
      if (s === NEW) expect(await deviceHas(page, NEW_BODY)).toBe(true);
      expect(wire.sent).toHaveLength(1);
    });
}

test("leave_again_back_then_an_answer_deleted_elsewhere_is_told", async ({
  page,
}) => {
  const { api, wire } = await sending(page, AGAIN);
  await backToSheet(page);
  api.mine.splice(
    api.mine.findIndex((a) => a.question_id === q(0).id),
    1,
  );
  wire.release({ status: 404, error: "not_found" });
  await expect(line(page, GONE)).toBeVisible();
  await expect(newRow(page, q(0))).toBeVisible();
});

test("new_answer_back_then_20_seconds_is_told_and_the_text_stays_on_the_device", async ({
  page,
}) => {
  await installClock(page);
  const { wire } = await sending(page, NEW);
  await backToSheet(page);
  await page.clock.runFor(LIMIT_MS);
  await expect(line(page, NEW.unsure)).toBeVisible();
  expect(wire.ended()).toBe(1);
  expect(await deviceHas(page, NEW_BODY)).toBe(true);
});

for (const e of [
  { id: "success", outcome: "server" as Outcome, text: "" },
  { id: "server_error", outcome: E500, text: EDIT.failed },
  { id: "cut", outcome: "cut" as Outcome, text: EDIT.unsure },
])
  test(`save_edit_back_stays_in_the_edit_without_asking_then_${e.id}`, async ({
    page,
  }) => {
    const { api, wire } = await sending(page, EDIT);
    for (let i = 0; i < 2; i += 1) {
      await browserBack(page);
      await letFramesPass(page);
      await expect(discardSheet(page)).toHaveCount(0);
      await expect(paper(page)).toHaveValue(EDITED);
      await expectBusy(page, EDIT);
    }
    wire.release(e.outcome);
    if (e.text === "") {
      await expect(toastExactly(page, EDIT.done)).toBeVisible();
      await expect(writer(page)).toHaveCount(0);
      await expect(questionSheet(page), "연 시트로").toBeVisible();
      expect(api.mineFor(q(0))?.body).toBe(EDITED);
    } else {
      await expect(line(page, e.text)).toBeVisible();
      await expectIdle(page, EDIT);
      await browserBack(page);
      await expect(
        discardSheet(page),
        "그 뒤에는 평소대로 묻는다",
      ).toBeVisible();
    }
    expect(wire.sent).toHaveLength(1);
  });

for (const s of IN_SHEET) {
  test(`${s.id}_back_closes_only_the_top_and_the_writer_keeps_sending_then_success`, async ({
    page,
  }) => {
    const { wire } = await sending(page, s);
    await browserBack(page);
    await expect(s.scope(page)).toHaveCount(0);
    await expect(writer(page)).toBeVisible();
    await expectCloseDimmed(s.close(page));
    await s.close(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await letFramesPass(page);
    await expect(writer(page)).toBeVisible();
    await expect(discardSheet(page)).toHaveCount(0);
    wire.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    expect(wire.sent).toHaveLength(1);
  });

  for (const e of ENDS.slice(0, 2))
    test(`${s.id}_back_once_then_${e.id}_is_told_and_the_writer_works_again`, async ({
      page,
    }) => {
      const { wire } = await sending(page, s);
      await browserBack(page);
      await expect(s.scope(page)).toHaveCount(0);
      wire.release(e.outcome);
      await expect(line(page, e.text(s))).toBeVisible();
      await expect(writer(page)).toBeVisible();
      await expectCloseUsual(s.close(page));
      expect(wire.sent).toHaveLength(1);
    });
}

for (const s of [TO_PRIVATE, REMOVE])
  for (const e of ENDS.slice(0, 2))
    test(`${s.id}_back_twice_then_${e.id}_is_told_on_the_sheet`, async ({
      page,
    }) => {
      const { wire } = await sending(page, s);
      await browserBack(page);
      await expect(s.scope(page)).toHaveCount(0);
      await expect(writer(page)).toBeVisible();
      await backToSheet(page);
      wire.release(e.outcome);
      await expect(line(page, e.text(s))).toBeVisible();
      await expect(writer(page)).toHaveCount(0);
      expect(wire.sent).toHaveLength(1);
    });

test("replace_sheet_back_twice_stays_in_the_edit_without_asking", async ({
  page,
}) => {
  const { wire } = await sending(page, REPLACE);
  await browserBack(page);
  await expect(REPLACE.scope(page)).toHaveCount(0);
  await browserBack(page);
  await letFramesPass(page);
  await expect(paper(page)).toHaveValue(NEW_BODY);
  await expect(discardSheet(page)).toHaveCount(0);
  wire.release();
  await expect(toastExactly(page, REPLACE.done)).toBeVisible();
});

test("the_same_question_opened_again_is_still_sending_and_sends_nothing_more", async ({
  page,
}) => {
  const { wire } = await sending(page, NEW);
  await backToSheet(page);
  await newRow(page, q(0)).click();
  await expect(writer(page)).toBeVisible();
  await expectBusy(page, NEW);
  await expectCloseDimmed(NEW.close(page));
  await expect(paper(page)).toHaveValue(NEW_BODY);
  await paper(page).focus();
  await page.keyboard.type("abc");
  await letFramesPass(page, 4);
  await expect(paper(page)).toHaveValue(NEW_BODY);
  wire.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await expect(mineRow(page, q(0))).toBeVisible();
  expect(wire.sent).toHaveLength(1);
});

test("another_question_takes_text_closes_and_sends_while_the_first_is_still_sending", async ({
  page,
}) => {
  const { api, wire } = await sending(page, NEW);
  await backToSheet(page);
  await newRow(page, q(2)).click();
  await expectIdle(page, NEW);
  await expectCloseUsual(closeNew(page));
  await paper(page).fill(SECOND);
  await closeNew(page).click();
  await expect(writer(page)).toHaveCount(0);
  await newRow(page, q(2)).click();
  await expect(paper(page)).toHaveValue(SECOND);
  wire.letNextPass();
  await pressable(writer(page), NEW.idle).click();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  expect(api.mineFor(q(2))?.body).toBe(SECOND);
  expect(wire.sent).toHaveLength(2);
});

// #744 3: 다른 질문의 글쓰기를 연 뒤에 앞 질문의 거절이 왔다
for (const refusal of ["season_closed", "already_answered"] as const)
  test(`late_${refusal}_of_the_first_question_is_told_and_the_open_writer_is_untouched`, async ({
    page,
  }) => {
    const { api, wire } = await sending(page, NEW);
    await backToSheet(page);
    await newRow(page, q(2)).click();
    await paper(page).fill(SECOND);
    await expect.poll(() => deviceHas(page, SECOND)).toBe(true);
    if (refusal === "season_closed") api.closed = true;
    else answerElsewhere(api, q(0), "다른 기기에서 남긴 답");
    wire.release({ status: 409, error: refusal });
    const said = refusal === "season_closed" ? SEASON_CLOSED : ALREADY_BAND;
    await expect(toastExactly(page, said)).toBeVisible();
    await letFramesPass(page);
    await expect(paper(page)).toHaveValue(SECOND);
    await expect(paper(page)).toBeEditable();
    await expectIdle(page, NEW);
    await expectCloseUsual(closeNew(page));
    await expect(alreadyLink(page)).toHaveCount(0);
    for (const wrong of [FAILED_LEAVE, FAILED_SAVE, NEW.unsure])
      await expect(line(page, wrong)).toHaveCount(0);
    expect(await deviceHas(page, NEW_BODY), "앞 글은 기기에 남는다").toBe(true);
    expect(await deviceHas(page, SECOND)).toBe(true);
    if (refusal === "already_answered") {
      await closeNew(page).click();
      await expect(mineRow(page, q(0))).toBeVisible();
      await mineRow(page, q(0)).click();
      await expect(
        page.getByRole("region", { name: "임시 저장된 글", exact: true }),
      ).toBeVisible();
    }
    expect(wire.sent).toHaveLength(1);
  });

// 뒤로 나간 뒤 거절은 시트에서도 같은 문장이다(다른 글쓰기를 열지 않은 때)
for (const refusal of ["season_closed", "already_answered"] as const)
  test(`back_then_${refusal}_is_told_on_the_sheet`, async ({ page }) => {
    const { api, wire } = await sending(page, NEW);
    await backToSheet(page);
    if (refusal === "season_closed") api.closed = true;
    else answerElsewhere(api, q(0), "다른 기기에서 남긴 답");
    wire.release({ status: 409, error: refusal });
    await expect(
      toastExactly(
        page,
        refusal === "season_closed" ? SEASON_CLOSED : ALREADY_BAND,
      ),
    ).toBeVisible();
    await expect(line(page, FAILED_LEAVE)).toHaveCount(0);
    await expect(writer(page)).toHaveCount(0);
    expect(await deviceHas(page, NEW_BODY)).toBe(true);
  });

test("history_after_a_blocked_edit_back_is_the_same_as_before", async ({
  page,
}) => {
  const { wire } = await sending(page, EDIT);
  await browserBack(page);
  await letFramesPass(page);
  wire.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await browserBack(page);
  await expect(questionSheet(page), "뒤로 한 번에 시트").toHaveCount(0);
  await expect(page.getByRole("button", { name: /^트리: / })).toBeVisible();
  const left = page.waitForURL("about:blank");
  await page.goBack();
  await left;
});
