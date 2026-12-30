// #737 F4: 남기기·고쳐 저장·다시 남기기가 성공하면 글쓰기만 닫히고 연 시트("질문에 답하기", 공개 후 읽기 시트)가 그대로 보인다.
// 그 질문 줄은 "내 답"이고 초점은 그 칩(공개 후는 그 질문의 내 답 카드)이다. 마당으로 가지 않는다.
// 명세: docs/design/flows/03-answer.md 화면 순서 9, "남긴 뒤 가는 곳 (12-24 #737 F4)"(상태 이름, 남김 성공 뒤 표, 기록, 줄 바꾸기,
// 경계, 절대 일어나지 않는다), 02-yard-before.md 화면 순서·분기표 "내가 막 남겨 함께한 사람이 됨"·"내 답 미리보기 × 경계",
// 07-after-reveal.md "펼침" 표(내 답 있음·없음 × 열린 시즌), requirements/my-answer-read-edit.md "남긴 뒤 가는 곳".
// PM 판단(12-24): Q7-737d A(공개 후 읽기 시트도 같은 규칙), Q3-737b A(연출 그대로). 대표 12-24 Q3-737c B(나만 보기도 시트에 머묾, 3-7).
// 대표 원문(12-24 #737 4): "답하나 남기거나 고쳐서 저장하면 바로 마당으로 가지는데, 그렇게 하지 말고 질문에 답하기가 계속 보여야해."
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  q,
  type FakeApi as BeforeApi,
} from "../flow-02/fake-api";
import {
  openSheet,
  openYard,
  paper,
  peopleTab,
  personRow,
  questionSheet,
  questionsTab,
  tree,
} from "../flow-02/helpers";
import {
  BODY,
  installApi as installAfterApi,
  q as qAfter,
} from "../flow-03/fake-api";
import {
  answerCards,
  exactFoldRow,
  myCardWith,
  openReadSheet,
  openYard as openAfterYard,
  readSheet,
  readTree,
  unfold,
  writeLines,
} from "../flow-03/helpers";
import {
  alreadyLink,
  answerPosts,
  appendText,
  expectChanged,
  expectEditMode,
  expectReadMode,
  expectTempRow,
  installBeforeWithLogin,
  kakaoLoginFromLeave,
  leaveAgainIn,
  leaveIn,
  makeTempSaved,
  mineRow,
  newRow,
  patches,
  phoneLoginFromLeave,
  previewOf,
  privateConfirmSheet,
  privateMineRow,
  saveIn,
  tapToEdit,
  tempLoad,
  toPrivateIn,
  toastExactly,
  writer,
} from "../my-answer/helpers";
import {
  OWNER_QUESTIONS,
  focusIsIn,
  ownerQuestions,
  replaceSheet,
  seedMine,
  useQuestions,
  type ZonedQuestion,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NEW_BODY = "창밖 눈을 보며 마신 코코아";
const OLD_BODY = "뜨개질로 만든 목도리를 선물한 날";
const EDIT_TAIL = " 그리고 털장갑";

/** 대표 질문 11개 시즌(질문이 많아 시트가 스크롤된다) */
async function ownerSeason(
  page: Page,
  o: { loggedIn?: boolean } = {},
): Promise<{ api: BeforeApi; qs: ZonedQuestion[] }> {
  const api = await installBeforeApi(page, { loggedIn: o.loggedIn ?? true });
  const qs = ownerQuestions();
  useQuestions(api, qs);
  return { api, qs };
}
const nth = (qs: ZonedQuestion[], i: number): ZonedQuestion => {
  const x = qs[i];
  if (!x) throw new Error(`질문 ${i}번이 없다`);
  return x;
};

/** 시트의 스크롤 자리와 높이: 줄에서 위로 올라가 처음 만나는 스크롤 상자의 scrollTop, 시트 상자 높이 */
async function sheetPlace(
  page: Page,
  row: Locator,
): Promise<{ scrollTop: number; height: number }> {
  const scrollTop = await row.evaluate((el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (
        /(auto|scroll)/.test(s.overflowY) &&
        a.scrollHeight > a.clientHeight + 1
      )
        return a.scrollTop;
    }
    return document.scrollingElement?.scrollTop ?? 0;
  });
  const box = await questionSheet(page).boundingBox();
  return { scrollTop, height: box?.height ?? -1 };
}

