// #410, #426: 닫힌 시즌 × 공개 전 질문 시트와 글쓰기. 답이 없는 질문 줄에 "쓰기"가 없다. "내 답"은 연다.
// #426(Q-426a 12-15 대표): 닫힌 시즌의 내 답 글쓰기는 보이는 답·나만 보는 답 모두 읽기 전용이다. 서버의 내 답 본문을 보인다(기기에 쓰던 글이 있어도).
// "남기기"·"저장"·"다시 남기기"가 없다. 보이는 답은 "나만 보기로 바꾸기"가 있고, 본문 없이 {"is_private": true}만 보낸다. 마지막 보이는 답이면 막힌다.
// 글쓰기를 연 사이 시즌이 닫혀 본문이 든 요청이 409 season_closed를 받으면: 토스트, 글쓰기는 읽기 전용(서버 본문), 쓰던 글은 기기에 남는다, 다시 보내지 않는다.
// 반례: 열린 시즌·다시 연 시즌에서는 같은 사람에게 "쓰기"·"남기기"·"저장"·"다시 남기기"가 그대로 있다.
// 명세: flows 02-yard-before.md 분기표 "닫힌 시즌: 질문 줄 오른쪽 '쓰기'가 없다. '내 답'은 연다(읽기)"(12-05 Q10-10, 12-06 2차),
// 00-common-states.md 68줄(닫힌 시즌에서 되는 것: 나만 보기(본문 없이). 안 되는 것: 새 답, 고쳐 남기기, 나만 보는 답의 "저장", 다시 남기기),
// 03-answer.md 3절 "닫힌 시즌 × 내 답 열기(보이는 답)·(나만 보는 답)" 줄, "고치던 중 나만 보기로 바꾸기" 줄, "글쓰기를 연 사이 시즌이 닫힘" 줄,
// "나만 보기와 다시 남기기" 표(닫힌 시즌: 나만 보기 됨(본문 없이), 다시 남기기 안 됨),
// 계약 answers.md "닫힌 시즌·보관한 질문" 6a·⑤b(#426), seasons.md InviteSeason.closed. 17-conflicts.md C-401a, C-426a·b.
// 아래 줄·닫기 이름(자리 문구)은 content-writer 몫이라 글자를 보지 않는다. "털실로 남겨요"가 없음만 본다.
import { expect, test, type Page } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import { openMyAnswerEditor } from "../flow-01/helpers";
import {
  anyStatusText,
  expectBackInYard,
  expectOnSheet,
  expectOnSheetThenBackToYard,
  leaveAgainLink,
  leaveButton,
  myAnswerRow,
  openSheet,
  openYard,
  paper,
  privateRow,
  privateSheet,
  questionSheet,
  replaceText,
  saveButton,
  toast,
  toPrivateLink,
  writeRow,
} from "../flow-02/helpers";
import {
  changeMyBodyElsewhere,
  closedMyAnswerRow,
  deviceDraftHas,
  expectQuestionTextShown,
  expectFocusStaysInsideWriter,
  expectReadOnlyBody,
  expectReadOnlyWriter,
  expectWriterShown,
  installBefore,
  leaveLine,
  patchBodies,
  readBoxText,
  setSeasonClosed,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const OTHERS = ["몽글", "눈오리"];
const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문을 열고 숨을 크게 쉬기";
const SECRET = "아무에게도 말 안 한 겨울 계획";
/** 함께한 사람: 질문 0·1에 보이는 답, 질문 2는 답 없음 */
const READER = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
/** 함께한 사람: 질문 0 보이는 답, 질문 1 나만 보는 답, 질문 2 답 없음 */
const READER_WITH_PRIVATE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: SECRET, is_private: true },
];
/** 나만 보는 답만 있는 사람(배포 전 데이터, 12-15 #420): 질문 0에 나만 보는 답 */
const PRIVATE_ONLY = [{ question: 0, body: SECRET, is_private: true }];
/** 함께한 사람: 보이는 답이 질문 0 하나뿐(마지막 보이는 답) */
const LAST_VISIBLE_READER = [{ question: 0, body: MY_Q0 }];
/** 기기에 쓰던 글(서버에 없는 글) */
const DRAFT = "기기에만 있는 고친 글";
/** 다른 기기에서 바꾼 내 답 본문(서버의 지금 본문, 처음 연 본문과 다름) */
const ELSEWHERE = "다른 기기에서 고친 새 본문";
/** 마지막 보이는 답 토스트(flows 03 82줄, P13 PM 12-15. flow-02/last-visible.e2e.ts와 같은 문장) */
const LAST_VISIBLE =
  "이 답은 바꿀 수 없어요. 이 시즌에 보이는 답이 하나는 있어야 해요.";
