// 늦은 결과의 빈틈(#454 QA 4차). 앞 파일(late-results)이 보지 않는 길만 본다.
// 명세: 03-answer.md "보내는 중의 뒤로"(PM 12-26·12-28 줄), "겹친 요청", 분기표 "질문이 그 사이 보관·지워짐",
//       web-client-auth.md 2-2 13(로그아웃된 초대 마당)·15(떠난 화면의 늦은 401).
import {
  expect,
  test,
  type BrowserContext,
  type Page,
  type Route,
} from "@playwright/test";
import { settle, trackApi } from "../auth-late-check/helpers";
import { holdChecks } from "../check-pending-actions/helpers";
import {
  expectReadOnlyWriter,
  focusIsInsideWriter,
} from "../closed-season/helpers";
import {
  B1,
  B2,
  Q1,
  Q2,
  ROW_DELETE,
  ROW_EDIT,
  TOAST_QUESTION_GONE,
  TRY_AGAIN,
  T_YEAR_END,
  chooseAction,
  cover,
  diaryAnswer,
  openDiary,
  seasonPathOf,
  yearEnd,
} from "../diary/helpers";
import type { FakeApi as DiaryApi } from "../diary/fake-api";
import { API_ORIGIN } from "../flow-01/fake-api";
import { q, type Question } from "../flow-02/fake-api";
import { openSheet, tree } from "../flow-02/helpers";
import { BODY, q as afterQ } from "../flow-03/fake-api";
import {
  anyTree,
  answerCard,
  leaveButton,
  myCardWith,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard as openRevealedYard,
  outsiderTree,
  peopleTab,
  personAnswerLines,
  readSheet,
  readTree,
  replaceText,
  unfold,
  unfoldPerson,
  writeChip,
  writeLines,
} from "../flow-03/helpers";
import { flipBack } from "../flow-03-flip/helpers";
import { watch } from "../login-change/helpers";
import {
  answerElsewhere,
  browserBack,
  closeNew,
  closeRead,
  discardConfirm,
  discardKeep,
  discardSheet,
  mineRow,
  newRow,
  privateMineRow,
  saveIn,
  tapToEdit,
  textOf,
  toastExactly,
} from "../my-answer/helpers";
import {
  MEMBER_WITH_PRIVATE,
  PAST_ON_LEAVE,
  YARD_PATH,
  installYard,
  mine,
  setSeason,
} from "../past-season-yard-293/helpers";
import {
  loginLink,
  loginSheet,
  openGuestReadSheet,
  openLoginFromLink,
  phoneLogin,
  phoneLoginInSheet,
  sheetCloseIn,
} from "../read-sheet-login/helpers";
import { markTourSeen } from "../tour-seen";
import { isInertForBrowser } from "../writer-inert/a11y";
import {
  AGAIN,
  E401,
  E404,
  E500,
  EDIT,
  EDITED,
  GONE,
  MY_Q0,
  NEW,
  NEW_BODY,
  REMOVE,
  TO_PRIVATE,
  answerEnds,
  countSaid,
  deviceHas,
  expectBusy,
  expectCloseDimmed,
  expectCloseUsual,
  expectIdle,
  goInApp,
  idleButton,
  letFramesPass,
  line,
  paper,
  pathname,
  questionSheet,
  wireEach,
  writer,
  type HeldAnswer,
  type Outcome,
  type Send,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const CODE = "7K3M-Q9TD";
const OTHER = "다른 답에 이어 쓰던 귤 이야기";

const sent = (held: HeldAnswer[], n: number) =>
  expect.poll(() => held.length, "나간 답 요청").toBe(n);
const historyLength = (page: Page) => page.evaluate(() => history.length);

/** 시즌 탭에 다녀와 마당에서 질문 시트를 다시 연다 */
async function throughSeasonTab(page: Page): Promise<void> {
  const yard = pathname(page);
  await goInApp(page, "/seasons");
  await goInApp(page, decodeURI(yard));
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
}

/** 세션이 끝났다. 붙잡은 요청에 401이 오고, 그 뒤의 요청도 모두 401이다 */
async function sessionEnds(
  page: Page,
  api: { loggedIn: boolean },
  held: HeldAnswer | undefined,
): Promise<void> {
  if (!held) throw new Error("붙잡은 요청이 없다");
  api.loggedIn = false;
  const got = answerEnds(page, E401);
  held.release(E401);
  await got;
}

// ----- 1. 떠났다 돌아온 마당에 앞 요청의 401 -----

for (const s of [NEW, EDIT, AGAIN, TO_PRIVATE, REMOVE])
  test(`late_unauthorized_of_${s.id}_closes_the_question_sheet_opened_after_coming_back`, async ({
    page,
  }) => {
    const api = await s.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, s).click();
    await sent(held, 1);
    await throughSeasonTab(page);
    const url = page.url();
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, s.failed)).toBeVisible();
    await expect(page.getByRole("dialog"), "열린 시트가 닫힌다").toHaveCount(0);
    await expect(tree(page)).toBeVisible();
    expect(page.url(), "주소는 그대로").toBe(url);
    await openSheet(page);
    await expect(newRow(page, q(1)), "로그인 전 모습").toBeVisible();
    await expect(mineRow(page, q(1))).toHaveCount(0);
  });

/** 공개 후 마당에서 셋째 질문의 새 답을 보내고 시즌 탭에 다녀온다 */
async function returnToRevealedYard(page: Page) {
  const api = await installYard(page, { stage: "revealed" });
  await openRevealedYard(page);
  await openReadSheet(page);
  await openWriteLine(page, afterQ(2));
  await replaceText(page, NEW_BODY);
  const held = await wireEach(page);
  await leaveButton(page).click();
  await sent(held, 1);
  await goInApp(page, "/seasons");
  await goInApp(page, YARD_PATH);
  await expect(readTree(page)).toBeVisible();
  await openReadSheet(page);
  return { api, held };
}

