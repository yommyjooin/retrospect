// #714 2차 13: 공개 전 마당에서 함께한 사람이 사람을 누르면 지금 말풍선이 뜨고, 말풍선의 닉네임 줄이 그 사람의 아지트 링크다.
// 명세: docs/design/flows/11-azit-diary.md "얼굴 누르기 → 아지트" 자리 표 1·2, "공개 전 말풍선과 누르기 (12-22 #714)",
// 02-yard-before.md 아지트 길(12-22 #714, 대표 Q11-714b), 공통 규칙 "가는 곳"·"이동".
// 대표 원문(12-22): "아지트로 보내는데 그 아지트의 화면을 구성하자고..!! 아직 못 볼 때 어떤 화면으로 보여줄지 구성."
// 가짜 API는 흐름 02(../flow-02/fake-api.ts, 공개 전). 아지트 조회(GET /azits/*)는 흐름 02 가짜가 404로 답한다(모르는 경로) →
// 첫 시즌의 공개 전 얼굴은 거의 모두 "아직 못 보는 아지트"다(11 "첫 시즌 사실").
import { expect, test, type Locator, type Page } from "@playwright/test";
import { installApi } from "../flow-02/fake-api";
import {
  YARD_PATH,
  meButton,
  openSheet,
  openYard,
  peopleTab,
  personRow,
  questionSheet,
  tree,
} from "../flow-02/helpers";
import {
  azitPathOf,
  decodedPath,
  goBackControl,
  visibleAzitPaths,
  waitAzitLink,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MINE = [{ question: 0, body: "뜨개질하다 웃었다" }];
const OTHERS = ["몽글", "가람"];
/** 공개 안내 줄. 가짜 공개일은 "이틀 넘게 남은 다음 크리스마스"라 12-23 이후에 돌리면 다음 해라 연도가 붙는다(#459 날짜 규칙) */
const REVEAL_LINE = /답은 (\d{4}년 )?12월 25일에 함께 공개돼요/;

/** 이 사람 위 말풍선: 공개 안내 줄이 든 가장 안쪽 요소 중 닉네임도 든 것 */
const bubbleOf = (p: Page, nickname: string): Locator =>
  p
    .locator("*")
    .filter({ hasText: REVEAL_LINE })
    .filter({ hasText: nickname })
    .last();

async function tapPerson(page: Page, nickname: string): Promise<Locator> {
  await page
    .getByRole("button", { name: nickname, exact: true })
    .click({ force: true });
  const bubble = bubbleOf(page, nickname);
  await expect(bubble).toBeVisible();
  return bubble;
}

test.describe("before reveal person bubble (13, 자리 표 1)", () => {
  test("tapping_a_person_still_opens_the_bubble_with_the_reveal_line_and_does_not_leave_the_yard", async ({
    page,
  }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    const bubble = await tapPerson(page, "몽글");
    await expect(bubble.getByText(REVEAL_LINE)).toBeVisible();
    expect(decodedPath(page), "사람 누름은 말풍선만 연다").toBe(YARD_PATH);
    await expect(questionSheet(page)).toHaveCount(0);
  });

  test("the_bubble_nickname_line_is_a_link_to_their_azit_at_least_48_high_ending_with_a_chevron", async ({
    page,
  }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    const bubble = await tapPerson(page, "몽글");
    const link = await waitAzitLink(bubble, "몽글");
    await expect(link).toContainText("몽글");
    const box = await link.boundingBox();
    expect(box?.height ?? 0, "닉네임 줄 링크 높이").toBeGreaterThanOrEqual(
      47.5,
    );
    const endsWithChevron = await link.evaluate((el) => {
      const t = (el as HTMLElement).innerText.trim();
      if (t.endsWith("›")) return true;
      // 그림으로 그린 ›: 링크 안 맨 오른쪽 자식이 글 없는 장식(aria-hidden)
      const kids = Array.from(el.querySelectorAll('[aria-hidden="true"]'));
      const right = el.getBoundingClientRect().right;
      return kids.some((k) => {
        const r = k.getBoundingClientRect();
        return (
          r.width > 0 &&
          right - r.right < 24 &&
          ((k as HTMLElement).innerText ?? "").trim() === ""
        );
      });
    });
    expect(endsWithChevron, "닉네임 줄 끝에 ›").toBe(true);
    // 공개 안내 줄은 링크가 아니다
    expect(await link.innerText()).not.toMatch(REVEAL_LINE);
  });

  test("pressing_the_nickname_link_opens_the_not_yet_visible_azit_at_their_address", async ({
    page,
  }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    const bubble = await tapPerson(page, "몽글");
    await (await waitAzitLink(bubble, "몽글")).click();
    await expect.poll(() => decodedPath(page)).toBe("/azit/몽글");
    await expect(goBackControl(page), "아직 못 보는 아지트").toBeVisible();
  });

  test("device_back_from_that_azit_returns_to_the_yard", async ({ page }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    const bubble = await tapPerson(page, "가람");
    await (await waitAzitLink(bubble, "가람")).click();
    await expect.poll(() => decodedPath(page)).toBe("/azit/가람");
    await page.goBack();
    await expect.poll(() => decodedPath(page)).toBe(YARD_PATH);
    await expect(tree(page)).toBeVisible();
  });

  test("my_own_bubble_links_to_my_own_azit", async ({ page }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    await meButton(page, "털실").click({ force: true });
    const bubble = bubbleOf(page, "털실");
    await expect(bubble).toBeVisible();
    await waitAzitLink(bubble, "me");
    expect(await visibleAzitPaths(bubble)).not.toContain(azitPathOf("털실"));
  });

  test("tapping_the_reveal_line_of_the_bubble_closes_it_without_leaving", async ({
    page,
  }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    const bubble = await tapPerson(page, "몽글");
    // 그 자리를 누른다(force: 말풍선이 누름을 받지 않고 아래 마당이 받는 지금 모양도 "누름"이다, 11 "지금처럼 닫힌다")
    await bubble.getByText(REVEAL_LINE).click({ force: true });
    await expect(page.getByText(REVEAL_LINE)).toBeHidden();
    expect(decodedPath(page)).toBe(YARD_PATH);
  });

  test("tapping_the_same_person_again_closes_the_bubble", async ({ page }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    await tapPerson(page, "몽글");
    await page
      .getByRole("button", { name: "몽글", exact: true })
      .click({ force: true });
    await expect(page.getByText(REVEAL_LINE)).toBeHidden();
    expect(decodedPath(page)).toBe(YARD_PATH);
  });
});

test.describe("before reveal people tab row (13, 자리 표 2)", () => {
  test("a_people_tab_row_closes_the_sheet_and_opens_the_same_bubble_with_the_azit_link", async ({
    page,
  }) => {
    await installApi(page, { mine: MINE, others: OTHERS });
    await openYard(page);
    await openSheet(page);
    await peopleTab(page).click();
    await expect(
      questionSheet(page).locator("a[href*='/azit']"),
      "줄 자체는 아지트로 가지 않는다",
    ).toHaveCount(0);
    await personRow(page, "몽글").click();
    await expect(questionSheet(page)).toBeHidden();
    const bubble = bubbleOf(page, "몽글");
    await expect(bubble).toBeVisible();
    await (await waitAzitLink(bubble, "몽글")).click();
    await expect.poll(() => decodedPath(page)).toBe("/azit/몽글");
  });
});

test.describe("before reveal back figures have no link (10)", () => {
  test("an_outsider_tapping_a_back_figure_sees_the_anonymous_bubble_without_any_azit_link", async ({
    page,
  }) => {
    await installApi(page, { others: OTHERS });
    await openYard(page);
    const backs = page.getByRole("button", {
      name: "기다리는 사람",
      exact: true,
    });
    await expect(backs.first()).toBeVisible();
    await backs.first().click({ force: true });
    await expect(
      page.getByText("답을 하나 남기면 누구인지 보여요").first(),
    ).toBeVisible();
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });

  test("a_logged_out_visitor_sees_no_azit_link_in_the_yard", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: false, others: OTHERS });
    await openYard(page);
    const backs = page.getByRole("button", {
      name: "기다리는 사람",
      exact: true,
    });
    await expect(backs.first()).toBeVisible();
    await backs.first().click({ force: true });
    await expect(
      page.getByText("답을 하나 남기면 누구인지 보여요").first(),
    ).toBeVisible();
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });
});
