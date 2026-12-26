// 흐름 03 ① 원칙: 남의 나만 보는 답은 어디에도 없다, 함께하지 않은 사람에게 남의 답 본문·닉네임이 없다(계약을 어긴 서버가 줘도 그리지 않는다),
// 점수·순위·달성·개수 표시가 없다, 새 화면은 48×48px·13px.
// 명세: AGENTS.md 원칙, design/current/flow-03-reveal.md "원칙 점검"·"화면 목록" 아래 문단(함께하지 않은 사람), docs/design/flows.md 0-1·7절 서버 표,
// 계약 answers.md(can_read_answer, 나만 보기), web-client-rules.md 1-1, web-client-ui.md 5절.
import { expect, test, type Page } from "@playwright/test";
import { findSmallText, findSmallTouchTargets } from "../../e2e/principles";
import {
  BODY,
  ME,
  OWNER,
  PRIVATE_BODIES_OF_OTHERS,
  REVEAL_QUESTION,
  ROSTER_OTHERS,
  installApi,
  leakedRows,
  q,
  seedsWithoutMe,
} from "./fake-api";
import {
  allTextAndLabels,
  answerCard,
  nameTag,
  openMyCardEditor,
  closeReadSheet,
  openReadSheet,
  openYard,
  ornament,
  outsiderTree,
  paper,
  peopleTab,
  reenter,
  unfold,
  wholeDom,
  writeChip,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const ALL_QUESTIONS = [q(0), q(1), q(2), REVEAL_QUESTION];

/** 개수·점수·순위 꼴: n/m, n개·n건·n%, n위·n등, 남은 n, 점수·순위·랭킹·달성·연속 */
const SCORE_LIKE = [
  /\d+\s*\/\s*\d+/,
  /\d+\s*(개|건|%)/,
  /\d+\s*(위|등)(?![가-힣])/,
  /남은\s*\d|\d+\s*(개|번)?\s*남/,
  /점수|순위|랭킹|달성|연속/,
  /\d+\s*명[이가]?\s*읽/,
];

async function expectNoScores(page: Page, where: string): Promise<void> {
  const all = await allTextAndLabels(page);
  for (const re of SCORE_LIKE) expect(all, `${where}: ${re}`).not.toMatch(re);
  await expect(page.getByRole("progressbar"), where).toHaveCount(0);
  await expect(page.getByRole("meter"), where).toHaveCount(0);
}

async function expectComfortable(page: Page, where: string): Promise<void> {
  expect(await findSmallTouchTargets(page), `${where}: 48px 미만`).toEqual([]);
  expect(
    await findSmallText(page),
    `${where}: 13px 미만 글자·16px 미만 입력칸`,
  ).toEqual([]);
}

test.describe("private answers of others are nowhere", () => {
  test("others_private_answer_bodies_appear_on_no_screen_for_a_reader", async ({
    page,
  }) => {
    // 몽글은 함께한 사람이 아니라 장식이 없다(#420, #679). 답 없는 주인 장식 → 이름표 → 빈 장 길에서도 본문이 새지 않는다
    await installApi(page);
    await openYard(page);
    let dom = await wholeDom(page);
    await expect(ornament(page, "몽글")).toHaveCount(0);
    await ornament(page, OWNER).click();
    await nameTag(page, OWNER).click();
    dom += await wholeDom(page);
    await page.goto("/i/7K3M-Q9TD");
    await openReadSheet(page);
    for (const x of ALL_QUESTIONS) await unfold(page, x);
    dom += await wholeDom(page);
    await peopleTab(page).click();
    dom += await wholeDom(page);
    for (const b of PRIVATE_BODIES_OF_OTHERS) expect(dom, b).not.toContain(b);
  });

  test("an_answer_its_author_made_private_is_gone_on_the_next_entry", async ({
    page,
  }) => {
    const api = await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCard(page, "가람")).toContainText(
      BODY.garamQ0.slice(0, 8),
    );
    api.makePrivate("가람", q(0));
    await closeReadSheet(page);
    await reenter(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCard(page, "가람")).toHaveCount(0);
    expect(await wholeDom(page)).not.toContain(BODY.garamQ0);
    // 가람의 다른 답은 그대로
    await unfold(page, q(1));
    await expect(answerCard(page, "가람")).toContainText(
      BODY.garamQ1.slice(0, 8),
    );
  });
});

