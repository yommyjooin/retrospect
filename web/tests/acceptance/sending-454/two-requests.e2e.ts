// 답 요청 둘이 함께 가는 중(#454 QA 1). 명세: 03-answer.md "보내는 중의 뒤로"("막음은 보내는 그 글쓰기에만 건다. … 같은 질문을 다시 열면 보내는 중 모양이다").
// 요청마다 따로 붙잡고(wireEach) 놓는 차례를 바꾼다. 화면과 요청만 본다.
import { expect, test, type Page } from "@playwright/test";
import {
  B1,
  B2,
  B3,
  Q1,
  Q2,
  Q3,
  ROW_DELETE,
  ROW_EDIT,
  ROW_LEAVE_AGAIN,
  ROW_PRIVATE,
  T_YEAR_END,
  chooseAction,
  cover,
  diaryAnswer,
  openActions,
  openDiary,
  privateSheet,
  yearEnd,
} from "../diary/helpers";
import { otpField } from "../auth-late-check/helpers";
import { q, type FakeApi } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { installLinkBefore, openDeleteWindow } from "../madang-delete/fixtures";
import {
  ACTIONS,
  ALREADY_BAND,
  answerElsewhere,
  browserBack,
  installBeforeWithLogin,
  leaveAgainIn,
  mineRow,
  newRow,
  phoneLoginFromLeave,
  privateConfirmSheet,
  privateMineRow,
  tapToEdit,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import {
  AGAIN,
  E401,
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
  pressable,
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

// ----- 다시 남기기가 낀 짝(#454 QA qx): 첫 응답 뒤에도 둘째는 보내는 중이고, 다시 눌러도 요청이 늘지 않는다 -----

interface Step {
  s: Send;
  /** 누르기까지 하고, 나간 답 요청이 하나 늘어난다 */
  send: (page: Page) => Promise<void>;
  /** 첫째일 때: 다른 답을 고를 수 있는 곳까지 나온다 */
  leave: (page: Page) => Promise<void>;
  /** 둘째일 때: 아직 보내는 중이고, 다시 눌러 본다 */
  stillSending: (page: Page) => Promise<void>;
}

async function busyAndPressed(page: Page, s: Send): Promise<void> {
  await expectBusy(page, s);
  for (const way of WAYS) await press(page, busyButton(page, s), way);
  await letFramesPass(page);
  await expectBusy(page, s);
}

const back = (times: number) => async (page: Page) => {
  for (let i = 0; i < times; i += 1) {
    await browserBack(page);
    await letFramesPass(page);
  }
  await expect(writer(page)).toHaveCount(0);
};

/** 마당: 질문 0은 보이는 답, 1은 나만 보는 답, 2는 보이는 답 */
const YARD: Record<"again" | "private" | "delete", Step> = {
  again: {
    s: AGAIN,
    send: async (page) => {
      await privateMineRow(page, q(1)).click();
      await leaveAgainIn(page).click();
    },
    leave: back(1),
    stillSending: (page) => busyAndPressed(page, AGAIN),
  },
  private: {
    s: TO_PRIVATE,
    send: async (page) => {
      await mineRow(page, q(0)).click();
      await toPrivateIn(page).click();
      await idleButton(page, TO_PRIVATE).click();
    },
    leave: back(2),
    stillSending: (page) => busyAndPressed(page, TO_PRIVATE),
  },
  delete: {
    s: REMOVE,
    send: async (page) => {
      await mineRow(page, q(0)).click();
      await openDeleteWindow(page);
      await idleButton(page, REMOVE).click();
    },
    leave: back(2),
    stillSending: (page) => busyAndPressed(page, REMOVE),
  },
};

/** 다이어리의 나만 보기는 가운데 창이다(#483) */
const DIARY_PRIVATE: Send = { ...TO_PRIVATE, scope: privateSheet };

/** 메뉴의 창은 시즌 안 화면과 함께 닫힌다. 그 시즌을 다시 연다 */
async function backIntoSeason(page: Page): Promise<void> {
  await browserBack(page);
  await cover(page, T_YEAR_END).click();
  await expect(diaryAnswer(page, Q1)).toBeVisible();
}

const DIARY: Record<"again" | "private" | "delete", Step> = {
  again: {
    s: AGAIN,
    send: (page) => chooseAction(page, Q3, ROW_LEAVE_AGAIN),
    leave: () => Promise.resolve(),
    // 메뉴에는 보내는 중 단추가 없다. 다시 골라도 요청이 늘지 않는 것만 본다
    stillSending: async (page) => {
      const menu = await openActions(page, Q3);
      const row = menu.getByRole("menuitem", { name: /^다시 남기/ });
      if ((await row.count()) > 0) await press(page, row, "finger");
      await letFramesPass(page);
      // 막힌 줄은 메뉴를 닫지 않는다
      if (await menu.isVisible()) await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    },
  },
  private: {
    s: DIARY_PRIVATE,
    send: async (page) => {
      await chooseAction(page, Q1, ROW_PRIVATE);
      await idleButton(page, DIARY_PRIVATE).click();
    },
    leave: backIntoSeason,
    stillSending: (page) => busyAndPressed(page, DIARY_PRIVATE),
  },
  delete: {
    s: REMOVE,
    send: async (page) => {
      await chooseAction(page, Q1, ROW_DELETE);
      await idleButton(page, REMOVE).click();
    },
    leave: backIntoSeason,
    stillSending: (page) => busyAndPressed(page, REMOVE),
  },
};

const PLACES = [
  {
    place: "yard",
    steps: YARD,
    arrive: async (page: Page) => {
      await installLinkBefore(page, {
        mine: [
          { question: 0, body: MY_Q0 },
          { question: 1, body: MY_Q1, is_private: true },
          { question: 2, body: SECOND },
        ],
      });
      await openYard(page);
      await openSheet(page);
    },
  },
  {
    place: "diary",
    steps: DIARY,
    arrive: async (page: Page) => {
      await openDiary(page, { seasons: [yearEnd()] });
    },
  },
];

for (const { place, steps, arrive } of PLACES)
  for (const [one, two] of [
    ["again", "delete"],
    ["again", "private"],
    ["private", "again"],
  ] as const)
    for (const outcome of ["server", "cut"] as const)
      test(`${place}_${one}_${outcome === "server" ? "success" : "cut"}_leaves_the_${two}_sent_after_it_sending`, async ({
        page,
      }) => {
        const [first, second] = [steps[one], steps[two]];
        await arrive(page);
        const held = await wireEach(page);
        await first.send(page);
        await sentCount(held, 1);
        await first.leave(page);
        await second.send(page);
        await sentCount(held, 2);
        await second.stillSending(page);
        expect(held, "처음부터 하나만 보낸다").toHaveLength(2);
        const got = answerEnds(page, outcome);
        held[0]?.release(outcome);
        await got;
        await expect(
          line(page, outcome === "server" ? first.s.done : first.s.unsure),
        ).toBeVisible();
        await second.stillSending(page);
        expect(held, "다시 보내지 않는다").toHaveLength(2);
        held[1]?.release();
        await expect(toastExactly(page, second.s.done)).toBeVisible({
          timeout: 15_000,
        });
        expect(held).toHaveLength(2);
      });

test("first_answer_that_ends_after_the_session_expired_leaves_the_second_sending_after_login", async ({
  page,
}) => {
  const api = await installBeforeWithLogin(page, { loggedIn: true });
  await openYard(page);
  await openSheet(page);
  const held = await wireEach(page);
  for (const [i, body] of [
    [0, NEW_BODY],
    [2, SECOND],
  ] as const) {
    await newRow(page, q(i)).click();
    await paper(page).fill(body);
    await idleButton(page, NEW).click();
    if (i === 0) {
      await sentCount(held, 1);
      await browserBack(page);
      await expect(writer(page)).toHaveCount(0);
    }
  }
  await sentCount(held, 2);
  // 세션이 끝나 둘째가 401이고, 로그인하면 둘째를 이어 보낸다
  api.loggedIn = false;
  held[1]?.release(E401);
  await phoneLoginFromLeave(page);
  await sentCount(held, 3);
  const got = answerEnds(page, "server");
  held[0]?.release();
  await got;
  await letFramesPass(page);
  await expect(otpField(page), "시트가 응답까지 남는다").toBeVisible();
  await expect(paper(page)).toHaveValue(SECOND);
  await expect(paper(page)).not.toBeEditable();
  expect(held).toHaveLength(3);
  held[2]?.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  expect(api.mineFor(q(2))?.body).toBe(SECOND);
  expect(held).toHaveLength(3);
});

// ----- 같은 답의 두 번째 쓰기는 보내지 않는다(메뉴의 나만 보기·지우기·다시 남기기). 고치기의 다시 열기는 위 `opened_again` 시험 -----

const EDIT_STEP: Step = {
  s: EDIT,
  send: async (page) => {
    await chooseAction(page, Q1, ROW_EDIT);
    await paper(page).fill(EDITED);
    await idleButton(page, EDIT).click();
  },
  leave: async (page) => {
    await browserBack(page);
    await expect(paper(page)).toHaveCount(0);
  },
  stillSending: (page) => busyAndPressed(page, EDIT),
};

for (const { id, step, question, same, others } of [
  {
    id: "edit",
    step: EDIT_STEP,
    question: Q1,
    same: null,
    others: [ROW_PRIVATE, ROW_DELETE],
  },
  {
    id: "private",
    step: DIARY.private,
    question: Q1,
    same: ROW_PRIVATE,
    others: [ROW_DELETE],
  },
  {
    id: "delete",
    step: DIARY.delete,
    question: Q1,
    same: ROW_DELETE,
    others: [ROW_PRIVATE],
  },
  {
    id: "again",
    step: DIARY.again,
    question: Q3,
    same: ROW_LEAVE_AGAIN,
    others: [ROW_DELETE],
  },
])
  test(`diary_menu_of_an_answer_whose_${id}_is_sending_sends_nothing_and_works_after_it_ends`, async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    const held = await wireEach(page);
    await step.send(page);
    await sentCount(held, 1);
    await step.leave(page);
    const windows = page.getByRole("alertdialog").or(page.getByRole("dialog"));
    for (const name of others) {
      const menu = await openActions(page, question);
      const row = menu.getByRole("menuitem", { name });
      await expect(row).toBeVisible();
      for (const way of WAYS)
        if (await row.isVisible()) await press(page, row, way);
      await letFramesPass(page);
      await expect(windows, `${name}: 창을 열지 않는다`).toHaveCount(0);
      expect(held, `${name}: 보내지 않는다`).toHaveLength(1);
      if (await menu.isVisible()) await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
    if (same !== null) {
      // 같은 쓰기를 다시 고르면 막혀 있거나 보내는 중 모양의 창이다. 어느 쪽이든 보내지 않는다
      const menu = await openActions(page, question);
      await press(page, menu.getByRole("menuitem", { name: same }), "finger");
      await letFramesPass(page);
      if ((await windows.count()) > 0) await busyAndPressed(page, step.s);
      expect(held, `${same}: 보내지 않는다`).toHaveLength(1);
      if (await menu.isVisible()) await page.keyboard.press("Escape");
    }
    const got = answerEnds(page, "cut");
    held[0]?.release("cut");
    await got;
    await expect(line(page, step.s.unsure)).toBeVisible();
    if ((await windows.count()) > 0) {
      await page.keyboard.press("Escape");
      await expect(windows).toHaveCount(0);
    }
    await chooseAction(page, question, ROW_DELETE);
    await idleButton(page, REMOVE).click();
    await sentCount(held, 2);
    expect(held[1]?.method).toBe("DELETE");
  });

for (const { id, step, question, body } of [
  { id: "private", step: DIARY.private, question: Q1, body: B1 },
  { id: "delete", step: DIARY.delete, question: Q1, body: B1 },
  { id: "again", step: DIARY.again, question: Q3, body: B3 },
])
  test(`diary_menu_edit_of_an_answer_whose_${id}_is_sending_opens_the_writer_as_sending`, async ({
    page,
  }) => {
    await openDiary(page, { seasons: [yearEnd()] });
    const held = await wireEach(page);
    await step.send(page);
    await sentCount(held, 1);
    await step.leave(page);
    await chooseAction(page, question, ROW_EDIT);
    await expect(paper(page)).toHaveValue(body);
    await letFramesPass(page);
    await expectCloseDimmed(writer(page).getByRole("button").first());
    await paper(page).focus();
    await page.keyboard.type("abc");
    await expect(paper(page), "글을 받지 않는다").toHaveValue(body);
    // 어느 단추를 눌러도 이 답의 요청은 하나다
    for (const name of ["저장", ROW_LEAVE_AGAIN, ROW_PRIVATE, ROW_DELETE]) {
      const b = pressable(writer(page), name);
      if ((await b.count()) > 0) await press(page, b, "finger");
    }
    await letFramesPass(page);
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(REMOVE.scope(page)).toHaveCount(0);
    expect(held, "다시 보내지 않는다").toHaveLength(1);
  });

// 마당: 보내는 중인 그 답의 글쓰기를 다시 열어도(고치기는 뒤로 해도 머문다) 다른 쓰기의 창이 열리지 않는다
const YARD_EDIT: Step = {
  s: EDIT,
  send: async (page) => {
    await mineRow(page, q(0)).click();
    await tapToEdit(page);
    await paper(page).fill(EDITED);
    await idleButton(page, EDIT).click();
  },
  leave: async (page) => {
    await browserBack(page);
    await letFramesPass(page);
    await expect(paper(page)).toHaveValue(EDITED);
  },
  stillSending: (page) => busyAndPressed(page, EDIT),
};

for (const { id, step, reopen } of [
  { id: "edit", step: YARD_EDIT, reopen: null },
  {
    id: "private",
    step: YARD.private,
    reopen: (page: Page) => mineRow(page, q(0)).click(),
  },
  {
    id: "delete",
    step: YARD.delete,
    reopen: (page: Page) => mineRow(page, q(0)).click(),
  },
  {
    id: "again",
    step: YARD.again,
    reopen: (page: Page) => privateMineRow(page, q(1)).click(),
  },
])
  test(`yard_answer_whose_${id}_is_sending_opens_no_window_and_sends_nothing`, async ({
    page,
  }) => {
    await PLACES[0]?.arrive(page);
    const held = await wireEach(page);
    await step.send(page);
    await sentCount(held, 1);
    await step.leave(page);
    if (reopen) await reopen(page);
    await expect(writer(page)).toBeVisible();
    await letFramesPass(page);
    for (const name of [ACTIONS, ROW_PRIVATE, ROW_LEAVE_AGAIN]) {
      const b = pressable(writer(page), name);
      for (const way of WAYS)
        if ((await b.count()) > 0) await press(page, b, way);
    }
    await letFramesPass(page);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(REMOVE.scope(page)).toHaveCount(0);
    await expect(TO_PRIVATE.scope(page)).toHaveCount(0);
    expect(held, "다시 보내지 않는다").toHaveLength(1);
    const got = answerEnds(page, "cut");
    held[0]?.release("cut");
    await got;
    await expect(line(page, step.s.unsure)).toBeVisible();
    if (step.s === EDIT) return;
    await openDeleteWindow(page);
    await idleButton(page, REMOVE).click();
    await sentCount(held, 2);
  });
