// #448: 종이 글쓰기에서 Esc = 머리 닫기 ×와 같은 일(새 규칙 없음).
// 명세: docs/design/flows/03-answer.md "### Esc (12-16 #448)" 표(쓰던 글 없음·있음, 읽기 전용, 글쓰기 위 시트, 한글 조합 중),
// 같은 문서 "쓰던 글 저장"(닫을 때 묻지 않는다, 글은 기기에 남는다, 다시 열면 채운다), 분기표 "닫기 × 바뀐 글 있음",
// docs/design/system.md 6절 "닫는 법"(닫기 버튼, 가림막, Esc), flows 11절(다이어리에서 연 글쓰기도 같다),
// 07절 공개일 질문 말풍선(읽기 시트를 처음 닫을 때. 글쓰기를 닫는 것은 읽기 시트를 닫는 것이 아니다).
// 테스트하지 않는 것: 두 답 고르기 위의 Esc(README "모호한 점" 1), 보내는 중의 Esc·닫기 ×(❓Q3-448a, 대표 결정 대기, README "모호한 점" 2).
// 가짜 API는 다른 폴더의 것을 그대로 쓴다(고치지 않는다): 공개 전 ../flow-02, 공개 후 ../flow-03, 다이어리 ../diary,
// 닫힌 시즌 ../closed-season/helpers.ts installBefore.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  q,
  type FakeApi as BeforeApi,
} from "../flow-02/fake-api";
import {
  closeWithoutEditing,
  closeWriter,
  editButton,
  editRow,
  leaveButton,
  myAnswerRow,
  openSheet,
  openYard,
  paper,
  privateSheet,
  questionSheet,
  replaceText,
  toPrivateLink,
  tree,
  writeRow,
} from "../flow-02/helpers";
import {
  installApi as installAfterApi,
  q as qAfter,
} from "../flow-03/fake-api";
import {
  openReadSheet,
  openYard as openRevealedYard,
  readSheet,
  readTree,
  RQ_BUBBLE,
  statusAppears,
  writeChip,
} from "../flow-03/helpers";
import { myAnswerTextBox } from "../flow-01/helpers";
import {
  B1,
  chooseAction,
  diaryAnswer,
  openDiary,
  Q1,
  ROW_EDIT,
  seasonPathOf,
  T_YEAR_END,
  yearEnd,
} from "../diary/helpers";
import {
  closedMyAnswerRow,
  deviceDraftHas,
  expectReadOnlyWriter,
  installBefore,
  setSeasonClosed,
} from "../closed-season/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const DRAFT = "털실 고르는 데만 한 시간";
const EDITED = "다이어리에서 고치다 만 글";
const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
/** 내 보이는 답 둘. 질문 0의 답이 마지막 보이는 답이 아니게 둔다(#420, flow-02/private.e2e.ts와 같다) */
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: "창문 열고 환기하기" },
];
/** 남기기에서 연 로그인 시트의 한 줄(04-login.md 화면 순서 1) */
const LEAVE_LINE = "쓴 글은 그대로 있어요. 로그인하면 바로 남겨져요.";

/** 브라우저 확인 창(confirm·beforeunload)과 role=alertdialog를 센다. 닫을 때 묻지 않는다 */
function countAsks(page: Page): () => Promise<number> {
  let browserDialogs = 0;
  page.on("dialog", (d) => {
    browserDialogs += 1;
    void d.dismiss();
  });
  return async () =>
    browserDialogs + (await page.getByRole("alertdialog").count());
}

/** 글쓰기 입력칸에 포커스를 두고 Esc를 누른다(키보드가 있는 기기에서 쓰던 그대로) */
async function pressEscInWriter(page: Page): Promise<void> {
  await paper(page).focus();
  await page.keyboard.press("Escape");
}

/** 이 기기의 쓰던 글(draft:*) 전부 */
async function draftSnapshot(
  page: Page,
): Promise<Record<string, string | null>> {
  return page.evaluate(() => {
    const out: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k?.startsWith("draft:")) out[k] = localStorage.getItem(k);
    }
    return out;
  });
}

