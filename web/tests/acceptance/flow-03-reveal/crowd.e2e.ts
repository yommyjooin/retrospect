// 16명 이상 마당(공개 후, 시안 7-1–7-10, reveal-spec 6절, flows 07 0-6·"누르는 곳" 표, 13차 결정 그대로):
// 15명 이하 = 장식을 누른다, 16–30명 = 트리에 모두(중간 장식, 누르지 않음, 팻말 없음), 31명 이상 = 트리엔 불빛만, 눈길에 여덟 + 팻말 "외 {n−8}명".
// 기준 n은 공개 시각에 고정한 얼굴 장식 명단의 수(summary.ornament_roster). 함께하지 않은 사람에게는 닉네임이 어디에도 없고,
// 팻말이 있으면 숫자를 보인다(대표 결정 12-11). 연출은 이미 본 계정이다(revealSeenAt: SEEN_AT).
// 화면 크기: 이 폴더는 chromium-360(360×740, 장면 배율 5)과 chromium-390(390×844, 배율 6)에서 돈다. reveal-spec 6-1 표로 두 배율 모두
// 30명까지 중간 장식이 들어간다(배율 4 화면의 20명 이상 stand는 여기서 보지 않는다).
import { expect, test } from "@playwright/test";
import { ME, OWNER, SEEN_AT, installApi } from "../flow-03/fake-api";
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
  SIGN_ANY_NUMBER,
  crowdSeeds,
  crowdSign,
  nicknameButtonCount,
  signText,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** n명 시즌의 얼굴 장식 명단 닉네임(나 포함) */
const rosterOf = (n: number, withMe = true) =>
  [...(withMe ? [ME] : []), ...CROWD.slice(0, n - (withMe ? 1 : 0))] as const;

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
    await openCrowdYard(page, 15);
    expect(await nicknameButtonCount(page, rosterOf(15))).toBe(15);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(crowdSign(page)).toHaveCount(0);
  });

  test("sixteen_people_put_everyone_on_the_tree_as_untappable_ornaments_with_no_sign", async ({
    page,
  }) => {
    // 16–30명: 장식을 누르지 않는다(사람 찾기는 [함께한 사람]). 장식은 aria-hidden, 장면 aria-label이 안내한다
    await openCrowdYard(page, 16);
    expect(await nicknameButtonCount(page, rosterOf(16))).toBe(0);
    await expect(myOrnament(page, ME)).toHaveCount(0);
    await expect(crowdSign(page)).toHaveCount(0);
    await expect(page.getByText(SIGN_ANY_NUMBER)).toHaveCount(0);
  });
});

test.describe("thirty and thirty-one (0-6 경계)", () => {
  test("thirty_people_are_still_all_on_the_tree_with_no_sign", async ({
    page,
  }) => {
    await openCrowdYard(page, 30);
    expect(await nicknameButtonCount(page, rosterOf(30))).toBe(0);
    await expect(crowdSign(page)).toHaveCount(0);
    await expect(page.getByText(SIGN_ANY_NUMBER)).toHaveCount(0);
  });

  test("thirty_one_people_stand_eight_on_the_snow_path_including_me", async ({
    page,
  }) => {
    // 눈길 여덟 = 나(공개 전 참여) + 섞은 일곱. 눈길 사람은 15명 이하 장식처럼 누른다
    await openCrowdYard(page, 31);
    expect(await nicknameButtonCount(page, rosterOf(31))).toBe(8);
    await expect(myOrnament(page, ME)).toHaveCount(1);
  });

  test("thirty_one_people_show_a_sign_with_the_other_twenty_three", async ({
    page,
  }) => {
    await openCrowdYard(page, 31);
    const sign = crowdSign(page);
    await expect(sign).toHaveCount(1);
    await expect(sign).toBeVisible();
    await expect(sign).toContainText(signText(31 - 8));
    const box = await sign.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
  });

  test("forty_people_show_the_sign_with_the_other_thirty_two", async ({
    page,
  }) => {
    await openCrowdYard(page, 40);
    expect(await nicknameButtonCount(page, rosterOf(40))).toBe(8);
    await expect(crowdSign(page)).toContainText(signText(40 - 8));
  });

  test("the_sign_opens_the_people_tab_of_the_reading_sheet", async ({
    page,
  }) => {
    await openCrowdYard(page, 31);
    await crowdSign(page).click();
    await expect(readSheet(page)).toBeVisible();
    await expect(peopleTab(page)).toHaveAttribute("aria-selected", "true");
  });

  test("an_answerless_owner_of_thirty_one_sees_eight_others_and_none_of_their_own", async ({
    page,
  }) => {
    // "나"는 공개 전 참여일 때만 선다(Q7-21): 답 없는 시즌 주인이면 눈길 여덟이 모두 남
    await installApi(page, {
      viewerIsOwner: true,
      nickname: OWNER,
      seeds: crowdSeeds(31, false),
      revealSeenAt: SEEN_AT,
    });
    await openYard(page);
    expect(await nicknameButtonCount(page, rosterOf(31, false))).toBe(8);
    await expect(myOrnament(page, OWNER)).toHaveCount(0);
    await expect(crowdSign(page)).toContainText(signText(31 - 8));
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

  test("outsider_sign_if_drawn_shows_a_number_but_its_name_has_no_count", async ({
    page,
  }) => {
    // 자리 수는 화면이 정한다(Q7-15). 그 수가 31 이상이라 팻말을 그리면: 글은 "외 {k}명"(숫자 보임), 이름은 "함께한 사람 보기"(숫자 없음)
    await installApi(page, { seeds: crowdSeeds(40, false) });
    await openYard(page, outsiderTree);
    const signs = await crowdSign(page).count();
    test.info().annotations.push({
      type: "outsider-sign",
      description:
        signs === 0 ? "팻말 없음(화면이 고른 자리 수 30 이하)" : "팻말 있음",
    });
    if (signs > 0) {
      await expect(crowdSign(page)).toContainText(SIGN_ANY_NUMBER);
      await expect(crowdSign(page)).toHaveAccessibleName("함께한 사람 보기");
    }
  });
});
