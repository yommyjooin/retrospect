// #410, #401, #426: 닫힌 시즌 × 공개 후 읽기 시트와 글쓰기.
// - 함께한 사람(읽는 사람): #714(12-22)부터 칩이 없다. 펼친 줄에 "이 질문에 답 쓰기" 줄이 없고(닫힌 시즌), 맨 위 내 카드는 연다. 글쓰기는 읽기 전용이고 서버의 내 답 본문을 보인다(#426).
//   "남기기"·"저장"·"다시 남기기"가 없다. 보이는 답의 "나만 보기로 바꾸기"는 있고 본문 없이 {"is_private": true}만 보낸다.
// - 함께하지 않은 사람(로그인함·처음 온 사람): 질문 줄은 글자만, "쓰기"가 없다. 공개일 질문 카드는 문장만.
// - 나만 보는 답만 있는 사람(배포 전 데이터, #401): 내 답이 있는 질문 줄에만 "내 답" 칩. 누르면 내 나만 보는 답이 읽기만 하는 모양으로 열린다(#426).
//   "저장"·"다시 남기기"·"쓰기"는 없다. 답이 없는 질문 줄은 글자만. 공개일 질문 카드는 문장만.
// - 글쓰기를 연 사이 시즌이 닫히면: 토스트, 읽기 전용(서버 본문), 쓰던 글은 기기에, 다시 보내지 않는다(#426).
// - 반례: 열린 시즌·다시 연 시즌에서는 같은 사람들에게 "쓰기"·"남기기"·"저장"·"다시 남기기"가 그대로 있다.
// 명세: flows 07-after-reveal.md "누가 읽나" 표(남기기 열), "함께하지 않은 사람의 읽기 시트" 표의 "닫힌 시즌"·"닫힌 시즌 × 나만 보는 답만 있는 사람"
// 줄(12-15 대표 #401 "ㅇㅇ", #426 Q-426a), 02-yard-before.md 분기표 "닫힌 시즌", 00-common-states.md 68줄,
// 03-answer.md 3절 "닫힌 시즌 × 내 답 열기" 두 줄·"글쓰기를 연 사이 시즌이 닫힘" 줄·"나만 보기와 다시 남기기",
// 계약 answers.md 6a·⑤b(#426), seasons.md InviteSeason.closed, requirements/shared-participant.md 166줄. 17-conflicts.md C-401a, C-426a·b.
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
import { anyStatusText, openMyAnswerEditor } from "../flow-01/helpers";
import {
  leaveAgainLink,
  exactFoldRow,
  leaveButton,
  myAnswerChip,
  myCardWith,
  openMyCardEditor,
  openReadSheet,
  openWriteLine,
  openYard,
  outsiderTree,
  paper,
  privateChip,
  privateSheet,
  readSheet,
  readTree,
  replaceText,
  revealCard,
  saveButton,
  toast,
  toPrivateLink,
  unfold,
  writeChip,
  writeLines,
} from "../flow-03/helpers";
import {
  changeMyBodyElsewhere,
  closedMyAnswerChip,
  deviceDraftHas,
  expectQuestionTextShown,
  expectFocusStaysInsideWriter,
  expectReadOnlyBody,
  expectReadOnlyWriter,
  expectWriterShown,
  installAfter,
  leaveLine,
  patchBodies,
  readBoxText,
  setSeasonClosed,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const ALL: Question[] = [q(0), q(1), q(2), REVEAL_QUESTION];
const SECRET = "털실만 아는 겨울 계획";
/** 기기에 쓰던 글(서버에 없는 글) */
const DRAFT = "기기에만 있는 고친 글";
/** 다른 기기에서 바꾼 내 답 본문(서버의 지금 본문, 처음 연 본문과 다름) */
const ELSEWHERE = "다른 기기에서 고친 새 본문";
const PRIVATE_CONFIRM = "나만 보기";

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
    name: /, (쓰기|내 답 보기|나만 보는 내 답 보기|내 답 고치기|나만 보는 내 답 열기)$/,
  });