/** 쓰던 글이 기기에 저장될 때까지 */
async function waitDraftSaved(page: Page, text: string): Promise<void> {
  await expect
    .poll(() => deviceDraftHas(page, text), { timeout: 5_000 })
    .toBe(true);
}

/** 답을 바꾸는 요청(남기기·고치기·나만 보기·지우기) */
const answerWrites = (api: { calls: { method: string; path: string }[] }) =>
  api.calls.filter(
    (c) =>
      ["POST", "PATCH", "DELETE"].includes(c.method) &&
      /\/answers/.test(c.path),
  );

test.describe("Esc on the paper writer opened from the question sheet (03 Esc, #448)", () => {
  test("esc_on_an_empty_new_answer_closes_the_writer_back_to_the_question_sheet_without_asking", async ({
    page,
  }) => {
    await installBeforeApi(page);
    const asks = countAsks(page);
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(
      questionSheet(page),
      "연 곳(질문 시트)으로 돌아간다",
    ).toBeVisible();
    await expect(writeRow(page, q(0))).toBeVisible();
    expect(await asks()).toBe(0);
  });

  test("esc_with_a_draft_closes_without_asking_keeps_the_draft_on_the_device_and_refills_it", async ({
    page,
  }) => {
    const api = await installBeforeApi(page);
    const asks = countAsks(page);
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(0)).click();
    await paper(page).pressSequentially(DRAFT);
    await waitDraftSaved(page, DRAFT);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    expect(await asks(), "닫을 때 묻지 않는다").toBe(0);
    expect(await deviceDraftHas(page, DRAFT), "글은 기기에 남는다").toBe(true);
    expect(
      api.callsTo("POST /invites/{code}/answers"),
      "남기지 않는다",
    ).toHaveLength(0);
    await writeRow(page, q(0)).click();
    await expect(paper(page), "다시 열면 채운다").toHaveValue(DRAFT);
  });

  test("esc_gives_the_same_result_as_the_close_button", async ({ page }) => {
    // 기준은 닫기 ×다: 같은 글쓰기를 ×로 닫은 결과와 Esc로 닫은 결과가 같다(질문 시트, 쓰던 글, 보낸 요청)
    const api = await installBeforeApi(page);
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(0)).click();
    await paper(page).pressSequentially(DRAFT);
    await waitDraftSaved(page, DRAFT);
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    const afterClose = {
      sheet: await questionSheet(page).isVisible(),
      drafts: await draftSnapshot(page),
    };
    await writeRow(page, q(0)).click();
    await expect(paper(page)).toHaveValue(DRAFT);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    const afterEsc = {
      sheet: await questionSheet(page).isVisible(),
      drafts: await draftSnapshot(page),
    };
    expect(afterEsc).toEqual(afterClose);
    expect(answerWrites(api)).toHaveLength(0);
  });

  test("esc_on_my_answer_editor_with_no_change_closes_the_writer_to_the_question_sheet", async ({
    page,
  }) => {
    // #691 acceptance-change: 앞 판 esc_on_my_answer_editor_with_no_change_returns_to_read_mode_and_a_second_esc_returns_to_the_question_sheet.
    // 03 "글 칸을 눌러 고치기" 3, Q3-691d A(12-22 대표 "2. 닫는다"): 바뀐 글 없음이면 닫기 × = Esc = 글쓰기가 닫히고 연 곳으로
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(closeWithoutEditing(page)).toHaveCount(0);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await expect(editButton(page)).toHaveCount(0);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });
});

