// 더보기 맨 위 프로필 덩어리(#483-4 ②, #487 ㉠): 얼굴 링크 "얼굴 바꾸기", 이름 링크 "닉네임 바꾸기, 지금 이름 {닉네임}",
// icon_changeable false면 얼굴은 링크가 아니다, 짓기 전에는 큰 프로필이 없다, 불러오는 중·실패에는 배지(얼굴 링크)가 없다.
// 명세: flows 12-more.md "더보기 프로필과 얼굴 바꾸기" 상태표·"프로필 덩어리"·"누르는 곳 나누기"(❓Q12-487a 기본값 A)·"스크린리더",
// 계약 answers GET /me/profile icon_changeable, 문구 face-change-copy.md 4절.
import { expect, test } from "@playwright/test";
import { candidate, installFaceApi, ME, OLD_ICON } from "./fake-api";
import {
  CHANGE_PATH,
  COPY,
  expectDrawnFrom,
  faceLink,
  faceTitle,
  findBigFace,
  markBigFace,
  MORE_PATH,
  nameLink,
  openMore,
  pathname,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.describe("profile when the face can be changed", () => {
  test("face_link_is_named_change_face_and_its_pictures_are_hidden_from_screen_readers", async ({
    page,
  }) => {
    await openMore(page);
    const link = faceLink(page);
    await expect(link).toHaveCount(1);
    await expect(link).toBeVisible();
    await expect(link).toHaveAccessibleName(COPY.faceLink);
    // 얼굴 그림과 연필은 읽지 않는다(aria-hidden): 링크 안에 이름 있는 그림이 없다
    await expect(link.getByRole("img")).toHaveCount(0);
    const face = await findBigFace(page);
    const hidden = await face.evaluate(
      (el) => el.closest('[aria-hidden="true"]') !== null,
    );
    expect(hidden, '큰 얼굴 그림(또는 그 조상)에 aria-hidden="true"').toBe(
      true,
    );
  });

  test("name_link_reads_change_nickname_with_the_current_name", async ({
    page,
  }) => {
    await openMore(page);
    const link = nameLink(page, ME);
    await expect(link).toHaveCount(1);
    await expect(link).toBeVisible();
    await expect(link).toContainText("닉네임");
    await expect(link).toContainText(ME);
  });

  test("profile_face_is_drawn_from_the_profile_icon", async ({ page }) => {
    await openMore(page);
    const face = await findBigFace(page);
    // 전 얼굴(OLD_ICON) 그림이고, 후보 첫째의 머리색은 없다
    await expectDrawnFrom(
      page,
      face,
      OLD_ICON,
      candidate(0, 0),
      "더보기 큰 얼굴",
    );
  });

  test("pressing_the_face_opens_face_change_not_nickname_change", async ({
    page,
  }) => {
    await openMore(page);
    await faceLink(page).click();
    await expect(faceTitle(page)).toBeVisible();
    expect(pathname(page)).not.toBe(CHANGE_PATH);
    expect(pathname(page)).not.toBe(MORE_PATH);
  });

  test("pressing_the_name_opens_nickname_change", async ({ page }) => {
    await openMore(page);
    await nameLink(page, ME).click();
    await expect(
      page.getByRole("heading", { name: "닉네임 바꾸기", exact: true }),
    ).toBeVisible();
    expect(pathname(page)).toBe(CHANGE_PATH);
  });

  test("face_link_is_above_the_name_link_and_the_two_do_not_overlap", async ({
    page,
  }) => {
    await openMore(page);
    const a = await faceLink(page).boundingBox();
    const b = await nameLink(page, ME).boundingBox();
    if (!a || !b) throw new Error("링크 상자가 없다");
    expect(a.y < b.y, "얼굴 링크가 이름 링크보다 위").toBe(true);
    const overlapX =
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const overlapY =
      Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    expect(
      overlapX > 0 && overlapY > 0,
      "두 링크의 누르는 영역이 겹치지 않는다",
    ).toBe(false);
  });

  test("face_link_touch_area_is_at_least_120_and_name_link_height_is_at_least_48", async ({
    page,
  }) => {
    await openMore(page);
    const a = await faceLink(page).boundingBox();
    const b = await nameLink(page, ME).boundingBox();
    if (!a || !b) throw new Error("링크 상자가 없다");
    expect(a.width, "얼굴 링크 폭").toBeGreaterThanOrEqual(120);
    expect(a.height, "얼굴 링크 높이").toBeGreaterThanOrEqual(120);
    expect(b.height, "이름 링크 높이").toBeGreaterThanOrEqual(48);
  });
});

test.describe("profile when the face change is used up", () => {
  test("used_up_profile_has_no_face_link_and_no_link_or_button_about_the_face", async ({
    page,
  }) => {
    await openMore(page, { tickets: 0 });
    await expect(nameLink(page, ME)).toBeVisible();
    // 얼굴은 그대로 보인다(배지 없음)
    const face = await findBigFace(page);
    await expect(face).toBeVisible();
    await expect(faceLink(page)).toHaveCount(0);
    for (const re of [/얼굴/, /아이콘/]) {
      await expect(page.getByRole("link", { name: re })).toHaveCount(0);
      await expect(page.getByRole("button", { name: re })).toHaveCount(0);
    }
    // 얼굴은 읽지 않는다
    const hidden = await face.evaluate(
      (el) => el.closest('[aria-hidden="true"]') !== null,
    );
    expect(hidden).toBe(true);
  });

  test("used_up_face_is_not_pressable_pressing_it_stays_on_more", async ({
    page,
  }) => {
    await openMore(page, { tickets: 0 });
    const face = await findBigFace(page);
    const box = await face.boundingBox();
    if (!box) throw new Error("얼굴 상자가 없다");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(800);
    expect(pathname(page)).toBe(MORE_PATH);
    await expect(faceTitle(page)).toHaveCount(0);
  });

  test("used_up_profile_still_opens_nickname_change_from_the_name", async ({
    page,
  }) => {
    await openMore(page, { tickets: 0 });
    await nameLink(page, ME).click();
    await expect(
      page.getByRole("heading", { name: "닉네임 바꾸기", exact: true }),
    ).toBeVisible();
    expect(pathname(page)).toBe(CHANGE_PATH);
  });
});

test.describe("profile before naming and while unknown", () => {
  test("unnamed_account_has_no_big_profile_and_no_face_link", async ({
    page,
  }) => {
    await openMore(page, { nickname: null });
    const row = page
      .getByRole("button", { name: /^닉네임/ })
      .or(page.getByRole("link", { name: /^닉네임/ }));
    await expect(row).toHaveAccessibleName("닉네임, 정하기");
    await page.waitForTimeout(800);
    await expect(faceLink(page)).toHaveCount(0);
    expect(await markBigFace(page), "짓기 전에는 큰 얼굴이 없다").toBe(0);
  });

  test("no_face_link_while_the_profile_is_loading", async ({ page }) => {
    const api = await installFaceApi(page);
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
    // 변경권을 모르면 배지를 보이지 않는다
    await expect(faceLink(page)).toHaveCount(0);
    release();
    await expect(faceLink(page)).toBeVisible();
  });

  test("profile_load_failure_shows_no_face_link_and_no_error_sentence", async ({
    page,
  }) => {
    const api = await installFaceApi(page);
    api.on("GET /me/profile", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await page.goto(MORE_PATH);
    await expect
      .poll(() => api.callsTo("GET /me/profile").length)
      .toBeGreaterThan(0);
    await page.waitForTimeout(1_000);
    await expect(faceLink(page)).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(
      0,
    );
  });
});