/** #714: 읽는 사람이 질문 줄을 펼쳐 맨 위 내 카드를 누른다(07 "펼침" 표). 열린 시즌이면 내 답 읽기(#870), 닫힌 시즌이면 읽기 전용 */
async function pressMyCard(
  page: Page,
  x: Question,
  body: string,
): Promise<void> {
  await unfold(page, x);
  await myCardWith(page, body).click();
}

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
  test("rows_and_reveal_card_have_no_chip_and_no_write_line_for_a_reader_in_a_closed_season", async ({
    page,
  }) => {
    // #714 acceptance-change: 앞 판 rows_and_reveal_card_have_no_write_chip_for_a_reader_in_a_closed_season("내 답 보기" 칩 있음)
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await expect(exactFoldRow(page, q(0), true)).toBeVisible();
    await expect(exactFoldRow(page, q(1), true)).toBeVisible();
    await expect(anyChip(page)).toHaveCount(0);
    await unfold(page, q(2));
    await expect(writeLines(page), "답 없는 질문 줄").toHaveCount(0);
    await unfold(page, REVEAL_QUESTION);
    await expect(writeLines(page), "공개일 질문 카드").toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("my_answer_chip_opens_my_answer_without_leave_or_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await pressMyCard(page, q(0), BODY.meQ0);
    await expectReadOnlyBody(page, BODY.meQ0);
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
    await pressMyCard(page, q(0), BODY.meQ0);
    await expectReadOnlyBody(page, BODY.meQ0);
    await expect(toPrivateLink(page)).toBeVisible();
  });

  test("my_private_answer_opens_read_only_without_save_or_leave_again_in_a_closed_season", async ({
    page,
  }) => {
    // #426 acceptance-change: 앞 판 my_private_answer_opens_with_save_and_no_leave_again_in_a_closed_season("저장" 있음, Q-322c)
    const api = await installAfter(page, {
      closed: true,
      seeds: readerWithPrivateQ1(),
    });
    await openAndSeeRows(page, readTree);
    await pressMyCard(page, q(1), BODY.meQ1);
    await expectReadOnlyWriter(page, BODY.meQ1);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(patchBodies(api)).toHaveLength(0);
  });

  test("my_shared_answer_writer_is_read_only_with_the_server_body_in_a_closed_season", async ({
    page,
  }) => {
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await pressMyCard(page, q(0), BODY.meQ0);
    await expectReadOnlyWriter(page, BODY.meQ0);
    await expect(leaveButton(page)).toHaveCount(0);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveLine(page), "아래 줄은 남긴다는 말이 아니다").toHaveCount(
      0,
    );
    await page.waitForTimeout(300);
    expect(patchBodies(api)).toHaveLength(0);
  });

  test("my_shared_answer_writer_shows_the_server_body_not_the_device_draft_in_a_closed_season", async ({
    page,
  }) => {
    // 03 "닫힌 시즌 × 내 답 열기": 기기에 쓰던 글이 있어도 쓰지 않는다(C-426b)
    const api = await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expectWriterShown(page);
    await replaceText(page, DRAFT);
    await expect
      .poll(() => deviceDraftHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    setSeasonClosed(api, true); // 다른 기기에서 시즌 주인이 닫았다. 다시 들어온다
    await openAndSeeRows(page, readTree);
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 있다").toBe(
      true,
    );
    await pressMyCard(page, q(0), BODY.meQ0);
    await expectReadOnlyWriter(page, BODY.meQ0);
    expect(await readBoxText(page)).not.toBe(DRAFT);
    expect(patchBodies(api)).toHaveLength(0);
  });

  test("make_private_after_reveal_in_a_closed_season_sends_only_is_private_true", async ({
    page,
  }) => {
    // 털실은 보이는 답이 둘이라 질문 0이 마지막 보이는 답이 아니다
    const api = await installAfter(page, { closed: true });
    await openAndSeeRows(page, readTree);
    await pressMyCard(page, q(0), BODY.meQ0);
    await expectReadOnlyWriter(page, BODY.meQ0);
    await toPrivateLink(page).click();
    await expect(privateSheet(page)).toBeVisible();
    await privateSheet(page)
      .getByRole("button", { name: PRIVATE_CONFIRM, exact: true })
      .click();
    await expect(toast(page, "이제 나만 봐요")).toBeVisible();
    expect(patchBodies(api)).toEqual([{ is_private: true }]);
    const mine = api.answers.find(
      (a) => a.by === ME && a.question_id === q(0).id,
    );
    expect(mine).toMatchObject({ body: BODY.meQ0, is_private: true });
  });

  test("save_after_the_season_closed_after_reveal_shows_a_toast_turns_read_only_and_keeps_the_draft", async ({
    page,
  }) => {
    // 03 "글쓰기를 연 사이 시즌이 닫힘"
    const api = await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expectWriterShown(page);
    await replaceText(page, DRAFT);
    await expect
      .poll(() => deviceDraftHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    setSeasonClosed(api, true);
    // 12-22 #691 Q3-691a B: 고칠 때 머리 알약은 "저장"
    await saveButton(page).click();
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(await toast(page, "고쳐 남겼어요").count(), "성공 토스트 없음").toBe(
      0,
    );
    await expectReadOnlyWriter(page, BODY.meQ0);
    await expect(leaveButton(page)).toHaveCount(0);
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
      true,
    );
    await page.waitForTimeout(800);
    expect(patchBodies(api), "다시 보내지 않는다").toHaveLength(1);
    const mine = api.answers.find(
      (a) => a.by === ME && a.question_id === q(0).id,
    );
    expect(mine?.body).toBe(BODY.meQ0);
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
    await expect(closedMyAnswerChip(page, q(0))).toHaveCount(0);
  });

  test("reveal_card_is_sentence_only_for_a_person_with_only_a_private_answer_in_a_closed_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: true, seeds: privateOnlyMe() });
    await openAndSeeRows(page, outsiderTree);
    await expect(revealCard(page).getByRole("button")).toHaveCount(0);
  });

  test("my_answer_chip_opens_my_private_answer_read_only_in_a_closed_season", async ({
    page,
  }) => {
    // #426 acceptance-change: 앞 판 my_answer_chip_opens_my_private_answer_with_save_only_in_a_closed_season("저장"만)과
    // saving_in_a_closed_season_patches_body_only_and_my_answer_stays_private(저장이 {"body"}를 보냄)를 이 테스트로 바꿨다.
    // 07 "닫힌 시즌 × 나만 보는 답만 있는 사람": 칩은 남고, 누르면 읽기만(서버 본문, 머리 버튼 없음)
    const api = await installAfter(page, {
      closed: true,
      seeds: privateOnlyMe(),
    });
    await openAndSeeRows(page, outsiderTree);
    await privateChip(page, q(0)).click();
    await expectReadOnlyWriter(page, SECRET);
    await expect(saveButton(page)).toHaveCount(0);
    await expect(leaveAgainLink(page)).toHaveCount(0);
    await expect(leaveButton(page)).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
    expect(patchBodies(api)).toHaveLength(0);
    const mine = api.answers.find(
      (a) => a.by === ME && a.question_id === q(0).id,
    );
    expect(mine).toMatchObject({ body: SECRET, is_private: true });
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
  test("reader_sees_the_write_line_on_rows_without_my_answer_and_on_reveal_card_in_an_open_season", async ({
    page,
  }) => {
    // #714 acceptance-change: 앞 판 reader_sees_write_chip_on_rows_without_my_answer_and_on_reveal_card_in_an_open_season
    await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await unfold(page, q(2));
    await expect(writeLines(page)).toHaveCount(1);
    await unfold(page, REVEAL_QUESTION);
    await expect(writeLines(page)).toHaveCount(2);
    const reveal = revealCard(page).getByRole("button", {
      name: /이 질문에 답 쓰기/,
    });
    await reveal.scrollIntoViewIfNeeded();
    await expect(reveal).toBeVisible();
  });

  test("reader_writer_of_my_shared_answer_shows_the_save_pill_after_a_change_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    // 반례(#426 칩 이름)는 #479로 없어졌다: 열린 시즌도 "{질문}, 내 답 보기". 가르는 것은 글 칸을 눌러 고칠 수 있는지(12-22 #691)
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expect(paper(page)).toHaveValue(BODY.meQ0);
    await expect(saveButton(page)).toHaveCount(0);
    await replaceText(page, DRAFT);
    await expect(saveButton(page)).toBeVisible();
    await expect(leaveButton(page)).toHaveCount(0);
  });

  test("reader_writer_of_my_private_answer_has_save_and_leave_again_in_an_open_season", async ({
    page,
  }) => {
    await installAfter(page, { closed: false, seeds: readerWithPrivateQ1() });
    await openAndSeeRows(page, readTree);
    await openMyCardEditor(page, q(1), BODY.meQ1);
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, DRAFT);
    await expect(saveButton(page)).toBeVisible();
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
    await openMyAnswerEditor(page, privateChip(page, q(0)));
    await expect(paper(page)).toHaveValue(SECRET);
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, DRAFT);
    await expect(saveButton(page)).toBeVisible();
  });

  test("reader_can_still_save_a_private_answer_in_an_open_season", async ({
    page,
  }) => {
    // 반례(#426): 열린 시즌 공개 후의 "저장"은 그대로 {"body"}
    const api = await installAfter(page, {
      closed: false,
      seeds: readerWithPrivateQ1(),
    });
    await openAndSeeRows(page, readTree);
    await openMyCardEditor(page, q(1), BODY.meQ1);
    await expectWriterShown(page);
    await expect(paper(page)).toBeEditable();
    await replaceText(page, "조금 고친 겨울 계획");
    await saveButton(page).click();
    await expect(toast(page, "나만 보기로 저장했어요")).toBeVisible();
    const patches = patchBodies(api);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.["body"]).toBe("조금 고친 겨울 계획");
    expect(patches[0]?.["is_private"]).not.toBe(false);
    const mine = api.answers.find(
      (a) => a.by === ME && a.question_id === q(1).id,
    );
    expect(mine).toMatchObject({
      body: "조금 고친 겨울 계획",
      is_private: true,
    });
  });

  test("reopened_season_after_reveal_lets_a_person_with_only_a_private_answer_save_again", async ({
    page,
  }) => {
    // 반례(#426): 다시 연 시즌은 열린 시즌과 같다
    const api = await installAfter(page, {
      closed: true,
      seeds: privateOnlyMe(),
    });
    await openAndSeeRows(page, outsiderTree);
    await privateChip(page, q(0)).click();
    await expectReadOnlyWriter(page, SECRET);
    setSeasonClosed(api, false); // 시즌 주인이 다시 열었다. 다시 들어온다
    await openAndSeeRows(page, outsiderTree);
    await openMyAnswerEditor(page, privateChip(page, q(0)));
    await expectWriterShown(page);
    await expect(paper(page)).toBeEditable();
    await expect(leaveAgainLink(page)).toBeVisible();
    await replaceText(page, DRAFT);
    await expect(saveButton(page)).toBeVisible();
  });
});