const OPEN: { id: string; open: (page: Page) => Promise<void> }[] = [
  { id: "read_sheet", open: () => Promise.resolve() },
  {
    id: "unfolded_row",
    open: async (page) => {
      await unfold(page, afterQ(0));
      await expect(answerCard(page, "가람")).toBeVisible();
    },
  },
  {
    id: "question_flip",
    open: async (page) => {
      await unfold(page, afterQ(0));
      await answerCard(page, "가람").click();
      await expect(flipBack(page)).toBeVisible();
    },
  },
  {
    id: "person_flip",
    open: async (page) => {
      await peopleTab(page).click();
      const lines = personAnswerLines(await unfoldPerson(page, "가람"));
      await lines.first().click();
      await expect(flipBack(page)).toBeVisible();
    },
  },
];

for (const o of OPEN)
  test(`late_unauthorized_closes_the_${o.id}_of_the_revealed_yard_opened_after_coming_back`, async ({
    page,
  }) => {
    const { api, held } = await returnToRevealedYard(page);
    await o.open(page);
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, NEW.failed)).toBeVisible();
    await expect(flipBack(page), "넘겨보기가 닫힌다").toHaveCount(0);
    await expect(page.getByRole("dialog"), "열린 시트가 닫힌다").toHaveCount(0);
    await expect(anyTree(page)).toBeVisible();
    for (const body of [BODY.garamQ0, BODY.skyQ0, BODY.meQ0])
      await expect(page.getByText(body), "답 본문이 없다").toHaveCount(0);
    expect(decodeURI(pathname(page)), "주소는 그대로").toBe(YARD_PATH);
  });

/** 글쓰기, 적던 글, 주소, 기록이 그대로이고 저절로 열린 시트가 없다 */
async function expectWriterKept(
  page: Page,
  at: { url: string; steps: number; dialogs: number },
  text: string,
): Promise<void> {
  await letFramesPass(page);
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(discardSheet(page)).toHaveCount(0);
  await expect(page.getByRole("dialog"), "연 것이 그대로다").toHaveCount(
    at.dialogs,
  );
  expect(page.url(), "주소").toBe(at.url);
  expect(await historyLength(page), "기록").toBe(at.steps);
}
const now = async (page: Page) => ({
  url: page.url(),
  steps: await historyLength(page),
  dialogs: await page.getByRole("dialog").count(),
});

for (const w of [
  {
    id: "edit",
    open: async (page: Page) => {
      await mineRow(page, q(1)).click();
      await tapToEdit(page);
    },
  },
  { id: "new_answer", open: (page: Page) => newRow(page, q(2)).click() },
])
  test(`late_unauthorized_keeps_the_${w.id}_writer_opened_after_coming_back_and_its_text`, async ({
    page,
  }) => {
    const api = await NEW.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, NEW).click();
    await sent(held, 1);
    await throughSeasonTab(page);
    await w.open(page);
    await paper(page).fill(OTHER);
    await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
    const at = await now(page);
    await sessionEnds(page, api, held[0]);
    await expect(toastExactly(page, NEW.failed)).toBeVisible();
    await expectWriterKept(page, at, OTHER);
    expect(await deviceHas(page, OTHER), "적던 글이 기기에 있다").toBe(true);
  });

test("late_unauthorized_keeps_the_writer_opened_over_the_read_sheet_of_the_revealed_yard", async ({
  page,
}) => {
  const { api, held } = await returnToRevealedYard(page);
  await openMyCardEditor(page, afterQ(0), BODY.meQ0);
  await replaceText(page, OTHER);
  const at = await now(page);
  await sessionEnds(page, api, held[0]);
  await expect(toastExactly(page, NEW.failed)).toBeVisible();
  await expectWriterKept(page, at, OTHER);
});

// ----- 2·6. 다이어리를 다시 받는 동안과 받는 중에 온 성공 -----

const Q1_ROW: Question = { ...q(0), text: Q1 };

/** 다이어리의 시즌 안 화면을 본 뒤 마당에서 첫 답을 고쳐 보냈다. 응답은 아직이다 */
async function editSentFromYard(page: Page) {
  await markTourSeen(page);
  const api = await openDiary(page, {
    seasons: [{ ...yearEnd(), code: CODE }],
  });
  await expect(diaryAnswer(page, Q1)).toContainText(B1);
  await goInApp(page, `/i/${CODE}`);
  await expect(tree(page)).toBeVisible();
  await openSheet(page);
  await mineRow(page, Q1_ROW).click();
  await tapToEdit(page);
  await paper(page).fill(EDITED);
  const held = await wireEach(page);
  await idleButton(page, EDIT).click();
  await sent(held, 1);
  return { api, held };
}

interface HeldDiary {
  waiting: () => number;
  release: () => void;
}
/** 이제부터의 `GET /me/diary`를 붙잡는다. before: 받은 때의 값(뒤에 온 고치기가 없다). after: 놓은 때의 값. 500: 실패 */
function holdDiary(api: DiaryApi, reply: "before" | "after" | 500): HeldDiary {
  let waiting = 0;
  let open: () => void = () => undefined;
  const gate = new Promise<void>((done) => (open = done));
  api.on("GET /me/diary", async (call, a) => {
    const old = structuredClone(a.defaultReply(call));
    waiting += 1;
    await gate;
    if (reply === "before") return old;
    if (reply === "after") return a.defaultReply(call);
    return { status: 500, body: { error: "internal" } };
  });
  return {
    waiting: () => waiting,
    release: () => {
      api.overrides.delete("GET /me/diary");
      open();
    },
  };
}
const watchOldBody = (page: Page) => watch(page, { old_body: B1 });

/** 카드와 고치기가 모두 바뀐 본문이다 */
async function expectChangedInDiary(page: Page): Promise<void> {
  await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
  await chooseAction(page, Q1, ROW_EDIT);
  await expect(paper(page)).toHaveValue(EDITED);
}

