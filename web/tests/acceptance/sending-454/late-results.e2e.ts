// 늦은 결과가 바꾸는 것은 그 답의 것뿐이다. 뒤에 여는 화면은 바뀐 본문을 보인다(#454 QA 3차).
// 명세: 03-answer.md "보내는 중의 뒤로"(PM 12-28 두 줄, 거절 표, 늦은 결과가 여럿), "겹친 요청", 01-entry.md 1-C "마당 '남기기'(로그인 전 모습)".
import { expect, test, type Page } from "@playwright/test";
import { failNext } from "../auth-check-failure/helpers";
import { installClock } from "../clock";
import { deviceDraftHas } from "../closed-season/helpers";
import {
  PRIVATE_TAG,
  Q1,
  Q2,
  ROW_EDIT,
  TOAST_QUESTION_GONE,
  T_YEAR_END,
  chooseAction,
  cover,
  diaryAnswer,
  openDiary,
  yearEnd,
} from "../diary/helpers";
import { q, type FakeApi, type Question } from "../flow-02/fake-api";
import { openSheet, tree } from "../flow-02/helpers";
import { BODY } from "../flow-03/fake-api";
import {
  leaveButton,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard as openRevealedYard,
  readTree,
  replaceText,
} from "../flow-03/helpers";
import { installLinkBefore, openDeleteWindow } from "../madang-delete/fixtures";
import {
  ALREADY_BAND,
  LAST_VISIBLE,
  answerElsewhere,
  browserBack,
  closeEdit,
  discardConfirm,
  discardKeep,
  discardSheet,
  loginSheet,
  mineRow,
  newRow,
  privateConfirmSheet,
  saveIn,
  tapToEdit,
  textOf,
  toPrivateIn,
  toastExactly,
} from "../my-answer/helpers";
import { loginDialog } from "../my-answer/session";
import {
  PAST_ON_LEAVE,
  YARD_PATH,
  installYard,
  setSeason,
} from "../past-season-yard-293/helpers";
import { markTourSeen } from "../tour-seen";
import {
  AGAIN,
  E401,
  E404,
  E500,
  EDIT,
  EDITED,
  GONE,
  MY_Q1,
  NEW,
  NEW_BODY,
  REMOVE,
  TO_PRIVATE,
  answerEnds,
  countSaid,
  countTogether,
  deviceHas,
  expectBusy,
  expectCloseUsual,
  expectIdle,
  goInApp,
  idleButton,
  landHeld,
  letFramesPass,
  paper,
  questionSheet,
  stopClock,
  untilGone,
  wireEach,
  writer,
  type HeldAnswer,
  type Outcome,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CODE = "7K3M-Q9TD";
const OTHER = "다른 답에 이어 쓰던 귤 이야기";
const SEASON_CLOSED = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";

const sent = (held: HeldAnswer[], n: number) =>
  expect.poll(() => held.length, "나간 답 요청").toBe(n);
/** 내 답 읽기: 남긴 글이 보이고 고친 글이 없다(머리에 "저장"이 없다) */
async function expectReading(page: Page, body: string): Promise<void> {
  await expect(writer(page)).toBeVisible();
  await expect.poll(() => textOf(page), "내 답 읽기의 글").toBe(body);
  await expect(saveIn(page), "바뀐 글이 없다").toHaveCount(0);
}
const historyLength = (page: Page) => page.evaluate(() => history.length);

// ----- 1. 앞 답(첫 질문)의 늦은 결과 × 고치던 다른 답(둘째 질문) -----

async function backUntilSheet(page: Page, times: number): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await browserBack(page);
    await letFramesPass(page);
  }
  await expect(writer(page)).toHaveCount(0);
  await expect(questionSheet(page)).toBeVisible();
}

/** 마당의 고치기는 보내는 중 뒤로로 닫히지 않는다(표 "마당에서 연 고치기"). 시즌 탭에 다녀온다 */
async function throughSeasonTab(page: Page): Promise<void> {
  const yard = decodeURI(new URL(page.url()).pathname);
  await goInApp(page, "/seasons");
  await goInApp(page, yard);
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
}