test.describe("closed season after reveal: focus moves into the read only writer (#426)", () => {
  // system.md 6절 시트 접근성 "열면 포커스는 안으로"·8절 "저절로 포커스를 주는 곳: 종이 글쓰기".
  // 어느 요소인지는 보지 않는다(README 모호한 점)
  for (const c of [
    {
      id: "shared",
      seeds: standardSeeds,
      tree: readTree,
      open: (p: Page) => pressMyCard(p, q(0), BODY.meQ0),
      body: BODY.meQ0,
    },
    {
      id: "private",
      seeds: readerWithPrivateQ1,
      tree: readTree,
      open: (p: Page) => pressMyCard(p, q(1), BODY.meQ1),
      body: BODY.meQ1,
    },
    {
      id: "private_only",
      seeds: privateOnlyMe,
      tree: outsiderTree,
      open: (p: Page) => privateChip(p, q(0)).click(),
      body: SECRET,
    },
  ]) {
    test(`focus_is_inside_the_writer_of_my_${c.id}_answer_and_stays_after_tab_after_reveal_in_a_closed_season`, async ({
      page,
    }) => {
      await installAfter(page, { closed: true, seeds: c.seeds() });
      await openAndSeeRows(page, c.tree);
      await c.open(page);
      await expectWriterShown(page);
      await expectReadOnlyBody(page, c.body);
      await expectFocusStaysInsideWriter(page);
    });
  }

  test("focus_is_on_the_input_of_my_shared_answer_writer_after_reveal_in_an_open_season", async ({
    page,
  }) => {
    // 반례: 열린 시즌은 지금처럼 입력칸에 포커스
    await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expectWriterShown(page);
    await expect(paper(page)).toBeFocused();
    await expectFocusStaysInsideWriter(page);
  });
});