const TOLD_ON = [
  {
    id: "season_tab",
    path: "/seasons",
    enter: (page: Page, api: DiaryApi) =>
      goInApp(page, seasonPathOf(api, T_YEAR_END)),
  },
  {
    id: "season_list_of_the_diary",
    path: "/diary",
    enter: (page: Page) => cover(page, T_YEAR_END).click(),
  },
];
for (const on of TOLD_ON)
  for (const reply of ["after", 500] as const)
    test(`diary_opened_after_a_success_told_on_${on.id}_never_shows_the_old_text_while_it_is_received_again${reply === 500 ? "_even_if_that_fails" : ""}`, async ({
      page,
    }) => {
      const { api, held } = await editSentFromYard(page);
      await goInApp(page, on.path);
      if (on.path === "/diary")
        await expect(cover(page, T_YEAR_END)).toBeVisible();
      held[0]?.release();
      await expect(toastExactly(page, EDIT.done)).toBeVisible();
      const seen = await watchOldBody(page);
      const diary = holdDiary(api, reply);
      await on.enter(page, api);
      await expect
        .poll(() => pathname(page))
        .toBe(seasonPathOf(api, T_YEAR_END));
      await expect
        .poll(() => diary.waiting(), "다시 받는 중")
        .toBeGreaterThan(0);
      await letFramesPass(page);
      expect(seen(), "받는 동안 옛 본문이 없다").toEqual([]);
      const status = reply === 500 ? 500 : 200;
      const got = page.waitForResponse(
        (r) =>
          new URL(r.url()).pathname === "/me/diary" && r.status() === status,
      );
      diary.release();
      await got;
      await letFramesPass(page);
      if (reply === 500) {
        expect(seen(), "실패한 뒤에도 옛 본문이 없다").toEqual([]);
        await goInApp(page, "/more");
        await goInApp(page, seasonPathOf(api, T_YEAR_END));
      }
      await expectChangedInDiary(page);
      expect(seen(), "옛 본문이 한 번도 없다").toEqual([]);
    });

// 목록 요청이 고치기보다 먼저 서버에 닿았다: 응답에는 옛 본문이 있고, 성공 뒤에 온다
for (const stay of [true, false])
  test(`diary_list_asked_before_the_success_and_received_after_it_does_not_bring_the_old_text_back${stay ? "" : "_after_leaving_the_list"}`, async ({
    page,
  }) => {
    const { api, held } = await editSentFromYard(page);
    const diary = holdDiary(api, "before");
    await goInApp(page, "/diary");
    await expect.poll(() => diary.waiting()).toBeGreaterThan(0);
    if (!stay) await goInApp(page, "/more");
    held[0]?.release();
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    const seen = await watchOldBody(page);
    diary.release();
    await letFramesPass(page);
    if (!stay) await goInApp(page, "/diary");
    await cover(page, T_YEAR_END).click();
    await expectChangedInDiary(page);
    expect(seen(), "토스트 뒤에 옛 본문이 없다").toEqual([]);
  });

// ----- 3. 답 A를 지운 뒤 다시 받는 요약이 401 -----

test("summary_received_again_after_a_late_delete_with_unauthorized_does_not_ask_to_leave_the_edit_of_another_answer", async ({
  page,
}) => {
  const api = await REMOVE.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, REMOVE).click();
  await sent(held, 1);
  await browserBack(page);
  await letFramesPass(page);
  await browserBack(page);
  await expect(writer(page)).toHaveCount(0);
  await expect(questionSheet(page)).toBeVisible();
  await mineRow(page, q(1)).click();
  await tapToEdit(page);
  await paper(page).fill(OTHER);
  await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
  const at = await now(page);

  // 지우기는 됐고, 그 뒤 요약을 받을 때 세션이 끝나 있다
  const isSummary = (url: string) =>
    /^\/invites\/[^/]+\/summary$/.test(new URL(url).pathname);
  await page.route(`${API_ORIGIN}/**`, (route) => {
    const req = route.request();
    if (req.method() === "GET" && isSummary(req.url())) api.loggedIn = false;
    return route.fallback();
  });
  const refused = page.waitForResponse(
    (r) => isSummary(r.url()) && r.status() === 401,
  );
  held[0]?.release();
  await expect(toastExactly(page, REMOVE.done)).toBeVisible();
  await refused;
  await letFramesPass(page);
  await expect(discardSheet(page), "나가기 확인이 저절로 열린다").toHaveCount(
    0,
  );
  await expect(paper(page)).toHaveValue(OTHER);
  expect(page.url()).toBe(at.url);
  expect(await historyLength(page), "기록").toBe(at.steps);
  expect(await deviceHas(page, OTHER), "적던 글이 기기에 있다").toBe(true);
  await browserBack(page);
  await expect(discardSheet(page), "뒤로는 평소대로 묻는다").toBeVisible();
  await discardKeep(page).click();
  await expect(paper(page)).toHaveValue(OTHER);
});

// ----- 4. 열린 글쓰기에서 질문이 보관·지워짐 -----

const refusal = (error: string, status = 409): Outcome => ({ status, error });
const REFUSED: { s: Send; error: string; status?: number }[] = [
  { s: NEW, error: "invalid_question", status: 400 },
  { s: EDIT, error: "question_archived" },
  { s: EDIT, error: "question_deleted" },
  { s: AGAIN, error: "question_archived" },
  { s: AGAIN, error: "question_deleted" },
  { s: TO_PRIVATE, error: "question_deleted" },
];
const questionGone = (page: Page) =>
  page
    .getByText(TOAST_QUESTION_GONE, { exact: true })
    .filter({ visible: true });

/** 글쓰기에 머문다. 글이 그대로이고 다시 누를 수 있다 */
async function expectStays(page: Page, s: Send): Promise<void> {
  await expect(questionGone(page).first()).toBeVisible();
  await letFramesPass(page);
  await expect(writer(page)).toBeVisible();
  await expect(line(page, s.failed), "5xx 문장이 아니다").toHaveCount(0);
  if (s !== NEW && s !== EDIT) return;
  const text = s === NEW ? NEW_BODY : EDITED;
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expectIdle(page, s);
  await expectCloseUsual(s.close(page));
  expect(await deviceHas(page, text), "글이 기기에 있다").toBe(true);
}

for (const { s, error, status } of REFUSED)
  test(`${error}_of_${s.id}_in_the_open_writer_says_the_question_is_gone_and_stays`, async ({
    page,
  }) => {
    await s.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, s).click();
    await sent(held, 1);
    held[0]?.release(refusal(error, status));
    await expectStays(page, s);
    expect(held).toHaveLength(1);
  });

