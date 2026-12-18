// 한 장 화면의 쓰던 글(#568, 12-19 대표 Q11-568a "1. 응"). 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "쓰던 글 (12-19 대표 Q11-568a)" 표
// (답 id마다 화면 메모리, 기기 저장소에 두지 않음, 넘김·돌아옴·닫았다 다시 엶·다른 답을 엶, 보내기 성공은 그 답만 비움,
// 실패·거절은 남김, 시즌 안 화면을 떠나면·새로 고치면 모두 버림).
import { expect, test, type Page } from "@playwright/test";
import { POST_COMMENT, type Opened, type ScreenId } from "./fake";
import {
  WROTE_TOAST,
  answers,
  card,
  expectShown,
  nextButton,
  openCard,
  openList,
  pageBack,
  pageInput,
  pageSend,
  prevButton,
  toast,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
const DRAFT_A = "첫 답에 쓰던 한마디";
const DRAFT_B = "둘째 답에 쓰던 한마디";

async function storedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const s of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < s.length; i += 1) {
        const k = s.key(i) ?? "";
        out.push(k, s.getItem(k) ?? "");
      }
    }
    return out.join("\n");
  });
}

async function showAt(page: Page, o: Opened, i: number): Promise<void> {
  await expectShown(page, o.questions, o.questions[i] ?? "");
}

for (const screen of SCREENS) {
  test.describe(`drafts on ${screen} one page`, () => {
    test("a_draft_stays_with_its_answer_when_flipping_away_and_back", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await expect(
        pageInput(page, o),
        "넘어간 장은 그 답의 글(없으면 빈 줄)",
      ).toHaveValue("");
      await pageInput(page, o).fill(DRAFT_B);
      await prevButton(page).click();
      await showAt(page, o, 0);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_B);
      expect(o.comments.callsTo(POST_COMMENT)).toHaveLength(0);
    });

    test("a_draft_survives_closing_and_reopening_but_does_not_go_to_another_answer", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageBack(page).click();
      await openCard(page, o.questions[1] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
      await pageBack(page).click();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
    });

    test("sending_clears_only_that_answers_draft", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await pageInput(page, o).fill(DRAFT_B);
      await pageSend(page).click();
      await expect(toast(page, WROTE_TOAST)).toBeVisible();
      await expect(pageInput(page, o)).toHaveValue("");
      expect(o.comments.callsTo(POST_COMMENT).map((c) => c.id)).toEqual([
        o.ids[1],
      ]);
      await prevButton(page).click();
      await showAt(page, o, 0);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
    });

    test("a_failed_send_keeps_the_draft_after_flipping_away_and_back", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      o.comments.on(POST_COMMENT, () => ({
        status: 503,
        body: { error: "service_unavailable" },
      }));
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageSend(page).click();
      await expect.poll(() => o.comments.callsTo(POST_COMMENT).length).toBe(1);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await prevButton(page).click();
      await showAt(page, o, 0);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
    });

    test("drafts_are_kept_only_in_screen_memory_not_on_the_device", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await nextButton(page).click();
      await pageBack(page).click();
      expect(await storedText(page)).not.toContain(DRAFT_A);
    });

    test("reloading_drops_all_drafts", async ({ page }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageBack(page).click();
      await page.reload();
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
    });

    test("leaving_the_season_page_and_coming_back_drops_all_drafts", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        viaParent: true,
      });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageBack(page).click();
      await page.goBack();
      await expect
        .poll(() => decodeURIComponent(new URL(page.url()).pathname))
        .toBe(decodeURIComponent(o.parentPath));
      await page.goForward();
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
    });
  });
}
