// 공개 후 마당의 둘러보기 말풍선(#462 공개 후 판): 트리 → 얼굴 장식, 칩 말풍선 없음, 공개 전 판과 따로 기기에 한 번, 연출이 열리는 진입에는 없음.
// 명세: docs/design/flows/07-after-reveal.md "마당 구성" 둘러보기 공개 후 판 표와 아래 줄들, 02-yard-before.md "둘러보기 말풍선"(규칙 공통),
// ❓Q2-462b 기본값 A(판마다 기기에 한 번), 확정 문구(PM 브리핑 12-16).
// 가짜 API: ../flow-03/fake-api.ts(공개 12-25 19:00, 지금 12-26 12:00. 기본 계정 털실은 함께한 사람, 연출은 이미 봄).
// 공개 전 판은 ../flow-02/fake-api.ts(공개 전 링크 시즌). 같은 브라우저 문맥(기기 저장소)의 두 페이지로 "같은 기기"를 만든다.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBefore } from "../flow-02/fake-api";
import { markTourSeen } from "../tour-seen";
import { openYard as openBeforeYard } from "../flow-02/helpers";
import { ME, installApi, seedsWithoutMe } from "../flow-03/fake-api";
import {
  YARD_PATH,
  anyTree,
  openYard,
  readSheet,
  readTree,
  reenter,
} from "../flow-03/helpers";
import {
  AFTER,
  BEFORE,
  expectBubble,
  expectLastButtons,
  expectMiddleButtons,
  expectNoTourFor,
  gotItButton,
  nextButton,
  skipButton,
  tour,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

async function enterAsReader(page: Page) {
  const api = await installApi(page, { tourSeen: false });
  await openYard(page);
  await expectBubble(page, AFTER.treeReader);
  return api;
}

test.describe("after-reveal tour", () => {
  test("reader_first_entry_after_reveal_shows_tree_then_face_and_no_chip_bubble", async ({
    page,
  }) => {
    await enterAsReader(page);
    await expectMiddleButtons(page);
    await nextButton(page).click();
    await expectBubble(page, AFTER.faceReader);
    await expectLastButtons(page);
    await gotItButton(page).click();
    await expect(tour(page)).toHaveCount(0);
    // 공개 후 판에는 칩 말풍선이 없다(1–2개)
    await expect(page.getByText(BEFORE.chip)).toHaveCount(0);
    await expect(readSheet(page)).toHaveCount(0);
  });

  test("pressing_the_tree_on_the_last_after_bubble_opens_the_reading_sheet", async ({
    page,
  }) => {
    await enterAsReader(page);
    await nextButton(page).click();
    await expectBubble(page, AFTER.faceReader);
    await readTree(page).click({ force: true });
    await expect(readSheet(page)).toBeVisible();
    await expect(tour(page)).toHaveCount(0);
  });

  test("after_reveal_tour_shows_once_per_device", async ({ page }) => {
    await enterAsReader(page);
    await skipButton(page).click();
    await reenter(page);
    await expectNoTourFor(page);
  });

  test("the_before_reveal_mark_does_not_hide_the_after_reveal_tour_and_vice_versa", async ({
    page,
    context,
  }) => {
    // 같은 기기: 공개 전 마당에서 둘러보기를 본다
    await installBefore(page, {
      tourSeen: false,
      mine: [{ question: 0, body: "뜨개질" }],
      others: ["몽글"],
    });
    await openBeforeYard(page);
    await expectBubble(page, BEFORE.tree);
    await skipButton(page).click();
    await page.close();
    // 공개 후 마당에서는 공개 후 판이 따로 한 번 뜬다
    const after = await context.newPage();
    await installApi(after, { tourSeen: false });
    await openYard(after);
    await expectBubble(after, AFTER.treeReader);
    await skipButton(after).click();
    await after.close();
    // 공개 전 판은 여전히 본 것이다. 브라우저 시계(page.clock)는 문맥에 남아 지금 = 12-26이라 공개일을 다음 해로 둔다
    const before2 = await context.newPage();
    await installBefore(before2, {
      tourSeen: false,
      mine: [{ question: 0, body: "뜨개질" }],
      others: ["몽글"],
      revealAt: "2027-12-25T00:00:00+09:00",
    });
    await openBeforeYard(before2);
    await expectNoTourFor(before2);
  });

  test("an_entry_that_opens_the_reveal_show_has_no_tour_and_the_next_entry_has_it", async ({
    page,
  }) => {
    // 연출을 아직 안 본 함께한 사람: 이 진입은 연출이 열린다
    const api = await installApi(page, { tourSeen: false, revealSeenAt: null });
    await page.goto(YARD_PATH);
    await expect(
      page.getByRole("group", { name: /^공개일 장면/ }),
    ).toBeVisible();
    await expectNoTourFor(page, 3_000);
    // 다른 기기에서 연출을 본 것으로 두고 다시 들어온다: 연출 진입은 표시를 적지 않았다
    api.revealSeenAt = "2026-12-25T19:10:00+09:00";
    await page.reload();
    await expect(readTree(page)).toBeVisible();
    await expectBubble(page, AFTER.treeReader);
  });

  test("a_person_who_did_not_take_part_gets_the_outsider_after_tour", async ({
    page,
  }) => {
    // 함께하지 않은 사람: 트리 "하나 남기면 모두의 답이 열려요", 얼굴 "답을 하나 남기면 누구인지 보여요"
    await installApi(page, { tourSeen: false, seeds: seedsWithoutMe() });
    await page.goto(YARD_PATH);
    await expect(anyTree(page)).toBeVisible();
    // 공개 후 첫 진입에 초대 말풍선이 뜨는지는 명세에 없다(README "모호한 점"). 뜨면 다음 진입에서 본다
    const shown = await tour(page)
      .waitFor({ state: "visible", timeout: 4_000 })
      .then(() => true)
      .catch(() => false);
    if (!shown) {
      await anyTree(page).click({ force: true });
      await page.keyboard.press("Escape");
      await page.reload();
      await expect(anyTree(page)).toBeVisible();
    }
    await expectBubble(page, AFTER.treeOutsider);
    await nextButton(page).click();
    await expectBubble(page, AFTER.faceOutsider);
    expect(await tour(page).innerText()).not.toContain(ME);
  });
  test("showing_the_first_after_bubble_writes_seen_tour_after", async ({
    page,
  }) => {
    await enterAsReader(page);
    expect(
      await page.evaluate(() => localStorage.getItem("seen:tour-after")),
    ).not.toBeNull();
  });

  test("a_device_that_already_has_seen_tour_after_gets_no_after_tour", async ({
    page,
  }) => {
    await markTourSeen(page);
    await installApi(page, { tourSeen: false });
    await openYard(page);
    await expectNoTourFor(page);
  });
});