for (const { s, error, status } of REFUSED.filter(
  (x) => x.s === NEW || x.s === EDIT,
))
  test(`${error}_of_${s.id}_arriving_in_the_writer_opened_again_says_the_question_is_gone_and_stays`, async ({
    page,
  }) => {
    await s.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, s).click();
    await sent(held, 1);
    await throughSeasonTab(page);
    await (s === NEW ? newRow : mineRow)(page, q(0)).click();
    await expectCloseDimmed(writer(page).getByRole("button").first());
    held[0]?.release(refusal(error, status));
    if (s === NEW) await expectStays(page, s);
    else {
      // 마당의 내 답은 읽기로 다시 열린다. 보내는 중에 다시 열어도 보낸 글을 기기에서 지우지 않는다(PM 12-30)
      await expect(questionGone(page).first()).toBeVisible();
      await letFramesPass(page);
      await expect(writer(page)).toBeVisible();
      await expect(line(page, s.failed), "5xx 문장이 아니다").toHaveCount(0);
      await expectCloseUsual(writer(page).getByRole("button").first());
      expect(await deviceHas(page, EDITED), "보낸 글이 기기에 있다").toBe(true);
    }
    expect(held).toHaveLength(1);
  });

// ----- 5. 다이어리를 떠났다 돌아와 같은 답의 글쓰기를 다시 연 뒤 앞 요청이 실패 -----

const FAILS: { id: string; outcome: Outcome; said: string }[] = [
  { id: "server_error", outcome: E500, said: EDIT.failed },
  { id: "cut", outcome: "cut", said: EDIT.unsure },
  {
    id: "question_archived",
    outcome: refusal("question_archived"),
    said: TOAST_QUESTION_GONE,
  },
  {
    id: "question_deleted",
    outcome: refusal("question_deleted"),
    said: TOAST_QUESTION_GONE,
  },
];
for (const f of FAILS)
  test(`diary_late_${f.id}_after_leaving_and_opening_the_same_answer_again_is_told_by_toast_and_the_writer_stays`, async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const season = seasonPathOf(api, T_YEAR_END);
    await chooseAction(page, Q1, ROW_EDIT);
    await paper(page).fill(EDITED);
    const held = await wireEach(page);
    await idleButton(page, EDIT).click();
    await sent(held, 1);
    await goInApp(page, "/more");
    await goInApp(page, season);
    await chooseAction(page, Q1, ROW_EDIT);
    await expectBusy(page, EDIT);
    await expect(paper(page)).toHaveValue(EDITED);
    const at = await now(page);
    const said = await countSaid(page, f.said);
    held[0]?.release(f.outcome);
    await expect(toastExactly(page, f.said)).toBeVisible();
    await expectWriterKept(page, at, EDITED);
    await expect(line(writer(page), f.said), "띠는 없다").toHaveCount(0);
    expect(await said(), "한 번만 알린다").toBe(1);
    await expectIdle(page, EDIT);
    await expectCloseUsual(writer(page).getByRole("button").first());
    await idleButton(page, EDIT).click();
    await sent(held, 2);
    held[1]?.release();
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    await expect(paper(page)).toHaveCount(0);
    await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
  });

/** 지금 열린 글쓰기가 스스로 보낸 것의 거절, 다이어리를 떠난 뒤의 늦은 거절(PM 판단 12-30) */
const SEASON_CLOSED = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";
/** 다이어리 화면에 있는 동안 온 그 밖의 늦은 거절. 같은 답을 다시 연 경우도 같다: 열린 글쓰기의 글은 아직 거절되지 않았다 */
const SEASON_CLOSED_LATE = "이 시즌은 답 받기를 멈췄어요.";
// 앞 요청의 거절은 다시 연 글쓰기의 글을 바꾸지 않는다. 자기 "저장"의 거절에서 바뀐다(03-answer.md 12-30 절과 같은 원칙)
for (const f of [
  {
    id: "season_closed",
    said: SEASON_CLOSED,
    before: (api: DiaryApi) => {
      api.season(T_YEAR_END).is_closed = true;
    },
    ownRefusal: (page: Page) => expectReadOnlyWriter(page, B1),
  },
  {
    id: "not_found",
    said: GONE,
    before: (api: DiaryApi) => {
      const { answers } = api.season(T_YEAR_END);
      answers.splice(answers.indexOf(api.answer(Q1)), 1);
    },
    ownRefusal: (page: Page) => expect(paper(page)).toHaveCount(0),
  },
])
  for (const way of ["", "_on_the_same_screen"] as const)
    test(`diary_late_${f.id}_leaves_the_changed_text_of_the_same_answer_opened_again${way}_until_its_own_save_is_refused`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [yearEnd()] });
      await chooseAction(page, Q1, ROW_EDIT);
      await paper(page).fill(EDITED);
      const held = await wireEach(page);
      await idleButton(page, EDIT).click();
      await sent(held, 1);
      if (way === "") {
        await goInApp(page, "/more");
        await goInApp(page, seasonPathOf(api, T_YEAR_END));
      } else {
        // 뒤로는 글쓰기만 닫는다. 시즌 안 화면을 떠나지 않는다
        await browserBack(page);
        await expect(paper(page)).toHaveCount(0);
        await expect(diaryAnswer(page, Q1)).toBeVisible();
      }
      await chooseAction(page, Q1, ROW_EDIT);
      await expectBusy(page, EDIT);
      const at = await now(page);
      const late =
        way !== "" && f.id === "season_closed" ? SEASON_CLOSED_LATE : f.said;
      f.before(api);
      held[0]?.release();
      await expect(toastExactly(page, late)).toBeVisible();
      await expectWriterKept(page, at, EDITED);
      await expectIdle(page, EDIT);
      // 앞 토스트가 사라진 뒤에 누른다
      await page.mouse.move(1, 1);
      await expect(toastExactly(page, late)).toHaveCount(0);
      await idleButton(page, EDIT).click();
      await sent(held, 2);
      held[1]?.release();
      await expect(toastExactly(page, f.said)).toBeVisible();
      await f.ownRefusal(page);
    });