test.describe("outsiders get no answers and no names", () => {
  test("answer_bodies_from_a_server_breaking_the_contract_appear_on_no_outsider_screen", async ({
    page,
  }) => {
    // 계약은 함께하지 않은 사람에게 빈 목록을 준다. 어긴 서버가 남의 행을 줘도 질문만 있는 시트는 답을 그리지 않는다
    const marker = `LEAK-${Date.now().toString(36)}`;
    const api = await installApi(page, {
      seeds: seedsWithoutMe(),
      contractBreakingRows: leakedRows(marker),
    });
    await openYard(page, outsiderTree);
    let dom = await wholeDom(page);
    await openReadSheet(page, outsiderTree);
    dom += await wholeDom(page);
    await peopleTab(page).click();
    dom += await wholeDom(page);
    await page.goto("/i/7K3M-Q9TD");
    await openReadSheet(page, outsiderTree);
    await writeChip(page, q(0)).click();
    await expect(paper(page)).toBeVisible();
    dom += await wholeDom(page);
    expect(dom).not.toContain(marker);
    expect(api.leaked.length).toBeGreaterThan(0);
  });

  test("logged_in_outsider_screens_hold_no_participant_nickname", async ({
    page,
  }) => {
    await installApi(page, { seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    let all = await allTextAndLabels(page);
    await openReadSheet(page, outsiderTree);
    all += await allTextAndLabels(page);
    await peopleTab(page).click();
    all += await allTextAndLabels(page);
    for (const name of [...ROSTER_OTHERS, "다온"])
      expect(all, name).not.toContain(name);
  });
});

test.describe("no scores, ranks or counts", () => {
  test("reader_yard_and_reading_sheet_show_no_scores_ranks_or_answer_counts", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await expectNoScores(page, "마당");
    await ornament(page, "가람").click();
    await expectNoScores(page, "이름표");
    await page.goto("/i/7K3M-Q9TD");
    await openReadSheet(page);
    await expectNoScores(page, "읽기 시트 접힘");
    for (const x of ALL_QUESTIONS) await unfold(page, x);
    await expectNoScores(page, "읽기 시트 펼침");
    await peopleTab(page).click();
    await expectNoScores(page, "함께한 사람");
  });

  test("outsider_screens_show_no_scores_ranks_or_counts", async ({ page }) => {
    await installApi(page, { seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    await expectNoScores(page, "마당");
    await openReadSheet(page, outsiderTree);
    await expectNoScores(page, "질문만 시트");
    await peopleTab(page).click();
    await expectNoScores(page, "함께한 사람 한 줄");
  });
});

test.describe("touch targets and text size on new screens", () => {
  test("reader_yard_reading_sheet_and_writer_meet_48px_and_13px", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await expectComfortable(page, "마당");
    await ornament(page, "가람").click();
    await expectComfortable(page, "이름표");
    await page.goto("/i/7K3M-Q9TD");
    await openReadSheet(page);
    for (const x of ALL_QUESTIONS) await unfold(page, x);
    await expectComfortable(page, "읽기 시트 펼침");
    await peopleTab(page).click();
    await expectComfortable(page, "함께한 사람");
    await page.goto("/i/7K3M-Q9TD");
    await openReadSheet(page);
    await openMyCardEditor(page, q(0), BODY.meQ0);
    await expect(paper(page)).toBeVisible();
    await expectComfortable(page, "공개 후 고치기");
  });

  test("outsider_yard_and_questions_only_sheet_meet_48px_and_13px", async ({
    page,
  }) => {
    await installApi(page, { seeds: seedsWithoutMe() });
    await openYard(page, outsiderTree);
    await expectComfortable(page, "마당");
    await openReadSheet(page, outsiderTree);
    await expectComfortable(page, "질문만 시트");
  });

  test("my_own_nickname_is_the_only_one_marked_na", async ({ page }) => {
    await installApi(page);
    await openYard(page);
    const all = await allTextAndLabels(page);
    const marked = [...all.matchAll(/([가-힣A-Za-z]+)\s*\(나\)/g)].map(
      (m) => m[1],
    );
    expect(new Set(marked)).toEqual(new Set([ME]));
  });
});
