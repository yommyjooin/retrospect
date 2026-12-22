// 16명 이상 마당(공개 후, 시안 7-1–7-10, reveal-spec 6절, flows 07 0-6·"누르는 곳" 표, 13차 결정 그대로):
// 15명 이하 = 장식을 누른다, 16–30명 = 트리에 모두(중간 장식, 누르지 않음, 팻말 없음), 31명 이상 = 트리엔 불빛만, 눈길에 여덟 + 팻말 "함께한 {N}명"(N = 함께한 사람 전체 수, 대표 결정 12-11).
// 기준 n은 얼굴 장식 명단의 수. (#679) 서버는 summary.ornament_roster를 보내지 않는다. 명단은 summary.participants다
// (PM 기본, 대표 답 대기: 답 없는 시즌 주인도 든다). 그래서 경계 시험은 주인 없는 시즌(owner: null)으로 n을 정확히 맞춘다.
// 함께하지 않은 사람에게는 닉네임이 어디에도 없고,
// 팻말이 있으면 숫자를 보인다(대표 결정 12-11). 연출은 이미 본 계정이다(revealSeenAt: SEEN_AT).
// 화면 크기: 이 폴더는 chromium-360(360×740, 장면 배율 5)과 chromium-390(390×844, 배율 6)에서 돈다. reveal-spec 6-1 표로 두 배율 모두
// 30명까지 중간 장식이 들어간다(배율 4 화면의 20명 이상 stand는 여기서 보지 않는다).
import { expect, test } from "@playwright/test";
import { ME, OWNER, SEEN_AT, installApi } from "../flow-03/fake-api";
import { expectReallyVisible } from "../visible";
import {
  myOrnament,
  openYard,
  outsiderTree,
  peopleTab,
  readSheet,
  wholeDom,
} from "../flow-03/helpers";
import {
  CROWD,
  OLD_SIGN,
  SIGN_ANY_NUMBER,
  crowdSeeds,
  crowdSign,
  nicknameButtonCount,
  signText,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 누름 영역 48px(규칙 그대로). 소수점 자리 레이아웃에서 48px 요소의 상자가 47.99993… 으로 읽히는 것만 받는다(1/100px 아래 오차) */
const TAP_MIN = 48 - 0.01;

/** n명 시즌의 얼굴 장식 명단 닉네임(나 포함) */
const rosterOf = (n: number, withMe = true) =>
  [...(withMe ? [ME] : []), ...CROWD.slice(0, n - (withMe ? 1 : 0))] as const;

/** 주인 없는 시즌(owner: null): 함께한 사람 = 얼굴 장식 명단 = n명이라 팻말 N이 n과 같다 */
async function openOwnerlessCrowdYard(
  page: import("@playwright/test").Page,
  n: number,
): Promise<void> {
  await installApi(page, {
    seeds: crowdSeeds(n),
    owner: null,
    revealSeenAt: SEEN_AT,
  });
  await openYard(page);
}

async function openCrowdYard(
  page: import("@playwright/test").Page,
  n: number,
): Promise<void> {
  await installApi(page, { seeds: crowdSeeds(n), revealSeenAt: SEEN_AT });
  await openYard(page);
}

test.describe("fifteen and sixteen (0-6 경계)", () => {
  test("fifteen_people_have_fifteen_tappable_ornaments_and_no_sign", async ({
    page,
  }) => {
    await openOwnerlessCrowdYard(page, 15);
    expect(await nicknameButtonCount(page, rosterOf(15))).toBe(15);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(crowdSign(page)).toHaveCount(0);
  });

  test("sixteen_people_put_everyone_on_the_tree_as_untappable_ornaments_with_no_sign", async ({
    page,
  }) => {
    // 16–30명: 장식을 누르지 않는다(사람 찾기는 [함께한 사람]). 장식은 aria-hidden, 장면 aria-label이 안내한다
    await openOwnerlessCrowdYard(page, 16);
    expect(await nicknameButtonCount(page, rosterOf(16))).toBe(0);
    await expect(myOrnament(page, ME)).toHaveCount(0);
    await expect(crowdSign(page)).toHaveCount(0);
    await expect(page.getByText(SIGN_ANY_NUMBER)).toHaveCount(0);
    await expect(page.getByText(OLD_SIGN)).toHaveCount(0);
  });
});

test.describe("thirty and thirty-one (0-6 경계)", () => {
  test("thirty_people_are_still_all_on_the_tree_with_no_sign", async ({
    page,
  }) => {
    await openOwnerlessCrowdYard(page, 30);
    expect(await nicknameButtonCount(page, rosterOf(30))).toBe(0);
    await expect(crowdSign(page)).toHaveCount(0);
    await expect(page.getByText(SIGN_ANY_NUMBER)).toHaveCount(0);
    await expect(page.getByText(OLD_SIGN)).toHaveCount(0);
  });

  test("thirty_one_people_stand_eight_on_the_snow_path_including_me", async ({
    page,
  }) => {
    // 눈길 여덟 = 나(공개 전 참여) + 섞은 일곱. 눈길 사람은 15명 이하 장식처럼 누른다
    await openOwnerlessCrowdYard(page, 31);
    expect(await nicknameButtonCount(page, rosterOf(31))).toBe(8);
    await expect(myOrnament(page, ME)).toHaveCount(1);
  });

  test("thirty_one_people_show_a_sign_with_everyone_who_took_part", async ({
    page,
  }) => {
    await openOwnerlessCrowdYard(page, 31);
    const sign = crowdSign(page);
    await expect(sign).toHaveCount(1);
    await expect(sign).toBeVisible();
    await expect(sign).toContainText(signText(31));
    await expect(sign).not.toContainText("외");
    await expect(page.getByText(OLD_SIGN)).toHaveCount(0);
    const box = await sign.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(TAP_MIN);
  });

  // #309: 마당 팻말이 정말 보인다(뷰포트 안, 장면 조상에 잘리지 않음, 글 위 점에서 elementFromPoint가 팻말을 돌려줌).
  // toBeVisible은 overflow에 잘리거나 덮인 것을 보지 못한다(#260 반려).
  test("thirty_one_people_sign_is_really_visible_not_clipped_or_covered", async ({
    page,
  }) => {
    await openOwnerlessCrowdYard(page, 31);
    const sign = crowdSign(page);
    await expect(sign).toBeVisible();
    await expectReallyVisible(sign);
  });

  test("forty_people_show_the_sign_with_forty", async ({ page }) => {
    await openOwnerlessCrowdYard(page, 40);
    expect(await nicknameButtonCount(page, rosterOf(40))).toBe(8);
    await expect(crowdSign(page)).toContainText(signText(40));
    await expect(crowdSign(page)).not.toContainText("외");
    await expect(page.getByText(OLD_SIGN)).toHaveCount(0);
  });

  test("the_sign_counts_the_owner_who_took_part_without_an_answer", async ({
    page,
  }) => {
    // 함께한 사람 = 시즌 주인 + 답이 있는 계정(answers 계약 participants). 31명 + 답 없는 주인 = 32
    await openCrowdYard(page, 31);
    await expect(crowdSign(page)).toContainText(signText(32));
  });

  test("the_sign_number_is_the_same_at_360_and_390_widths", async ({
    page,
  }) => {
    // 대표 결정 12-11: N은 화면 폭과 상관없다(보인 자리 수를 빼지 않는다)
    await page.setViewportSize({ width: 360, height: 740 });
    await openOwnerlessCrowdYard(page, 40);
    const narrow = (await crowdSign(page).innerText()).replace(/\s+/g, " ");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(crowdSign(page)).toBeVisible();
    const wide = (await crowdSign(page).innerText()).replace(/\s+/g, " ");
    expect(narrow).toMatch(signText(40));
    expect(wide).toBe(narrow);
  });

  test("the_sign_opens_the_people_tab_of_the_reading_sheet", async ({
    page,
  }) => {
    await openCrowdYard(page, 31);
    await crowdSign(page).click();
    await expect(readSheet(page)).toBeVisible();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
  });

  test("an_answerless_owner_of_thirty_one_others_stands_on_the_path_as_me_with_seven_others", async ({
    page,
  }) => {
    // #679 PM 기본: 답 없는 시즌 주인도 participants라 함께한 사람 32명, 눈길 여덟에 "나"(주인) + 남 일곱(reveal-spec 6-2 "나")
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: crowdSeeds(31, false),
      revealSeenAt: SEEN_AT,
    });
    await openYard(page);
    expect(await nicknameButtonCount(page, rosterOf(31, false))).toBe(7);
    await expect(myOrnament(page, OWNER)).toHaveCount(1);
    await expect(crowdSign(page)).toContainText(signText(32));
  });
});

