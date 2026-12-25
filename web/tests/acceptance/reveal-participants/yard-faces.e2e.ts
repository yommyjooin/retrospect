// 이슈 #679: 공개 후 마당의 얼굴 장식은 서버가 보내는 summary.participants로 그린다(answers 계약 SeasonSummary, #420).
// 서버는 summary.ornament_roster를 보내지 않는다. 운영(0.7.0)에서 공개된 시즌 마당에 사람이 하나도 없던 버그를 막는다.
// PM 기본(대표 답 대기, 이슈 #679 "열린 것"): 얼굴 = participants(공개 후 처음 답한 사람·답 없는 시즌 주인 포함).
// 인원 모양(reveal-spec 6절): 1–15 big(장식 버튼 = 닉네임), 16–30 mid(누르지 않음, 내 장식에 칸 고리만 — 12-22 #714 R1-C, 앞 판 "나" 글자 표), 31 이상 stand(눈길 여덟 + 팻말).
import { expect, test } from "@playwright/test";
import {
  FACE_OTHERS,
  ME,
  OWNER,
  PRIVATE_ONLY_OTHER,
} from "../flow-03/fake-api";
import {
  faceOrnaments,
  myOrnament,
  openYard,
  ornament,
} from "../flow-03/helpers";
import {
  CROWD,
  crowdSeeds,
  crowdSign,
  signText,
} from "../flow-03-reveal/helpers";
import {
  OTHER,
  OWNER_VIEW,
  PARTICIPANT_VIEW,
  expectServerShaped,
  faceButtonCount,
  installServerShaped,
} from "./helpers";
import { expectMeRing } from "../feedback-714-scene/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.afterEach(({ page }) => {
  expectServerShaped(page);
});

test.describe("two people as in the owner's report (12-22)", () => {
  test("the_owner_who_answered_sees_both_faces_in_the_yard_after_reveal", async ({
    page,
  }) => {
    await installServerShaped(page, OWNER_VIEW);
    await openYard(page);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(ornament(page, OTHER)).toHaveCount(1);
    expect(await faceButtonCount(page, [ME, OTHER])).toBe(2);
    await expect(faceOrnaments(page)).toHaveCount(0);
  });

  test("the_other_participant_sees_both_faces_in_the_yard_after_reveal", async ({
    page,
  }) => {
    await installServerShaped(page, PARTICIPANT_VIEW);
    await openYard(page);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(ornament(page, OTHER)).toHaveCount(1);
    expect(await faceButtonCount(page, [ME, OTHER])).toBe(2);
  });

  test("my_face_in_a_two_person_yard_wears_the_me_ring", async ({ page }) => {
    // flows 07 마당 구성(12-22 #714 R1-C): 내 장식은 칸 고리, 아래 "나" 글자 없음. 남의 장식 이름에는 "(나)"가 없다
    await installServerShaped(page, OWNER_VIEW);
    await openYard(page);
    await expect(myOrnament(page, ME)).toBeVisible();
    await expectMeRing(page);
    await expect(myOrnament(page, OTHER)).toHaveCount(0);
  });
});

test.describe("fifteen or fewer participants (big)", () => {
  test("the_yard_has_exactly_one_face_per_participant_in_a_six_person_season", async ({
    page,
  }) => {
    // 기본 시즌: participants = 털실(나)·하늘·가람·눈오리·다온(공개 후 처음 남김)·솔방울(답 없는 주인). 몽글(나만 보는 답만)은 아니다
    await installServerShaped(page);
    await openYard(page);
    for (const name of FACE_OTHERS)
      await expect(ornament(page, name), name).toHaveCount(1);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(ornament(page, PRIVATE_ONLY_OTHER)).toHaveCount(0);
    expect(
      await faceButtonCount(page, [ME, ...FACE_OTHERS, PRIVATE_ONLY_OTHER]),
    ).toBe(6);
    await expectMeRing(page);
  });

  test("a_person_who_first_answered_after_reveal_has_a_face", async ({
    page,
  }) => {
    // PM 기본(#679): 공개 후 처음 답한 사람도 participants라 얼굴이 있다
    await installServerShaped(page);
    await openYard(page);
    await expect(ornament(page, "다온")).toHaveCount(1);
    await expect(ornament(page, OWNER)).toHaveCount(1);
  });
});

test.describe("sixteen or more participants", () => {
  test("with_twenty_one_participants_every_face_is_on_the_tree_and_mine_wears_the_me_ring", async ({
    page,
  }) => {
    // 20명 + 답 없는 주인 = 함께한 사람 21명: mid(트리에 모두, 누르지 않음). 내 장식에 "나" 표(reveal-spec 4·6절)
    await installServerShaped(page, { seeds: crowdSeeds(20) });
    await openYard(page);
    await expectMeRing(page);
    expect(
      await faceButtonCount(page, [ME, OWNER, ...CROWD.slice(0, 19)]),
    ).toBe(0);
    await expect(crowdSign(page)).toHaveCount(0);
  });

  test("with_thirty_two_participants_eight_stand_on_the_path_including_me_and_the_sign_counts_everyone", async ({
    page,
  }) => {
    // 31명 + 답 없는 주인 = 32명: stand. 눈길 여덟(나 포함) + 팻말 "함께한 32명"(reveal-spec 6-2)
    await installServerShaped(page, { seeds: crowdSeeds(31) });
    await openYard(page);
    expect(
      await faceButtonCount(page, [ME, OWNER, ...CROWD.slice(0, 30)]),
    ).toBe(8);
    await expect(myOrnament(page, ME)).toHaveCount(1);
    await expect(crowdSign(page)).toContainText(signText(32));
  });
});
