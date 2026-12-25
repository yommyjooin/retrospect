// 픽셀 아이콘 한 벌(이슈 #233): 시즌 주인 머리 ←·공유, 시즌 관리 ← 두 곳(관리, 관리 · 질문 다듬기), 시즌 만들기 ←·×.
// 명세: design/current/season-head-icons.md 4절(이름)·5절 원본(7×7칸, viewBox 0 0 7 7, 21×21, crispEdges, currentColor, 선 없음,
// aria-hidden, 48×48 버튼 가운데)·9절(D-198a A, D-198b 가)·10절(C-198a 다섯 곳, C-198c "시즌 목록으로"), system.md 4·7절,
// flows 10 "헤더"(1단계 빈칸 · ×, 그 뒤 단계 ← · ×). 계정 삭제 ←는 ../account-delete/look.e2e.ts.
// 범위 밖: 기본 마당 머리(Yard), 시트 닫기, 아래 탭(season-head-icons.md 11절).
import { expect, test, type Page } from "@playwright/test";
import { installApi, type FakeApi, type SeedSeason } from "./fake-api";
import { manageRow, openStep1, shareButton, toStep2 } from "./helpers";
import { expectPixelIcon, headerIcons, inspectIcon } from "./pixel-icon";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 시즌 주인 머리 ←. 이름은 4절·C-198c "시즌 목록으로" */
const ownerBack = (p: Page) =>
  p
    .getByRole("button", { name: "시즌 목록으로", exact: true })
    .or(p.getByRole("link", { name: "시즌 목록으로", exact: true }));

async function openOwnerYard(
  page: Page,
  seed: SeedSeason = {},
): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, seasons: [seed] });
  await page.goto(`/i/${api.season.invite_code}`);
  await expect(
    page.getByRole("button", { name: "관리", exact: true }),
  ).toBeVisible();
  return api;
}

async function openManage(page: Page): Promise<void> {
  const api = await installApi(page, { loggedIn: true, seasons: [{}] });
  await page.goto(`/i/${api.season.invite_code}/manage`);
  await expect(page.getByRole("heading", { name: "시즌 관리" })).toBeVisible();
}

test.describe("season owner head on the scene", () => {
  test("owner_head_back_is_the_pixel_back_icon_named_season_list_with_a_hard_2px_ink_shadow", async ({
    page,
  }) => {
    await openOwnerYard(page);
    await expect(ownerBack(page)).toHaveCount(1);
    const r = await inspectIcon(ownerBack(page));
    expectPixelIcon(r, "back", "scene", "시즌 주인 머리 ←");
    expect(r.ariaLabel).toBe("시즌 목록으로");
  });

  test("owner_head_back_is_not_named_back_any_more", async ({ page }) => {
    await openOwnerYard(page);
    await expect(
      page.getByRole("button", { name: "뒤로", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "뒤로", exact: true }),
    ).toHaveCount(0);
  });

  test("owner_head_share_is_the_pixel_share_icon_with_the_same_hard_2px_ink_shadow", async ({
    page,
  }) => {
    await openOwnerYard(page);
    const r = await inspectIcon(shareButton(page));
    expectPixelIcon(r, "share", "scene", "시즌 주인 머리 공유");
  });

  test("owner_head_back_and_share_sit_on_one_line_with_back_left_of_share", async ({
    page,
  }) => {
    await openOwnerYard(page);
    const back = await ownerBack(page).boundingBox();
    const share = await shareButton(page).boundingBox();
    expect(back && share).toBeTruthy();
    if (!back || !share) return;
    expect(back.x).toBeLessThan(share.x);
    expect(
      Math.abs(back.y + back.height / 2 - (share.y + share.height / 2)),
    ).toBeLessThanOrEqual(1);
  });
});

test.describe("season manage header on paper", () => {
  test("manage_header_back_is_the_pixel_back_icon_on_paper_without_shadow", async ({
    page,
  }) => {
    await openManage(page);
    const icons = await headerIcons(page);
    expect(
      icons.length,
      "시즌 관리 머리에 아이콘 버튼(←)이 있다",
    ).toBeGreaterThan(0);
    const [back] = icons;
    if (!back) return;
    expectPixelIcon(back, "back", "paper", "시즌 관리 머리 ←");
  });

  test("manage_question_tidy_header_back_is_the_pixel_back_icon_on_paper_without_shadow", async ({
    page,
  }) => {
    await openManage(page);
    await manageRow(page, "질문").click();
    await expect(
      page.getByRole("heading", { name: "질문 목록", exact: true }),
    ).toBeVisible();
    const icons = await headerIcons(page);
    // 시안 C-11: 머리 ←만
    expect(icons, "질문 다듬기 머리 아이콘은 ← 하나").toHaveLength(1);
    const [back] = icons;
    if (!back) return;
    expectPixelIcon(back, "back", "paper", "관리 · 질문 다듬기 머리 ←");
  });
});

test.describe("season create header on paper", () => {
  test("create_step1_header_has_only_the_pixel_close_icon", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await openStep1(page);
    const icons = await headerIcons(page);
    // flows 10 "헤더": 1단계 빈칸 · ×
    expect(icons, "1단계 머리 아이콘은 × 하나").toHaveLength(1);
    const [close] = icons;
    if (!close) return;
    expectPixelIcon(close, "close", "paper", "만들기 1단계 머리 ×");
  });

  test("create_step2_header_has_the_pixel_back_icon_left_and_the_pixel_close_icon_right", async ({
    page,
  }) => {
    await installApi(page, { loggedIn: true });
    await toStep2(page);
    const icons = await headerIcons(page);
    // flows 10 "헤더": 그 뒤 단계 ← · ×
    expect(icons, "2단계 머리 아이콘은 ←·× 둘").toHaveLength(2);
    const [back, close] = icons;
    if (!back || !close) return;
    expectPixelIcon(back, "back", "paper", "만들기 2단계 머리 ←");
    expectPixelIcon(close, "close", "paper", "만들기 2단계 머리 ×");
    expect(back.ariaLabel).not.toBe(close.ariaLabel);
  });
});
