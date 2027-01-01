// 보내는 중 화면을 떠났다 돌아온다(#454 QA 2차 1). 명세: 03-answer.md "겹친 요청"
// ("아직 보내는 중인 질문을 다시 열면 보내는 중 모양이다. 입력칸은 글을 받지 않는다. 다시 눌러도 요청은 하나다").
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settle } from "../auth-late-check/helpers";
import { installClock } from "../clock";
import {
  PRIVATE_TAG,
  Q1,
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
  yearEnd,
} from "../diary/helpers";
import { q, type Question } from "../flow-02/fake-api";
import { openSheet, tree } from "../flow-02/helpers";
import {
  A,
  B,
  FRIEND,
  HOST,
  loginElsewhere,
  logoutElsewhere,
  openMore,
  openTabs,
  openYard as openYardTab,
  write,
} from "../login-change/helpers";
import { markTourSeen } from "../tour-seen";
import {
  alreadyLink,
  answerElsewhere,
  browserBack,
  mineRow,
  newRow,
  privateConfirmSheet,
  privateMineRow,
  tapToEdit,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import {
  EDIT,
  EDITED,
  LIMIT_MS,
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
  goInApp,
  idleButton,
  letFramesPass,
  line,
  paper,
  press,
  pressable,
  wireEach,
  writer,
  type HeldAnswer,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CODE = "7K3M-Q9TD";
const YARD = `/i/${CODE}`;
const AFTER = "돌아와서 새로 쓴 귤 이야기";

async function sheetOfYard(page: Page): Promise<void> {
  await goInApp(page, YARD);
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
}

/** 눌러 보내고, 시즌 탭에 다녀와 질문 시트를 연다 */
async function sendAndReturn(page: Page, s: Send) {
  const api = await s.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, s).click();
  await expect.poll(() => held.length).toBe(1);
  await goInApp(page, "/seasons");
  await expect(writer(page)).toHaveCount(0);
  await sheetOfYard(page);
  return { api, held };
}

/** 이 글쓰기는 보내는 중이다: 닫기가 흐리고, 글을 받지 않고, 무엇을 눌러도 요청과 창이 늘지 않는다 */
async function expectHeld(page: Page, held: HeldAnswer[]): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await letFramesPass(page);
  await expectCloseDimmed(writer(page).getByRole("button").first());
  if ((await paper(page).count()) > 0) {
    const before = await paper(page).inputValue();
    await paper(page).focus();
    await page.keyboard.type("abc");
    await expect(paper(page), "글을 받지 않는다").toHaveValue(before);
  }
  for (const name of [
    "남기기",
    "남기는 중…",
    "저장",
    "저장 중…",
    ROW_LEAVE_AGAIN,
    ROW_PRIVATE,
    "이 답에 할 수 있는 것",
  ])
    for (const way of WAYS) {
      const b = pressable(writer(page), name);
      if ((await b.count()) > 0) await press(page, b, way);
    }
  await letFramesPass(page);
  await expect(REMOVE.scope(page)).toHaveCount(0);
  await expect(privateConfirmSheet(page)).toHaveCount(0);
  expect(held, "다시 보내지 않는다").toHaveLength(1);
}

const RETURNS: {
  s: Send;
  reopen: (page: Page) => Promise<void>;
  /** 성공한 뒤 질문 시트의 줄 */
  after: (page: Page) => Promise<void>;
}[] = [
  {
    s: NEW,
    reopen: (page) => newRow(page, q(0)).click(),
    after: (page) => expect(mineRow(page, q(0))).toBeVisible(),
  },
  {
    s: EDIT,
    reopen: (page) => mineRow(page, q(0)).click(),
    after: async (page) => {
      await mineRow(page, q(0)).click();
      await expect(paper(page).or(writer(page)).first()).toBeVisible();
      await expect(
        page.getByText(EDITED).or(paper(page)).first(),
      ).toBeVisible();
      if ((await paper(page).count()) > 0)
        await expect(paper(page)).toHaveValue(EDITED);
    },
  },
  {
    s: REMOVE,
    reopen: (page) => mineRow(page, q(0)).click(),
    after: (page) => expect(newRow(page, q(0))).toBeVisible(),
  },
  {
    s: TO_PRIVATE,
    reopen: (page) => mineRow(page, q(0)).click(),
    after: (page) => expect(privateMineRow(page, q(0))).toBeVisible(),
  },
];

