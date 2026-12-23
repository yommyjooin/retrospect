// 연출 끝 장면과 그 뒤 마당에서 내 장식 자리가 같다(reveal-spec 6-3 "사람마다 자기 장식 자리", 4절 "내 장식에 '나' 표",
// flows 07 마당 구성). PR #300 QA 반려(16–30명에서 끝 장면과 마당의 자리가 다름)를 막는다.
// 12-22 #714(대표 R1-C, flows 06 "트리 얼굴 공의 '나'"): 내 장식 표시는 "나" 글자가 아니라 칸 고리다(31명 이상은 눈길 내 사람 발밑 고리).
// 16명 이상의 장식은 aria-hidden이라 이름으로 찾을 수 없다. 그래서 고리 층([data-me-ring])만 보이게 찍은 그림의 가운데로 내 장식 자리를 본다
// (../feedback-714-scene/helpers.ts measureRing). 앞 판은 "나" 글자의 가운데로 보았다.
// 끝 장면과 마당은 같은 장면 위에 있으므로(reveal-spec 4절 "트리와 장식이 남은 채") 화면 좌표로 비교한다. 허용 오차 8px(장식 간격 32px의 1/4).
import { expect, test, type Page } from "@playwright/test";
import { OWNER, installApi } from "../flow-03/fake-api";
import { readTree } from "../flow-03/helpers";
import { expectMeRing, measureRing } from "../feedback-714-scene/helpers";
import {
  crowdSeeds,
  endTitle,
  laterButton,
  openRevealing,
  skipButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function centerOf(page: Page): Promise<[number, number] | null> {
  const m = await measureRing(page);
  return m.ring ? [m.ring.cx, m.ring.cy] : null;
}

const TOLERANCE = 8;

/** 고리가 움직임을 멈춘 뒤의 가운데(나타남·사라짐 전환이 끝날 때까지 기다린다) */
async function settledCenter(page: Page): Promise<[number, number]> {
  let last: [number, number] | null = null;
  await expect
    .poll(async () => {
      const prev = last;
      last = await centerOf(page);
      return (
        prev !== null &&
        last !== null &&
        Math.hypot(prev[0] - last[0], prev[1] - last[1]) < 1
      );
    })
    .toBe(true);
  const found = last as [number, number] | null;
  if (!found) throw new Error("고리가 없다");
  return found;
}

for (const [n, shape] of [
  [12, "big"],
  [20, "mid"],
  [40, "stand"],
] as const) {
  test(`with_${n}_people_${shape}_my_ornament_keeps_its_seat_from_the_end_scene_to_the_yard`, async ({
    page,
  }) => {
    await installApi(page, { seeds: crowdSeeds(n), revealSeenAt: null });
    await openRevealing(page);
    await skipButton(page).click();
    await expect(endTitle(page)).toBeVisible();
    await expectMeRing(page, "끝 장면");
    const end = await settledCenter(page);
    await laterButton(page).click();
    await expect(readTree(page)).toBeVisible();
    await expect(endTitle(page)).toHaveCount(0);
    await expectMeRing(page, "마당");
    const yard = await settledCenter(page);
    expect(
      Math.hypot(yard[0] - end[0], yard[1] - end[1]),
      `끝 장면 ${end.join(",")} → 마당 ${yard.join(",")}`,
    ).toBeLessThanOrEqual(TOLERANCE);
  });
}

test("the_end_scene_rings_my_ornament", async ({ page }) => {
  // reveal-spec 4절: 내 장식에 "나" 표 → 12-22 #714 R1-C 칸 고리
  await installApi(page, { seeds: crowdSeeds(12), revealSeenAt: null });
  await openRevealing(page);
  await skipButton(page).click();
  await expect(endTitle(page)).toBeVisible();
  await expectMeRing(page);
});

test("the_end_scene_rings_the_answerless_owner", async ({
  page,
}) => {
  // #679 PM 기본(대표 답 대기): 얼굴 장식 = summary.participants. 답 없는 시즌 주인도 들어 내 장식에 고리가 있다(앞 판 "나" 표)
  // (앞 판 flows 0-5 "공개 전 답이 없는 시즌 주인은 장식이 없다"와 다르다)
  await installApi(page, {
    viewerIsOwner: true,
    nickname: OWNER,
    seeds: crowdSeeds(12, false),
    revealSeenAt: null,
  });
  await openRevealing(page);
  await skipButton(page).click();
  await expect(endTitle(page)).toBeVisible();
  await expectMeRing(page);
});