test("late_season_closed_makes_the_same_answer_opened_again_without_a_change_read_only", async ({
  page,
}) => {
  const api = await AGAIN.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, AGAIN).click();
  await sent(held, 1);
  await throughSeasonTab(page);
  await privateMineRow(page, q(0)).click();
  await expectCloseDimmed(writer(page).getByRole("button").first());
  // 가짜 서버의 시즌이 닫힌다: 다시 받은 값도 닫힌 시즌이다
  for (const key of ["GET /invites/{code}", "GET /invites/{code}/summary"])
    api.on(key, (c, a) => {
      const r = a.defaultReply(c);
      const body = r.body as { season: object };
      return {
        ...r,
        body: { ...body, season: { ...body.season, closed: true } },
      };
    });
  held[0]?.release(refusal("season_closed"));
  await expect(toastExactly(page, SEASON_CLOSED)).toBeVisible();
  // 닫힌 시즌에는 "다시 남기기"가 없다. 화면이 바뀐 뒤에 글 칸을 누른다
  await expect(idleButton(page, AGAIN)).toHaveCount(0);
  await expectReadOnlyWriter(page, MY_Q0);
});

// 보내는 중인 고치기를 다시 열었다가 그냥 닫아도 보낸 글은 기기에 남는다(PM 12-30)
for (const { error } of REFUSED.filter((x) => x.s === EDIT))
  test(`edit_opened_again_while_sending_and_just_closed_keeps_the_sent_text_on_the_device_after_${error}`, async ({
    page,
  }) => {
    await EDIT.arrive(page);
    const held = await wireEach(page);
    await idleButton(page, EDIT).click();
    await sent(held, 1);
    await throughSeasonTab(page);
    await mineRow(page, q(0)).click();
    await expectCloseDimmed(writer(page).getByRole("button").first());
    // 보내는 중의 ×는 닫지 않는다. 뒤로 닫는다
    await browserBack(page);
    await expect(writer(page)).toHaveCount(0);
    await expect(discardSheet(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    expect(await deviceHas(page, EDITED), "닫은 뒤 기기의 글").toBe(true);
    held[0]?.release(refusal(error));
    await expect(toastExactly(page, TOAST_QUESTION_GONE)).toBeVisible();
    await letFramesPass(page);
    expect(await deviceHas(page, EDITED), "거절 뒤 기기의 글").toBe(true);
    expect(held).toHaveLength(1);
  });

// 다이어리는 고치던 글을 기기에 두고 나갈 수 있어, 지우기를 보내는 중에 연 글쓰기에도 바뀐 글이 있다
test("diary_late_not_found_of_a_delete_leaves_the_changed_text_of_the_same_answer_opened_again", async ({
  page,
}) => {
  const api = await openDiary(page, { seasons: [yearEnd()] });
  const season = seasonPathOf(api, T_YEAR_END);
  await chooseAction(page, Q1, ROW_EDIT);
  await paper(page).fill(EDITED);
  await expect.poll(() => deviceHas(page, EDITED)).toBe(true);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await chooseAction(page, Q1, ROW_DELETE);
  const held = await wireEach(page);
  await idleButton(page, REMOVE).click();
  await sent(held, 1);
  await goInApp(page, "/more");
  await goInApp(page, season);
  await chooseAction(page, Q1, ROW_EDIT);
  await expectCloseDimmed(writer(page).getByRole("button").first());
  await expect(paper(page)).toHaveValue(EDITED);
  const at = await now(page);
  const { answers } = api.season(T_YEAR_END);
  answers.splice(answers.indexOf(api.answer(Q1)), 1);
  const said = await countSaid(page, GONE);
  held[0]?.release();
  await expect(toastExactly(page, GONE)).toBeVisible();
  await expectWriterKept(page, at, EDITED);
  expect(await deviceHas(page, EDITED), "적던 글이 기기에 있다").toBe(true);
  expect(await said(), "한 번만 알린다").toBe(1);
  expect(held).toHaveLength(1);
});

// 404: 바뀐 글이 없으면 글쓰기가 닫히고 연 시트로 돌아간다(03-answer.md 경계 "다른 기기에서 그 답을 지움")
test("late_not_found_closes_the_same_answer_opened_again_without_a_change_and_the_question_can_be_written", async ({
  page,
}) => {
  const api = await AGAIN.arrive(page);
  const held = await wireEach(page);
  await idleButton(page, AGAIN).click();
  await sent(held, 1);
  await throughSeasonTab(page);
  await privateMineRow(page, q(0)).click();
  await expectCloseDimmed(writer(page).getByRole("button").first());
  api.mine.splice(
    api.mine.findIndex((a) => a.question_id === q(0).id),
    1,
  );
  held[0]?.release();
  await expect(toastExactly(page, GONE)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await expect(questionSheet(page), "연 시트로 돌아간다").toBeVisible();
  await expect(newRow(page, q(0)), "질문 줄은 쓰기").toBeVisible();
  await expect(privateMineRow(page, q(0))).toHaveCount(0);
});

test("late_not_found_after_the_reveal_closes_the_same_answer_opened_again_and_goes_back_to_the_read_sheet", async ({
  page,
}) => {
  const api = await installYard(page, {
    ...MEMBER_WITH_PRIVATE,
    stage: "revealed",
  });
  const openPrivate = async () => {
    await openReadSheet(page);
    await unfold(page, afterQ(1));
    await myCardWith(page, BODY.meQ1).click();
    await expect(writer(page)).toBeVisible();
  };
  await openRevealedYard(page);
  await openPrivate();
  const held = await wireEach(page);
  await idleButton(page, AGAIN).click();
  await sent(held, 1);
  await goInApp(page, "/seasons");
  await goInApp(page, YARD_PATH);
  await expect(readTree(page)).toBeVisible();
  await openPrivate();
  await expectCloseDimmed(writer(page).getByRole("button").first());
  const gone = mine(api, afterQ(1));
  if (!gone) throw new Error("둘째 질문의 내 답이 없다");
  api.answers.splice(api.answers.indexOf(gone), 1);
  held[0]?.release();
  await expect(toastExactly(page, GONE)).toBeVisible();
  await expect(writer(page)).toHaveCount(0);
  await expect(readSheet(page), "연 시트로 돌아간다").toBeVisible();
  await unfold(page, afterQ(1));
  await expect(writeLines(page), "질문 줄은 쓰기").toHaveCount(1);
  await expect(myCardWith(page, BODY.meQ1)).toHaveCount(0);
});

// ----- 6. 같은 질문의 답이 다른 기기에서 지워지고 새로 생김 -----

const AGAIN_BODY = "다른 기기에서 새로 남긴 목도리 이야기";

/** 앞 답의 고치기를 붙잡는다. 놓으면 지워지기 전에 서버가 받아 준 고치기의 응답이 온다. 응답의 답은 앞 답이다 */
async function holdAcceptedEdit(
  page: Page,
  first: { id: string },
): Promise<{ waiting: () => number; release: () => void }> {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((done) => (release = done));
  let waiting = 0;
  await page.route(`${API_ORIGIN}/answers/${first.id}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    waiting += 1;
    await gate;
    await route.fulfill({
      status: 200,
      headers: {
        "access-control-allow-origin":
          route.request().headers()["origin"] ?? "*",
        "access-control-allow-credentials": "true",
        "content-type": "application/json",
      },
      body: JSON.stringify({ answer: { ...first, body: EDITED } }),
    });
  });
  return { waiting: () => waiting, release };
}

// 기기의 글은 같은 답이고 같은 글일 때만 지운다. 글쓰기가 닫혀 있어 다시 저장할 화면이 없다
for (const c of [
  { id: "edit_success", send: EDIT, said: EDIT.done },
  { id: "edit_not_found", send: EDIT, said: GONE },
  { id: "delete_success", send: REMOVE, said: REMOVE.done },
  { id: "delete_not_found", send: REMOVE, said: GONE },
])
  for (const open of [false, true])
    test(`late_${c.id}_of_an_answer_deleted_elsewhere_keeps_the_same_words_on_the_device_for_the_new_answer${open ? "_while_it_is_open" : "_after_leaving_the_yard"}`, async ({
      page,
    }) => {
      const api = await c.send.arrive(page);
      const first = api.mineFor(q(0));
      if (!first) throw new Error("첫 질문의 내 답이 없다");
      const held = await wireEach(page);
      const edit =
        c.id === "edit_success"
          ? await holdAcceptedEdit(page, first)
          : undefined;
      await idleButton(page, c.send).click();
      await expect
        .poll(() => (edit?.waiting() ?? 0) + held.length, "나간 답 요청")
        .toBe(1);
      api.mine.splice(api.mine.indexOf(first), 1);
      answerElsewhere(api, q(0), AGAIN_BODY);
      await throughSeasonTab(page);
      await mineRow(page, q(0)).click();
      await expect.poll(() => textOf(page)).toBe(AGAIN_BODY);
      await tapToEdit(page);
      await paper(page).fill(EDITED);
      await expect.poll(() => deviceHas(page, EDITED)).toBe(true);
      if (!open) await goInApp(page, "/seasons");
      const got = answerEnds(page, "server");
      if (edit) edit.release();
      else held[0]?.release(c.id === "delete_success" ? "processed" : E404);
      await got;
      await expect(toastExactly(page, c.said)).toBeVisible();
      await letFramesPass(page);
      if (open) await expect(paper(page)).toHaveValue(EDITED);
      expect(await deviceHas(page, EDITED), "새 답의 글이 기기에 있다").toBe(
        true,
      );
    });

for (const same of [false, true])
  for (const end of ["success", "not_found"] as const)
    test(`late_${end}_of_an_answer_deleted_elsewhere_leaves_${same ? "the_same_words" : "the_text"}_written_in_the_new_answer_of_that_question`, async ({
      page,
    }) => {
      const api = await EDIT.arrive(page);
      const first = api.mineFor(q(0));
      if (!first) throw new Error("첫 질문의 내 답이 없다");
      const held = await wireEach(page);
      const edit =
        end === "success" ? await holdAcceptedEdit(page, first) : undefined;
      await idleButton(page, EDIT).click();
      await expect.poll(() => (edit?.waiting() ?? 0) + held.length).toBe(1);

      api.mine.splice(api.mine.indexOf(first), 1);
      answerElsewhere(api, q(0), AGAIN_BODY);
      await throughSeasonTab(page);
      await mineRow(page, q(0)).click();
      await expect.poll(() => textOf(page)).toBe(AGAIN_BODY);
      await tapToEdit(page);
      const text = same ? EDITED : OTHER;
      await paper(page).fill(text);
      await expect.poll(() => deviceHas(page, text)).toBe(true);
      const at = await now(page);

      const got = answerEnds(page, "server");
      if (edit) edit.release();
      else held[0]?.release(E404);
      await got;
      await expect(
        toastExactly(page, end === "success" ? EDIT.done : GONE),
      ).toBeVisible();
      await expectWriterKept(page, at, text);
      await expect(saveIn(page), "바뀐 글이 있다").toBeVisible();
      expect(await deviceHas(page, text), "적던 글이 기기에 있다").toBe(true);
      await browserBack(page);
      await expect(discardSheet(page), "뒤로는 묻는다").toBeVisible();
    });

// ----- 7. 세션 확인(`GET /auth/me`)의 401과 읽기 시트 -----
// 명세: web-client-auth.md 2-2 13(글쓰기가 열려 있으면 그 아래 시트를 둔다, 없으면 닫는다),
//       01-entry.md 1-C "세션 확인 중 × 로그인이 필요한 동작"(401 → 로그인 시트. 기다리는 동안 확인의 401은 열린 시트를 닫지 않는다).
// 다시 확인은 다른 탭의 로그인 알림이 보낸다. 가짜 서버는 탭마다 따로다

/** 공개 후 마당에서 읽기 시트와 open이 여는 것을 연 채, 다른 탭의 로그인으로 다시 확인이 도는 중이다 */
async function checkingOverReadSheet(
  context: BrowserContext,
  loggedIn: boolean,
  open: (a: Page) => Promise<void> = () => Promise.resolve(),
) {
  const a = await context.newPage();
  const tracker = trackApi(a);
  const api = await installYard(a, { stage: "revealed", loggedIn });
  await openRevealedYard(a, loggedIn ? undefined : outsiderTree);
  await openReadSheet(a, loggedIn ? undefined : outsiderTree);
  await open(a);
  const checks = await holdChecks(a);
  const b = await context.newPage();
  const other = await installYard(b, { stage: "revealed", loggedIn: false });
  // 같은 계정이다. 두 탭은 기기 저장소를 나눠 써서, 다른 계정이 로그인하면 앞 계정의 쓰던 글을 지우는 것이 맞다(web-client-parts.md 2-5)
  Object.assign(other, { userId: api.userId });
  await openGuestReadSheet(b);
  await openLoginFromLink(b);
  await phoneLoginInSheet(b);
  await a.bringToFront();
  await expect.poll(checks.count, "다른 탭 로그인의 다시 확인").toBe(1);
  /** 확인에 401이 오고, 그 뒤의 요청도 모두 401이다 */
  const refuseCheck = async () => {
    api.loggedIn = false;
    await checks.answer(0, 401);
    checks.stop();
    await settle(a, tracker);
  };
  return { a, refuseCheck };
}

for (const w of [
  {
    id: "edit",
    open: (a: Page) => openMyCardEditor(a, afterQ(0), BODY.meQ0),
  },
  { id: "new_answer", open: (a: Page) => openWriteLine(a, afterQ(2)) },
])
  test(`check_unauthorized_keeps_the_${w.id}_writer_its_text_and_the_read_sheet_under_it`, async ({
    context,
  }) => {
    const { a, refuseCheck } = await checkingOverReadSheet(
      context,
      true,
      async (page) => {
        await w.open(page);
        await replaceText(page, OTHER);
        await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
      },
    );
    expect(await deviceHas(a, OTHER), "확인의 401 앞").toBe(true);
    const at = await now(a);
    await refuseCheck();
    await expectWriterKept(a, at, OTHER);
    expect(await deviceHas(a, OTHER), "적던 글이 기기에 있다").toBe(true);
    // 글쓰기가 열린 동안 아래 시트는 그려지지 않는다. 글쓰기를 닫아서 본다
    await writer(a).getByRole("button").first().click();
    if (w.id === "edit") {
      // "나가기"는 내 답 읽기로 간다(03 "고치기에서 나가기"). 한 번 더 닫는다
      await discardConfirm(a).click();
      await closeRead(a).click();
    }
    await expect(paper(a)).toHaveCount(0);
    await expect(readSheet(a), "글쓰기를 연 시트로 돌아온다").toBeVisible();
    for (const body of [BODY.garamQ0, BODY.skyQ0, BODY.meQ0])
      await expect(a.getByText(body), "답 본문이 없다").toHaveCount(0);
  });

test("check_unauthorized_closes_the_read_sheet_when_no_writer_is_open", async ({
  context,
}) => {
  const { a, refuseCheck } = await checkingOverReadSheet(context, true);
  await refuseCheck();
  await expect(a.getByRole("dialog"), "열린 시트가 닫힌다").toHaveCount(0);
  await expect(outsiderTree(a), "로그인 전 모습").toBeVisible();
  expect(decodeURI(pathname(a)), "주소는 그대로").toBe(YARD_PATH);
});

test("check_unauthorized_after_pressing_login_in_the_read_sheet_opens_the_login_sheet_and_keeps_the_read_sheet", async ({
  context,
}) => {
  const { a, refuseCheck } = await checkingOverReadSheet(context, false);
  await loginLink(readSheet(a)).click();
  await refuseCheck();
  await expect(phoneLogin(loginSheet(a))).toBeVisible();
  await sheetCloseIn(loginSheet(a)).click();
  await expect(phoneLogin(loginSheet(a))).toHaveCount(0);
  await expect(readSheet(a), "읽기 시트로 돌아온다").toBeVisible();
  await expect(loginLink(readSheet(a))).toBeVisible();
});

test("check_unauthorized_after_pressing_leave_opens_the_login_sheet_and_keeps_the_writer_and_the_read_sheet", async ({
  context,
}) => {
  const { a, refuseCheck } = await checkingOverReadSheet(
    context,
    false,
    async (page) => {
      await writeChip(page, afterQ(2)).click();
      await replaceText(page, OTHER);
    },
  );
  await leaveButton(a).click();
  await expectBusy(a, NEW);
  await refuseCheck();
  await expect(phoneLogin(loginSheet(a))).toBeVisible();
  await sheetCloseIn(loginSheet(a)).click();
  await expect(phoneLogin(loginSheet(a))).toHaveCount(0);
  await expect(paper(a)).toHaveValue(OTHER);
  await closeNew(a).click();
  await expect(paper(a)).toHaveCount(0);
  await expect(readSheet(a), "글쓰기를 연 시트로 돌아온다").toBeVisible();
  expect(await deviceHas(a, OTHER), "적던 글이 기기에 있다").toBe(true);
});

// ----- 8. 다이어리에서 다른 답을 고치는 동안 다시 부르기가 실패 -----
// 명세: 11-azit-diary.md "다시 부름", web-client-ui.md `PaperWriter`(뒤 화면은 inert, Tab은 글쓰기 안에서만 돈다)

/** 이제부터의 `GET /me/diary`가 실패한다. failed는 첫 실패를 기다린다 */
async function breakDiary(page: Page, api: DiaryApi, cut: boolean) {
  const isDiary = (url: string) => new URL(url).pathname === "/me/diary";
  const drop = (route: Route) => route.abort("internetdisconnected");
  const pattern = `${API_ORIGIN}/me/diary*`;
  if (cut) await page.route(pattern, drop);
  else
    api.on("GET /me/diary", () => ({
      status: 500,
      body: { error: "internal" },
    }));
  const failed: Promise<unknown> = cut
    ? page.waitForEvent("requestfailed", (r) => isDiary(r.url()))
    : page.waitForResponse((r) => isDiary(r.url()) && r.status() === 500);
  const mend = async () => {
    if (cut) await page.unroute(pattern, drop);
    else api.overrides.delete("GET /me/diary");
  };
  return { failed, mend };
}
const tryAgain = (page: Page) =>
  page.getByRole("button", { name: TRY_AGAIN, includeHidden: true });

/** 뒤에 그려진 "다시 시도하기"에 포커스가 가지 않고, Tab은 글쓰기 안에서만 돈다 */
async function expectNothingBehind(page: Page): Promise<void> {
  for (const b of await tryAgain(page).all())
    expect(await isInertForBrowser(b), `"${TRY_AGAIN}"가 inert다`).toBe(true);
  await paper(page).focus();
  for (const key of ["Tab", "Shift+Tab"])
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press(key);
      expect(await focusIsInsideWriter(page), "포커스는 글쓰기 안").toBe(true);
    }
  await expect(paper(page)).toHaveValue(OTHER);
}

/** 둘째 답의 고치기를 열고 글을 적는다 */
async function editAnother(page: Page) {
  await chooseAction(page, Q2, ROW_EDIT);
  await paper(page).fill(OTHER);
  await expect.poll(() => deviceHas(page, OTHER)).toBe(true);
  return now(page);
}

for (const cut of [false, true]) {
  const how = cut ? "no_response" : "a_server_error";

  // 마당에서 보낸 고치기가 성공했다. 옛 본문은 보일 수 없어 실패 화면이 그려진다
  test(`diary_received_again_with_${how}_after_a_late_success_from_the_yard_is_out_of_reach_until_the_writer_of_another_answer_is_closed`, async ({
    page,
  }) => {
    const { api, held } = await editSentFromYard(page);
    await goInApp(page, seasonPathOf(api, T_YEAR_END));
    await expect(diaryAnswer(page, Q2)).toBeVisible();
    const at = await editAnother(page);
    const { failed, mend } = await breakDiary(page, api, cut);
    held[0]?.release();
    await failed;
    await expect(toastExactly(page, EDIT.done)).toBeVisible();
    await expect(tryAgain(page), "글쓰기 뒤의 실패 화면").toHaveCount(1);
    await expectWriterKept(page, at, OTHER);
    await expectNothingBehind(page);

    await writer(page).getByRole("button").first().click();
    await expect(paper(page)).toHaveCount(0);
    await mend();
    await tryAgain(page).click();
    await expect(diaryAnswer(page, Q1)).toContainText(EDITED);
    await expect(diaryAnswer(page, Q2)).toContainText(B2);
  });

  // 거절 뒤에 바로 다시 부른다
  for (const f of [
    { id: "not_found", said: GONE, outcome: E404, leave: false },
    {
      id: "not_found_after_leaving_the_screen",
      said: GONE,
      outcome: E404,
      leave: true,
    },
    {
      id: "season_closed",
      said: SEASON_CLOSED_LATE,
      outcome: refusal("season_closed"),
      leave: false,
    },
  ])
    test(`diary_received_again_with_${how}_after_a_late_${f.id}_leaves_nothing_to_reach_behind_the_writer_of_another_answer`, async ({
      page,
    }) => {
      const api = await openDiary(page, { seasons: [yearEnd()] });
      await chooseAction(page, Q1, ROW_EDIT);
      await paper(page).fill(EDITED);
      const held = await wireEach(page);
      await idleButton(page, EDIT).click();
      await sent(held, 1);
      await browserBack(page);
      await expect(paper(page)).toHaveCount(0);
      if (f.leave) {
        await goInApp(page, "/more");
        await goInApp(page, seasonPathOf(api, T_YEAR_END));
      }
      const at = await editAnother(page);
      const { failed } = await breakDiary(page, api, cut);
      held[0]?.release(f.outcome);
      await failed;
      await expect(toastExactly(page, f.said)).toBeVisible();
      await expectWriterKept(page, at, OTHER);
      await expectNothingBehind(page);
    });
}

// ----- 9. 새 답 글쓰기를 나온 뒤의 포커스 -----
// 명세: system.md 6절 시트 "접근성"(닫으면 연 버튼으로), 09-past-season.md(지난 시즌이 되면 쓰기 줄이 없어진다).
// WebKit은 단추를 눌러도 그 단추에 포커스를 주지 않는다. 그래서 어느 때에 포커스를 잃는지 때마다 본다

/** 지금 포커스가 있는 것의 이름. 없으면 "body" */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "body";
    return `${a.tagName} ${a.getAttribute("aria-label") ?? a.textContent.trim().slice(0, 40)}`;
  });

for (const how of ["back_while_sending", "back", "close_button"] as const)
  test(`focus_is_not_lost_after_leaving_the_new_answer_by_${how}_and_unfolding_another_question`, async ({
    page,
  }) => {
    const api = await installYard(page, { stage: "revealed" });
    await openRevealedYard(page);
    await openReadSheet(page);
    await openWriteLine(page, afterQ(2));
    await replaceText(page, NEW_BODY);
    const held = await wireEach(page);
    if (how === "back_while_sending") {
      await leaveButton(page).click();
      await sent(held, 1);
    }
    if (how === "close_button") await closeNew(page).click();
    else await browserBack(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    await expect
      .soft(async () => expect(await focused(page)).not.toBe("body"))
      .toPass({ timeout: 5_000 });
    const closed = await focused(page);
    await unfold(page, afterQ(0));
    await letFramesPass(page);
    await expect
      .soft(async () =>
        expect(await focused(page), `나온 뒤에는 "${closed}"`).not.toBe("body"),
      )
      .toPass({ timeout: 5_000 });
    if (how !== "back_while_sending") return;
    const unfolded = await focused(page);
    setSeason(api, { stage: "past" });
    held[0]?.release();
    await expect(toastExactly(page, PAST_ON_LEAVE)).toBeVisible();
    await expect(writeLines(page)).toHaveCount(0);
    await letFramesPass(page);
    expect(await focused(page), `펼친 뒤에는 "${unfolded}"`).not.toBe("body");
  });
