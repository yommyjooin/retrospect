// 한 장 화면의 쓰던 글(#568, 12-19 대표 Q11-568a "1. 응"). 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" "쓰던 글 (12-19 대표 Q11-568a)" 표
// (답 id마다 화면 메모리, 기기 저장소에 두지 않음, 넘김·돌아옴·닫았다 다시 엶·다른 답을 엶, 보내기 성공은 그 답만 비움,
// 실패·거절은 남김, 시즌 안 화면을 떠나면·새로 고치면 모두 버림).
import { expect, test, type Page } from "@playwright/test";
import { backArrow } from "../azit-visit/helpers";
import { watchArrivals } from "../hanmadi/request-results";
import { AZIT_CODE, AZIT_TITLE, POST_COMMENT, type Opened, type ScreenId } from "./fake";
import { tabBar } from "../azit-tab/helpers";
import {
  WROTE_TOAST,
  answers,
  card,
  escapeRe,
  expectShown,
  nextButton,
  onePage,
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

    test("a_send_refused_with_5xx_or_429_keeps_the_draft_after_flipping_away_and_back", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(2) });
      // 첫 보내기는 503, 둘째는 429(Retry-After 37)
      o.comments.on(POST_COMMENT, () =>
        o.comments.callsTo(POST_COMMENT).length <= 1
          ? { status: 503, body: { error: "service_unavailable" } }
          : {
              status: 429,
              body: { error: "too_many_requests" },
              headers: { "retry-after": "37" },
            },
      );
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageSend(page).click();
      await expect.poll(() => o.comments.callsTo(POST_COMMENT).length).toBe(1);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
      await pageSend(page).click();
      await expect.poll(() => o.comments.callsTo(POST_COMMENT).length).toBe(2);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await prevButton(page).click();
      await showAt(page, o, 0);
      await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
    });

    for (const [id, reply] of [
      ["bad_request_400", { status: 400, body: { error: "invalid_comment_body" } }],
      ["forbidden_403", { status: 403, body: { error: "not_participant" } }],
      ["not_found_404", { status: 404, body: { error: "not_found" } }],
      ["not_revealed_409", { status: 409, body: { error: "not_revealed" } }],
      ["nickname_required_409", { status: 409, body: { error: "nickname_required" } }],
    ] as const) {
      test(`a_send_refused_with_${id}_keeps_the_draft_after_flipping_away_and_back`, async ({
        page,
      }) => {
        // flows 11 "쓰던 글" "보내기 실패·거절(… 400, 403, 404, 409, 429)": 그 답의 쓰던 글이 남는다
        const o = await openList(page, screen, { answers: answers(2) });
        o.comments.on(POST_COMMENT, () => reply);
        await openCard(page, o.questions[0] ?? "");
        await pageInput(page, o).fill(DRAFT_A);
        await pageSend(page).click();
        await expect.poll(() => o.comments.callsTo(POST_COMMENT).length).toBe(1);
        await expect(
          onePage(page).getByRole("alert").filter({ hasText: /\S/ }).first(),
        ).toBeVisible();
        await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
        await nextButton(page).click();
        await showAt(page, o, 1);
        await expect(pageInput(page, o)).toHaveValue("");
        await prevButton(page).click();
        await showAt(page, o, 0);
        await expect(pageInput(page, o)).toHaveValue(DRAFT_A);
      });
    }

    test("leaving_by_a_bottom_tab_and_coming_back_drops_drafts", async ({
      page,
    }) => {
      // flows 11 "쓰던 글" "시즌 안 화면을 떠남: 다른 주소로 감(아래 탭, …)": 모든 답의 쓰던 글을 버린다
      const o = await openList(page, screen, { answers: answers(2) });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await nextButton(page).click();
      await showAt(page, o, 1);
      await pageInput(page, o).fill(DRAFT_B);
      await pageBack(page).click();
      await expect(onePage(page)).toHaveCount(0);
      await tabBar(page).getByRole("link", { name: "더보기", exact: true }).click();
      await expect
        .poll(() => decodeURIComponent(new URL(page.url()).pathname))
        .not.toBe(decodeURIComponent(o.path));
      await page.goBack();
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
      await nextButton(page).click();
      await showAt(page, o, 1);
      await expect(pageInput(page, o)).toHaveValue("");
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

    test("leaving_by_the_head_arrow_and_coming_back_drops_drafts_without_any_confirm", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        viaParent: true,
      });
      let confirms = 0;
      page.on("dialog", (d) => {
        confirms += 1;
        void d.dismiss();
      });
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      await pageBack(page).click();
      await expect(onePage(page)).toHaveCount(0);
      // 시즌 안 화면 머리의 ←로 떠난다. 확인 창(앱의 dialog·브라우저 confirm)이 없다
      await (await backArrow(page)).click();
      await expect
        .poll(() => decodeURIComponent(new URL(page.url()).pathname))
        .toBe(decodeURIComponent(o.parentPath));
      await expect(
        page.getByRole("dialog").filter({ visible: true }),
      ).toHaveCount(0);
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
      expect(confirms, "떠날 때 확인 창이 없다").toBe(0);
      // 앱 안 길(방 화면의 시즌 줄 / 책장의 표지)로 다시 온다
      const title = screen === "azit" ? AZIT_TITLE : o.pageHead;
      await page
        .getByRole("link", { name: new RegExp(escapeRe(title)) })
        .first()
        .click();
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
    });

    test("after_a_401_and_logging_in_again_the_same_answer_has_an_empty_input", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        noGoto: true,
      });
      const setLoggedIn = (v: boolean) => {
        if (o.azit) o.azit.loggedIn = v;
        if (o.diary) o.diary.loggedIn = v;
      };
      const arrivals = await watchArrivals(page);
      await page.goto(o.path);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await pageInput(page, o).fill(DRAFT_A);
      setLoggedIn(false);
      await pageSend(page).click();
      await expect.poll(() => arrivals(), { timeout: 8_000 }).toBe(1);
      expect(await storedText(page)).not.toContain(DRAFT_A);
      setLoggedIn(true);
      await page.goto(o.path);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await openCard(page, o.questions[0] ?? "");
      await expect(pageInput(page, o)).toHaveValue("");
    });
  });
}

test.describe("drafts on azit one page and the yard link", () => {
  test("leaving_by_the_yard_link_and_coming_back_drops_drafts", async ({
    page,
  }) => {
    // flows 11 "쓰던 글" "다른 주소로 감(… 마당 보기 등)". "마당 보기"는 남의 아지트 머리 띠에만 있다("두 화면이 다른 곳")
    const o = await openList(page, "azit", { answers: answers(2) });
    await openCard(page, o.questions[0] ?? "");
    await pageInput(page, o).fill(DRAFT_A);
    await pageBack(page).click();
    await expect(onePage(page)).toHaveCount(0);
    await page.getByRole("link", { name: /마당 보기$/ }).first().click();
    await expect
      .poll(() => decodeURIComponent(new URL(page.url()).pathname))
      .toBe(`/i/${AZIT_CODE}`);
    await page.goBack();
    await expect(card(page, o.questions[0] ?? "")).toBeVisible();
    await openCard(page, o.questions[0] ?? "");
    await expect(pageInput(page, o)).toHaveValue("");
  });
});
