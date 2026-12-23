// 함께하지 않은 사람(시안 2-3·2-4·3-7·3-8·6-6): 공개 후 마당은 연출 없이 무작위 얼굴 장식("얼굴 장식"), 누르면 말풍선 한 줄,
// 트리 → 질문만 있는 읽기 시트(맨 위 한 줄 + "쓰기", 공개일 질문 카드는 문장만, 연출 다시 보기 없음), [함께한 사람]은 한 줄 + 초대,
// 쓰기는 로그인 없이(처음 온 사람은 "남길 때 로그인해요", 남기기에서 로그인 시트), 하나 남기면 함께한 사람이 되어 읽는다.
// 남긴 직후 연출(6-2A–6-2C)은 ③ 몫이다. 여기서는 이미 연출 본 기록이 있는 계정(viewer.reveal_seen: true, 공개 후 답을 모두 지운 뒤에도
// 기록은 남는다 — answers 계약)으로 "남김 → 마당 + 토스트 → 읽기"만 본다(flows 6 "이미 본 사람이 공개 후 새 답을 남김").
// 명세: design/current/flow-03-reveal.md 2-3·2-4·2-5·3-7·3-8·6-6·"기존 시안과 다른 점"(2-3·2-4·2-5, 3-7)·"원칙 점검", flow-03-reveal.html,
// docs/design/flows.md 0-1·6절 연출 분기표·7절(누가 읽나, 함께하지 않은 사람의 읽기 시트, 분기표), 계약 answers.md "공개 후 처음 남기기".
import { expect, test, type Page } from "@playwright/test";
import {
  BODY,
  ME,
  REVEAL_QUESTION,
  ROSTER_OTHERS,
  SEEN_AT,
  installApi,
  q,
  seedsWithoutMe,
} from "./fake-api";
import {
  ANON_LINE,
  OUTSIDER_LEAD,
  PEOPLE_BEFORE,
  REPLAY,
  RQ_BUBBLE,
  allTextAndLabels,
  anonBubble,
  answerCard,
  answerCards,
  anyNameTag,
  anyStatusTextWithin,
  backButton,
  closeReadSheet,
  faceOrnaments,
  foldRow,
  inviteButtons,
  leaveButton,
  myOrnament,
  openReadSheet,
  openYard,
  ornament,
  myCardWith,
  outsiderTree,
  paper,
  peopleTab,
  personRows,
  phoneLogin,
  readSheet,
  readTree,
  reenter,
  revealCard,
  revealedChip,
  statusAppears,
  toPrivateLink,
  toast,
  unfold,
  writeChip,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 누름 영역 48px(규칙 그대로). 소수점 자리 레이아웃에서 48px 요소의 상자가 47.99993… 으로 읽히는 것만 받는다(1/100px 아래 오차) */
const TAP_MIN = 48 - 0.01;

/** 로그인한 함께하지 않은 사람(털실, 이 시즌에 답 없음) */
const OUTSIDER = { seeds: seedsWithoutMe() } as const;
/** 남이 쓴 본문(함께하지 않은 사람에게 어디에도 없어야 한다) */
const OTHERS_BODIES = Object.entries(BODY)
  .filter(([k]) => !k.startsWith("me"))
  .map(([, v]) => v);

async function openOutsiderYard(page: Page): Promise<void> {
  await openYard(page, outsiderTree);
}

test.describe("yard for a person who has not joined (2-3, 2-4)", () => {
  test("outsider_yard_shows_the_revealed_chip_and_random_face_ornaments_only", async ({
    page,
  }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await expect(revealedChip(page)).toBeVisible();
    await expect(faceOrnaments(page).first()).toBeVisible();
    for (const name of ROSTER_OTHERS)
      await expect(ornament(page, name), name).toHaveCount(0);
    await expect(myOrnament(page, ME)).toHaveCount(0);
    await expect(readTree(page)).toHaveCount(0);
  });

  test("outsider_face_ornaments_are_at_least_48px", async ({ page }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    const n = await faceOrnaments(page).count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i += 1) {
      const box = await faceOrnaments(page).nth(i).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
    }
  });

  test("outsider_yard_head_has_back_and_share", async ({ page }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await expect(backButton(page)).toBeVisible();
    await expect(inviteButtons(page)).toHaveCount(1);
  });

  test("tapping_a_face_ornament_shows_the_leave_one_bubble_without_a_name_tag", async ({
    page,
  }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await faceOrnaments(page).first().click();
    await expect(anonBubble(page)).toBeVisible();
    await expect(anonBubble(page)).toHaveText(
      new RegExp(`^\\s*${ANON_LINE}\\s*$`),
    );
    await expect(anyNameTag(page)).toHaveCount(0);
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("tapping_the_same_face_again_closes_the_bubble", async ({ page }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await faceOrnaments(page).first().click();
    await expect(anonBubble(page)).toBeVisible();
    await faceOrnaments(page).first().click({ force: true });
    await expect(anonBubble(page)).toHaveCount(0);
  });

  test("tapping_empty_space_closes_the_bubble", async ({ page }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await faceOrnaments(page).first().click();
    await expect(anonBubble(page)).toBeVisible();
    await revealedChip(page).click({ force: true });
    await expect(anonBubble(page)).toHaveCount(0);
  });

  test("outsider_gets_a_hint_on_every_entry_that_does_not_promise_reading_now", async ({
    page,
  }) => {
    // flows 7 분기표 "로그인한 함께하지 않은 사람: 안내 매번", Q7-18: 문장은 "남기면 읽는다"(content-writer)
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    for (const entry of ["두 번째", "세 번째"]) {
      await reenter(page, outsiderTree);
      const text = await anyStatusTextWithin(page);
      expect(text, `${entry} 진입 안내`).not.toBeNull();
      expect(text ?? "", entry).not.toMatch(/모두의 답을 볼 수 있어요/);
    }
  });

  test("outsider_gets_no_reveal_animation_on_entry", async ({ page }) => {
    // flows 6 연출 분기표 "함께하지 않은 사람 × 공개 후 진입: 연출 없음"
    const api = await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await page.waitForTimeout(1500);
    await expect(
      page.getByRole("button", { name: "건너뛰기", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByText("12월 25일, 공개됐어요")).toHaveCount(0);
    expect(api.callsTo("POST /invites/{code}/reveal-seen")).toHaveLength(0);
  });
});

test.describe("questions only sheet for a person who has not joined (3-7, 3-8)", () => {
  test("outsider_tree_opens_a_questions_only_sheet_with_the_leave_one_line", async ({
    page,
  }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await expect(
      readSheet(page).getByText(OUTSIDER_LEAD, { exact: true }),
    ).toBeVisible();
    for (const x of [q(0), q(1), q(2)])
      await expect(writeChip(page, x), x.text).toBeVisible();
    // 질문만: 펼침 줄·답 카드가 없다
    for (const x of [q(0), q(1), q(2)])
      await expect(foldRow(page, x), x.text).toHaveCount(0);
    await expect(answerCards(page)).toHaveCount(0);
  });

  test("outsider_reveal_question_card_shows_the_sentence_without_write_or_fold", async ({
    page,
  }) => {
    // 시안 3-4·3-7, flows 7 공개일 질문 "함께하지 않은 사람: 카드 문장만"(12-05 Q7-10)
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    const card = revealCard(page);
    await expect(card).toBeVisible();
    await expect(card).toContainText(REVEAL_QUESTION.text);
    await expect(writeChip(page, REVEAL_QUESTION)).toHaveCount(0);
    await expect(foldRow(page, REVEAL_QUESTION)).toHaveCount(0);
  });

  test("outsider_sheet_has_no_replay_button", async ({ page }) => {
    // 12-06 13차 8: 연출 다시 보기는 함께한 사람·시즌 주인만
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await expect(readSheet(page).getByText(REPLAY)).toHaveCount(0);
  });

  test("outsider_people_tab_shows_one_line_and_invite_without_names", async ({
    page,
  }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await peopleTab(page).click();
    await expect(
      readSheet(page).getByText(PEOPLE_BEFORE, { exact: true }),
    ).toBeVisible();
    await expect(
      readSheet(page).getByRole("button", {
        name: "초대 링크 보내기",
        exact: true,
      }),
    ).toBeVisible();
    await expect(personRows(page)).toHaveCount(0);
    const text = await readSheet(page).innerText();
    for (const name of [...ROSTER_OTHERS, "다온"])
      expect(text, name).not.toContain(name);
  });

  test("closing_the_outsider_sheet_shows_no_reveal_question_bubble", async ({
    page,
  }) => {
    // 12-06 11차 6: 공개일 질문 말풍선은 함께한 사람에게만
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await closeReadSheet(page);
    expect(await statusAppears(page, RQ_BUBBLE, 2500)).toBe(false);
  });

  test("outsider_write_opens_the_writer_without_the_private_link", async ({
    page,
  }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    await expect(page.getByText(/털실로 남겨요/).first()).toBeVisible();
    await expect(toPrivateLink(page)).toHaveCount(0);
  });
});

test.describe("leaving one answer makes an outsider a reader (12-05 A)", () => {
  test("outsider_who_already_saw_the_reveal_leaves_one_answer_and_returns_to_the_yard_with_a_toast", async ({
    page,
  }) => {
    const api = await installApi(page, { ...OUTSIDER, revealSeenAt: SEEN_AT });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    const posts = api.callsTo("POST /invites/{code}/answers");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      question_id: q(0).id,
      body: "공개 뒤에 처음 남기는 답",
    });
  });

  test("after_leaving_one_answer_the_tree_opens_everyones_answers", async ({
    page,
  }) => {
    await installApi(page, { ...OUTSIDER, revealSeenAt: SEEN_AT });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCard(page, "가람")).toContainText(
      BODY.garamQ0.slice(0, 8),
    );
    // #714: 이제 읽는 사람이라 내 답은 펼친 줄 맨 위 내 카드("(나)")
    await expect(myCardWith(page, "공개 뒤에 처음 남기는 답")).toBeVisible();
  });

  test("after_leaving_and_reentering_ornaments_show_real_names_including_mine", async ({
    page,
  }) => {
    // #679 PM 기본(대표 답 대기): 얼굴 장식 = summary.participants. 공개 후에 처음 남겨도 함께한 사람이라 내 장식이 생긴다
    // (앞 판 flows 0-5 "공개 후 참여는 얼굴 장식이 나중에도 생기지 않는다"와 다르다)
    await installApi(page, { ...OUTSIDER, revealSeenAt: SEEN_AT });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await paper(page).fill("공개 뒤에 처음 남기는 답");
    await leaveButton(page).click();
    await expect(toast(page, "남겼어요")).toBeVisible();
    await reenter(page);
    for (const name of ROSTER_OTHERS)
      await expect(ornament(page, name), name).toHaveCount(1);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(faceOrnaments(page)).toHaveCount(0);
  });
});

test.describe("first visitor who is not logged in (2-5, 6-6)", () => {
  test("first_visitor_tree_opens_the_questions_only_sheet", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: false, seeds: seedsWithoutMe() });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await expect(
      readSheet(page).getByText(OUTSIDER_LEAD, { exact: true }),
    ).toBeVisible();
    await expect(answerCards(page)).toHaveCount(0);
    await peopleTab(page).click();
    await expect(
      readSheet(page).getByText(PEOPLE_BEFORE, { exact: true }),
    ).toBeVisible();
    await expect(personRows(page)).toHaveCount(0);
  });

  test("first_visitor_writer_footer_says_leave_needs_login", async ({
    page,
  }) => {
    // 12-06 9차 5 "남길 때 로그인해요"(시안 6-6)
    await installApi(page, { loggedIn: false, seeds: seedsWithoutMe() });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(1)).click();
    await expect(paper(page)).toBeVisible();
    await expect(
      page.getByText("남길 때 로그인해요", { exact: true }),
    ).toBeVisible();
  });

  test("first_visitor_leaving_opens_the_login_sheet_and_posts_nothing_yet", async ({
    page,
  }) => {
    const api = await installApi(page, {
      loggedIn: false,
      seeds: seedsWithoutMe(),
    });
    await openOutsiderYard(page);
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(1)).click();
    await paper(page).fill("로그인 전에 쓴 답");
    await leaveButton(page).click();
    await expect(phoneLogin(page)).toBeVisible();
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("first_visitor_yard_and_sheet_hold_no_participant_names", async ({
    page,
  }) => {
    // flows 0-1 N1: 남의 닉네임은 함께한 사람·시즌 주인에게만. 시즌 주인 닉네임(초대 말풍선)만 예외라 보지 않는다
    await installApi(page, { loggedIn: false, seeds: seedsWithoutMe() });
    await openOutsiderYard(page);
    let all = await allTextAndLabels(page);
    await openReadSheet(page, outsiderTree);
    all += await allTextAndLabels(page);
    for (const name of [...ROSTER_OTHERS, "다온"])
      expect(all, name).not.toContain(name);
  });
});

test.describe("outsider sees no answers anywhere", () => {
  test("outsider_screens_hold_no_answer_body_of_others", async ({ page }) => {
    await installApi(page, OUTSIDER);
    await openOutsiderYard(page);
    await faceOrnaments(page).first().click();
    await openReadSheet(page, outsiderTree);
    let all = await allTextAndLabels(page);
    await peopleTab(page).click();
    all += await allTextAndLabels(page);
    for (const b of OTHERS_BODIES) expect(all, b).not.toContain(b);
  });
});