test.describe("an outsider in a big season (flows 07 Q7-15, 대표 결정 12-11)", () => {
  test("outsider_sees_no_nickname_of_anyone_in_a_forty_person_season", async ({
    page,
  }) => {
    await installApi(page, { seeds: crowdSeeds(40, false) });
    await openYard(page, outsiderTree);
    const dom = await wholeDom(page);
    for (const name of rosterOf(40, false))
      expect(dom, name).not.toContain(name);
  });

  test("outsider_in_a_forty_person_season_sees_the_same_sign_number_but_a_nameless_label", async ({
    page,
  }) => {
    // PM 기본값 2(#298 댓글): 보인 자리보다 함께한 사람이 많으면 반드시 그린다. 대표 결정 12-11: 글은 "함께한 {N}명",
    // N = 함께한 사람 전체 수(people_count). 주인 없는 40명 시즌이라 40. 이름은 "함께한 사람 보기"(숫자 없음, 바꾸지 않음)
    await installApi(page, { seeds: crowdSeeds(40, false), owner: null });
    await openYard(page, outsiderTree);
    await expect(crowdSign(page)).toHaveCount(1);
    await expect(crowdSign(page)).toBeVisible();
    await expect(crowdSign(page)).toContainText(signText(40));
    await expect(crowdSign(page)).not.toContainText("외");
    await expect(page.getByText(OLD_SIGN)).toHaveCount(0);
    await expect(crowdSign(page)).toHaveAccessibleName("함께한 사람 보기");
  });
});
