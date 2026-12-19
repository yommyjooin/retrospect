// 시즌 안 화면(#568)이 한마디를 부르는 때. 두 화면 공통.
// 명세: docs/design/flows/11-azit-diary.md "시즌 안 화면 공통" — "한마디를 부르는 답" 아래 "부르는 때" 1–7
// (화면에 보이는 카드와 아래 400px 안 카드부터, 스크롤로 들어오면 그때, 한 답은 한 번, 한 장에서 부르지 않은 답을 보이면 그때,
// 한 장은 목록 상태를 그대로 쓰고 다시 부르지 않음, 불러오는 중인 답은 같은 요청을 기다림), 경계 표 "미리보기 받는 중 카드를 누름"·"미리보기 요청 수".
// 다이어리의 "부르지 않는 답"은 diary.e2e.ts.
import { expect, test, type Page } from "@playwright/test";
import { GET_COMMENTS, type Opened, type ScreenId } from "./fake";
import {
  C_NEW,
  answers,
  card,
  cardTops,
  expectShown,
  nextButton,
  openCard,
  openList,
  pageBack,
  pageInput,
  pageItems,
  prevButton,
  settle,
  twoOn,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const SCREENS: readonly ScreenId[] = ["azit", "diary"];
const ALL_LONG = Array.from({ length: 14 }, (_, i) => i);
/** 아래 400px 경계에 둔 여유(카드 위 끝이 경계 바로 근처면 판정하지 않는다) */
const MARGIN = 60;

const gets = (o: Opened) => o.ids.map((id) => o.comments.getsOf(id));

async function innerHeight(page: Page): Promise<number> {
  return page.evaluate(() => window.innerHeight);
}

for (const screen of SCREENS) {
  test.describe(`when ${screen} season page loads comments`, () => {
    test("each_answer_is_fetched_once_and_the_page_does_not_fetch_again", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(3),
        comments: twoOn(screen, 0),
      });
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      await openCard(page, o.questions[0] ?? "");
      await expect(pageItems(page)).toHaveCount(2);
      await nextButton(page).click();
      await nextButton(page).click();
      await prevButton(page).click();
      await expectShown(page, o.questions, o.questions[1] ?? "");
      await pageBack(page).click();
      await openCard(page, o.questions[0] ?? "");
      await settle(page);
      expect(gets(o), "한 장을 열고 넘겨도 다시 부르지 않는다").toEqual([
        1, 1, 1,
      ]);
    });

    test("only_cards_on_screen_and_within_four_hundred_pixels_below_are_fetched_first", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(14, ALL_LONG),
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page, 1_500);
      const vh = await innerHeight(page);
      const tops = await cardTops(page, o.questions);
      const counts = gets(o);
      const far = tops
        .map((t, i) => ({ t, i }))
        .filter((x) => x.t > vh + 400 + MARGIN);
      const near = tops.map((t, i) => ({ t, i })).filter((x) => x.t < vh - 10);
      expect(
        far.length,
        "시험 데이터: 화면 아래 400px 밖 카드가 있어야 한다",
      ).toBeGreaterThan(0);
      for (const x of near) expect(counts[x.i], `화면 안 카드 ${x.i}`).toBe(1);
      for (const x of far)
        expect(
          counts[x.i],
          `화면 아래 400px 밖 카드 ${x.i}(위 ${Math.round(x.t)})`,
        ).toBe(0);
      // 내려가면 그때 부른다. 한 번씩만
      for (let i = 0; i < 30; i += 1) {
        await page.mouse.wheel(0, 500);
        await page.waitForTimeout(150);
      }
      await card(page, o.questions[13] ?? "").scrollIntoViewIfNeeded();
      await expect
        .poll(() => gets(o).every((n) => n === 1), { timeout: 5_000 })
        .toBe(true);
      await settle(page);
      expect(gets(o)).toEqual(o.ids.map(() => 1));
    });

    test("flipping_to_an_answer_not_yet_fetched_fetches_it_once", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(14, ALL_LONG),
      });
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page, 1_500);
      const last = o.ids.length - 1;
      expect(gets(o)[last], "시험 데이터: 끝 답은 아직 부르지 않았다").toBe(0);
      await openCard(page, o.questions[0] ?? "");
      for (let i = 0; i < last; i += 1) await nextButton(page).click();
      await expectShown(page, o.questions, o.questions[last] ?? "");
      await expect.poll(() => gets(o)[last]).toBe(1);
      await prevButton(page).click();
      await nextButton(page).click();
      await settle(page);
      expect(gets(o)[last]).toBe(1);
      expect(Math.max(...gets(o))).toBe(1);
    });

    test("opening_a_card_while_its_comments_load_waits_for_the_same_request", async ({
      page,
    }) => {
      const o = await openList(page, screen, {
        answers: answers(2),
        comments: twoOn(screen, 0),
        noGoto: true,
      });
      const hold = o.comments.holdGet(o.ids[0] ?? "");
      await page.goto(o.path);
      await expect(card(page, o.questions[0] ?? "")).toBeVisible();
      await expect.poll(() => hold.reached()).toBe(true);
      await openCard(page, o.questions[0] ?? "");
      // 불러오는 중에도 답은 보이고 입력 줄을 쓸 수 있다(07 "화면 상태")
      await expect(pageInput(page, o)).toBeEditable();
      await settle(page, 600);
      expect(
        o.comments.getsOf(o.ids[0] ?? ""),
        "요청을 둘로 보내지 않는다",
      ).toBe(1);
      hold.release();
      await expect(pageItems(page)).toHaveCount(2);
      await expect(pageItems(page).first()).toContainText(C_NEW);
      expect(o.comments.getsOf(o.ids[0] ?? "")).toBe(1);
      await pageBack(page).click();
      await expect(card(page, o.questions[0] ?? "")).toContainText(C_NEW);
    });

    test("comment_requests_go_only_to_this_seasons_answer_ids", async ({
      page,
    }) => {
      const o = await openList(page, screen, { answers: answers(3) });
      await expect.poll(() => gets(o)).toEqual([1, 1, 1]);
      const asked = o.comments.callsTo(GET_COMMENTS).map((c) => c.id);
      expect([...new Set(asked)].sort()).toEqual([...o.ids].sort());
    });
  });
}