const PRIVATE_CONFIRM = "나만 보기";

/** 질문 시트를 열고, 시트와 질문 줄 셋이 정말 보이는 것을 먼저 확인한다 */
async function openSheetAndSeeRows(page: Page): Promise<void> {
  await openYard(page);
  await openSheet(page);
  for (const i of [0, 1, 2])
    await expectQuestionTextShown(questionSheet(page), q(i).text);
}

/** 열린 시즌의 내 답 글쓰기에 글을 쳐서 기기에 쓰던 글을 남긴다(기기 저장이 될 때까지 기다린다) */
async function typeDraft(page: Page, text: string): Promise<void> {
  await expectWriterShown(page);
  await replaceText(page, text);
  await expect
    .poll(() => deviceDraftHas(page, text), { timeout: 5_000 })
    .toBe(true);
}

/** 거절 뒤 늦게 다시 보내는 요청까지 기다린 뒤 PATCH 수를 센다 */
async function patchCountAfterWait(
  page: Page,
  api: Parameters<typeof patchBodies>[0],
): Promise<number> {
  await page.waitForTimeout(800);
  return patchBodies(api).length;
}

test.describe("closed season before reveal: question sheet of a shared participant (#410)", () => {
  test("rows_without_my_answer_have_no_write_chip_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installBefore(page, {
      closed: true,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await expect(closedMyAnswerRow(page, q(0))).toBeVisible();
    await expect(closedMyAnswerRow(page, q(1))).toBeVisible();
    // PM 판단 12-15 #426: 읽기만 하므로 "내 답 고치기" 이름이 없다
    // #479 뒤 열린 시즌 줄도 "내 답 보기"라 이름으로는 가르지 않는다(앞 판: myAnswerRow 0개)
    await expect(
      questionSheet(page).getByRole("button", { name: /, 내 답 고치기$/ }),
    ).toHaveCount(0);
    await expect(writeRow(page, q(2)), "닫힌 시즌: 쓰기 없음").toHaveCount(0);
    await expect(
      questionSheet(page).getByRole("button", { name: /, 쓰기$/ }),
    ).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("my_answer_chip_still_opens_my_answer_in_a_closed_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: true, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyBody(page, MY_Q0);
  });

  test("writer_of_my_shared_answer_has_no_leave_button_in_a_closed_season", async ({
    page,
  }) => {
    // 00 68줄: 고쳐 남기기 안 됨. 02 분기표: "내 답"은 연다(읽기)
    const api = await installBefore(page, {
      closed: true,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyBody(page, MY_Q0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    expect(patchBodies(api)).toHaveLength(0);
  });

  test("writer_of_my_shared_answer_keeps_only_me_link_in_a_closed_season", async ({
    page,
  }) => {
    // 03 "나만 보기와 다시 남기기" 표: 닫힌 시즌 나만 보기 됨(보이는 답이 둘이라 마지막 보이는 답이 아니다)
    await installBefore(page, { closed: true, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyBody(page, MY_Q0);
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("writer_of_my_private_answer_is_read_only_without_save_or_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    // #426 acceptance-change: 앞 판은 "저장"이 있다고 보았다(Q-322c). 03 "닫힌 시즌 × 내 답 열기(나만 보는 답)": 머리 버튼 없음
    const api = await installBefore(page, {
      closed: true,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await expect(privateRow(page, q(1))).toBeVisible();
    await privateRow(page, q(1)).click();
    await expectReadOnlyWriter(page, SECRET);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(leaveLine(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchBodies(api)).toHaveLength(0);
    expect(api.mine.find((a) => a.question_id === q(1).id)?.body).toBe(SECRET);
  });
});

test.describe("closed season before reveal: read only writer of my answer (#426)", () => {
  test("writer_of_my_shared_answer_is_read_only_with_the_server_body_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installBefore(page, {
      closed: true,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveLine(page), "아래 줄은 남긴다는 말이 아니다").toHaveCount(
      0,
    );
    await page.waitForTimeout(300);
    expect(patchBodies(api)).toHaveLength(0);
  });

  for (const c of [
    {
      id: "shared",
      mine: READER,
      row: myAnswerRow,
      closedRow: closedMyAnswerRow,
      i: 0,
      body: MY_Q0,
    },
    {
      id: "private",
      mine: READER_WITH_PRIVATE,
      row: privateRow,
      closedRow: privateRow,
      i: 1,
      body: SECRET,
    },
  ]) {
    test(`writer_of_my_${c.id}_answer_shows_the_server_body_not_the_device_draft_in_a_closed_season`, async ({
      page,
    }) => {
      // 03 "닫힌 시즌 × 내 답 열기": 기기에 쓰던 글이 있어도 쓰지 않는다(C-426b)
      const api = await installBefore(page, {
        closed: false,
        mine: c.mine,
        others: OTHERS,
      });
      await openSheetAndSeeRows(page);
      await openMyAnswerEditor(page, c.row(page, q(c.i)));
      await typeDraft(page, DRAFT);
      // 다른 기기에서 시즌 주인이 닫았다. 다시 들어온다
      setSeasonClosed(api, true);
      await openSheetAndSeeRows(page);
      expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 있다").toBe(
        true,
      );
      await c.closedRow(page, q(c.i)).click();
      await expectReadOnlyWriter(page, c.body);
      expect(await readBoxText(page)).not.toBe(DRAFT);
      await expect(leaveButton(page)).toHaveCount(0);
      await expect(saveButton(page)).toHaveCount(0);
      expect(patchBodies(api)).toHaveLength(0);
    });
  }

  test("make_private_in_a_closed_season_sends_only_is_private_true", async ({
    page,
  }) => {
    // 03 "닫힌 시즌 × 내 답 열기(보이는 답)": 본문 없이 나만 보기만 보낸다(⑤b가 받는 것은 {"is_private": true}뿐)
    const api = await installBefore(page, {
      closed: true,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    expect(patchBodies(api)).toEqual([{ is_private: true }]);
    const a = api.mine.find((x) => x.question_id === q(0).id);
    expect(a?.is_private).toBe(true);
    expect(a?.body).toBe(MY_Q0);
  });

  test("make_private_of_the_last_visible_answer_is_still_refused_in_a_closed_season", async ({
    page,
  }) => {
    // 대표 12-15 #426 "최소 하나는 다른 사람들에게 보여야해": 지금 규칙(#420) 그대로
    const api = await installBefore(page, {
      closed: true,
      mine: LAST_VISIBLE_READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    await toPrivateLink(page).click();
    await expect(toast(page, LAST_VISIBLE)).toBeVisible();
    await expect(privateSheet(page)).toHaveCount(0);
    await expect(toast(page, "이제 나만 봐요")).toHaveCount(0);
    expect(api.mine[0]).toMatchObject({ body: MY_Q0, is_private: false });
  });
});

test.describe("closed season before reveal: season closed while the writer is open (#426)", () => {
  test("save_of_my_shared_answer_after_the_season_closed_shows_a_toast_turns_the_writer_read_only_and_keeps_the_draft", async ({
    page,
  }) => {
    // 03 "글쓰기를 연 사이 시즌이 닫힘": 409 season_closed → 토스트, 닫힌 시즌 모양(읽기 전용, 서버 본문), 쓰던 글은 기기에 남는다
    const api = await installBefore(page, {
      closed: false,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await typeDraft(page, DRAFT);
    setSeasonClosed(api, true);
    // 12-22 #691 Q3-691a B: 고칠 때 머리 알약은 "저장"
    await saveButton(page).click();
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(await toast(page, "고쳐 남겼어요").count(), "성공 토스트 없음").toBe(
      0,
    );
    expect(patchBodies(api)).toHaveLength(1);
    expect(patchBodies(api)[0]?.["body"]).toBe(DRAFT);
    await expectReadOnlyWriter(page, MY_Q0);
    await expect(leaveButton(page)).toHaveCount(0);
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
      true,
    );
    expect(await patchCountAfterWait(page, api), "다시 보내지 않는다").toBe(1);
    expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(MY_Q0);
  });

  test("save_after_the_season_closed_shows_a_toast_turns_the_private_writer_read_only_and_keeps_the_draft", async ({
    page,
  }) => {
    const api = await installBefore(page, {
      closed: false,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, privateRow(page, q(1)));
    await typeDraft(page, DRAFT);
    setSeasonClosed(api, true);
    await saveButton(page).click();
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(
      await toast(page, "나만 보기로 저장했어요").count(),
      "성공 토스트 없음",
    ).toBe(0);
    expect(patchBodies(api)).toHaveLength(1);
    await expectReadOnlyWriter(page, SECRET);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
      true,
    );
    expect(await patchCountAfterWait(page, api), "다시 보내지 않는다").toBe(1);
    const a = api.mine.find((x) => x.question_id === q(1).id);
    expect(a).toMatchObject({ body: SECRET, is_private: true });
  });

  test("make_private_with_edited_text_after_the_season_closed_is_not_resent_without_the_body", async ({
    page,
  }) => {
    // 03 "글쓰기를 연 사이 시즌이 닫힘": 고친 글을 버리고 나만 보기만 자동으로 다시 보내지 않는다. 다시 누르면 본문 없이 된다
    const api = await installBefore(page, {
      closed: false,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await typeDraft(page, DRAFT);
    setSeasonClosed(api, true);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect.poll(() => patchBodies(api).length).toBeGreaterThan(0);
    const first = patchBodies(api)[0] ?? {};
    if (!Object.hasOwn(first, "body")) {
      // flow-02 private.e2e.ts(❓Q3-12 B)는 나만 보기에 글을 함께 보내지 않아도 된다고 본다. 그러면 본문 없는 나만 보기라 닫힌 시즌에서도 된다
      // (README "#426 모호한 점" 3). 이때도 고친 글은 서버로 가지 않는다
      expect(first).toEqual({ is_private: true });
      await expect(toast(page, "이제 나만 봐요")).toBeVisible();
      expect(api.mine.find((a) => a.question_id === q(0).id)).toMatchObject({
        body: MY_Q0,
        is_private: true,
      });
      return;
    }
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(
      await toast(page, "이제 나만 봐요").count(),
      "성공 토스트 없음",
    ).toBe(0);
    expect(first).toMatchObject({
      body: DRAFT,
      is_private: true,
    });
    await expectReadOnlyWriter(page, MY_Q0);
    expect(await patchCountAfterWait(page, api), "다시 보내지 않는다").toBe(1);
    expect(api.mine.find((a) => a.question_id === q(0).id)).toMatchObject({
      body: MY_Q0,
      is_private: false,
    });
    expect(await deviceDraftHas(page, DRAFT)).toBe(true);
    // 다시 누르면 본문 없이 나만 보기만 보낸다
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    expect(patchBodies(api)).toHaveLength(2);
    expect(patchBodies(api)[1]).toEqual({ is_private: true });
    expect(api.mine.find((a) => a.question_id === q(0).id)).toMatchObject({
      body: MY_Q0,
      is_private: true,
    });
  });
});

test.describe("closed season before reveal: person who has not joined (#410)", () => {
  for (const who of [
    { id: "logged_in", loggedIn: true },
    { id: "guest", loggedIn: false },
  ]) {
    test(`question_rows_are_text_only_without_write_chip_for_${who.id}_in_a_closed_season`, async ({
      page,
    }) => {
      const api = await installBefore(page, {
        closed: true,
        loggedIn: who.loggedIn,
        others: OTHERS,
      });
      await openSheetAndSeeRows(page);
      for (const i of [0, 1, 2])
        await expect(writeRow(page, q(i)), q(i).text).toHaveCount(0);
      await expect(
        questionSheet(page).getByRole("button", {
          name: /, (쓰기|내 답 보기|나만 보는 내 답 보기|내 답 고치기|나만 보는 내 답 열기)$/,
        }),
      ).toHaveCount(0);
      expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    });
  }
});

test.describe("closed season before reveal: person with only a private answer (#401)", () => {
  test("only_the_row_of_my_private_answer_has_my_answer_chip_in_a_closed_season", async ({
    page,
  }) => {
    await installBefore(page, {
      closed: true,
      mine: PRIVATE_ONLY,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await expect(privateRow(page, q(0))).toBeVisible();
    for (const i of [1, 2]) {
      await expect(privateRow(page, q(i)), q(i).text).toHaveCount(0);
      await expect(writeRow(page, q(i)), q(i).text).toHaveCount(0);
    }
    await expect(writeRow(page, q(0))).toHaveCount(0);
  });

  test("my_private_answer_opens_read_only_without_save_in_a_closed_season", async ({
    page,
  }) => {
    // #426 acceptance-change: 앞 판 my_private_answer_opens_with_save_only_in_a_closed_season("저장"만, Q-322c).
    // 07 "닫힌 시즌 × 나만 보는 답만 있는 사람": 칩은 남고 누르면 읽기만
    const api = await installBefore(page, {
      closed: true,
      mine: PRIVATE_ONLY,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await privateRow(page, q(0)).click();
    await expectReadOnlyWriter(page, SECRET);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    expect(patchBodies(api)).toHaveLength(0);
  });
});

test.describe("open season before reveal keeps writing (counterexamples for #410)", () => {
  test("rows_without_my_answer_show_write_chip_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await expect(myAnswerRow(page, q(0))).toBeVisible();
    // 반례(#426 칩 이름)는 #479로 없어졌다: 열린 시즌도 "{질문}, 내 답 보기"
    // #479 뒤 닫힌 시즌과 이름이 같다(앞 판: closedMyAnswerRow 0개). 가르는 것은 [고치기]
    await expect(writeRow(page, q(2))).toBeVisible();
  });

  test("person_who_has_not_joined_sees_write_chips_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, others: OTHERS });
    await openSheetAndSeeRows(page);
    for (const i of [0, 1, 2])
      await expect(writeRow(page, q(i)), q(i).text).toBeVisible();
  });

  test("writer_of_my_shared_answer_shows_the_save_pill_after_a_change_in_an_open_season", async ({
    page,
  }) => {
    // 12-22 #691: 바뀐 글이 있을 때만 머리 알약, 낱말은 "저장"(Q3-691a B)
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(saveButton(page)).toHaveCount(0);
    await replaceText(page, "고친 목도리 이야기");
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
  });

  test("writer_of_my_private_answer_has_save_and_leave_again_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, {
      closed: false,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, privateRow(page, q(1)));
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, "조금 고친 겨울 계획");
    await expect(saveButton(page)).toBeVisible();
  });

  test("person_with_only_a_private_answer_has_write_chips_and_leave_again_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, {
      closed: false,
      mine: PRIVATE_ONLY,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await expect(privateRow(page, q(0))).toBeVisible();
    await expect(writeRow(page, q(1))).toBeVisible();
    await expect(writeRow(page, q(2))).toBeVisible();
    await openMyAnswerEditor(page, privateRow(page, q(0)));
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, "조금 고친 겨울 계획");
    await expect(saveButton(page)).toBeVisible();
  });

  test("writer_of_my_shared_answer_is_editable_and_saves_an_edit_in_an_open_season", async ({
    page,
  }) => {
    // 반례(#426): 열린 시즌의 고쳐 남기기는 그대로 {"body"}
    const api = await installBefore(page, {
      closed: false,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expectWriterShown(page);
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(paper(page)).toBeEditable();
    await replaceText(page, "고친 목도리 이야기");
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    await expectOnSheetThenBackToYard(page);
    expect(patchBodies(api)).toHaveLength(1);
    expect(patchBodies(api)[0]?.["body"]).toBe("고친 목도리 이야기");
    expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(
      "고친 목도리 이야기",
    );
  });

  test("saving_my_private_answer_patches_body_in_an_open_season", async ({
    page,
  }) => {
    // 반례(#426): 열린 시즌의 나만 보는 답 "저장"은 그대로 {"body"}, 나만 보는 답으로 남는다
    const api = await installBefore(page, {
      closed: false,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, privateRow(page, q(1)));
    await expectWriterShown(page);
    await expect(paper(page)).toBeEditable();
    await replaceText(page, "조금 고친 겨울 계획");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    await expectOnSheetThenBackToYard(page);
    const patches = patchBodies(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["body"]).toBe("조금 고친 겨울 계획");
    expect(patches[0]?.["is_private"]).not.toBe(false);
    expect(api.mine.find((a) => a.question_id === q(1).id)).toMatchObject({
      body: "조금 고친 겨울 계획",
      is_private: true,
    });
  });

  test("reopened_season_writer_is_editable_again_and_saves", async ({
    page,
  }) => {
    // 반례(#426): 다시 연 시즌은 열린 시즌과 같다(계약 ⑤b "다시 열면 그다음 요청부터 200")
    const api = await installBefore(page, {
      closed: true,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await closedMyAnswerRow(page, q(0)).click();
    await expectReadOnlyWriter(page, MY_Q0);
    setSeasonClosed(api, false); // 시즌 주인이 다시 열었다. 다시 들어온다
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expectWriterShown(page);
    await expect(paper(page)).toBeEditable();
    await replaceText(page, "다시 연 시즌에서 고친 글");
    await expect(saveButton(page)).toBeVisible();
    await saveButton(page).click();
    await expect(toast(page, "고쳐 남겼어요")).toBeVisible();
    expect(api.mine.find((a) => a.question_id === q(0).id)?.body).toBe(
      "다시 연 시즌에서 고친 글",
    );
    await expectOnSheet(page);
    await openMyAnswerEditor(page, privateRow(page, q(1)));
    await expectWriterShown(page);
    await expect(paper(page)).toBeEditable();
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, "다시 연 시즌에서 고친 겨울 계획");
    await expect(saveButton(page)).toBeVisible();
  });
});

test.describe("closed season before reveal: focus moves into the read only writer (#426)", () => {
  // system.md 6절 시트 접근성 "열면 포커스는 안으로"·8절 "저절로 포커스를 주는 곳: 종이 글쓰기".
  // 닫힌 시즌 글쓰기도 대화 상자이므로 포커스가 그 안에 있다. 어느 요소인지는 보지 않는다(README 모호한 점).
  for (const c of [
    { id: "shared", mine: READER, i: 0, body: MY_Q0, row: closedMyAnswerRow },
    {
      id: "private",
      mine: READER_WITH_PRIVATE,
      i: 1,
      body: SECRET,
      row: privateRow,
    },
    {
      id: "private_only",
      mine: PRIVATE_ONLY,
      i: 0,
      body: SECRET,
      row: privateRow,
    },
  ]) {
    test(`focus_is_inside_the_writer_of_my_${c.id}_answer_and_stays_after_tab_in_a_closed_season`, async ({
      page,
    }) => {
      await installBefore(page, { closed: true, mine: c.mine, others: OTHERS });
      await openSheetAndSeeRows(page);
      await c.row(page, q(c.i)).click();
      await expectWriterShown(page);
      await expectReadOnlyBody(page, c.body);
      // #479: 글 칸은 읽기 전용 입력칸이거나 article "내 답"(expectReadOnlyBody)
      await expectFocusStaysInsideWriter(page);
    });
  }

  test("focus_is_on_the_input_of_my_shared_answer_writer_in_an_open_season", async ({
    page,
  }) => {
    // 반례: 열린 시즌은 지금처럼 입력칸에 포커스
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await openMyAnswerEditor(page, myAnswerRow(page, q(0)));
    await expectWriterShown(page);
    await expect(paper(page)).toBeFocused();
    await expectFocusStaysInsideWriter(page);
  });
});

test.describe("closed season before reveal: season closed while writing a new answer (#426)", () => {
  test("leave_of_a_new_answer_after_the_season_closed_shows_a_toast_returns_to_the_yard_and_keeps_the_draft", async ({
    page,
  }) => {
    // 03 3절 "글쓰기를 연 사이 시즌이 닫힘 × 내 답 없음(새 답 '남기기')"(PM 판단 12-15 #426):
    // 409 season_closed → 토스트, 글쓰기를 닫고 마당으로, 쓰던 글은 기기에 남는다. 다시 보내지 않는다
    const api = await installBefore(page, {
      closed: false,
      mine: READER,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await writeRow(page, q(2)).click();
    await expectWriterShown(page);
    await expect(paper(page)).toHaveValue("");
    await typeDraft(page, DRAFT);
    setSeasonClosed(api, true);
    await leaveButton(page).click();
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(await toast(page, "남겼어요").count(), "성공 토스트 없음").toBe(0);
    await expectBackInYard(page);
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
      true,
    );
    await page.waitForTimeout(800);
    expect(
      api.callsTo("POST /invites/{code}/answers"),
      "다시 보내지 않는다",
    ).toHaveLength(1);
    expect(api.mine.find((a) => a.question_id === q(2).id)).toBeUndefined();
  });
});

test.describe("closed season before reveal: body changed on another device then closed while the writer is open (#426)", () => {
  // 03 "글쓰기를 연 사이 시즌이 닫힘": 409 season_closed 뒤 "내 답을 다시 불러와" 읽기 전용 입력칸에 서버의 지금 본문을 보인다.
  // 다른 기기가 본문을 바꾼 뒤 닫아서 서버 본문 ≠ 처음 연 본문 ≠ 쓰던 글이다. 처음 본문을 그대로 두는 구현은 여기서 실패한다(QA 2차 #426)
  for (const c of [
    {
      id: "save_of_my_shared_answer",
      mine: READER,
      question: 0,
      first: MY_Q0,
      row: myAnswerRow,
      head: saveButton,
      done: "고쳐 남겼어요",
    },
    {
      id: "save_of_my_private_answer",
      mine: READER_WITH_PRIVATE,
      question: 1,
      first: SECRET,
      row: privateRow,
      head: saveButton,
      done: "나만 보기로 저장했어요",
    },
  ] as const) {
    test(`${c.id}_after_another_device_changed_the_body_and_closed_shows_the_new_server_body_read_only`, async ({
      page,
    }) => {
      const api = await installBefore(page, {
        closed: false,
        mine: [...c.mine],
        others: OTHERS,
      });
      await openSheetAndSeeRows(page);
      await openMyAnswerEditor(page, c.row(page, q(c.question)));
      await expect(paper(page)).toHaveValue(c.first);
      await typeDraft(page, DRAFT);
      changeMyBodyElsewhere(api, q(c.question).id, ELSEWHERE);
      setSeasonClosed(api, true);
      await c.head(page).click();
      await expect(anyStatusText(page).first()).toBeVisible();
      expect(await toast(page, c.done).count(), "성공 토스트 없음").toBe(0);
      await expectReadOnlyWriter(page, ELSEWHERE);
      expect(await readBoxText(page), "처음 연 본문이 아니다").not.toBe(
        c.first,
      );
      expect(await readBoxText(page), "쓰던 글이 아니다").not.toBe(DRAFT);
      await expect(c.head(page)).toHaveCount(0);
      expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
        true,
      );
      expect(await patchCountAfterWait(page, api), "다시 보내지 않는다").toBe(
        1,
      );
      expect(
        api.mine.find((a) => a.question_id === q(c.question).id)?.body,
      ).toBe(ELSEWHERE);
    });
  }
});
