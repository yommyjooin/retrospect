// 이슈 #679 반례: 공개 전에는 summary.participants가 와도(서버는 공개 전에도 준다, answers 계약 SeasonSummary)
// 공개 후 얼굴 장식·연출로 그리지 않는다. 공개 전 마당은 흐름 02 모습 그대로다(바꾸지 않음).
// 공개 여부는 시즌의 reveal_at으로 정한다(서버 is_revealed: now >= reveal_at). 이 파일은 공개일을 서버·브라우저 시계보다 5일 뒤로 둔다.
import { expect, test } from "@playwright/test";
import { ME } from "../flow-03/fake-api";
import {
  anyNameTag,
  beforeChip,
  ornament,
  readSheet,
  readTree,
  revealedChip,
  wholeDom,
  YARD_PATH,
} from "../flow-03/helpers";
import { appearsWithin, skipButton } from "../flow-03-reveal/helpers";
import {
  OTHER,
  OWNER_VIEW,
  PARTICIPANT_VIEW,
  expectServerShaped,
  installServerShaped,
  twoPeopleSeeds,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.afterEach(({ page }) => {
  expectServerShaped(page);
});

/** 서버·브라우저 시계(NOW = 12-26 12:00 서울)보다 5일 뒤 */
const LATER_REVEAL_AT = "2026-12-31T19:00:00+09:00";

async function openBeforeYard(page: import("@playwright/test").Page) {
  await page.goto(YARD_PATH);
  await expect(beforeChip(page).first()).toBeVisible();
}

test.describe("before reveal the yard stays as it was (flow 02)", () => {
  test("before_reveal_the_owner_gets_no_reveal_even_with_participants_in_the_summary", async ({
    page,
  }) => {
    const api = await installServerShaped(page, {
      ...OWNER_VIEW,
      revealAt: LATER_REVEAL_AT,
      revealSeenAt: null,
    });
    await openBeforeYard(page);
    expect(await appearsWithin(skipButton(page), 2_000)).toBe(false);
    // 요약은 실제로 받았고 함께한 사람 둘이 들어 있었다(반례가 성립하는지)
    const summaries = api.callsTo("GET /invites/{code}/summary");
    expect(summaries.length).toBeGreaterThan(0);
    expect(
      api
        .participants()
        .map((p) => p.nickname)
        .sort(),
    ).toEqual([ME, OTHER].sort());
  });

  test("before_reveal_participants_are_not_drawn_as_revealed_face_ornaments", async ({
    page,
  }) => {
    await installServerShaped(page, {
      ...PARTICIPANT_VIEW,
      revealAt: LATER_REVEAL_AT,
    });
    await openBeforeYard(page);
    await expect(revealedChip(page)).toHaveCount(0);
    await expect(readTree(page)).toHaveCount(0);
    await expect(anyNameTag(page)).toHaveCount(0);
    // 공개 전 마당의 사람(흐름 02 앞모습)을 눌러도 공개 후 이름표("…님 답 넘겨 읽기")·읽기 시트가 나오지 않는다
    const other = ornament(page, OTHER);
    if ((await other.count()) > 0) {
      await other.first().click();
      await expect(anyNameTag(page)).toHaveCount(0);
      await expect(readSheet(page)).toHaveCount(0);
    }
  });

  test("before_reveal_no_other_persons_answer_body_is_on_the_page", async ({
    page,
  }) => {
    await installServerShaped(page, {
      ...OWNER_VIEW,
      revealAt: LATER_REVEAL_AT,
      revealSeenAt: null,
    });
    await openBeforeYard(page);
    const others = twoPeopleSeeds().filter((s) => s.by !== ME);
    const dom = await wholeDom(page);
    for (const s of others) expect(dom, s.body).not.toContain(s.body);
  });
});
