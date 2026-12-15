// #410: 닫힌 시즌 × 공개 전 질문 시트. 답이 없는 질문 줄에 "쓰기"가 없다. "내 답"은 연다. 연 글쓰기에 "남기기"·"다시 남기기"가 없다.
// 나만 보는 답의 "저장"은 된다. 반례: 열린 시즌에서는 같은 사람에게 "쓰기"·"남기기"·"다시 남기기"가 그대로 있다.
// 명세: flows 02-yard-before.md 분기표 "닫힌 시즌: 질문 줄 오른쪽 '쓰기'가 없다. '내 답'은 연다(읽기)"(12-05 Q10-10, 12-06 2차),
// 00-common-states.md 68줄(닫힌 시즌에서 안 되는 것: 새 답, 고쳐 남기기, 다시 남기기. 되는 것: 나만 보기),
// 03-answer.md "나만 보기와 다시 남기기" 표(닫힌 시즌: 나만 보기 됨, 다시 남기기 안 됨)와 "저장"(Q-322c),
// 계약 answers.md "닫힌 시즌·보관한 질문" 6a·⑤b, seasons.md InviteSeason.closed. 17-conflicts.md C-401a.
import { expect, test, type Page } from "@playwright/test";
import { q } from "../flow-02/fake-api";
import {
  expectBackInYard,
  leaveAgainLink,
  leaveButton,
  myAnswerRow,
  openSheet,
  openYard,
  paper,
  privateRow,
  questionSheet,
  replaceText,
  saveButton,
  toast,
  toPrivateLink,
  writeRow,
} from "../flow-02/helpers";
import { expectQuestionTextShown, installBefore, patchBodies } from "./helpers";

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

/** 질문 시트를 열고, 시트와 질문 줄 셋이 정말 보이는 것을 먼저 확인한다 */
async function openSheetAndSeeRows(page: Page): Promise<void> {
  await openYard(page);
  await openSheet(page);
  for (const i of [0, 1, 2])
    await expectQuestionTextShown(questionSheet(page), q(i).text);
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
    await expect(myAnswerRow(page, q(0))).toBeVisible();
    await expect(myAnswerRow(page, q(1))).toBeVisible();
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
    await myAnswerRow(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(MY_Q0);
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
    await myAnswerRow(page, q(0)).click();
    await expect(paper(page)).toHaveValue(MY_Q0);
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
    await myAnswerRow(page, q(0)).click();
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("writer_of_my_private_answer_has_save_and_no_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    await installBefore(page, {
      closed: true,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await expect(privateRow(page, q(1))).toBeVisible();
    await privateRow(page, q(1)).click();
    await expect(paper(page)).toHaveValue(SECRET);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
  });

  test("saving_my_private_answer_in_a_closed_season_patches_body_only_and_keeps_it_private", async ({
    page,
  }) => {
    // 03 "저장": 닫힌 시즌에서도 됨(Q-322c), 계약 ⑤b가 받는 {"body"}
    const api = await installBefore(page, {
      closed: true,
      mine: READER_WITH_PRIVATE,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await privateRow(page, q(1)).click();
    await replaceText(page, "조금 고친 겨울 계획");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    await expectBackInYard(page);
    const patches = patchBodies(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["body"]).toBe("조금 고친 겨울 계획");
    expect(patches[0]?.["is_private"]).not.toBe(false);
    expect(api.mine.find((a) => a.question_id === q(1).id)?.is_private).toBe(
      true,
    );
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
          name: /, (쓰기|내 답 고치기|나만 보는 내 답 열기)$/,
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

  test("my_private_answer_opens_with_save_only_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installBefore(page, {
      closed: true,
      mine: PRIVATE_ONLY,
      others: OTHERS,
    });
    await openSheetAndSeeRows(page);
    await privateRow(page, q(0)).click();
    await expect(paper(page)).toHaveValue(SECRET);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });
});

test.describe("open season before reveal keeps writing (counterexamples for #410)", () => {
  test("rows_without_my_answer_show_write_chip_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await expect(myAnswerRow(page, q(0))).toBeVisible();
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

  test("writer_of_my_shared_answer_has_leave_button_in_an_open_season", async ({
    page,
  }) => {
    await installBefore(page, { closed: false, mine: READER, others: OTHERS });
    await openSheetAndSeeRows(page);
    await myAnswerRow(page, q(0)).click();
    await expect(paper(page)).toHaveValue(MY_Q0);
    await expect(leaveButton(page)).toBeVisible();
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
    await privateRow(page, q(1)).click();
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeVisible();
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
    await privateRow(page, q(0)).click();
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeVisible();
  });
});