for (const { s, reopen, after } of RETURNS) {
  test(`${s.id}_still_sending_after_leaving_the_yard_and_coming_back_then_success`, async ({
    page,
  }) => {
    const { held } = await sendAndReturn(page, s);
    await reopen(page);
    await expectHeld(page, held);
    if (s === NEW) {
      await expectBusy(page, NEW);
      await expect(paper(page)).toHaveValue(NEW_BODY);
    }
    held[0]?.release();
    await expect(toastExactly(page, s.done)).toBeVisible();
    await letFramesPass(page);
    // 글쓰기가 남아 있으면 이제 평소대로 닫힌다
    if ((await writer(page).count()) > 0) await browserBack(page);
    await expect(writer(page)).toHaveCount(0);
    await after(page);
    expect(held).toHaveLength(1);
  });

  test(`${s.id}_still_sending_after_coming_back_then_cut_can_be_written_again`, async ({
    page,
  }) => {
    const { held } = await sendAndReturn(page, s);
    await reopen(page);
    await expectHeld(page, held);
    held[0]?.release("cut");
    await expect(line(page, s.unsure)).toBeVisible();
    await expect(writer(page)).toBeVisible();
    await expect(writer(page).getByRole("button").first()).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
    if (s === NEW) {
      await expect(paper(page)).toHaveValue(NEW_BODY);
      await expect(paper(page)).toBeEditable();
      await idleButton(page, NEW).click();
    } else {
      await toPrivateIn(page).click();
      await idleButton(page, TO_PRIVATE).click();
    }
    await expect.poll(() => held.length).toBe(2);
  });
}

// ----- 마당과 다이어리가 같은 답을 안다 -----

const Q1_ROW: Question = { ...q(0), text: Q1 };
async function openShared(page: Page): Promise<void> {
  await markTourSeen(page);
  await openDiary(page, { seasons: [{ ...yearEnd(), code: CODE }] });
}

test("edit_sent_in_the_diary_is_still_sending_in_the_yard", async ({
  page,
}) => {
  await openShared(page);
  await chooseAction(page, Q1, ROW_EDIT);
  await paper(page).fill(EDITED);
  const held = await wireEach(page);
  await idleButton(page, EDIT).click();
  await expect.poll(() => held.length).toBe(1);
  await browserBack(page);
  await sheetOfYard(page);
  await mineRow(page, Q1_ROW).click();
  await expectHeld(page, held);
  const got = answerEnds(page, "server");
  held[0]?.release();
  await got;
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await goInApp(page, "/diary");
  await cover(page, T_YEAR_END).click();
  await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
});

test("edit_sent_in_the_yard_is_still_sending_in_the_diary", async ({
  page,
}) => {
  await openShared(page);
  await sheetOfYard(page);
  await mineRow(page, Q1_ROW).click();
  await tapToEdit(page);
  await paper(page).fill(EDITED);
  const held = await wireEach(page);
  await idleButton(page, EDIT).click();
  await expect.poll(() => held.length).toBe(1);
  await goInApp(page, "/diary");
  await cover(page, T_YEAR_END).click();
  await expect(diaryAnswer(page, Q1)).toBeVisible();
  for (const name of [ROW_PRIVATE, ROW_DELETE]) {
    const menu = await openActions(page, Q1);
    await press(page, menu.getByRole("menuitem", { name }), "finger");
    await letFramesPass(page);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    if (await menu.isVisible()) await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
  await chooseAction(page, Q1, ROW_EDIT);
  await expectHeld(page, held);
  held[0]?.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  await letFramesPass(page);
  if ((await writer(page).count()) > 0) await browserBack(page);
  await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
  await expect(diaryAnswer(page, Q1)).not.toContainText(PRIVATE_TAG);
  expect(held).toHaveLength(1);
});

// ----- 앞 요청이 끝난 뒤 새로 쓴 글 -----

/** 앞 글(NEW_BODY)이 이렇게 끝난 뒤 새 글(AFTER)을 써 두었다 */
async function wroteAfter(page: Page, end: "cut" | "20_seconds") {
  await installClock(page);
  const api = await NEW.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, NEW).click();
  await expect.poll(() => held.length).toBe(1);
  if (end === "cut") held[0]?.release("cut");
  else await page.clock.runFor(LIMIT_MS + 1_000);
  await expect(line(writer(page), NEW.unsure)).toBeVisible();
  await expectIdle(page, NEW);
  await paper(page).fill(AFTER);
  await expect.poll(() => deviceHas(page, AFTER)).toBe(true);
  return { api, held };
}

