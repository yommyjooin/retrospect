// 대표 결정 12-10(#201) 두 가지.
// 1) 내 빈 장(4-7)의 "질문 보고 쓰기"는 읽기 시트의 [질문] 칸을 연다(README 모호한 점 15를 정함). 시트에서 왔든 마당에서 왔든 같다.
//    12-16 #460 뒤 시트에서는 넘겨보기 빈 장이 아니라 [함께한 사람] 내 줄 아래 펼친 빈 줄에 같은 버튼이 있다(07 "[함께한 사람] 칸").
// 2) "한 통씩 넘겨 읽기"를 여는 중 답 불러오기가 실패하면 끝 장면을 그대로 두고 토스트를 띄운다. 다시 누르면 열린다
//    (flows 7 "넘겨보기·사람별 넘겨보기를 여는 중 실패: 화면을 바꾸지 않고 토스트 + 다시 시도", 01 "마당을 본 뒤 네트워크 끊김").
// 명세: docs/design/flows/07-after-reveal.md "누르는 곳 → 결과"([함께한 사람] 내 줄 × 내 답 없음)·읽기 시트 "여는 중 실패",
// design/current/flow-03-reveal.md 4-7.
import { expect, test, type Page } from "@playwright/test";
import { ME, ROSTER_OTHERS, installApi, q, seedsWithoutMe } from "../flow-03/fake-api";
import {
  NO_SHARED_ANSWER,
  YARD_PATH,
  myOrnament,
  nameTag,
  openReadSheet,
  openYard,
  peopleTab,
  questionsTab,
  unfoldPerson,
  writeChip,
} from "../flow-03/helpers";
import { WRITE_FROM_EMPTY, flipBack, flipState, mixedEntry, parseLine, readSheet, skipReveal } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const writeFromEmpty = (p: Page) => p.getByRole("button", { name: WRITE_FROM_EMPTY, exact: true });

/** 넘겨보기가 닫히고 읽기 시트가 [질문] 칸으로 보인다. 답 없는 주인이라 질문 줄에 "쓰기"가 있다 */
async function expectReadSheetOnQuestionsTab(page: Page): Promise<void> {
  await expect(flipBack(page)).toBeHidden();
  await expect(readSheet(page)).toBeVisible();
  await expect(questionsTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(peopleTab(page)).toHaveAttribute("aria-selected", "false");
  await expect(writeChip(page, q(0))).toBeVisible();
}

test.describe("write from my empty person flip (4-7, decision 12-10)", () => {
  test("write_from_my_empty_row_unfolded_in_the_people_tab_shows_the_questions_tab", async ({ page }) => {
    // 12-16 #460: 내 줄을 누르면 넘겨보기가 아니라 그 줄 아래에 빈 줄이 펼쳐진다. [질문 보고 쓰기]는 시트를 닫지 않고 [질문] 칸으로 바꾼다
    await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe() });
    await openYard(page);
    await openReadSheet(page);
    await peopleTab(page).click();
    const panel = await unfoldPerson(page, ME);
    await expect(panel.getByText(NO_SHARED_ANSWER, { exact: true })).toBeVisible();
    await expect(flipBack(page)).toHaveCount(0);
    await panel.getByRole("button", { name: WRITE_FROM_EMPTY, exact: true }).click();
    await expectReadSheetOnQuestionsTab(page);
  });

  test("write_from_my_empty_card_opened_from_the_yard_opens_the_read_sheet_on_the_questions_tab", async ({ page }) => {
    // flows 0-5로는 답 없는 주인에게 얼굴 장식이 없다. 이 화면에 닿으려고 명단을 덮어 내 장식을 둔다(README 모호한 점 17)
    await installApi(page, { viewerIsOwner: true, seeds: seedsWithoutMe(), roster: [...ROSTER_OTHERS, ME] });
    await openYard(page);
    await myOrnament(page, ME).click();
    await nameTag(page, ME).click();
    await expect(flipBack(page)).toBeVisible();
    await expect(page.getByText(NO_SHARED_ANSWER, { exact: true }).first()).toBeVisible();
    await writeFromEmpty(page).click();
    await expectReadSheetOnQuestionsTab(page);
  });
});

/** 연출 끝 장면까지 간다(helpers.openMixedFlip의 앞 절반). "한 통씩 넘겨 읽기"가 보이면 멈춘다 */
async function reachRevealEndScene(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(YARD_PATH);
  const either = mixedEntry(page).or(skipReveal(page));
  await expect(either.first()).toBeVisible({ timeout: 15_000 });
  if (!(await mixedEntry(page).isVisible())) await skipReveal(page).click();
  await expect(mixedEntry(page)).toBeVisible();
}

/** 지금 보이는 상태 알림(role=status)의 글. 넘겨보기의 aria-live 문장은 뺀다 */
async function statusTexts(page: Page): Promise<string[]> {
  const all = await page.getByRole("status").allInnerTexts();
  return all.map((t) => t.trim()).filter((t) => t !== "" && !/님의 답\. /.test(t));
}

const ANSWERS = "GET /invites/{code}/answers";

test.describe("mixed flip open failure (flows 7 open failure, decision 12-10)", () => {
  // 답 목록은 처음부터 실패한다. 구현이 마당에서 미리 불러 두든, 누를 때 부르든 누르는 순간 읽을 답이 없다.
  // 연출 끝 장면은 얼굴 장식 명단(summary)만으로 열린다(flows 6 Q6-12).
  for (const kind of ["server-error", "network-cut"] as const) {
    test(`mixed_flip_open_failure_keeps_the_end_scene_with_a_toast_and_opens_on_retry_${kind}`, async ({ page }) => {
      const api = await installApi(page, { revealSeenAt: null });
      let broken = true;
      api.on(ANSWERS, () =>
        broken
          ? kind === "server-error"
            ? { status: 500, body: { error: "unavailable" } }
            : { status: 0, abort: true }
          : undefined,
      );
      await reachRevealEndScene(page);
      await mixedEntry(page).click();

      // 토스트가 뜬다. 문구는 정해지지 않았다(README 모호한 점 16)
      await expect
        .poll(() => statusTexts(page), { message: "여는 중 실패 토스트가 뜨지 않았다" })
        .not.toEqual([]);

      // 화면을 바꾸지 않는다: 넘겨보기가 열리지 않고 끝 장면이 그대로 있다
      await page.waitForTimeout(700);
      await expect(flipBack(page)).toBeHidden();
      await expect(mixedEntry(page)).toBeVisible();

      // 다시 누르면 답을 다시 불러 열린다. 첫 장은 내 답이다(4-4)
      const callsBefore = api.callsTo(ANSWERS).length;
      broken = false;
      await mixedEntry(page).click();
      await expect(flipBack(page)).toBeVisible();
      await expect(mixedEntry(page)).toBeHidden();
      await expect.poll(async () => parseLine(await flipState(page))?.nickname).toBe(ME);
      expect(api.callsTo(ANSWERS).length).toBeGreaterThan(callsBefore);
    });
  }
});
