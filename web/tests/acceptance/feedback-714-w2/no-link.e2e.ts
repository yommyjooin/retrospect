// #714 2차 10(공개 후): 아지트 링크가 없는 자리와, 지금처럼 남는 마당 누름.
// 명세: docs/design/flows/11-azit-diary.md "얼굴 누르기 → 아지트" 자리 표 3(공개 후 무작위 얼굴), 4(연출 중), 5(공개 후 마당 얼굴 장식 →
// 이름표 → 사람별 넘겨보기, 대표 Q11-714a C "마당에서는 답 넘겨보기"), 6(16–30명 장식), 7(읽기 시트 [질문] 답 카드 안 얼굴),
// 8([함께한 사람] 줄 안 얼굴, 줄 옆 링크는 그대로·내 줄은 `/azit`), 12(시즌 안 목록 카드 아래 띠 얼굴), 공통 규칙 "로그인 전".
// 07-after-reveal.md "누르는 곳 → 결과" 얼굴 장식 줄. 공개 전 뒷모습·로그인 전 공개 전 마당은 before-reveal-bubble.e2e.ts.
import { expect, test } from "@playwright/test";
import { ME, OWNER, installApi, q, standardSeeds } from "../flow-03/fake-api";
import {
  YARD_PATH,
  answerCards,
  anonBubble,
  faceOrnaments,
  nameTag,
  openReadSheet,
  openYard,
  ornament,
  outsiderTree,
  personRow,
  personRows,
  readSheet,
  readTree,
  unfold,
} from "../flow-03/helpers";
import { flipBack, flipScreen } from "../flow-03-flip/helpers";
import { crowdSeeds, skipButton } from "../flow-03-reveal/helpers";
import {
  cards,
  openList,
  answers,
  commentAt,
  C_OLD,
} from "../season-view/helpers";
import { toPeopleTab } from "../read-sheet-people/helpers";
import { decodedPath, visibleAzitPaths } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("faces without a nickname have no azit link (10)", () => {
  test("a_logged_out_visitor_after_reveal_sees_random_faces_without_any_azit_link", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: false });
    await openYard(page, outsiderTree);
    await expect(faceOrnaments(page).first()).toBeVisible();
    await faceOrnaments(page).first().click({ force: true });
    await expect(anonBubble(page)).toBeVisible();
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });

  test("a_logged_in_outsider_after_reveal_sees_random_faces_without_any_azit_link", async ({
    page,
  }) => {
    await installApi(page, { nickname: "솜사탕", seeds: standardSeeds() });
    await openYard(page, outsiderTree);
    await faceOrnaments(page).first().click({ force: true });
    await expect(anonBubble(page)).toBeVisible();
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });

  test("the_reveal_scene_has_no_azit_link_while_it_plays", async ({ page }) => {
    await installApi(page, { revealSeenAt: null });
    await page.goto(YARD_PATH);
    await expect(skipButton(page)).toBeVisible();
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });

  test("a_sixteen_to_thirty_people_tree_has_no_azit_link", async ({ page }) => {
    await installApi(page, { seeds: crowdSeeds(20) });
    await openYard(page);
    expect(await visibleAzitPaths(page.locator("body"))).toEqual([]);
  });
});

test.describe("the yard keeps name tag then person flip (10, 자리 표 5)", () => {
  test("tapping_an_ornament_shows_the_name_tag_and_a_second_tap_opens_the_person_flip_not_the_azit", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await ornament(page, "가람").click({ force: true });
    await expect(nameTag(page, "가람")).toBeVisible();
    expect(decodedPath(page)).toBe(YARD_PATH);
    await nameTag(page, "가람").click();
    await expect(flipBack(page)).toBeVisible();
    expect(decodedPath(page)).toBe(YARD_PATH);
    // 넘겨보기 머리의 쓴 사람이 아지트 길이다(자리 표 9)
    expect(await visibleAzitPaths(flipScreen(page))).toContain("/azit/가람");
  });
});

test.describe("faces inside a card or row are not separate links (10, 자리 표 7·8·12)", () => {
  test("answer_cards_in_the_question_tab_hold_no_link_and_the_tab_has_no_azit_link", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page);
    await openReadSheet(page);
    await unfold(page, q(0));
    await expect(answerCards(page).first()).toBeVisible();
    const n = await answerCards(page).count();
    for (let i = 0; i < n; i += 1) {
      expect(
        await answerCards(page).nth(i).locator("a[href]").count(),
        `카드 ${i}`,
      ).toBe(0);
    }
    expect(await visibleAzitPaths(readSheet(page))).toEqual([]);
  });

  test("people_rows_hold_no_link_and_each_person_including_me_has_one_azit_link_beside_the_row", async ({
    page,
  }) => {
    await installApi(page);
    await openYard(page, readTree);
    await openReadSheet(page);
    await toPeopleTab(page);
    const n = await personRows(page).count();
    for (let i = 0; i < n; i += 1) {
      expect(
        await personRows(page).nth(i).locator("a[href]").count(),
        `사람 줄 ${i} 안에 링크 없음`,
      ).toBe(0);
    }
    await expect(personRow(page, ME)).toBeVisible();
    await expect
      .poll(async () => (await visibleAzitPaths(readSheet(page))).sort())
      .toEqual(
        [
          "/azit",
          "/azit/가람",
          "/azit/눈오리",
          "/azit/다온",
          `/azit/${OWNER}`,
          "/azit/하늘",
        ].sort(),
      );
  });

  test("a_season_page_list_card_holds_no_azit_link_for_the_comment_face", async ({
    page,
  }) => {
    await openList(page, "azit", {
      answers: answers(1),
      comments: [{ on: 0, by: "하늘", body: C_OLD, at: commentAt("azit", 0) }],
    });
    await expect(cards(page).first()).toContainText(C_OLD);
    expect(await visibleAzitPaths(cards(page).first())).toEqual([]);
  });
});