const deleteFirst = (api: FakeApi) => {
  api.mine.splice(
    api.mine.findIndex((a) => a.question_id === q(0).id),
    1,
  );
};

interface End {
  id: string;
  outcome: Outcome;
  said: (s: Send) => string;
  /** 응답을 보낼 때 서버에서 이미 일어난 일 */
  before?: (api: FakeApi) => void;
}
const ALWAYS: End[] = [
  { id: "success", outcome: "server", said: (s) => s.done },
  { id: "unauthorized", outcome: E401, said: (s) => s.failed },
  { id: "server_error", outcome: E500, said: (s) => s.failed },
  { id: "cut", outcome: "cut", said: (s) => s.unsure },
];
const NOT_FOUND: End = {
  id: "not_found",
  outcome: E404,
  said: () => GONE,
  before: deleteFirst,
};
const refused = (
  error: string,
  text: string,
  before?: (api: FakeApi) => void,
  status = 409,
): End => ({
  id: error,
  outcome: { status, error },
  said: () => text,
  ...(before ? { before } : {}),
});
const CLOSED = refused("season_closed", SEASON_CLOSED, (api) => {
  api.closed = true;
});
const ARCHIVED = refused("question_archived", TOAST_QUESTION_GONE);
const LAST = refused("last_visible_answer", LAST_VISIBLE, (api) => {
  const other = api.mineFor(q(1));
  if (!other) throw new Error("둘째 질문의 내 답이 없다");
  other.is_private = true;
});

// 뺀 칸(까닭은 README "늦은 결과 × 고치던 다른 답"): 남기기 404, 남기기·고치기·다시 남기기 last_visible_answer,
// 고치기·나만 보기·지우기·다시 남기기 already_answered, 나만 보기·지우기 season_closed·question_archived
const FIRST: { s: Send; leave: (page: Page) => Promise<void>; ends: End[] }[] =
  [
    {
      s: NEW,
      leave: (page) => backUntilSheet(page, 1),
      ends: [
        ...ALWAYS,
        refused("already_answered", ALREADY_BAND, (api) => {
          answerElsewhere(api, q(0), "다른 기기에서 남긴 답");
        }),
        CLOSED,
        refused("invalid_question", TOAST_QUESTION_GONE, undefined, 400),
      ],
    },
    {
      s: EDIT,
      leave: throughSeasonTab,
      ends: [...ALWAYS, NOT_FOUND, CLOSED, ARCHIVED],
    },
    {
      s: AGAIN,
      leave: (page) => backUntilSheet(page, 1),
      ends: [...ALWAYS, NOT_FOUND, CLOSED, ARCHIVED],
    },
    {
      s: TO_PRIVATE,
      leave: (page) => backUntilSheet(page, 2),
      ends: [
        ...ALWAYS,
        NOT_FOUND,
        LAST,
        refused("question_deleted", TOAST_QUESTION_GONE),
      ],
    },
    {
      s: REMOVE,
      leave: (page) => backUntilSheet(page, 2),
      ends: [...ALWAYS, NOT_FOUND, LAST],
    },
  ];

/** 고치던 글, 단추, 기록이 그대로이고 저절로 열린 시트가 없다 */
async function expectOtherUntouched(
  page: Page,
  at: { url: string; steps: number },
  text: string,
): Promise<void> {
  await letFramesPass(page);
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(discardSheet(page)).toHaveCount(0);
  await expect(loginSheet(page)).toHaveCount(0);
  await expect(loginDialog(page)).toHaveCount(0);
  expect(page.url(), "주소").toBe(at.url);
  expect(await historyLength(page), "기록").toBe(at.steps);
}

