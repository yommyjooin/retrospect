// 다른 답(A)의 늦은 거절이나 새로 받은 단계로 시즌이 지난 시즌·닫힌 시즌인 것을 안 때, 지금 연 글쓰기(B)(#454, 12-30).
// 명세: 03-answer.md "글쓰기를 연 채 시즌이 지난 시즌·닫힌 시즌인 것을 앎", 09-past-season.md "전환 순간의 경계"와 카드 줄.
import { expect, test, type Page } from "@playwright/test";
import {
  changeMyBodyElsewhere,
  deviceDraftHas,
  expectReadOnlyWriter,
  patchBodies,
} from "../closed-season/helpers";
import { installApi as installDiary } from "../diary/fake-api";
import {
  BB1,
  BB2,
  DIARY_PATH,
  QB1,
  QB2,
  ROW_EDIT,
  TOAST_SEASON_CLOSED,
  T_BOOK,
  book,
  chooseAction,
  diaryAnswer,
  enterSeason,
} from "../diary/helpers";
import { BODY, q, type FakeApi } from "../flow-03/fake-api";
import {
  leaveButton,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  outsiderTree,
  readSheet,
  readTree,
  replaceText,
  myCardWith,
  unfold,
  writeChip,
} from "../flow-03/helpers";
import {
  browserBack,
  closeEdit,
  closeNew,
  closeRead,
  discardConfirm,
  discardKeep,
  discardSheet,
  saveIn,
  toastExactly,
} from "../my-answer/helpers";
import {
  LEAVE,
  PATCH,
  PAST_ON_EDIT,
  PAST_ON_LEAVE,
  PAST_READ_ONLY,
  PRIVATE_ONLY,
  OUTSIDER,
  SECRET,
  SUMMARY,
  YARD_PATH,
  countNotices,
  endedTitle,
  expectOnlyCard,
  hold,
  installYard,
  mine,
  runTimers,
  setSeason,
  type Hold,
} from "../past-season-yard-293/helpers";
import { markTourSeen } from "../tour-seen";
import {
  EDITED,
  NEW_BODY,
  goInApp,
  letFramesPass,
  paper,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const TYPED = "고치던 귤 이야기";
const MORE = " 그리고 난로";
const FROM_SERVER = "다른 기기에서 바꾼 목도리 이야기";
const SEASON_CLOSED = "이 시즌은 답 받기를 멈췄어요. 이제 고칠 수 없어요.";

/** 시즌이 끝난 두 까닭. 거절 토스트는 새 답과 고치기가 다르다(지난 시즌) */
const ENDS = [
  {
    id: "past",
    end: (api: FakeApi) => setSeason(api, { stage: "past" }),
    onLeave: PAST_ON_LEAVE,
    onEdit: PAST_ON_EDIT,
    inDiary: PAST_ON_EDIT,
  },
  {
    id: "closed",
    end: (api: FakeApi) => setSeason(api, { closed: true }),
    onLeave: SEASON_CLOSED,
    onEdit: SEASON_CLOSED,
    // 글쓰기를 떠난 다이어리의 문장은 짧다(문구 27). 글쓰기의 자기 "저장" 거절은 onEdit다(문구 26)
    inDiary: TOAST_SEASON_CLOSED,
  },
] as const;
type End = (typeof ENDS)[number];

const sent = (held: Hold) => expect.poll(held.count, "나간 답 요청").toBe(1);
const kept = (page: Page, text: string) =>
  expect
    .poll(() => deviceDraftHas(page, text), { message: `기기의 글: ${text}` })
    .toBe(true);

/** 공개 후 마당에서 새 답 A를 보내고 뒤로 나왔다 */
async function sendNewAnswer(page: Page) {
  const api = await installYard(page, { stage: "revealed" });
  await openYard(page);
  await openReadSheet(page);
  await openWriteLine(page, q(2));
  await replaceText(page, NEW_BODY);
  const held = hold(api, LEAVE);
  await leaveButton(page).click();
  await sent(held);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await expect(readSheet(page)).toBeVisible();
  return { api, held };
}

/** 시즌이 끝나고 A가 거절된다 */
async function refuse(
  page: Page,
  api: FakeApi,
  held: Hold,
  e: End,
  said: string = e.onLeave,
): Promise<void> {
  e.end(api);
  held.release();
  await expect(toastExactly(page, said)).toBeVisible();
  await letFramesPass(page);
}

/** 바뀐 글이 있는 고치기를 연 채 A가 거절됐다 */
async function refusedWhileEditing(page: Page, e: End): Promise<FakeApi> {
  const { api, held } = await sendNewAnswer(page);
  await openMyCardEditor(page, q(0), BODY.meQ0);
  await replaceText(page, TYPED);
  await kept(page, TYPED);
  await refuse(page, api, held, e);
  return api;
}

async function expectEditing(page: Page, text: string): Promise<void> {
  await expect(paper(page)).toHaveValue(text);
  await expect(paper(page)).toBeEditable();
  await expect(saveIn(page)).toHaveCount(1);
}

for (const e of ENDS) {
  test(`late_season_${e.id}_of_another_answer_leaves_the_changed_edit_with_its_caret_and_more_can_be_written`, async ({
    page,
  }) => {
    const said = await countNotices(page, e.onLeave);
    const { api, held } = await sendNewAnswer(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await replaceText(page, TYPED);
    await paper(page).evaluate((el: HTMLTextAreaElement) =>
      el.setSelectionRange(3, 3),
    );
    await refuse(page, api, held, e);
    await expectEditing(page, TYPED);
    await expect(paper(page), "포커스 그대로").toBeFocused();
    expect(
      await paper(page).evaluate(
        (el: HTMLTextAreaElement) => el.selectionStart,
      ),
      "커서 그대로",
    ).toBe(3);
    await paper(page).evaluate((el: HTMLTextAreaElement) =>
      el.setSelectionRange(el.value.length, el.value.length),
    );
    await page.keyboard.type(MORE);
    await expectEditing(page, TYPED + MORE);
    await kept(page, TYPED + MORE);
    await runTimers(page);
    expect(said(), "거절 토스트는 한 번").toBe(1);
    expect(patchBodies(api), "보낸 것이 없다").toEqual([]);
  });

  test(`after_a_late_season_${e.id}_saving_the_edit_is_refused_by_itself_and_shows_the_server_text_read_only`, async ({
    page,
  }) => {
    const said = await countNotices(page, e.onEdit);
    const api = await refusedWhileEditing(page, e);
    await runTimers(page);
    await expect(toastExactly(page, e.onLeave)).toHaveCount(0);
    const before = said();
    changeMyBodyElsewhere(api, q(0).id, FROM_SERVER);
    await saveIn(page).click();
    await expect(toastExactly(page, e.onEdit)).toBeVisible();
    await expectReadOnlyWriter(page, FROM_SERVER);
    if (e.id === "past")
      await expect(
        page.getByText(PAST_READ_ONLY, { exact: true }),
      ).toBeVisible();
    await expect(saveIn(page)).toHaveCount(0);
    await runTimers(page);
    expect(said() - before, "자기 거절의 토스트 한 번").toBe(1);
    expect(patchBodies(api), "PATCH는 한 번").toEqual([{ body: TYPED }]);
    await kept(page, TYPED);

    // 닫고 다시 열어도 서버 본문이다. 기기의 글은 남는다
    await closeRead(page).click();
    await expect(writer(page)).toHaveCount(0);
    await letFramesPass(page);
    if ((await readSheet(page).count()) === 0) await openReadSheet(page);
    await unfold(page, q(0));
    await myCardWith(page, FROM_SERVER).click();
    await expectReadOnlyWriter(page, FROM_SERVER);
    await kept(page, TYPED);
    expect(patchBodies(api)).toHaveLength(1);
  });

  for (const way of ["close", "escape", "back"] as const)
    test(`after_a_late_season_${e.id}_${way}_asks_and_staying_keeps_the_text_and_leaving_shows_the_server_text`, async ({
      page,
    }) => {
      const api = await refusedWhileEditing(page, e);
      const leave = async () => {
        if (way === "close") await closeEdit(page).click();
        else if (way === "escape") await page.keyboard.press("Escape");
        else await browserBack(page);
        await expect(discardSheet(page)).toBeVisible();
      };
      await leave();
      await discardKeep(page).click();
      await expect(discardSheet(page)).toHaveCount(0);
      await expectEditing(page, TYPED);
      await kept(page, TYPED);
      await leave();
      await discardConfirm(page).click();
      await expect(discardSheet(page)).toHaveCount(0);
      await expectReadOnlyWriter(page, BODY.meQ0);
      await expect
        .poll(() => deviceDraftHas(page, TYPED), {
          message: "고치던 글이 없다",
        })
        .toBe(false);
      await runTimers(page);
      expect(patchBodies(api), "요청이 없다").toEqual([]);
    });

  test(`after_a_late_season_${e.id}_reload_shows_the_server_text_read_only_and_keeps_the_text_on_the_device`, async ({
    page,
  }) => {
    await refusedWhileEditing(page, e);
    await page.reload();
    // 새로고침은 보던 글쓰기를 되살린다. 고치던 글로 채우지 않는다
    await expect(writer(page)).toBeVisible();
    await expectReadOnlyWriter(page, BODY.meQ0);
    await expect(saveIn(page)).toHaveCount(0);
    await kept(page, TYPED);
  });

  test(`late_season_${e.id}_makes_an_edit_without_a_change_read_only_and_moves_the_focus_to_close`, async ({
    page,
  }) => {
    const { api, held } = await sendNewAnswer(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await refuse(page, api, held, e);
    await expect(closeRead(page)).toBeFocused();
    await expectReadOnlyWriter(page, BODY.meQ0);
    await expect(discardSheet(page)).toHaveCount(0);
  });

  test(`late_season_${e.id}_of_an_edit_leaves_the_new_answer_and_its_own_refusal_closes_it_and_keeps_the_text`, async ({
    page,
  }) => {
    const api = await installYard(page, { stage: "revealed" });
    await openYard(page);
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await replaceText(page, EDITED);
    const held = hold(api, PATCH);
    await saveIn(page).click();
    await sent(held);
    await goInApp(page, "/seasons");
    await goInApp(page, YARD_PATH);
    await expect(readTree(page)).toBeVisible();
    await openReadSheet(page);
    await openWriteLine(page, q(2));
    await replaceText(page, TYPED);
    await refuse(page, api, held, e, e.onEdit);
    await expect(paper(page)).toHaveValue(TYPED);
    await expect(paper(page)).toBeEditable();
    await runTimers(page);
    await expect(toastExactly(page, e.onEdit)).toHaveCount(0);
    expect(api.callsTo(LEAVE)).toHaveLength(0);
    await leaveButton(page).click();
    await expect(toastExactly(page, e.onLeave)).toBeVisible();
    await expect(paper(page)).toHaveCount(0);
    await expect(readTree(page)).toBeVisible();
    await runTimers(page);
    expect(api.callsTo(LEAVE), "POST는 한 번").toHaveLength(1);
    await kept(page, TYPED);
    await kept(page, EDITED);
  });

  test(`late_season_${e.id}_leaves_the_open_discard_sheet_and_the_text_under_it`, async ({
    page,
  }) => {
    const { api, held } = await sendNewAnswer(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await replaceText(page, TYPED);
    await browserBack(page);
    await expect(discardSheet(page)).toBeVisible();
    await refuse(page, api, held, e);
    await expect(discardSheet(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(TYPED);
    await discardKeep(page).click();
    await expect(discardSheet(page)).toHaveCount(0);
    await expectEditing(page, TYPED);
  });

  // ----- 다이어리 -----

  /** 다이어리에서 첫 답의 고치기를 보내고 뒤로 나와 둘째 답을 고치는 중에 앞 고치기가 거절됐다 */
  const refusedInDiary = async (page: Page) => {
    let past = false;
    let ended = false;
    await markTourSeen(page);
    const api = await installDiary(page, {
      loggedIn: true,
      seasons: [
        book([
          { question: QB1, body: BB1 },
          { question: QB2, body: BB2 },
        ]),
      ],
    });
    api.on("GET /me/diary", (c, a) => {
      const r = a.defaultReply(c);
      const body = r.body as { seasons: object[] };
      const now = {
        stage: past ? "past" : "revealed",
        ...(ended ? { is_closed: true } : {}),
      };
      return {
        ...r,
        body: { ...body, seasons: body.seasons.map((x) => ({ ...x, ...now })) },
      };
    });
    let open: () => void = () => undefined;
    const gate = new Promise<void>((done) => (open = done));
    api.on("PATCH /answers/{answer_id}", async (c) => {
      await gate;
      if (typeof c.body !== "object" || c.body === null || !("body" in c.body))
        return undefined;
      if (past) return { status: 409, body: { error: "season_past" } };
      return ended
        ? { status: 409, body: { error: "season_closed" } }
        : undefined;
    });
    await page.goto(DIARY_PATH);
    await enterSeason(page, api, T_BOOK);
    await chooseAction(page, QB1, ROW_EDIT);
    await paper(page).fill(EDITED);
    await saveIn(page).click();
    await expect.poll(() => patchBodies(api).length).toBe(1);
    await browserBack(page);
    await expect(paper(page)).toHaveCount(0);
    await chooseAction(page, QB2, ROW_EDIT);
    await paper(page).fill(TYPED);
    await kept(page, TYPED);
    if (e.id === "past") past = true;
    else ended = true;
    open();
    await expect(toastExactly(page, e.inDiary)).toBeVisible();
    await letFramesPass(page);
    await expectEditing(page, TYPED);
    return api;
  };

  test(`diary_late_season_${e.id}_leaves_the_edit_of_another_answer_and_its_own_refusal_shows_the_server_text`, async ({
    page,
  }) => {
    // 두 문장은 앞부분이 같다. 앞부분으로 센다
    const said = await countNotices(page, e.inDiary.replace(/\.$/, ""));
    const api = await refusedInDiary(page);
    await runTimers(page);
    await expectEditing(page, TYPED);
    expect(said()).toBe(1);
    await saveIn(page).click();
    await expect(toastExactly(page, e.onEdit)).toBeVisible();
    await expectReadOnlyWriter(page, BB2);
    await runTimers(page);
    expect(said(), "자기 거절도 알린다").toBe(2);
    expect(patchBodies(api)).toEqual([{ body: EDITED }, { body: TYPED }]);
    await kept(page, TYPED);
  });

  test(`diary_after_a_late_season_${e.id}_leaving_the_edit_does_not_ask_and_keeps_the_text_on_the_device`, async ({
    page,
  }) => {
    const api = await refusedInDiary(page);
    await browserBack(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(discardSheet(page)).toHaveCount(0);
    await expect(diaryAnswer(page, QB2)).toContainText(BB2);
    await kept(page, TYPED);
    expect(patchBodies(api)).toHaveLength(1);
  });
}

// ----- 다시 받은 단계로 안 때 -----

test("a_summary_that_says_past_leaves_the_changed_edit_of_another_answer", async ({
  page,
}) => {
  const api = await installYard(page, { stage: "revealed" });
  await openYard(page);
  await openReadSheet(page);
  await openWriteLine(page, q(2));
  await replaceText(page, NEW_BODY);
  const summary = hold(api, SUMMARY);
  await leaveButton(page).click();
  await expect.poll(() => mine(api, q(2))?.body).toBe(NEW_BODY);
  await expect.poll(summary.count).toBeGreaterThan(0);
  await expect(paper(page)).toHaveCount(0);
  await letFramesPass(page);
  if ((await readSheet(page).count()) === 0) await openReadSheet(page);
  await openMyCardEditor(page, q(0), BODY.meQ0);
  await replaceText(page, TYPED);
  setSeason(api, { stage: "past" });
  summary.release();
  await runTimers(page);
  await expectEditing(page, TYPED);
  await expect(discardSheet(page)).toHaveCount(0);
  await saveIn(page).click();
  await expect(toastExactly(page, PAST_ON_EDIT)).toBeVisible();
  await expectReadOnlyWriter(page, BODY.meQ0);
  await kept(page, TYPED);
});

// ----- 함께한 사람이 아니다: 카드는 글쓰기가 닫힌 뒤 -----

/** 셋째 질문의 새 답을 보내고 뒤로 나왔다. 보이는 답이 없는 사람이다 */
async function sendAsOutsider(
  page: Page,
  who: typeof PRIVATE_ONLY | typeof OUTSIDER,
) {
  const api = await installYard(page, { ...who, stage: "revealed" });
  await openYard(page, outsiderTree);
  await openReadSheet(page, outsiderTree);
  await writeChip(page, q(2)).click();
  await replaceText(page, NEW_BODY);
  const held = hold(api, LEAVE);
  await leaveButton(page).click();
  await sent(held);
  await browserBack(page);
  await expect(paper(page)).toHaveCount(0);
  await expect(readSheet(page)).toBeVisible();
  return { api, held };
}
async function refusedOverMyPrivateAnswer(page: Page): Promise<FakeApi> {
  const { api, held } = await sendAsOutsider(page, PRIVATE_ONLY);
  await readSheet(page)
    .getByRole("button", { name: `${q(0).text}, 나만 보는 내 답 보기` })
    .click();
  await expect(paper(page)).toHaveValue(SECRET);
  await paper(page).click();
  await replaceText(page, TYPED);
  await refuse(page, api, held, ENDS[0]);
  await runTimers(page);
  await expectEditing(page, TYPED);
  await expect(endedTitle(page), "카드는 아직이다").toHaveCount(0);
  return api;
}

test("late_season_past_keeps_the_edit_of_my_only_private_answer_and_the_card_comes_after_it_is_closed", async ({
  page,
}) => {
  const api = await refusedOverMyPrivateAnswer(page);
  await closeEdit(page).click();
  await discardConfirm(page).click();
  await expect(discardSheet(page)).toHaveCount(0);
  // "나가기" 뒤에 내 답 읽기를 거치는지는 명세에 없다. 읽기가 남았으면 닫는다
  await letFramesPass(page);
  if ((await writer(page).count()) > 0) await closeRead(page).click();
  await expectOnlyCard(page, "logged_in");
  expect(patchBodies(api)).toEqual([]);
});

test("after_a_late_season_past_the_refused_save_of_my_only_private_answer_shows_the_card_at_once", async ({
  page,
}) => {
  const api = await refusedOverMyPrivateAnswer(page);
  await saveIn(page).click();
  await expect(toastExactly(page, PAST_ON_EDIT)).toBeVisible();
  await expectOnlyCard(page, "logged_in");
  await kept(page, TYPED);
  expect(patchBodies(api)).toHaveLength(1);
});

test("late_season_past_keeps_the_new_answer_of_a_person_who_did_not_join_and_the_card_comes_after_it_is_closed", async ({
  page,
}) => {
  const { api, held } = await sendAsOutsider(page, OUTSIDER);
  await writeChip(page, q(0)).click();
  await replaceText(page, TYPED);
  await refuse(page, api, held, ENDS[0]);
  await runTimers(page);
  await expect(paper(page)).toHaveValue(TYPED);
  await expect(paper(page)).toBeEditable();
  await expect(endedTitle(page), "카드는 아직이다").toHaveCount(0);
  await closeNew(page).click();
  await expect(paper(page)).toHaveCount(0);
  await expectOnlyCard(page, "logged_in");
  await kept(page, TYPED);
  expect(api.callsTo(LEAVE)).toHaveLength(1);
});
