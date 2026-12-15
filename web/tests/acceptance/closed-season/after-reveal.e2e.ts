// #410, #401: 닫힌 시즌 × 공개 후 읽기 시트.
// - 함께한 사람(읽는 사람): 질문 줄·공개일 질문 카드에 "쓰기"가 없다. "내 답"은 연다. 글쓰기에 "남기기"·"다시 남기기"가 없다. 나만 보는 답은 "저장"이 된다.
// - 함께하지 않은 사람(로그인함·처음 온 사람): 질문 줄은 글자만, "쓰기"가 없다. 공개일 질문 카드는 문장만.
// - 나만 보는 답만 있는 사람(배포 전 데이터, #401): 내 답이 있는 질문 줄에만 "내 답" 칩. 누르면 내 나만 보는 답. "저장"만 되고
//   "다시 남기기"·"쓰기"는 없다. 답이 없는 질문 줄은 글자만. 공개일 질문 카드는 문장만.
// - 반례: 열린 시즌에서는 같은 사람들에게 "쓰기"·"남기기"·"다시 남기기"가 그대로 있다.
// 명세: flows 07-after-reveal.md "누가 읽나" 표(남기기 열), "함께하지 않은 사람의 읽기 시트" 표의 "닫힌 시즌"·"닫힌 시즌 × 나만 보는 답만 있는 사람"
// 줄(12-15 대표 #401 "ㅇㅇ"), 02-yard-before.md 분기표 "닫힌 시즌", 00-common-states.md 68줄, 03-answer.md "나만 보기와 다시 남기기",
// 계약 answers.md 6a·⑤b, seasons.md InviteSeason.closed, requirements/shared-participant.md 166줄. 17-conflicts.md C-401a.
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  PRIVATE_BODIES_OF_OTHERS,
  q,
  REVEAL_QUESTION,
  seedsWithoutMe,
  standardSeeds,
  type Question,
  type Seed,
} from "../flow-03/fake-api";
import {
  leaveAgainLink,
  leaveButton,
  myAnswerChip,
  openReadSheet,
  openYard,
  outsiderTree,
  paper,
  privateChip,
  readSheet,
  readTree,
  replaceText,
  revealCard,
  saveButton,
  toast,
  toPrivateLink,
  writeChip,
} from "../flow-03/helpers";
import { expectQuestionTextShown, installAfter, patchBodies } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const ALL: Question[] = [q(0), q(1), q(2), REVEAL_QUESTION];
const SECRET = "털실만 아는 겨울 계획";

/** 함께한 사람 + 질문 1의 내 답을 나만 보는 답으로(질문 0은 보이는 답) */
function readerWithPrivateQ1(): Seed[] {
  return standardSeeds().map((s) =>
    s.by === ME && s.q === 1 ? { ...s, private: true } : s,
  );
}

/** 나만 보는 답만 있는 나(배포 전 데이터, 12-15 #420): 질문 0에만 나만 보는 답 */
function privateOnlyMe(): Seed[] {
  return [
    ...seedsWithoutMe(),
    { by: ME, q: 0, body: SECRET, at: "2026-12-02T01:00:00Z", private: true },
  ];
}

/** 질문 줄 오른쪽 칩 아무것(흐름 02 이름 셋) */
const anyChip = (p: Page) =>
  readSheet(p).getByRole("button", {
    name: /, (쓰기|내 답 고치기|나만 보는 내 답 열기)$/,
  });

/** 마당을 열고 읽기 시트를 연 뒤, 질문 글 넷(공개일 질문 포함)이 정말 보이는 것을 먼저 확인한다 */
async function openAndSeeRows(
  page: Page,
  tree: typeof readTree,
): Promise<void> {
  await openYard(page, tree);
  await openReadSheet(page, tree);
  for (const x of [q(0), q(1), q(2)])
    await expectQuestionTextShown(readSheet(page), x.text);
  await expectQuestionTextShown(revealCard(page), REVEAL_QUESTION.text);
}

