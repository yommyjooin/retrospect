// 세 탭(시즌 /seasons, 다이어리 /diary, 더보기 /more)의 제목 h1이 한 자리에 같은 크기로 있다(이슈 #478).
// 명세: docs/design/system.md "4-1. 탭 첫 화면의 제목 자리"(표: 머리 56, 제목 위 여백 0, --t-scene 22/1.25, y 14.25, 높이 27.5,
// x = 칸 왼쪽 + 20, 제목 색은 면이 정함, 제목 옆 버튼 없음, 머리 아래 첫 요소, "테스트가 재는 값" 1–3, 허용 오차 ±1px).
// 넓은 화면의 칸은 system.md 10-1(W ≥ 900이면 480, 가운데) → 1280에서 칸 왼쪽 400.
// 틀렸다면 보일 증거: 아래 탭으로 오갈 때 제목이 움직이거나 크기가 바뀐다.
import { expect, test, type Page } from "@playwright/test";
import {
  HEAD_HEIGHT,
  TABS,
  TOL,
  controlsInHeadBand,
  describeMetrics,
  expectAtTheSharedSpot,
  installTabsApi,
  seasonTabAction,
  settledTitle,
  tabLink,
  title,
  type TabName,
  type TitleMetrics,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 창 크기를 테스트가 정한다. chromium 프로젝트 둘에서 같은 것을 두 번 돌지 않게 chromium-360에서 건너뛴다 */
test.beforeEach(() => {
  test.skip(
    test.info().project.name === "chromium-360",
    "창 크기를 테스트가 정한다(chromium-390·webkit-390에서 돈다)",
  );
});

/** 아래 탭을 눌러 그 탭으로 가고 제목을 잰다 */
async function goToTab(page: Page, name: TabName): Promise<TitleMetrics> {
  const path = TABS.find((t) => t.name === name)?.path ?? "";
  await tabLink(page, name).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(path);
  return settledTitle(page);
}

/** 시즌 → 다이어리 → 더보기 → 시즌 → 더보기 → 다이어리 → 시즌. 화면마다 잰 값(이름과 함께) */
async function walkTabs(page: Page): Promise<[string, TitleMetrics][]> {
  await page.goto("/seasons");
  const out: [string, TitleMetrics][] = [["시즌", await settledTitle(page)]];
  const order: TabName[] = ["다이어리", "더보기", "시즌", "더보기", "다이어리", "시즌"];
  for (const name of order) out.push([name, await goToTab(page, name)]);
  return out;
}

function expectSameSpot(walk: [string, TitleMetrics][]): void {
  const [firstName, first] = walk[0] ?? [];
  if (!first) throw new Error("잰 값이 없다");
  for (const [name, m] of walk.slice(1)) {
    const d = `${firstName} ${describeMetrics(first)} / ${name} ${describeMetrics(m)}`;
    expect(Math.abs(m.y - first.y), `y가 다르다: ${d}`).toBeLessThanOrEqual(TOL);
    expect(Math.abs(m.x - first.x), `x가 다르다: ${d}`).toBeLessThanOrEqual(TOL);
    expect(
      Math.abs(m.height - first.height),
      `높이가 다르다: ${d}`,
    ).toBeLessThanOrEqual(TOL);
    expect(m.fontSize, `글자 크기가 다르다: ${d}`).toBe(first.fontSize);
    expect(m.fontWeight, `글자 굵기가 다르다: ${d}`).toBe(first.fontWeight);
    expect(m.fontFamily, `글꼴이 다르다: ${d}`).toBe(first.fontFamily);
  }
}

test.describe("phone 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const tab of TABS) {
    test(`title_on_${tab.path.slice(1)}_tab_is_at_y_14_25_height_27_5_x_20_in_22px_weight_400`, async ({
      page,
    }) => {
      await installTabsApi(page);
      await page.goto(tab.path);
      expectAtTheSharedSpot(await settledTitle(page), tab.path, 0);
    });
  }

  test("title_does_not_move_or_resize_when_switching_between_the_three_tabs", async ({
    page,
  }) => {
    await installTabsApi(page);
    const walk = await walkTabs(page);
    expectSameSpot(walk);
    for (const [name, m] of walk) expectAtTheSharedSpot(m, name, 0);
  });

  test("season_tab_empty_state_title_is_at_the_same_spot_as_diary_and_more", async ({
    page,
  }) => {
    await installTabsApi(page, []);
    await page.goto("/seasons");
    await expect(
      page.getByText("답을 남기거나 만든 시즌이 여기에 모여요.", {
        exact: true,
      }),
    ).toBeVisible();
    const season = await settledTitle(page);
    expectAtTheSharedSpot(season, "/seasons 빈 상태", 0);
    const diary = await goToTab(page, "다이어리");
    expectSameSpot([
      ["시즌 빈 상태", season],
      ["다이어리", diary],
    ]);
  });

  test("season_tab_title_does_not_use_the_26px_screen_title_size", async ({
    page,
  }) => {
    // 4-1 "시즌 탭도 --t-screen(26px)을 쓰지 않는다" — 반례를 이름으로 남긴다
    await installTabsApi(page);
    await page.goto("/seasons");
    const m = await settledTitle(page);
    expect(m.fontSize, describeMetrics(m)).not.toBe(26);
    expect(m.y, `제목 위 여백 0(머리 위 padding-top 없음): ${describeMetrics(m)}`).toBeLessThan(
      HEAD_HEIGHT - m.height,
    );
  });

  test("season_tab_two_buttons_sit_below_the_header_not_inside_it", async ({
    page,
  }) => {
    // 4-1 "시즌 탭의 두 버튼 줄은 제목 아래 첫 줄이고 머리 안에 넣지 않는다"
    await installTabsApi(page);
    await page.goto("/seasons");
    const t = await settledTitle(page);
    for (const name of ["새 시즌 만들기", "초대 코드로 들어가기"]) {
      const b = await seasonTabAction(page, name).boundingBox();
      if (!b) throw new Error(`${name} 상자가 없다`);
      expect(
        b.y,
        `${name} 위 y ${b.y.toFixed(1)}는 머리(0–${HEAD_HEIGHT}) 아래여야 한다`,
      ).toBeGreaterThanOrEqual(HEAD_HEIGHT - TOL);
      expect(b.y, `${name}가 제목(${describeMetrics(t)})보다 아래`).toBeGreaterThan(
        t.y + t.height,
      );
    }
  });

  for (const tab of TABS) {
    test(`no_button_or_link_beside_the_title_on_${tab.path.slice(1)}_tab`, async ({
      page,
    }) => {
      // 4-1 "제목 옆 버튼: 탭 첫 화면에는 없다"
      await installTabsApi(page);
      await page.goto(tab.path);
      await settledTitle(page);
      expect(await controlsInHeadBand(page)).toEqual([]);
    });
  }

  test("season_tab_title_is_white_with_a_shadow_and_paper_tabs_titles_are_ink_without_shadow", async ({
    page,
  }) => {
    // 4-1 "제목 색은 면이 정한다(1-4)": 시즌 탭(테마 바탕) --tx 흰색 + --title-shadow, 다이어리·더보기(종이) 먹색 #141414 + 그림자 없음
    await installTabsApi(page);
    await page.goto("/seasons");
    const season = await settledTitle(page);
    expect(season.color).toBe("rgb(255, 255, 255)");
    expect(season.textShadow).not.toBe("none");
    for (const name of ["다이어리", "더보기"] as const) {
      const m = await goToTab(page, name);
      expect(m.color, name).toBe("rgb(20, 20, 20)");
      expect(m.textShadow, name).toBe("none");
    }
  });
});

test.describe("wide window 1280x800", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  for (const tab of TABS) {
    test(`wide_title_on_${tab.path.slice(1)}_tab_is_at_x_420_and_y_14_25`, async ({
      page,
    }) => {
      // 4-1 "테스트가 재는 값" 2: x 420(= 칸 400 + 20), y 14.25
      await installTabsApi(page);
      await page.goto(tab.path);
      expectAtTheSharedSpot(await settledTitle(page), tab.path, 400);
    });
  }

  test("wide_title_does_not_move_when_switching_between_the_three_tabs", async ({
    page,
  }) => {
    await installTabsApi(page);
    const walk = await walkTabs(page);
    expectSameSpot(walk);
    for (const [name, m] of walk) expectAtTheSharedSpot(m, name, 400);
  });
});

test("each_tab_has_exactly_one_level_1_title", async ({ page }) => {
  // 잰 것이 그 화면의 제목이라는 전제: 탭 화면마다 보이는 h1은 하나
  await page.setViewportSize({ width: 390, height: 844 });
  await installTabsApi(page);
  for (const tab of TABS) {
    await page.goto(tab.path);
    await expect(title(page)).toHaveCount(1);
    await expect(title(page)).toBeVisible();
  }
});