test.describe("closed season after reveal: season closed while writing a new answer (#426)", () => {
  test("leave_of_a_new_answer_after_the_season_closed_after_reveal_shows_a_toast_returns_to_the_yard_and_keeps_the_draft", async ({
    page,
  }) => {
    // 03 3절 "글쓰기를 연 사이 시즌이 닫힘 × 내 답 없음(새 답 '남기기')"(PM 판단 12-15 #426)
    const api = await installAfter(page, { closed: false });
    await openAndSeeRows(page, readTree);
    await openWriteLine(page, q(2));
    await expectWriterShown(page);
    await expect(paper(page)).toHaveValue("");
    await replaceText(page, DRAFT);
    await expect
      .poll(() => deviceDraftHas(page, DRAFT), { timeout: 5_000 })
      .toBe(true);
    setSeasonClosed(api, true);
    await leaveButton(page).click();
    await expect(anyStatusText(page).first()).toBeVisible();
    expect(await toast(page, "남겼어요").count(), "성공 토스트 없음").toBe(0);
    // 마당으로 돌아간다: 글쓰기·읽기 시트가 닫히고 트리가 보인다
    await expect(paper(page)).toBeHidden();
    await expect(readSheet(page)).toBeHidden();
    await expect(readTree(page)).toBeVisible();
    expect(await deviceDraftHas(page, DRAFT), "쓰던 글은 기기에 남는다").toBe(
      true,
    );
    await page.waitForTimeout(800);
    expect(
      api.callsTo("POST /invites/{code}/answers"),
      "다시 보내지 않는다",
    ).toHaveLength(1);
  });
});