test.describe("Esc on the paper writer opened from the read sheet after reveal (03 Esc, #448)", () => {
  test("esc_on_the_writer_over_the_read_sheet_returns_to_the_read_sheet_and_keeps_the_draft", async ({
    page,
  }) => {
    const api = await installAfterApi(page);
    const asks = countAsks(page);
    await openRevealedYard(page);
    await openReadSheet(page);
    await writeChip(page, qAfter(2)).click();
    await expect(paper(page)).toBeVisible();
    await paper(page).pressSequentially(DRAFT);
    await waitDraftSaved(page, DRAFT);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(
      readSheet(page),
      "연 곳(읽기 시트)으로 돌아간다",
    ).toBeVisible();
    expect(await asks()).toBe(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    await writeChip(page, qAfter(2)).click();
    await expect(paper(page)).toHaveValue(DRAFT);
  });

  test("esc_on_the_writer_over_the_read_sheet_does_not_show_the_reveal_question_bubble", async ({
    page,
  }) => {
    // 공개일 질문 말풍선은 읽기 시트를 처음 닫을 때 뜬다(07절, flow-03/yard.e2e.ts). Esc는 글쓰기만 닫는다(닫기 ×와 같은 결과)
    await installAfterApi(page);
    await openRevealedYard(page);
    await openReadSheet(page);
    await writeChip(page, qAfter(2)).click();
    await expect(paper(page)).toBeVisible();
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    expect(
      await statusAppears(page, RQ_BUBBLE, 2_500),
      "공개일 질문 말풍선",
    ).toBe(false);
    await expect(readSheet(page)).toBeVisible();
  });

  test("close_button_on_the_writer_over_the_read_sheet_does_not_show_the_reveal_question_bubble_either", async ({
    page,
  }) => {
    // 반례(기준): 닫기 ×도 글쓰기만 닫고 말풍선을 띄우지 않는다
    await installAfterApi(page);
    await openRevealedYard(page);
    await openReadSheet(page);
    await writeChip(page, qAfter(2)).click();
    await expect(paper(page)).toBeVisible();
    await closeWriter(page).click();
    await expect(paper(page)).toHaveCount(0);
    expect(
      await statusAppears(page, RQ_BUBBLE, 2_500),
      "공개일 질문 말풍선",
    ).toBe(false);
    await expect(readSheet(page)).toBeVisible();
    await expect(readTree(page)).toBeAttached();
  });
});

test.describe("Esc on the paper writer opened from the diary (03 Esc, 11, #448)", () => {
  test("esc_on_the_diary_writer_closes_it_back_to_the_diary_without_asking_or_sending", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    const asks = countAsks(page);
    await chooseAction(page, Q1, ROW_EDIT);
    await expect(paper(page)).toHaveValue(B1);
    await replaceText(page, EDITED);
    await waitDraftSaved(page, EDITED);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    // #480: 다이어리 답은 시즌 안 화면에 있다. 연 곳(시즌 안 화면)으로 돌아간다
    await expect
      .poll(
        () => new URL(page.url()).pathname,
        "연 곳(다이어리 시즌 안 화면)으로 돌아간다",
      )
      .toBe(seasonPathOf(api, T_YEAR_END));
    await expect(diaryAnswer(page, Q1).first()).toBeVisible();
    expect(await asks()).toBe(0);
    expect(
      api.callsTo("PATCH /answers/{answer_id}"),
      "보내지 않는다",
    ).toHaveLength(0);
    expect(await deviceDraftHas(page, EDITED), "글은 기기에 남는다").toBe(true);
  });

  test("esc_on_the_diary_writer_with_no_change_closes_it_back_to_the_diary", async ({
    page,
  }) => {
    const api = await openDiary(page, { seasons: [yearEnd()] });
    await chooseAction(page, Q1, ROW_EDIT);
    await expect(paper(page)).toHaveValue(B1);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(seasonPathOf(api, T_YEAR_END));
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });
});

test.describe("Esc on the read-only writer of a closed season (03 Esc, Q-426a, #448)", () => {
  test("esc_on_the_read_only_writer_closes_it_and_leaves_the_device_draft_unchanged", async ({
    page,
  }) => {
    const api = await installBefore(page, {
      closed: false,
      mine: [{ question: 0, body: MY_Q0 }],
    });
    await openYard(page);
    await openSheet(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, DRAFT);
    await waitDraftSaved(page, DRAFT);
    // 다른 기기에서 시즌 주인이 닫았다. 다시 들어온다
    setSeasonClosed(api, true);
    await openYard(page);
    await openSheet(page);
    const before = await draftSnapshot(page);
    expect(
      Object.values(before).some((v) => v?.includes(DRAFT)),
      "쓰던 글이 기기에 있다",
    ).toBe(true);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    await pressEscInWriter(page);
    await expect(paper(page)).toHaveCount(0);
    await expect(questionSheet(page), '"닫기"와 같다: 연 곳으로').toBeVisible();
    expect(
      await draftSnapshot(page),
      "기기의 쓰던 글은 지우지도 바꾸지도 않는다",
    ).toEqual(before);
    expect(api.callsTo("PATCH /answers/{answer_id}")).toHaveLength(0);
  });
});

