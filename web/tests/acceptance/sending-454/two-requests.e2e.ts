// 답 요청 둘이 함께 가는 중(#454 QA 1). 명세: 03-answer.md "보내는 중의 뒤로"("막음은 보내는 그 글쓰기에만 건다. … 같은 질문을 다시 열면 보내는 중 모양이다").
// 요청마다 따로 붙잡고(wireEach) 놓는 차례를 바꾼다. 화면과 요청만 본다.
import { expect, test, type Page } from "@playwright/test";
import {
  B1,
  B2,
  Q1,
  Q2,
  ROW_DELETE,
  ROW_EDIT,
  chooseAction,
  diaryAnswer,
  openDiary,
  yearEnd,
} from "../diary/helpers";
import { q, type FakeApi } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { installLinkBefore, openDeleteWindow } from "../madang-delete/fixtures";
import {
  ALREADY_BAND,
  answerElsewhere,
  browserBack,
  mineRow,
  newRow,
  privateConfirmSheet,
  privateMineRow,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import {
  E404,
  E500,
  EDIT,
  EDITED,
  MY_Q0,
  MY_Q1,
  NEW,
  NEW_BODY,
  REMOVE,
  TO_PRIVATE,
  WAYS,
  answerEnds,
  busyButton,
  deviceHas,
  expectBusy,
  expectCloseDimmed,
  expectIdle,
  idleButton,
  letFramesPass,
  line,
  paper,
  press,
  questionSheet,
  startNew,
  wireEach,
  writer,
  type HeldAnswer,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SECOND = "둘째 질문에 쓴 귤 이야기";

const sentCount = (held: HeldAnswer[], n: number) =>
  expect.poll(() => held.length, "나간 답 요청").toBe(n);

/** 이 글쓰기는 아직 보내는 중이다: 글을 받지 않고, 다시 눌러도 요청이 늘지 않는다 */
async function expectHeldWriter(
  page: Page,
  s: Send,
  held: HeldAnswer[],
  text: string,
): Promise<void> {
  const before = held.length;
  await letFramesPass(page);
  await expectBusy(page, s);
  await expect(paper(page)).toHaveValue(text);
  await paper(page).focus();
  await page.keyboard.type("abc");
  for (const way of WAYS) await press(page, busyButton(page, s), way);
  await expect(paper(page), "글을 받지 않는다").toHaveValue(text);
  await expectBusy(page, s);
  expect(held, "다시 보내지 않는다").toHaveLength(before);
}

// ----- 마당: 새 답 둘 -----

/** 첫 질문의 새 답을 보내는 중 뒤로 나가 셋째 질문의 새 답도 보냈다 */
async function twoNew(
  page: Page,
): Promise<{ api: FakeApi; held: HeldAnswer[] }> {
  const api = await startNew(page);
  const held = await wireEach(page);
  await idleButton(page, NEW).click();
  await sentCount(held, 1);
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
  await newRow(page, q(2)).click();
  await paper(page).fill(SECOND);
  await idleButton(page, NEW).click();
  await sentCount(held, 2);
  return { api, held };
}

for (const first of [
  { id: "success", outcome: "server", said: NEW.done },
  { id: "server_error", outcome: E500, said: NEW.failed },
  { id: "cut", outcome: "cut", said: NEW.unsure },
  {
    id: "already_answered",
    outcome: { status: 409, error: "already_answered" },
    said: ALREADY_BAND,
  },
] as const)
  test(`first_${first.id}_leaves_the_second_new_answer_sending_and_it_is_sent_once`, async ({
    page,
  }) => {
    const { api, held } = await twoNew(page);
    if (first.id === "already_answered")
      answerElsewhere(api, q(0), "다른 기기에서 남긴 답");
    held[0]?.release(first.outcome);
    await expect(line(page, first.said)).toBeVisible();
    await expectHeldWriter(page, NEW, held, SECOND);
    await expectCloseDimmed(NEW.close(page));
    held[1]?.release();
    await expect(writer(page)).toHaveCount(0);
    await expect(mineRow(page, q(2))).toBeVisible();
    expect(api.mineFor(q(2))?.body).toBe(SECOND);
    expect(held).toHaveLength(2);
    if (first.id === "success") {
      await expect(mineRow(page, q(0))).toBeVisible();
      expect(api.mineFor(q(0))?.body).toBe(NEW_BODY);
    } else expect(await deviceHas(page, NEW_BODY), "앞 글이 남는다").toBe(true);
  });

test("second_success_first_leaves_the_first_question_sending_and_it_is_sent_once", async ({
  page,
}) => {
  const { api, held } = await twoNew(page);
  held[1]?.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await expect(mineRow(page, q(2))).toBeVisible();
  await newRow(page, q(0)).click();
  await expectHeldWriter(page, NEW, held, NEW_BODY);
  await expectCloseDimmed(NEW.close(page));
  held[0]?.release();
  await expect(writer(page)).toHaveCount(0);
  await expect(mineRow(page, q(0))).toBeVisible();
  expect(api.mineFor(q(0))?.body).toBe(NEW_BODY);
  expect(held).toHaveLength(2);
});

test("first_question_opened_again_while_both_are_sending_keeps_its_text_and_its_own_result", async ({
  page,
}) => {
  const { api, held } = await twoNew(page);
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
  await newRow(page, q(0)).click();
  await expectHeldWriter(page, NEW, held, NEW_BODY);
  held[1]?.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expectHeldWriter(page, NEW, held, NEW_BODY);
  held[0]?.release("cut");
  await expect(line(writer(page), NEW.unsure)).toBeVisible();
  await expectIdle(page, NEW);
  await expect(paper(page)).toHaveValue(NEW_BODY);
  await expect(paper(page)).toBeEditable();
  expect(await deviceHas(page, NEW_BODY)).toBe(true);
  await idleButton(page, NEW).click();
  await sentCount(held, 3);
  held[2]?.release();
  await expect(mineRow(page, q(0))).toBeVisible();
  expect(api.mineFor(q(0))?.body).toBe(NEW_BODY);
  expect(api.mineFor(q(2))?.body).toBe(SECOND);
});

// ----- 마당: 나만 보기·지우기와 남기기 -----

async function yardWithTwo(page: Page): Promise<FakeApi> {
  const { api } = await installLinkBefore(page, {
    mine: [
      { question: 0, body: MY_Q0 },
      { question: 1, body: MY_Q1 },
    ],
  });
  await openYard(page);
  await openSheet(page);
  return api;
}

const SHEETS = [
  {
    s: TO_PRIVATE,
    open: async (page: Page) => {
      await toPrivateIn(page).click();
      await expect(privateConfirmSheet(page)).toBeVisible();
    },
    after: (page: Page) => privateMineRow(page, q(0)),
  },
  {
    s: REMOVE,
    open: openDeleteWindow,
    after: (page: Page) => newRow(page, q(0)),
  },
];

for (const { s, open, after } of SHEETS) {
  for (const first of [
    { id: "success", outcome: "server", said: s.done },
    { id: "server_error", outcome: E500, said: s.failed },
  ] as const)
    test(`${s.id}_${first.id}_leaves_the_new_answer_sent_after_it_sending`, async ({
      page,
    }) => {
      const api = await yardWithTwo(page);
      await mineRow(page, q(0)).click();
      await open(page);
      const held = await wireEach(page);
      await idleButton(page, s).click();
      await sentCount(held, 1);
      await browserBack(page);
      await expect(s.scope(page)).toHaveCount(0);
      await browserBack(page);
      await expect(writer(page)).toHaveCount(0);
      await newRow(page, q(2)).click();
      await paper(page).fill(NEW_BODY);
      await idleButton(page, NEW).click();
      await sentCount(held, 2);
      held[0]?.release(first.outcome);
      await expect(line(page, first.said)).toBeVisible();
      await expectHeldWriter(page, NEW, held, NEW_BODY);
      held[1]?.release();
      await expect(writer(page)).toHaveCount(0);
      await expect(mineRow(page, q(2))).toBeVisible();
      if (first.id === "success") await expect(after(page)).toBeVisible();
      expect(api.mineFor(q(2))?.body).toBe(NEW_BODY);
      expect(held).toHaveLength(2);
    });

  for (const first of [
    { id: "success", outcome: "server", said: NEW.done },
    { id: "cut", outcome: "cut", said: NEW.unsure },
  ] as const)
    test(`new_answer_${first.id}_leaves_the_${s.id}_window_sending`, async ({
      page,
    }) => {
      await yardWithTwo(page);
      await newRow(page, q(2)).click();
      await paper(page).fill(NEW_BODY);
      const held = await wireEach(page);
      await idleButton(page, NEW).click();
      await sentCount(held, 1);
      await browserBack(page);
      await expect(writer(page)).toHaveCount(0);
      await mineRow(page, q(0)).click();
      await open(page);
      await idleButton(page, s).click();
      await sentCount(held, 2);
      held[0]?.release(first.outcome);
      await expect(line(page, first.said)).toBeVisible();
      await letFramesPass(page);
      await expectBusy(page, s);
      for (const way of WAYS) await press(page, busyButton(page, s), way);
      await page.keyboard.press("Escape");
      await letFramesPass(page);
      await expectBusy(page, s);
      expect(held, "다시 보내지 않는다").toHaveLength(2);
      held[1]?.release();
      await expect(toastExactly(page, s.done)).toBeVisible();
      await expect(writer(page)).toHaveCount(0);
      await expect(questionSheet(page)).toBeVisible();
      await expect(after(page)).toBeVisible();
    });
}

// ----- 다이어리: 고치기 둘, 고치기와 지우기 -----

async function editFirstThenLeave(page: Page): Promise<HeldAnswer[]> {
  await openDiary(page, { seasons: [yearEnd()] });
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B1);
  await paper(page).fill(EDITED);
  const held = await wireEach(page);
  await idleButton(page, EDIT).click();
  await sentCount(held, 1);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  return held;
}

async function twoEdits(page: Page): Promise<HeldAnswer[]> {
  const held = await editFirstThenLeave(page);
  await chooseAction(page, Q2, ROW_EDIT);
  await expect(paper(page)).toHaveValue(B2);
  await paper(page).fill(SECOND);
  await idleButton(page, EDIT).click();
  await sentCount(held, 2);
  return held;
}

for (const first of [
  { id: "success", outcome: "server", said: EDIT.done },
  { id: "server_error", outcome: E500, said: EDIT.failed },
  { id: "cut", outcome: "cut", said: EDIT.unsure },
  { id: "not_found", outcome: E404, said: null },
] as const)
  test(`diary_first_${first.id}_leaves_the_second_edit_sending_and_it_is_sent_once`, async ({
    page,
  }) => {
    const held = await twoEdits(page);
    const got = answerEnds(page, first.outcome);
    held[0]?.release(first.outcome);
    await got;
    if (first.said !== null)
      await expect(toastExactly(page, first.said)).toBeVisible();
    await expectHeldWriter(page, EDIT, held, SECOND);
    held[1]?.release();
    await expect(paper(page)).toHaveCount(0);
    await expect(diaryAnswer(page, Q2)).toContainText(SECOND);
    expect(held).toHaveLength(2);
  });

test("diary_second_success_first_leaves_the_first_answer_sending", async ({
  page,
}) => {
  const held = await twoEdits(page);
  held[1]?.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await expect(paper(page)).toHaveCount(0);
  await expect(diaryAnswer(page, Q2)).toContainText(SECOND);
  await chooseAction(page, Q1, ROW_EDIT);
  await expectHeldWriter(page, EDIT, held, EDITED);
  held[0]?.release();
  await expect(paper(page)).toHaveCount(0);
  await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
  expect(held).toHaveLength(2);
});

test("diary_first_answer_opened_again_while_both_are_sending_keeps_its_text_and_its_own_result", async ({
  page,
}) => {
  const held = await twoEdits(page);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await chooseAction(page, Q1, ROW_EDIT);
  await expectHeldWriter(page, EDIT, held, EDITED);
  held[1]?.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await expectHeldWriter(page, EDIT, held, EDITED);
  held[0]?.release("cut");
  await expect(line(writer(page), EDIT.unsure)).toBeVisible();
  await expectIdle(page, EDIT);
  await expect(paper(page)).toHaveValue(EDITED);
  await expect(paper(page)).toBeEditable();
});

for (const first of [
  { id: "success", outcome: "server", said: EDIT.done },
  { id: "cut", outcome: "cut", said: EDIT.unsure },
] as const)
  test(`diary_edit_${first.id}_leaves_the_delete_window_of_another_answer_sending`, async ({
    page,
  }) => {
    const held = await editFirstThenLeave(page);
    await chooseAction(page, Q2, ROW_DELETE);
    await expect(REMOVE.scope(page)).toBeVisible();
    await idleButton(page, REMOVE).click();
    await sentCount(held, 2);
    held[0]?.release(first.outcome);
    await expect(toastExactly(page, first.said)).toBeVisible();
    await letFramesPass(page);
    await expectBusy(page, REMOVE);
    for (const way of WAYS) await press(page, busyButton(page, REMOVE), way);
    await page.keyboard.press("Escape");
    await letFramesPass(page);
    await expectBusy(page, REMOVE);
    expect(held, "다시 보내지 않는다").toHaveLength(2);
    held[1]?.release();
    await expect(toastExactly(page, REMOVE.done)).toBeVisible();
    await expect(REMOVE.scope(page)).toHaveCount(0);
    await expect(diaryAnswer(page, Q2)).toHaveCount(0);
  });
