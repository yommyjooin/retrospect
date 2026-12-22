// #420 W1: 나만 보는 답만 있는 사람(배포 전 데이터)의 공개 전 마당.
// 이 사람은 함께하지 않은 사람이다(12-15 #420 대표 결정 A). 그래도 로그인했으니 답 목록에서 자기 답은 받는다(answer_list_scope "mine").
// 그래서 내 답이 있는 질문 줄은 "내 답"(나만 보는 내 답 보기, #479 앞 판 "열기")이고 "쓰기"가 없다. "쓰기"가 보이면 남기기가 409 already_answered로 끝난다.
// 명세: contracts/answers.md "용어"(참여자, 나만 보는 답만 있는 계정), answer_list_scope, 시즌 요약 participants(12-15 #420),
// requirements/shared-participant.md 수용 기준·2-1·P7·부록 A-3 W1, flows 02-yard-before.md 분기표 91·103·118줄, 03-answer.md 3절 분기표 77·78줄.
// 상태는 가짜 API 준비로 만든다(fake-api.ts mine에 is_private: true만). 서버 계약상 API로는 새로 생기지 않는다.
import { expect, test } from "@playwright/test";
import { installApi, q } from "./fake-api";
import {
  expectBackInYard,
  leaveAgainLink,
  leaveButton,
  meButton,
  myAnswerRow,
  editRow,
  openSheet,
  openYard,
  paper,
  peopleTab,
  privateRow,
  questionSheet,
  questionsTab,
  saveButton,
  toast,
  toPrivateLink,
  waitingPeople,
  writeRow,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SECRET = "아무에게도 말 안 한 겨울 계획";
const OTHERS = ["몽글", "눈오리"];
const PRIVATE_ONLY = [{ question: 0, body: SECRET, is_private: true }];
const ONE_LINE = "답을 하나 남기면 함께한 사람이 보여요.";

test.describe("person with only a private answer before reveal (W1, P7)", () => {
  test("row_of_my_private_answer_shows_my_answer_chip_and_no_write_chip", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE_ONLY, others: OTHERS });
    await openYard(page);
    await openSheet(page);
    await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
    await expect(privateRow(page, q(0))).toBeVisible();
    await expect(privateRow(page, q(0))).toContainText("내 답");
    await expect(writeRow(page, q(0))).toHaveCount(0);
    await expect(myAnswerRow(page, q(0))).toHaveCount(0);
    // 답이 없는 질문 줄은 그대로 "쓰기"
    await expect(writeRow(page, q(1))).toBeVisible();
    await expect(writeRow(page, q(2))).toBeVisible();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("pressing_the_row_opens_my_private_answer_in_the_private_writer", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE_ONLY, others: OTHERS });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await expect(paper(page)).toHaveValue(SECRET);
    // 12-22 #691: 머리 "저장"은 바뀐 글이 있을 때만
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toBeVisible();
    await paper(page).press("End");
    await page.keyboard.type(".");
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(toPrivateLink(page)).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("people_tab_shows_the_one_line_of_a_person_who_has_not_joined_and_no_names", async ({
    page,
  }) => {
    await installApi(page, { mine: PRIVATE_ONLY, others: OTHERS });
    await openYard(page);
    await openSheet(page);
    await peopleTab(page).click();
    await expect(
      questionSheet(page).getByText(ONE_LINE, { exact: true }),
    ).toBeVisible();
    await expect(questionSheet(page).getByRole("listitem")).toHaveCount(0);
    for (const name of [...OTHERS, "털실"]) {
      await expect(questionSheet(page).getByText(name), name).toHaveCount(0);
    }
  });

  test("saving_the_private_answer_keeps_it_private_and_still_not_joined", async ({
    page,
  }) => {
    const api = await installApi(page, { mine: PRIVATE_ONLY, others: OTHERS });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await paper(page).fill("조금 고친 겨울 계획");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    await expectBackInYard(page);
    expect(api.mine[0]?.is_private).toBe(true);
    await expect(meButton(page, "털실")).toHaveCount(0);
    await expect(waitingPeople(page)).toHaveCount(OTHERS.length);
    await openSheet(page);
    await expect(privateRow(page, q(0))).toBeVisible();
    await expect(writeRow(page, q(0))).toHaveCount(0);
  });

  test("leaving_it_again_makes_me_a_shared_participant_with_my_front_figure", async ({
    page,
  }) => {
    // flows 02 분기표 118줄: 나만 보는 답을 다시 남겨 함께한 사람이 됨 → 눈길이 앞모습·닉네임, 나는 뒷줄 빈자리
    const api = await installApi(page, { mine: PRIVATE_ONLY, others: OTHERS });
    await openYard(page);
    await editRow(page, (p) => privateRow(p, q(0)));
    await leaveAgainLink(page).click();
    await expect(toast(page, "다시 남겼어요")).toBeVisible();
    await expectBackInYard(page);
    expect(api.mine[0]?.is_private).toBe(false);
    await expect(meButton(page, "털실")).toHaveCount(1);
    await expect(waitingPeople(page)).toHaveCount(0);
    await openSheet(page);
    await expect(myAnswerRow(page, q(0))).toBeVisible();
    await peopleTab(page).click();
    await expect(
      questionSheet(page).getByText(ONE_LINE, { exact: true }),
    ).toHaveCount(0);
    await expect(
      questionSheet(page).getByRole("listitem").filter({ hasText: "털실" }),
    ).toHaveCount(1);
  });
});
