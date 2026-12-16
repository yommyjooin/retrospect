// 더보기의 내 사람 아이콘(#465, #487이 모양을 덮음).
// 명세: docs/design/flows/12-more.md "더보기 프로필과 프로필 수정"(12-16 대표 #483 ② + 연필 배지 ㉠, 12-17 프로필 수정 한 화면이
// "닉네임 줄의 내 사람 아이콘"의 모양을 덮었다: 닉네임 줄 왼쪽 아이콘 → 맨 위 큰 얼굴, 덩어리를 누르면 프로필 수정), "닉네임 줄의 내 사람 아이콘"
// 조건 표 중 여전히 맞는 줄(짓기 전 아이콘 없음, 닉네임을 바꿔도 아이콘 그대로), 요구사항 person-icon-nickname.md D, answers 계약 GET /me/profile의 icon.
// 가짜 API: ../nickname-change/fake-api.ts(GET /me/profile = {nickname, icon, nickname_changeable, icon_changeable}, 기본 아이콘 testIcon(3)).
// 큰 얼굴 찾기는 ../face-change/helpers.ts의 markBigFace(화면 위쪽 절반의 80px 이상 그림 요소 하나)를 쓴다.
// 덩어리 링크 이름·aria-hidden은 ../face-change/profile.e2e.ts가 본다(README "옮긴 테스트").
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  backButton,
  bigFace,
  COPY as PROFILE_COPY,
  markBigFace,
  profileLink,
  sendNickname,
  statusWith,
  waitProfileReady,
} from "../face-change/helpers";
import { ME, installApi, testIcon } from "../nickname-change/fake-api";
import { COPY, MORE_PATH, nicknameRow } from "../nickname-change/helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const GRAPHIC = 'svg, img, canvas, picture, [role="img"]';

/**
 * 줄 안에서 글(anchor)보다 왼쪽에 있는 보이는 그림 요소들(가장 바깥 것만). 줄 끝 "›" 같은 오른쪽 그림은 들지 않는다.
 * 찾은 것에 data-td-icon 표시를 단다.
 */
async function markIconsLeftOf(
  row: Locator,
  anchorText: string,
): Promise<number> {
  return row.evaluate(
    (el, { anchorText, selector }) => {
      for (const m of Array.from(document.querySelectorAll("[data-td-icon]")))
        m.removeAttribute("data-td-icon");
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let anchorX = Number.POSITIVE_INFINITY;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if ((n.textContent ?? "").includes(anchorText) && n.parentElement) {
          anchorX = Math.min(
            anchorX,
            n.parentElement.getBoundingClientRect().left,
          );
        }
      }
      if (!Number.isFinite(anchorX)) return -1;
      const found = Array.from(el.querySelectorAll(selector)).filter((g) => {
        const r = g.getBoundingClientRect();
        const style = getComputedStyle(g);
        return (
          r.width >= 12 &&
          r.height >= 12 &&
          style.visibility !== "hidden" &&
          style.display !== "none" &&
          r.left + r.width / 2 < anchorX
        );
      });
      const outer = found.filter(
        (g) => !found.some((o) => o !== g && o.contains(g)),
      );
      outer.forEach((g) => g.setAttribute("data-td-icon", "1"));
      return outer.length;
    },
    { anchorText, selector: GRAPHIC },
  );
}

async function openMoreWithIcon(page: Page, iconNo?: number) {
  const api = await installApi(page);
  if (iconNo !== undefined) api.icon = testIcon(iconNo);
  await page.goto(MORE_PATH);
  await expect(nicknameRow(page)).toBeVisible();
  await expect(nicknameRow(page)).toContainText(ME);
  return api;
}

test("the_icon_drawing_comes_from_my_profile_icon", async ({
  page,
  context,
}) => {
  // 다른 아이콘이면 다른 그림이다(빈 자리·고정 그림이 아니다)
  await openMoreWithIcon(page, 1);
  await expect.poll(() => markBigFace(page)).toBe(1);
  const a = await bigFace(page).screenshot({ animations: "disabled" });
  const other = await context.newPage();
  await openMoreWithIcon(other, 6);
  await expect.poll(() => markBigFace(other)).toBe(1);
  const b = await bigFace(other).screenshot({ animations: "disabled" });
  expect(a.equals(b), "아이콘 1과 6의 그림이 같으면 안 된다").toBe(false);
});

test("more_has_no_redraw_or_decorate_control_for_the_icon", async ({
  page,
}) => {
  // 얼굴 바꾸기(#487)는 있다. 다시 뽑기·꾸미기(아지트 1/8)와 "아이콘" 이름의 조작은 없다
  await openMoreWithIcon(page);
  await expect.poll(() => markBigFace(page)).toBe(1);
  for (const re of [/아이콘/, /다시 뽑/, /꾸미/]) {
    await expect(page.getByRole("button", { name: re })).toHaveCount(0);
    await expect(page.getByRole("link", { name: re })).toHaveCount(0);
  }
});

test("person_without_a_nickname_has_no_icon_or_stand_in_picture_in_the_row", async ({
  page,
}) => {
  await installApi(page, { nickname: null });
  await page.goto(MORE_PATH);
  const row = nicknameRow(page);
  await expect(row).toContainText(COPY.rowUnset);
  await expect(row).toHaveAccessibleName(COPY.rowAriaUnset);
  // 아이콘이 그려질 시간을 준 뒤에도 "정하기"·"닉네임" 왼쪽에 그림이 없다
  await page.waitForTimeout(1_000);
  expect(await markIconsLeftOf(row, COPY.rowUnset)).toBe(0);
  const label = await markIconsLeftOf(row, COPY.rowLabel);
  expect(label <= 0, '"닉네임" 글 왼쪽에도 그림이 없다').toBe(true);
});

test("changing_the_nickname_keeps_the_same_icon", async ({ page }) => {
  await openMoreWithIcon(page);
  await expect.poll(() => markBigFace(page)).toBe(1);
  const before = await bigFace(page).screenshot({ animations: "disabled" });
  await profileLink(page, ME).click();
  await waitProfileReady(page);
  await sendNickname(page, "보리");
  await expect(
    statusWith(page, PROFILE_COPY.toastNicknameChanged),
  ).toBeVisible();
  // 얼굴은 아직 고칠 수 있어 화면에 머문다. 머리 ←로 더보기
  await backButton(page).click();
  await expect(profileLink(page, "보리")).toBeVisible();
  await expect.poll(() => markBigFace(page)).toBe(1);
  const after = await bigFace(page).screenshot({ animations: "disabled" });
  expect(
    after.equals(before),
    "닉네임을 바꿔도 아이콘은 그대로(12-06 답 N13)",
  ).toBe(true);
});
