// 더보기 맨 위 프로필 덩어리(#483-4 ②, #487 ㉠, 12-17 대표 결정): 고칠 것 있음(4가지 중 3가지)이면 덩어리 전체가 링크 하나
// "프로필 수정, 닉네임 {닉네임}" → /more/profile. 고칠 것 없음(둘 다 잠김)·불러오는 중·실패에는 링크(배지)가 없다. 짓기 전에는 큰 프로필이 없다.
// 명세: flows 12-more.md "더보기 프로필과 프로필 수정" 상태표·"프로필 덩어리"·"진입 판단"·"스크린리더",
// 계약 answers GET /me/profile {nickname_changeable, icon_changeable}(커밋 9a0d6cf), 문구 face-change-copy.md 6절.
import { expect, test } from "@playwright/test";
import { candidate, installProfileApi, ME, OLD_ICON } from "./fake-api";
import {
  anyProfileEntry,
  expectDrawnFrom,
  findBigFace,
  markBigFace,
  MORE_PATH,
  openMore,
  pathname,
  profileLink,
  profileTitle,
  PROFILE_PATH,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 고칠 것 있음 세 가지(얼굴 변경권, 닉네임 변경권) */
const EDITABLE = [
  ["both_changeable", 1, 1],
  ["face_only_changeable", 1, 0],
  ["nickname_only_changeable", 0, 1],
] as const;

test.describe("profile block with something to edit", () => {
  for (const [id, iconTickets, nicknameTickets] of EDITABLE) {
    test(`${id}_block_is_one_link_named_profile_edit_with_the_nickname`, async ({
      page,
    }) => {
      await openMore(page, { iconTickets, nicknameTickets });
      const link = profileLink(page, ME);
      await expect(link).toHaveCount(1);
      await expect(link).toBeVisible();
      await expect(link).toContainText("닉네임");
      await expect(link).toContainText(ME);
      // 같은 화면으로 가는 링크가 둘이 아니다
      await expect(anyProfileEntry(page)).toHaveCount(1);
    });

    test(`${id}_link_goes_to_more_profile`, async ({ page }) => {
      await openMore(page, { iconTickets, nicknameTickets });
      await profileLink(page, ME).click();
      await expect(profileTitle(page)).toBeVisible();
      expect(pathname(page)).toBe(PROFILE_PATH);
    });
  }

  test("link_contains_the_big_face_and_its_pictures_are_hidden_from_screen_readers", async ({
    page,
  }) => {
    await openMore(page);
    const link = profileLink(page, ME);
    await expect(link).toBeVisible();
    // 얼굴 그림과 연필은 읽지 않는다(aria-hidden): 링크 안에 이름 있는 그림이 없다
    await expect(link.getByRole("img")).toHaveCount(0);
    const face = await findBigFace(page);
    const inside = await face.evaluate(
      (el) => el.closest('a, [role="link"]') !== null,
    );
    expect(inside, "큰 얼굴이 덩어리 링크 안에 있다").toBe(true);
    const hidden = await face.evaluate(
      (el) => el.closest('[aria-hidden="true"]') !== null,
    );
    expect(hidden, '큰 얼굴 그림(또는 그 조상)에 aria-hidden="true"').toBe(
      true,
    );
  });

  test("link_touch_area_is_at_least_120_wide_and_170_tall", async ({
    page,
  }) => {
    await openMore(page);
    const box = await profileLink(page, ME).boundingBox();
    if (!box) throw new Error("링크 상자가 없다");
    expect(box.width, "링크 폭").toBeGreaterThanOrEqual(120);
    expect(box.height, "링크 높이").toBeGreaterThanOrEqual(170);
  });

  test("profile_face_is_drawn_from_the_profile_icon", async ({ page }) => {
    await openMore(page);
    const face = await findBigFace(page);
    // 지금 얼굴(OLD_ICON) 그림이고, 후보 첫째의 머리색은 없다
    await expectDrawnFrom(
      page,
      face,
      OLD_ICON,
      candidate(0, 0),
      "더보기 큰 얼굴",
    );
  });

  test("more_asks_for_no_face_candidates", async ({ page }) => {
    const api = await openMore(page);
    await expect(profileLink(page, ME)).toBeVisible();
    await page.waitForTimeout(800);
    expect(api.callsTo("POST /me/icon-candidates")).toHaveLength(0);
  });

  test("more_has_no_separate_face_change_or_nickname_change_link", async ({
    page,
  }) => {
    await openMore(page);
    await expect(profileLink(page, ME)).toBeVisible();
    for (const name of ["얼굴 바꾸기", /^닉네임 바꾸기/]) {
      await expect(page.getByRole("link", { name })).toHaveCount(0);
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
  });
});

test.describe("profile block with nothing to edit", () => {
  test("both_used_up_block_is_not_a_link_and_shows_the_label_and_name_as_text", async ({
    page,
  }) => {
    await openMore(page, { iconTickets: 0, nicknameTickets: 0 });
    await expect(page.getByText(ME, { exact: true }).first()).toBeVisible();
    await page.waitForTimeout(800);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    await expect(page.getByRole("link", { name: new RegExp(ME) })).toHaveCount(
      0,
    );
    // 얼굴은 그대로 보이고(배지 없음) 읽지 않는다
    const face = await findBigFace(page);
    const hidden = await face.evaluate(
      (el) => el.closest('[aria-hidden="true"]') !== null,
    );
    expect(hidden).toBe(true);
    const inLink = await face.evaluate((el) => el.closest("a") !== null);
    expect(inLink, "큰 얼굴이 링크 안에 있지 않다").toBe(false);
  });

  test("both_used_up_pressing_the_face_or_name_stays_on_more", async ({
    page,
  }) => {
    await openMore(page, { iconTickets: 0, nicknameTickets: 0 });
    const face = await findBigFace(page);
    const box = await face.boundingBox();
    if (!box) throw new Error("얼굴 상자가 없다");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.getByText(ME, { exact: true }).first().click();
    await page.waitForTimeout(800);
    expect(pathname(page)).toBe(MORE_PATH);
    await expect(profileTitle(page)).toHaveCount(0);
  });
});

test.describe("profile block before naming and while unknown", () => {
  test("unnamed_account_has_no_big_profile_and_the_old_set_row", async ({
    page,
  }) => {
    await openMore(page, { nickname: null });
    const row = page
      .getByRole("button", { name: /^닉네임/ })
      .or(page.getByRole("link", { name: /^닉네임/ }));
    await expect(row).toHaveAccessibleName("닉네임, 정하기");
    await page.waitForTimeout(800);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    expect(await markBigFace(page), "짓기 전에는 큰 얼굴이 없다").toBe(0);
  });

  test("no_profile_link_while_the_profile_is_loading", async ({ page }) => {
    const api = await installProfileApi(page);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    api.on("GET /me/profile", async () => {
      await gate;
      return undefined;
    });
    await page.goto(MORE_PATH);
    await page.waitForTimeout(1_000);
    // 변경권을 모르면 배지(링크)를 보이지 않는다
    await expect(anyProfileEntry(page)).toHaveCount(0);
    release();
    await expect(profileLink(page, ME)).toBeVisible();
  });

  test("profile_load_failure_shows_no_link_and_no_error_sentence", async ({
    page,
  }) => {
    const api = await installProfileApi(page);
    api.on("GET /me/profile", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await page.goto(MORE_PATH);
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(0);
    await page.waitForTimeout(1_000);
    await expect(anyProfileEntry(page)).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(
      0,
    );
  });

  test("opening_more_again_after_a_failure_asks_again_and_shows_the_link", async ({
    page,
  }) => {
    const api = await installProfileApi(page);
    api.on("GET /me/profile", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await page.goto(MORE_PATH);
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(0);
    api.off("GET /me/profile");
    await page.reload();
    await expect(profileLink(page, ME)).toBeVisible();
  });
});