/** 남김 성공 뒤 연 시트(공개 전 질문 시트)에 머문다: 글쓰기 닫힘, [질문] 칸, 그 줄 "내 답", 미리보기, 마당만 보이지 않음 */
async function expectStayedOnQuestionSheet(
  page: Page,
  row: Locator,
  body: string,
): Promise<void> {
  await expect(writer(page), "글쓰기만 닫힌다").toHaveCount(0);
  await expect(paper(page)).toHaveCount(0);
  await expect(
    questionSheet(page),
    '"질문에 답하기" 시트가 그대로 보인다',
  ).toBeVisible();
  await expect(questionsTab(page), "[질문] 칸 그대로").toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(row, '그 질문 줄은 "내 답"').toBeVisible();
  await expect(
    previewOf(questionSheet(page), body),
    "미리보기는 새 본문",
  ).toBeVisible();
  await expect
    .poll(() => focusIsIn(row), { message: '초점은 그 질문 줄의 "내 답" 칩' })
    .toBe(true);
}

test.describe("before reveal: question sheet stays after a successful leave (F4)", () => {
  test("new_answer_leave_closes_only_the_writer_and_the_row_becomes_my_answer_with_focus_on_it", async ({
    page,
  }) => {
    const { api, qs } = await ownerSeason(page);
    const x = nth(qs, 9);
    await openYard(page);
    await openSheet(page);
    const row = newRow(page, x);
    await row.scrollIntoViewIfNeeded();
    const before = await sheetPlace(page, row);
    await row.click();
    await expect(paper(page)).toBeFocused();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await expect(
      toastExactly(page, "남겼어요"),
      '토스트 "남겼어요"',
    ).toBeVisible();
    await expectStayedOnQuestionSheet(page, mineRow(page, x), NEW_BODY);
    await expect(newRow(page, x), '"쓰기"로 남지 않는다').toHaveCount(0);
    const after = await sheetPlace(page, mineRow(page, x));
    expect(
      Math.abs(after.scrollTop - before.scrollTop),
      `스크롤 자리 그대로(${before.scrollTop} → ${after.scrollTop})`,
    ).toBeLessThanOrEqual(2);
    expect(
      Math.abs(after.height - before.height),
      `시트 높이 그대로(${before.height} → ${after.height})`,
    ).toBeLessThanOrEqual(2);
    expect(answerPosts(api).map((c) => c.body)).toEqual([
      { question_id: x.id, body: NEW_BODY },
    ]);
    await expect(tree(page)).toBeAttached();
  });

  test("edit_save_of_a_visible_answer_stays_on_the_sheet_with_the_new_preview_and_focus_on_my_answer", async ({
    page,
  }) => {
    const { api, qs } = await ownerSeason(page);
    const x = nth(qs, 4);
    seedMine(api, x, OLD_BODY);
    await openYard(page);
    await openSheet(page);
    await mineRow(page, x).click();
    await expectReadMode(page, OLD_BODY);
    await tapToEdit(page);
    await appendText(page, EDIT_TAIL);
    await expectChanged(page, `${OLD_BODY}${EDIT_TAIL}`);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expectStayedOnQuestionSheet(
      page,
      mineRow(page, x),
      `${OLD_BODY}${EDIT_TAIL}`,
    );
    expect(patches(api).map((c) => c.body)).toEqual([
      { body: `${OLD_BODY}${EDIT_TAIL}` },
    ]);
  });

  test("edit_save_of_a_private_answer_stays_on_the_sheet_and_the_row_stays_private", async ({
    page,
  }) => {
    const { api, qs } = await ownerSeason(page);
    const x = nth(qs, 1);
    seedMine(api, nth(qs, 0), "보이는 다른 답");
    seedMine(api, x, OLD_BODY, true);
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, x).click();
    await expectReadMode(page, OLD_BODY);
    await tapToEdit(page);
    await appendText(page, EDIT_TAIL);
    await saveIn(page).click();
    await expect(toastExactly(page, "나만 보기로 저장했어요")).toBeVisible();
    await expectStayedOnQuestionSheet(
      page,
      privateMineRow(page, x),
      `${OLD_BODY}${EDIT_TAIL}`,
    );
    expect(patches(api).map((c) => c.body)).toEqual([
      { body: `${OLD_BODY}${EDIT_TAIL}` },
    ]);
  });

  test("leave_again_of_a_private_answer_stays_on_the_sheet_and_the_row_is_no_longer_private", async ({
    page,
  }) => {
    const { api, qs } = await ownerSeason(page);
    const x = nth(qs, 2);
    seedMine(api, nth(qs, 0), "보이는 다른 답");
    seedMine(api, x, OLD_BODY, true);
    await openYard(page);
    await openSheet(page);
    await privateMineRow(page, x).click();
    await expectReadMode(page, OLD_BODY);
    await leaveAgainIn(page).click();
    await expect(toastExactly(page, "다시 남겼어요")).toBeVisible();
    await expectStayedOnQuestionSheet(page, mineRow(page, x), OLD_BODY);
    await expect(
      privateMineRow(page, x),
      '미리보기 앞 "나만 보는 답"이 없어진다',
    ).toHaveCount(0);
    expect(
      patches(api).map((c) => (c.body as { is_private?: unknown }).is_private),
    ).toEqual([false]);
  });

  test("replace_confirmation_save_stays_on_the_sheet", async ({ page }) => {
    const EXISTING = "다른 기기에서 먼저 남긴 목도리 이야기";
    const WRITTEN = "이 기기에서 방금 쓴 털장갑 이야기";
    const api = await makeTempSaved(page, {
      written: WRITTEN,
      existing: EXISTING,
    });
    await alreadyLink(page).click();
    await expectReadMode(page, EXISTING);
    await expectTempRow(page, WRITTEN);
    await tempLoad(page).click();
    await expectChanged(page, WRITTEN);
    await saveIn(page).click();
    await expect(replaceSheet(page)).toBeVisible();
    await replaceSheet(page)
      .getByRole("button", { name: "저장", exact: true })
      .click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(replaceSheet(page), "확인 시트가 닫힌다").toHaveCount(0);
    await expectStayedOnQuestionSheet(page, mineRow(page, q(0)), WRITTEN);
    expect(patches(api).map((c) => c.body)).toEqual([{ body: WRITTEN }]);
  });

  test("first_time_visitor_phone_login_then_leave_stays_on_the_sheet_and_the_people_tab_lists_me", async ({
    page,
  }) => {
    const api = await installBeforeWithLogin(page, {
      others: ["가람", "눈오리"],
    });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(1)).click();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await phoneLoginFromLeave(page);
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expectStayedOnQuestionSheet(page, mineRow(page, q(1)), NEW_BODY);
    expect(answerPosts(api)).toHaveLength(1);
    await peopleTab(page).click();
    await expect(
      personRow(page, "털실"),
      "[함께한 사람] 칸이 목록이 된다(나)",
    ).toBeVisible();
    await expect(personRow(page, "털실")).toContainText("(나)");
    await expect(personRow(page, "가람")).toBeVisible();
  });

  test("kakao_login_then_leave_reopens_the_question_sheet_with_that_row_visible_and_focused", async ({
    page,
  }) => {
    const api = await installBeforeWithLogin(page, {});
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(2)).click();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await kakaoLoginFromLeave(page);
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expectStayedOnQuestionSheet(page, mineRow(page, q(2)), NEW_BODY);
    await expect(
      mineRow(page, q(2)),
      "그 질문 줄이 보이도록 스크롤",
    ).toBeInViewport();
    expect(answerPosts(api)).toHaveLength(1);
  });

  test("one_press_of_leave_sends_one_request", async ({ page }) => {
    // 절대 6: 한 번 누른 "남기기"로 요청이 두 번 나간다. 같은 틈에 두 번 눌러도 요청은 하나다
    const api = await installBeforeApi(page);
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).evaluate((b) => {
      (b as HTMLElement).click();
      (b as HTMLElement).click();
    });
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(questionSheet(page)).toBeVisible();
    expect(answerPosts(api)).toHaveLength(1);
  });

  test("answering_every_question_shows_no_count_remaining_number_or_done_sentence", async ({
    page,
  }) => {
    // 절대 4 / 경계 "모든 질문에 남김": 시트는 그대로, 다 했다는 문장·남은 수·개수 없음(흐름 02 질문 글에는 숫자가 없다)
    await installBeforeApi(page, {
      mine: [
        { question: 0, body: "첫째 이야기" },
        { question: 1, body: "둘째 이야기" },
      ],
    });
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(2)).click();
    await paper(page).fill("셋째 이야기");
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(questionSheet(page)).toBeVisible();
    await expect(mineRow(page, q(2))).toBeVisible();
    const text = await questionSheet(page).innerText();
    expect(text, "숫자 없음").not.toMatch(/\d/);
    expect(text, "남은 수·다 했다는 문장 없음").not.toMatch(
      /남은|다 했|모두 남겼|다 남겼|완료|모든 질문/,
    );
  });

  test("after_success_one_browser_back_closes_the_sheet_to_the_yard_and_forward_does_not_reopen_the_writer", async ({
    page,
  }) => {
    await installBeforeApi(page);
    await openYard(page);
    await openSheet(page);
    await newRow(page, q(0)).click();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(questionSheet(page)).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(
      questionSheet(page),
      "뒤로 한 번 = 연 시트가 닫힌다",
    ).toHaveCount(0);
    await expect(tree(page), "마당").toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    // 앞으로 가기: 기록이 있으면 그 이동(popstate)이 처리된 뒤 본다. 앞 기록이 없으면 아무 일도 없다
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const done = () =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          addEventListener("popstate", done, { once: true });
          history.forward();
          setTimeout(done, 1500);
        }),
    );
    await expect(
      writer(page),
      "앞으로 가기로 글쓰기가 다시 열리지 않는다",
    ).toHaveCount(0);
    await expect(paper(page)).toHaveCount(0);
  });

  test("making_my_answer_private_stays_on_the_sheet_with_the_private_preview_and_focus_on_my_answer", async ({
    page,
  }) => {
    // 3-7(12-24 대표 Q3-737c B "나만보기 해도 질문 답하기 시트에 남기"): 나만 보기 확인 시트 "나만 보기" 성공도 연 시트에 머문다
    const api = await installBeforeApi(page, {
      mine: [
        { question: 0, body: OLD_BODY },
        { question: 1, body: "보이는 다른 답" },
      ],
    });
    await openYard(page);
    await openSheet(page);
    await mineRow(page, q(0)).click();
    await expectReadMode(page, OLD_BODY);
    await toPrivateIn(page).click();
    await privateConfirmSheet(page)
      .getByRole("button", { name: "나만 보기", exact: true })
      .click();
    await expect(toastExactly(page, "이제 나만 봐요")).toBeVisible();
    await expect(privateConfirmSheet(page)).toHaveCount(0);
    await expect(writer(page), "글쓰기가 닫힌다").toHaveCount(0);
    await expect(questionSheet(page), "질문 시트에 머문다").toBeVisible();
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    const row = privateMineRow(page, q(0));
    await expect(row, '그 줄은 "내 답", 나만 보는 답').toBeVisible();
    await expect(
      row.getByText(/나만 보는 답/).first(),
      '미리보기 앞 "나만 보는 답"',
    ).toBeVisible();
    await expect
      .poll(() => focusIsIn(row), { message: '초점은 그 질문 줄 "내 답" 칩' })
      .toBe(true);
    expect(patches(api).map((c) => c.body)).toEqual([{ is_private: true }]);
    // 기록: 뒤로 한 번 = 시트가 닫히고 마당(3-9와 같은 규칙)
    await page.evaluate(() => history.back());
    await expect(questionSheet(page)).toHaveCount(0);
    await expect(tree(page)).toBeVisible();
  });
});