for (const { s, leave, ends } of FIRST)
  for (const e of ends)
    test(`late_${e.id}_of_${s.id}_leaves_the_edit_of_another_answer_as_it_was`, async ({
      page,
    }) => {
      const api = await s.arrive(page);
      const held = await wireEach(page);
      await idleButton(page, s).click();
      await sent(held, 1);
      await leave(page);
      await mineRow(page, q(1)).click();
      await tapToEdit(page);
      await expect(paper(page)).toHaveValue(MY_Q1);
      await paper(page).fill(OTHER);
      await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
      const at = { url: page.url(), steps: await historyLength(page) };

      e.before?.(api);
      const got = answerEnds(page, e.outcome);
      held[0]?.release(e.outcome);
      await got;
      await expect(toastExactly(page, e.said(s))).toBeVisible();
      await expectOtherUntouched(page, at, OTHER);
      await expectIdle(page, EDIT);
      await expectCloseUsual(closeEdit(page));
      expect(await deviceHas(page, OTHER), "쓰던 글이 기기에 있다").toBe(true);

      await browserBack(page);
      await expect(discardSheet(page), "뒤로는 평소대로 묻는다").toBeVisible();
      await discardKeep(page).click();
      await expect(discardSheet(page)).toHaveCount(0);
      await expect(paper(page)).toHaveValue(OTHER);
      expect(await deviceHas(page, OTHER), "쓰던 글이 기기에 있다").toBe(true);

      await browserBack(page);
      await expect(discardSheet(page)).toBeVisible();
      await discardConfirm(page).click();
      await expect(discardSheet(page)).toHaveCount(0);
      await expectReading(page, MY_Q1);
      await browserBack(page);
      await expect(writer(page)).toHaveCount(0);
      await expect(questionSheet(page), "뒤로 한 번에 연 시트").toBeVisible();
      expect(held).toHaveLength(1);
    });

// 바뀌었는지의 기준: 응답 뒤에 처음 고쳐도 묻고, 고치지 않았으면 묻지 않는다
for (const { s, leave } of FIRST)
  for (const changed of [true, false])
    test(`after_a_late_success_of_${s.id}_another_answer_${changed ? "changed_then_asks_on_back" : "not_changed_closes_without_asking"}`, async ({
      page,
    }) => {
      await s.arrive(page);
      const held = await wireEach(page);
      await idleButton(page, s).click();
      await sent(held, 1);
      await leave(page);
      await mineRow(page, q(1)).click();
      await tapToEdit(page);
      const at = { url: page.url(), steps: await historyLength(page) };
      held[0]?.release();
      await expect(toastExactly(page, s.done)).toBeVisible();
      await expectOtherUntouched(page, at, MY_Q1);
      if (changed) {
        await paper(page).fill(OTHER);
        await browserBack(page);
        await expect(discardSheet(page)).toBeVisible();
        await discardKeep(page).click();
        await expect(paper(page)).toHaveValue(OTHER);
      } else {
        await browserBack(page);
        await letFramesPass(page);
        await expect(discardSheet(page)).toHaveCount(0);
        await expect(paper(page)).toHaveCount(0);
      }
    });

// ----- 2. 마당에 머문 채 늦은 결과 둘 -----

for (const s of [TO_PRIVATE, REMOVE])
  test(`yard_failed_${s.id}_then_left_new_answer_are_told_one_after_another_while_staying`, async ({
    page,
  }) => {
    await installClock(page);
    await s.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, s).click();
    await sent(held, 1);
    await backUntilSheet(page, 2);
    await newRow(page, q(2)).click();
    await paper(page).fill(NEW_BODY);
    await idleButton(page, NEW).click();
    await sent(held, 2);
    await backUntilSheet(page, 1);
    const both = await countTogether(page, s.failed, NEW.done);
    const first = await countSaid(page, s.failed);
    // 포인터가 올라 있으면 토스트의 시간이 멈춘다(12-more.md)
    await page.mouse.move(1, 1);
    await stopClock(page);
    await landHeld(page, held[0], E500);
    await expect(toastExactly(page, s.failed)).toBeVisible();
    await landHeld(page, held[1], "server");
    await expect(
      toastExactly(page, s.failed),
      "앞의 것이 남는다",
    ).toBeVisible();
    await expect(toastExactly(page, NEW.done)).toHaveCount(0);
    await untilGone(page, s.failed);
    await page.clock.runFor(500);
    await expect(toastExactly(page, NEW.done)).toBeVisible();
    await untilGone(page, NEW.done);
    expect(await both(), "함께 뜬 적이 없다").toBe(false);
    expect(await first(), "앞의 것은 한 번").toBe(1);
  });