test.describe("Esc with a sheet over the paper writer closes only that sheet (03 Esc, #448)", () => {
  test("esc_on_the_private_confirm_sheet_closes_only_the_sheet_sends_nothing_and_keeps_the_writer", async ({
    page,
  }) => {
    const api = await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await replaceText(page, DRAFT);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(paper(page), "글쓰기는 열린 채 남는다").toBeVisible();
    await expect(paper(page)).toHaveValue(DRAFT);
    await page.waitForTimeout(800);
    await expect(paper(page)).toBeVisible();
    expect(
      api.callsTo("PATCH /answers/{answer_id}"),
      "아무것도 보내지 않는다",
    ).toHaveLength(0);
  });

  test("esc_on_the_login_sheet_over_the_writer_closes_only_the_login_sheet_and_keeps_the_text", async ({
    page,
  }) => {
    const api: BeforeApi = await installBeforeApi(page, { loggedIn: false });
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(0)).click();
    await paper(page).pressSequentially(DRAFT);
    await leaveButton(page).click();
    const login = loginSheet(page);
    await expect(login).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText(LEAVE_LINE, { exact: true })).toHaveCount(0);
    await expect(paper(page), "글쓰기로 돌아온다").toBeVisible();
    await expect(paper(page), "글 그대로").toHaveValue(DRAFT);
    await page.waitForTimeout(800);
    await expect(paper(page)).toBeVisible();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("a_second_esc_after_closing_the_private_confirm_sheet_closes_the_writer", async ({
    page,
  }) => {
    // 맨 위 것부터 하나씩: 확인 시트 → 글쓰기(바뀐 글 없음) → 질문 시트(#479, 12-22 #691 Q3-691d A)
    await installBeforeApi(page, { mine: TWO_VISIBLE });
    await openYard(page);
    await openSheet(page);
    await editRow(page, (p) => myAnswerRow(p, q(0)));
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(myAnswerTextBox(page), "글쓰기는 열린 채").toBeVisible();
    await expect(questionSheet(page)).toBeHidden();
    // 바뀐 글이 없으니 한 번 더 Esc → 글쓰기가 닫히고 질문 시트
    await page.keyboard.press("Escape");
    await expect(myAnswerTextBox(page)).toHaveCount(0);
    await expect(questionSheet(page)).toBeVisible();
    await expect(tree(page)).toBeAttached();
  });
});

test.describe("Esc while composing Korean text does not close the writer (03 Esc, #448)", () => {
  test("esc_during_hangul_composition_does_not_close_the_writer", async ({
    page,
    browserName,
  }) => {
    // Playwright로 조합 상태를 만드는 길은 Chromium CDP(Input.imeSetComposition)뿐이다. WebKit은 건너뛴다(README "모호한 점" 3)
    test.skip(
      browserName !== "chromium",
      "조합 상태는 Chromium CDP로만 만든다",
    );
    await installBeforeApi(page);
    await openYard(page);
    await openSheet(page);
    await writeRow(page, q(0)).click();
    await paper(page).pressSequentially("겨울");
    await paper(page).focus();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.imeSetComposition", {
      text: "ㄴ",
      selectionStart: 1,
      selectionEnd: 1,
    });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await expect(
      paper(page),
      "조합 중 Esc는 글쓰기를 닫지 않는다",
    ).toBeVisible();
    await expect(paper(page)).toHaveValue(/^겨울/);
  });
});

/** 로그인 시트: 로그인 시트의 한 줄이 든 dialog(04-login.md 화면 순서 1) */
function loginSheet(page: Page): Locator {
  return page.getByRole("dialog").filter({ hasText: LEAVE_LINE });
}
