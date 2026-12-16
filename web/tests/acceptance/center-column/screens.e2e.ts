// 넓은 화면(1280×800)에서 화면마다 모든 내용이 가운데 한 칸 [400, 880] 안에 있고 문서 가로 스크롤이 없다(이슈 #457).
// 명세: docs/design/system.md 10-1 "규칙 한 줄", "칸 안에 두는 것" 표, "확인 기준" 표(1280×800 줄).
// 화면 여는 법은 각 흐름 폴더의 가짜 API·손잡이를 그대로 쓴다(고치지 않고 import만).
import { expect, test, type Page } from "@playwright/test";
import { installApi as installEntryApi } from "../flow-01/fake-api";
import { expectLanding } from "../flow-01c/helpers";
import { installApi as installLandingApi } from "../flow-01c/fake-api";
import { enterByCode } from "../flow-01b/helpers";
import { installApi as installBeforeApi } from "../flow-02/fake-api";
import { openYard as openBeforeYard } from "../flow-02/helpers";
import { installApi as installAfterApi } from "../flow-03/fake-api";
import { openYard as openAfterYard } from "../flow-03/helpers";
import {
  askStatus,
  freeze,
  myLightButton,
  openRevealing,
  revealScene,
  skipButton,
  stepUntil,
} from "../flow-03-reveal/helpers";
import {
  installApi as installSeasonTabApi,
  codeOf,
  DAY,
  seasonIn,
} from "../flow-14/fake-api";
import { openDiary, yearEnd, book } from "../diary/helpers";
import { openMoreScreen } from "../more-logout/helpers";
import {
  boxOf,
  expectAllContentInColumn,
  expectInsideColumn,
  expectSceneSpansColumn,
  expectSpansColumn,
  tabBar,
  tabBarBandOutsideColumn,
} from "./helpers";

test.use({
  timezoneId: "Asia/Seoul",
  locale: "ko-KR",
  viewport: { width: 1280, height: 800 },
});

const LINK_ERROR_TITLE = "이 링크로는 마당을 찾지 못했어요";

/** 고정 창 너비 테스트는 chromium 프로젝트 둘에서 같은 것을 두 번 돌지 않게 chromium-360에서 건너뛴다 */
test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

async function expectTabBarIsColumn(page: Page): Promise<void> {
  await expect(tabBar(page)).toBeVisible();
  await expectSpansColumn(tabBar(page), "아래 탭 막대");
  expect(await tabBarBandOutsideColumn(page)).toBeNull();
}

test.describe("wide window 1280x800", () => {
  test("first_address_landing_draws_everything_inside_the_center_column", async ({
    page,
  }) => {
    await installLandingApi(page, { loggedIn: false });
    await page.goto("/");
    await expectLanding(page);
    await expectAllContentInColumn(page);
  });

  test("yard_before_reveal_scene_box_is_the_column_and_all_content_is_inside", async ({
    page,
  }) => {
    await installBeforeApi(page, { others: ["귤껍질", "눈오리", "단팥"] });
    await openBeforeYard(page);
    await expectSceneSpansColumn(page);
    await expectAllContentInColumn(page);
  });

  test("yard_after_reveal_scene_box_is_the_column_and_all_content_is_inside", async ({
    page,
  }) => {
    await installAfterApi(page);
    await openAfterYard(page);
    await expectSceneSpansColumn(page);
    await expectAllContentInColumn(page);
  });

  test("season_tab_with_cards_keeps_cards_and_tab_bar_in_the_column", async ({
    page,
  }) => {
    await installSeasonTabApi(page, {
      pages: [
        [
          seasonIn("우리들의 크리스마스", codeOf(0), 3 * DAY, true),
          seasonIn("가을 독서 모임", codeOf(1), 9 * DAY, false),
        ],
      ],
    });
    await page.goto("/seasons");
    await expect(
      page.getByRole("link", { name: /^우리들의 크리스마스, / }),
    ).toBeVisible();
    await expectTabBarIsColumn(page);
    await expectAllContentInColumn(page);
  });

  test("season_tab_empty_state_yard_stays_in_the_column", async ({ page }) => {
    await installSeasonTabApi(page, { pages: [[]] });
    await page.goto("/seasons");
    await expect(
      page.getByText("답을 남기거나 만든 시즌이 여기에 모여요.", {
        exact: true,
      }),
    ).toBeVisible();
    await expectTabBarIsColumn(page);
    await expectAllContentInColumn(page);
  });

  test("diary_keeps_answers_and_tab_bar_in_the_column", async ({ page }) => {
    await openDiary(page, { seasons: [yearEnd(), book()] });
    await expectTabBarIsColumn(page);
    await expectAllContentInColumn(page);
  });

  test("more_screen_keeps_rows_and_tab_bar_in_the_column", async ({ page }) => {
    await openMoreScreen(page);
    await expectTabBarIsColumn(page);
    await expectAllContentInColumn(page);
  });

  test("link_error_card_is_inside_the_column_and_not_wider_than_it", async ({
    page,
  }) => {
    await installEntryApi(page);
    await page.goto("/i/ZZZZ-ZZZZ");
    const title = page.getByText(LINK_ERROR_TITLE, { exact: true });
    await expect(title).toBeVisible();
    await expect(enterByCode(page)).toBeVisible();
    // 오류 카드 상자 = 제목과 "코드로 들어가기"를 함께 담은 가장 작은 요소(README "정한 것")
    const card = title
      .locator("xpath=ancestor::*")
      .filter({ has: enterByCode(page) })
      .last();
    await expectInsideColumn(card, "오류 카드 상자");
    expect((await boxOf(card)).width).toBeLessThanOrEqual(480 + 1);
    await expectAllContentInColumn(page);
  });

  test("unknown_path_link_error_card_is_inside_the_column", async ({
    page,
  }) => {
    await installEntryApi(page);
    await page.goto("/no-such-page");
    await expect(
      page.getByText(LINK_ERROR_TITLE, { exact: true }),
    ).toBeVisible();
    await expectAllContentInColumn(page);
  });

  test("reveal_stage_scene_and_skip_button_are_inside_the_column", async ({
    page,
  }) => {
    await installAfterApi(page, { revealSeenAt: null });
    await openRevealing(page);
    await expectSpansColumn(revealScene(page), "공개일 장면");
    await expectSceneSpansColumn(page);
    await expectInsideColumn(skipButton(page), "건너뛰기");
    await expectAllContentInColumn(page);
  });

  test("reveal_stage_my_light_button_is_placed_by_the_column_not_the_window", async ({
    page,
  }) => {
    // 연출 4단계의 사람 자리는 장면 상자(칸) 기준이다(10-1 공개일 연출 줄, 구현 메모 RevealStage)
    await installAfterApi(page, { revealSeenAt: null });
    await openRevealing(page);
    await freeze(page);
    expect(await stepUntil(page, askStatus(page), 20_000)).not.toBeNull();
    await expect(myLightButton(page)).toBeVisible();
    await expectInsideColumn(myLightButton(page), "내 불빛을 트리에 걸기");
    await expectAllContentInColumn(page);
  });
});