test.describe("closed season after reveal: read sheet of a shared participant (#410)", () => {
  test("rows_and_reveal_card_have_no_write_chip_for_a_reader_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await expect(myAnswerChip(page, q(0))).toBeVisible();
    await expect(myAnswerChip(page, q(1))).toBeVisible();
    await expect(writeChip(page, q(2)), "답 없는 질문 줄").toHaveCount(0);
    await expect(
      writeChip(page, REVEAL_QUESTION),
      "공개일 질문 카드",
    ).toHaveCount(0);
    await expect(
      readSheet(page).getByRole("button", { name: /, 쓰기$/ }),
    ).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("my_answer_chip_opens_my_answer_without_leave_or_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await myAnswerChip(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(BODY.meQ0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    expect(patchBodies(api)).toHaveLength(0);
  });

  test("my_shared_answer_writer_keeps_only_me_link_in_a_closed_season", async ({
    page,
  }) => {
    // 03 표: 닫힌 시즌 나만 보기 됨(털실은 보이는 답이 둘이라 마지막 보이는 답이 아니다)
    await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await myAnswerChip(page, q(0)).click();
    await expect(paper(page)).toHaveValue(BODY.meQ0);
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("my_private_answer_opens_with_save_and_no_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: true, seeds: readerWithPrivateQ1() });
    await openAndSeeRows(page, readTree);
    await privateChip(page, q(1)).click();
    await expect(paper(page)).toHaveValue(BODY.meQ1);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
  });
});

test.describe("closed season after reveal: person who has not joined (#410)", () => {
  for (const who of [
    { id: "logged_in", loggedIn: true },
    { id: "guest", loggedIn: false },
  ]) {
    test(`rows_are_text_only_and_reveal_card_is_sentence_only_for_${who.id}_in_a_closed_season`, async ({
      page,
    }) => {
      const api = await installAfter(page, {
        closed: true,
        loggedIn: who.loggedIn,
        seeds: seedsWithoutMe(),
      });
      await openAndSeeRows(page, outsiderTree);
      for (const x of ALL)
        await expect(writeChip(page, x), x.text).toHaveCount(0);
      await expect(anyChip(page)).toHaveCount(0);
      await expect(revealCard(page).getByRole("button")).toHaveCount(0);
      expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    });
  }
});

test.describe("closed season after reveal: person with only a private answer (#401)", () => {
  test("only_the_row_with_my_private_answer_has_my_answer_chip_in_a_closed_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: true, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    await expect(privateChip(page, q(0))).toBeVisible();
    await expect(privateChip(page, q(0))).toContainText("내 답");
    await expect(anyChip(page), "칩은 하나뿐").toHaveCount(1);
    for (const x of ALL)
      await expect(writeChip(page, x), x.text).toHaveCount(0);
    for (const x of [q(1), q(2)])
      await expect(privateChip(page, x), x.text).toHaveCount(0);
    await expect(myAnswerChip(page, q(0))).toHaveCount(0);
  });

  test("reveal_card_is_sentence_only_for_a_person_with_only_a_private_answer_in_a_closed_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: true, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    await expect(revealCard(page).getByRole("button")).toHaveCount(0);
  });

  test("my_answer_chip_opens_my_private_answer_with_save_only_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installAfter(page, {
      closed: true,
      seeds: privateOnlyMe(),
    });
    await openAndSeeRows(page, outsiderTree);
    await privateChip(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(paper(page)).toHaveValue(SECRET);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("saving_in_a_closed_season_patches_body_only_and_my_answer_stays_private", async ({
    page,
  }) => {
    const api = await installAfter(page, {
      closed: true,
      seeds: privateOnlyMe(),
    });
    await openAndSeeRows(page, outsiderTree);
    await privateChip(page, q(0)).click();
    await replaceText(page, "조금 고친 겨울 계획");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    const patches = patchBodies(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["body"]).toBe("조금 고친 겨울 계획");
    expect(patches[0]?.["is_private"]).not.toBe(false);
    const mine = api.answers.find(
      (a) => a.by === ME && a.question_id === q(0).id,
    );
    expect(mine?.is_private).toBe(true);
    expect(mine?.body).toBe("조금 고친 겨울 계획");
  });

  test("person_with_only_a_private_answer_sees_no_other_answer_body_in_a_closed_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: true, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    const text = await page.locator("body").innerText();
    for (const body of [
      BODY.skyQ0,
      BODY.garamQ0,
      BODY.duckQ0,
      ...PRIVATE_BODIES_OF_OTHERS,
    ]) {
      expect(text, body).not.toContain(body);
    }
  });
});

test.describe("open season after reveal keeps writing (counterexamples for #410, #401)", () => {
  test("reader_sees_write_chip_on_rows_without_my_answer_and_on_reveal_card_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await expect(writeChip(page, q(2))).toBeVisible();
    await writeChip(page, REVEAL_QUESTION).scrollIntoViewIfNeeded();
    await expect(writeChip(page, REVEAL_QUESTION)).toBeVisible();
  });

  test("reader_writer_of_my_shared_answer_has_leave_button_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await myAnswerChip(page, q(0)).click();
    await expect(paper(page)).toHaveValue(BODY.meQ0);
    await expect(leaveButton(page)).toBeVisible();
  });

  test("reader_writer_of_my_private_answer_has_save_and_leave_again_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false, seeds: readerWithPrivateQ1() });
    await openAndSeeRows(page, readTree);
    await privateChip(page, q(1)).click();
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeVisible();
  });

  test("person_who_has_not_joined_sees_write_chips_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false, seeds: seedsWithoutMe() });
    await openAndSeeRows(page, outsiderTree);
    for (const x of [q(0), q(1), q(2)])
      await expect(writeChip(page, x), x.text).toBeVisible();
  });

  test("person_with_only_a_private_answer_sees_my_answer_chip_and_write_chips_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    await expect(privateChip(page, q(0))).toBeVisible();
    await expect(writeChip(page, q(0))).toHaveCount(0);
    await expect(writeChip(page, q(1))).toBeVisible();
    await expect(writeChip(page, q(2))).toBeVisible();
  });

  test("person_with_only_a_private_answer_can_leave_it_again_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    await privateChip(page, q(0)).click();
    await expect(paper(page)).toHaveValue(SECRET);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveAgainLink(page)).toBeVisible();
  });
});