test.describe("closed season after reveal: body changed on another device then closed while the writer is open (#426)", () => {
  // 03 "글쓰기를 연 사이 시즌이 닫힘": 409 뒤 읽기 전용 입력칸 = 서버의 지금 본문(다른 기기가 바꾼 것). 처음 본문도 쓰던 글도 아니다(QA 2차 #426)
  for (const c of [
    {
      id: "save_of_my_shared_answer",
      seeds: undefined,
      question: 0,
      first: BODY.meQ0,
      head: saveButton,
      done: "고쳐 남겼어요",
    },
    {
      id: "save_of_my_private_answer",
      seeds: readerWithPrivateQ1,
      question: 1,
      first: BODY.meQ1,
      head: saveButton,
      done: "나만 보기로 저장했어요",
    },
  ] as const) {
    test(`${c.id}_after_reveal_after_another_device_changed_the_body_and_closed_shows_the_new_server_body_read_only`, async ({
      page,
    }) => {
      const api = await installAfter(page, {
        closed: false,
        ...(c.seeds ? { seeds: c.seeds() } : {}),
      });
      await openAndSeeRows(page, readTree);
      await openMyCardEditor(page, q(c.question), c.first);
      await expect(paper(page)).toHaveValue(c.first);
      await expectWriterShown(page);
      await replaceText(page, DRAFT);
      await expect
        .poll(() => deviceDraftHas(page, DRAFT), { timeout: 5_000 })
        .toBe(true);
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
      await page.waitForTimeout(800);
      expect(patchBodies(api), "다시 보내지 않는다").toHaveLength(1);
      const mine = api.answers.find(
        (a) => a.by === ME && a.question_id === q(c.question).id,
      );
      expect(mine?.body).toBe(ELSEWHERE);
    });
  }
});