/** 남의 답 카드(넘겨 읽기). 글에 "(나)"가 든 내 카드는 뺀다 */
const othersCards = (p: Page) =>
  answerCards(p).filter({ hasNotText: /\(나\)/ });

test.describe("after reveal: read sheet stays after a successful leave (F4, Q7-737d A)", () => {
  async function openRead(page: Page) {
    const api = await installAfterApi(page);
    await openAfterYard(page);
    await openReadSheet(page);
    return api;
  }

  test("leaving_from_the_write_line_keeps_the_row_unfolded_with_my_new_card_on_top_and_focused", async ({
    page,
  }) => {
    const api = await openRead(page);
    const x = qAfter(2);
    await unfold(page, x);
    await expect(writeLines(page)).toHaveCount(1);
    await writeLines(page).click();
    await paper(page).fill(NEW_BODY);
    await leaveIn(page).click();
    await expect(toastExactly(page, "남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(readSheet(page), "읽기 시트에 머문다").toBeVisible();
    await expect(
      exactFoldRow(page, x, true),
      "그 줄은 펼친 채",
    ).toHaveAttribute("aria-expanded", "true");
    const mine = myCardWith(page, NEW_BODY);
    await expect(mine, "맨 위에 새 내 답 카드").toBeVisible();
    await expect(
      writeLines(page),
      '"이 질문에 답 쓰기" 줄은 없어진다',
    ).toHaveCount(0);
    if ((await othersCards(page).count()) > 0) {
      const after = await mine.evaluate(
        (m, o) =>
          !!o &&
          (m.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING) !==
            0,
        await othersCards(page).first().elementHandle(),
      );
      expect(after, "내 카드가 남의 카드보다 위").toBe(true);
    }
    await expect
      .poll(() => focusIsIn(mine), { message: "초점은 새 내 답 카드" })
      .toBe(true);
    await expect(readTree(page)).toBeAttached();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(1);
  });

  test("saving_an_edit_from_my_card_keeps_the_read_sheet_with_the_row_unfolded_and_focus_on_my_card", async ({
    page,
  }) => {
    const api = await openRead(page);
    const x = qAfter(0);
    await unfold(page, x);
    await myCardWith(page, BODY.meQ0).click();
    // #870 acceptance-change(12-27 대표): 카드는 내 답 읽기로 열린다
    await expectReadMode(page, BODY.meQ0);
    await tapToEdit(page);
    await expectEditMode(page, BODY.meQ0);
    await paper(page).fill(`${BODY.meQ0}${EDIT_TAIL}`);
    await saveIn(page).click();
    await expect(toastExactly(page, "고쳐 남겼어요")).toBeVisible();
    await expect(writer(page)).toHaveCount(0);
    await expect(readSheet(page)).toBeVisible();
    await expect(exactFoldRow(page, x, true)).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const mine = myCardWith(page, `${BODY.meQ0}${EDIT_TAIL}`);
    await expect(mine).toBeVisible();
    await expect
      .poll(() => focusIsIn(mine), { message: "초점은 그 질문의 내 답 카드" })
      .toBe(true);
    expect(
      api.callsTo("PATCH /answers/{answer_id}").map((c) => c.body),
    ).toEqual([{ body: `${BODY.meQ0}${EDIT_TAIL}` }]);
  });
});

test("owner_question_fixture_has_eleven_questions", () => {
  expect(OWNER_QUESTIONS).toHaveLength(11);
});