// ----- 3. 떠났다 돌아온 마당에서 다른 답을 고치는 중 앞 요청의 409 season_past -----

test("late_season_past_after_coming_back_is_only_told_while_another_answer_is_edited", async ({
  page,
}) => {
  const api = await installYard(page, { stage: "revealed" });
  await openRevealedYard(page);
  await openReadSheet(page);
  await openWriteLine(page, q(2));
  await replaceText(page, NEW_BODY);
  const held = await wireEach(page);
  await leaveButton(page).click();
  await sent(held, 1);
  await goInApp(page, "/seasons");
  await goInApp(page, YARD_PATH);
  await expect(readTree(page)).toBeVisible();
  await openReadSheet(page);
  await openMyCardEditor(page, q(0), BODY.meQ0);
  await replaceText(page, OTHER);
  await expect.poll(() => deviceDraftHas(page, OTHER)).toBe(true);
  const at = { url: page.url(), steps: await historyLength(page) };
  const dialogs = await page.getByRole("dialog").count();

  setSeason(api, { stage: "past" });
  held[0]?.release();
  await expect(toastExactly(page, PAST_ON_LEAVE)).toBeVisible();
  await expectOtherUntouched(page, at, OTHER);
  await expect(page.getByRole("dialog"), "시트가 열리지 않는다").toHaveCount(
    dialogs,
  );
  expect(await deviceDraftHas(page, OTHER)).toBe(true);
  expect(await deviceDraftHas(page, NEW_BODY), "앞 글도 남는다").toBe(true);
  await browserBack(page);
  await expect(discardSheet(page)).toBeVisible();
  await discardKeep(page).click();
  await expect(paper(page)).toHaveValue(OTHER);
  expect(held).toHaveLength(1);
});

// ----- 4. 세션 확인이 끊긴 마당에서 남기고 떠났다 돌아옴 -----

test("answer_left_after_a_failed_session_check_is_still_sending_after_coming_back_and_success_closes_it", async ({
  page,
}) => {
  await installLinkBefore(page, { mine: [{ question: 1, body: MY_Q1 }] });
  const fail = await failNext(page, "/auth/me", "cut");
  await page.goto(`/i/7K3MQ9TD`);
  await expect(tree(page)).toBeVisible();
  await expect.poll(() => fail.failed()).toBe(1);
  await openSheet(page);
  await newRow(page, q(0)).click();
  await paper(page).fill(NEW_BODY);
  const held = await wireEach(page);
  await idleButton(page, NEW).click();
  await sent(held, 1);
  await throughSeasonTab(page);
  await newRow(page, q(0)).click();
  await expectBusy(page, NEW);
  await expect(paper(page)).toHaveValue(NEW_BODY);
  held[0]?.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await expect(mineRow(page, q(0))).toBeVisible();
  await letFramesPass(page);
  expect(held, "POST는 모두 한 번").toHaveLength(1);
});

// ----- 5. 성공 토스트 뒤에 여는 화면은 바뀐 본문을 보인다 -----

const Q1_ROW: Question = { ...q(0), text: Q1 };
/** 시즌 안 화면을 이미 본 다이어리에서 시작한다 */
async function openShared(page: Page): Promise<void> {
  await markTourSeen(page);
  await openDiary(page, { seasons: [{ ...yearEnd(), code: CODE }] });
}
async function openInYard(page: Page): Promise<void> {
  await goInApp(page, `/i/${CODE}`);
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
}