for (const end of ["cut", "20_seconds"] as const) {
  test(`text_written_after_a_${end}_is_not_erased_when_the_server_had_accepted_the_first`, async ({
    page,
  }) => {
    const { api, held } = await wroteAfter(page, end);
    // 서버는 앞 글을 이미 받았다. 20초 뒤라면 그 응답도 이제 온다
    answerElsewhere(api, q(0), NEW_BODY);
    if (end === "20_seconds") held[0]?.release("processed");
    await letFramesPass(page);
    await expect(paper(page)).toHaveValue(AFTER);
    expect(await deviceHas(page, AFTER)).toBe(true);
    await goInApp(page, "/seasons");
    await sheetOfYard(page);
    await expect(mineRow(page, q(0))).toBeVisible();
    await letFramesPass(page);
    expect(await deviceHas(page, AFTER), "쓴 글이 기기에 있다").toBe(true);
    expect(held).toHaveLength(1);
  });

  test(`text_loaded_again_after_a_${end}_and_coming_back_stays_when_the_first_turns_out_accepted`, async ({
    page,
  }) => {
    const { api, held } = await wroteAfter(page, end);
    await goInApp(page, "/seasons");
    await sheetOfYard(page);
    await newRow(page, q(0)).click();
    await expect(paper(page), "이 기기의 글을 불러왔다").toHaveValue(AFTER);
    answerElsewhere(api, q(0), NEW_BODY);
    if (end === "20_seconds") held[0]?.release("processed");
    await letFramesPass(page);
    await expect(paper(page)).toHaveValue(AFTER);
    expect(await deviceHas(page, AFTER)).toBe(true);
    // 남기면 이미 남긴 답이 있다고 한다. 새 글은 그래도 남는다
    await idleButton(page, NEW).click();
    await expect.poll(() => held.length).toBe(2);
    expect(held[1]?.body).toMatchObject({ body: AFTER });
    held[1]?.release();
    await expect(alreadyLink(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(AFTER);
    expect(await deviceHas(page, AFTER), "쓴 글이 기기에 있다").toBe(true);
  });
}

// ----- 다음 계정은 막히지 않는다 -----

async function sentByA(context: BrowserContext) {
  const t = await openTabs(context, {
    loggedIn: A,
    owner: HOST,
    answers: [
      { q: 0, by: FRIEND, body: "친구가 남긴 답" },
      { q: 0, by: A, body: "전에 남긴 내 답" },
    ],
    seen: [A],
  });
  await openMore(t);
  await t.a.bringToFront();
  await openYardTab(t);
  await write(t.a, 1, NEW_BODY);
  const held = await wireEach(t.a);
  await idleButton(t.a, NEW).click();
  await expect.poll(() => held.length).toBe(1);
  return { t, held };
}

test("the_next_account_can_write_and_send_the_question_the_account_before_is_still_sending", async ({
  context,
}) => {
  const { t, held } = await sentByA(context);
  await logoutElsewhere(t);
  await loginElsewhere(t, B);
  await expect(tree(t.a)).toBeVisible();
  await expect(writer(t.a)).toHaveCount(0);
  await write(t.a, 1, AFTER);
  await expectIdle(t.a, NEW);
  await expect(busyButton(t.a, NEW)).toHaveCount(0);
  // 앞 계정의 성공이 늦게 와도 이 글쓰기는 그대로다
  held[0]?.release("processed");
  await settle(t.a, t.tracker);
  await expect(paper(t.a)).toHaveValue(AFTER);
  await expectIdle(t.a, NEW);
  await idleButton(t.a, NEW).click();
  await expect.poll(() => held.length).toBe(2);
  held[1]?.release();
  await expect(toastExactly(t.a, NEW.done)).toBeVisible();
  expect(
    t.world.rows.filter((r) => r.by.id === B.id && r.body === AFTER),
  ).toHaveLength(1);
});

// 같은 계정의 다른 탭이 그사이 같은 질문에 쓴 글. 앞 요청의 늦은 성공이 지우지 않는다
test("text_written_in_another_tab_while_the_first_is_sending_stays_after_the_success", async ({
  context,
}) => {
  const { t, held } = await sentByA(context);
  await t.b.bringToFront();
  await t.b.goto(new URL(t.a.url()).pathname);
  await expect(tree(t.b)).toBeVisible();
  await write(t.b, 1, AFTER);
  await expect.poll(() => deviceHas(t.b, AFTER)).toBe(true);
  await t.a.bringToFront();
  held[0]?.release();
  await expect(toastExactly(t.a, NEW.done)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(await deviceHas(t.a, AFTER), "쓴 글이 기기에 있다").toBe(true);
  await expect(paper(t.b)).toHaveValue(AFTER);
});
