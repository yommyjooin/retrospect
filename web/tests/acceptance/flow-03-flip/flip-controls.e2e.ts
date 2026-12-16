// 넘기기(아래 ←/→, 좌우 스와이프, 키보드 ←/→), aria-live 문장 "{닉네임}님의 답. {질문}", 움직임 줄이기(미끄러짐 없음),
// 순번·진행 막대 없음. 모드는 질문별·사람별로 본다(한 통씩은 mixed-flip.e2e.ts).
// 명세: docs/design/flows/07-after-reveal.md "넘겨보기"(넘기기: 아래 ←/→, 좌우 스와이프, 키보드),
// design/current/flow-03-reveal.md "토큰과 부품" 접근성(aria-live 문장, ←/→ 키, Esc = 뒤로, 움직임 줄이기: 넘겨보기 미끄러짐 없음).
import { expect, test, type Page } from "@playwright/test";
import { BODY, ME, installApi, q } from "../flow-03/fake-api";
import { peopleTab, personAnswerLines, unfoldPerson } from "../flow-03/helpers";
import {
  expectAt,
  flipScreen,
  flipState,
  nextAnswer,
  openPersonFlipFromSheet,
  openQuestionFlip,
  prevAnswer,
  runningAnimationsAfter,
  stateAfter,
  stateStays,
  swipe,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("turning cards (flows 7: bottom arrows, swipe, keyboard)", () => {
  test("next_and_previous_buttons_turn_the_card", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await nextAnswer(page).click();
    await expectAt(page, "가람", q(0));
    await expect(flipScreen(page).getByText(BODY.garamQ0, { exact: true })).toBeVisible();
    await prevAnswer(page).click();
    await expectAt(page, ME, q(0));
  });

  test("swiping_left_turns_to_the_next_card_and_swiping_right_turns_back", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await swipe(page, flipScreen(page).getByText(BODY.meQ0, { exact: true }), -160);
    await expectAt(page, "가람", q(0));
    await swipe(page, flipScreen(page).getByText(BODY.garamQ0, { exact: true }), 160);
    await expectAt(page, ME, q(0));
  });

  test("a_mostly_vertical_drag_does_not_turn_the_card", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "가람");
    await expectAt(page, "가람", q(0));
    const before = await flipState(page);
    await swipe(page, flipScreen(page).getByText(BODY.garamQ0, { exact: true }), -20, 160);
    await stateStays(page, before);
  });

  test("arrow_keys_turn_the_card", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    await page.keyboard.press("ArrowRight");
    await expectAt(page, "가람", q(0));
    await page.keyboard.press("ArrowRight");
    await expectAt(page, "눈오리", q(0));
    await page.keyboard.press("ArrowLeft");
    await expectAt(page, "가람", q(0));
  });

  test("arrow_keys_turn_the_card_in_the_person_flip_too", async ({ page }) => {
    await installApi(page);
    await openPersonFlipFromSheet(page, "하늘");
    await expectAt(page, "하늘", q(0));
    await page.keyboard.press("ArrowRight");
    await expectAt(page, "하늘", q(2));
    await page.keyboard.press("ArrowLeft");
    await expectAt(page, "하늘", q(0));
  });
});

test.describe("screen reader line (flow-03-reveal.md accessibility)", () => {
  test("live_region_names_the_nickname_and_question_of_every_card_it_turns_to", async ({ page }) => {
    // 사람별은 질문이 바뀌고, 질문별은 사람이 바뀐다. 둘 다 문장이 따라 바뀐다
    await installApi(page);
    await openPersonFlipFromSheet(page, "가람");
    await expectAt(page, "가람", q(0));
    let s = await flipState(page);
    await nextAnswer(page).click();
    s = await stateAfter(page, s);
    expect(s).toBe(`가람님의 답. ${q(1).text}`);
  });

  test("live_region_follows_the_question_flip_backwards_too", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), "하늘");
    await expectAt(page, "하늘", q(0));
    await prevAnswer(page).click();
    await expectAt(page, "눈오리", q(0));
  });
});

test.describe("reduced motion (flow-03-reveal.md: no sliding)", () => {
  test("with_reduced_motion_turning_a_card_runs_no_slide_animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    const moving = await runningAnimationsAfter(page, () => nextAnswer(page).click());
    await expectAt(page, "가람", q(0));
    expect(moving).toBe(0);
  });

  test("with_reduced_motion_swiping_still_turns_the_card", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await swipe(page, flipScreen(page).getByText(BODY.meQ0, { exact: true }), -160);
    await expectAt(page, "가람", q(0));
  });
});

test.describe("no counts (principles: no score, rank or progress)", () => {
  test("question_and_person_flips_show_no_position_counter_or_progress_bar", async ({ page }) => {
    await installApi(page);
    await openQuestionFlip(page, q(0), ME);
    await expectAt(page, ME, q(0));
    let text = await flipScreen(page).innerText();
    expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
    expect(text).not.toMatch(/\d+\s*번째/);
    await expect(flipScreen(page).getByRole("progressbar")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await openPersonFlipFromSheetAgain(page);
    text = await flipScreen(page).innerText();
    expect(text).not.toMatch(/\d+\s*\/\s*\d+/);
    await expect(flipScreen(page).getByRole("progressbar")).toHaveCount(0);
  });
});

/** 이미 연 읽기 시트에서 [함께한 사람] → 가람 줄 펼침 → 첫 답 줄(12-16 #460) */
async function openPersonFlipFromSheetAgain(page: Page): Promise<void> {
  await peopleTab(page).click();
  const panel = await unfoldPerson(page, "가람");
  await personAnswerLines(panel).first().click();
  await expectAt(page, "가람", q(0));
}