const CHANGES: {
  s: Send;
  /** 마당의 내 답 읽기에서 누르기 바로 앞까지 */
  start: (page: Page) => Promise<void>;
  inDiary: (page: Page) => Promise<void>;
}[] = [
  {
    s: EDIT,
    start: async (page) => {
      await tapToEdit(page);
      await paper(page).fill(EDITED);
    },
    inDiary: (page) => expect(diaryAnswer(page, Q1)).toContainText(EDITED),
  },
  {
    s: TO_PRIVATE,
    start: async (page) => {
      await toPrivateIn(page).click();
      await expect(privateConfirmSheet(page)).toBeVisible();
    },
    inDiary: (page) => expect(diaryAnswer(page, Q1)).toContainText(PRIVATE_TAG),
  },
  {
    s: REMOVE,
    start: openDeleteWindow,
    inDiary: async (page) => {
      await expect(diaryAnswer(page, Q1)).toHaveCount(0);
    },
  },
];
const RECEIVED_ON = [
  { id: "season_list_of_the_diary", path: "/diary" },
  { id: "season_tab", path: "/seasons" },
  { id: "more", path: "/more" },
];

for (const { s, start, inDiary } of CHANGES)
  for (const on of RECEIVED_ON)
    test(`diary_opened_after_the_late_success_of_${s.id}_from_the_yard_told_on_${on.id}_shows_the_change`, async ({
      page,
    }) => {
      await openShared(page);
      await openInYard(page);
      await mineRow(page, Q1_ROW).click();
      await start(page);
      const held = await wireEach(page);
      await idleButton(page, s).click();
      await sent(held, 1);
      await goInApp(page, on.path);
      held[0]?.release();
      await expect(toastExactly(page, s.done)).toBeVisible();
      if (on.path !== "/diary") await goInApp(page, "/diary");
      await cover(page, T_YEAR_END).click();
      await expect(diaryAnswer(page, Q2)).toBeVisible();
      await inDiary(page);
    });

for (const on of RECEIVED_ON)
  test(`yard_opened_after_the_late_success_of_an_edit_from_the_diary_told_on_${on.id}_shows_the_new_text`, async ({
    page,
  }) => {
    await openShared(page);
    // 마당을 먼저 봐 둔다: 앞에 받은 옛 답이 남아 있을 수 있다
    await openInYard(page);
    await goInApp(page, "/diary");
    await cover(page, T_YEAR_END).click();
    await chooseAction(page, Q1, ROW_EDIT);
    await paper(page).fill(EDITED);
    const held = await wireEach(page);
    await idleButton(page, EDIT).click();
    await sent(held, 1);
    await goInApp(page, on.path);
    held[0]?.release();
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    await openInYard(page);
    await mineRow(page, Q1_ROW).click();
    await expectReading(page, EDITED);
  });

// 분기 표의 칸이 서로 다른 답을 가리키는지: 앞 답의 새 글과 다른 답의 글이 섞이지 않는다
test("late_success_of_a_new_answer_and_the_edit_saved_after_it_keep_their_own_texts", async ({
  page,
}) => {
  await installClock(page);
  const api = await NEW.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, NEW).click();
  await sent(held, 1);
  await backUntilSheet(page, 1);
  await mineRow(page, q(1)).click();
  await tapToEdit(page);
  await paper(page).fill(OTHER);
  held[0]?.release();
  await expect(toastExactly(page, NEW.done)).toBeVisible();
  // 뒤의 토스트는 앞의 것이 다 보인 뒤에 나온다. 앞의 것을 시계로 끝낸다
  await stopClock(page);
  await page.mouse.move(1, 1);
  await untilGone(page, NEW.done);
  await page.clock.resume();
  await idleButton(page, EDIT).click();
  await sent(held, 2);
  held[1]?.release();
  await expect(toastExactly(page, EDIT.done)).toBeVisible();
  expect(api.mineFor(q(0))?.body).toBe(NEW_BODY);
  expect(api.mineFor(q(1))?.body).toBe(OTHER);
});
