// 더보기 닉네임 줄의 내 사람 아이콘(#465).
// 명세: docs/design/flows/12-more.md "닉네임 줄의 내 사람 아이콘"(조건 표, 누르는 대상 없음, aria-hidden, 줄 이름 그대로, 바꾸기 없음),
// docs/product/requirements/person-icon-nickname.md(더보기 아이콘 줄), answers 계약 GET /me/profile의 icon(닉네임이 없으면 null).
// 가짜 API: ../nickname-change/fake-api.ts(GET /me/profile = {nickname, icon, nickname_changeable_at}, 기본 아이콘 testIcon(3)).
// 아이콘이 어떤 요소인지(svg·img·canvas)는 정하지 않았다. "닉네임 글보다 왼쪽에 있는 그림 요소"로 찾는다(README "명세를 읽은 방법").
import { expect, test, type Locator, type Page } from "@playwright/test";
import { ME, installApi, testIcon } from "../nickname-change/fake-api";
import {
  CHANGE_PATH,
  COPY,
  MORE_PATH,
  changeAndSeeToast,
  changeTitle,
  nicknameRow,
  openMore,
  pathname,
} from "../nickname-change/helpers";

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
const markedIcon = (p: Page) => p.locator('[data-td-icon="1"]');

async function openMoreWithIcon(page: Page, iconNo?: number) {
  const api = await installApi(page);
  if (iconNo !== undefined) api.icon = testIcon(iconNo);
  await page.goto(MORE_PATH);
  await expect(nicknameRow(page)).toBeVisible();
  await expect(nicknameRow(page)).toContainText(ME);
  return api;
}

test("named_person_sees_their_person_icon_left_of_the_nickname_in_the_more_row", async ({
  page,
}) => {
  await openMoreWithIcon(page);
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  const icon = markedIcon(page);
  await expect(icon).toBeVisible();
  const box = await icon.boundingBox();
  expect(box && box.width >= 16 && box.height >= 16, "알아볼 만한 크기").toBe(
    true,
  );
});

test("the_icon_is_hidden_from_screen_readers_and_the_row_name_is_unchanged", async ({
  page,
}) => {
  await openMoreWithIcon(page);
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  const hidden = await markedIcon(page).evaluate(
    (el) => el.closest('[aria-hidden="true"]') !== null,
  );
  expect(hidden, '아이콘(또는 그 조상)에 aria-hidden="true"').toBe(true);
  await expect(nicknameRow(page)).toHaveAccessibleName(COPY.rowAria(ME));
  await expect(nicknameRow(page).getByRole("img")).toHaveCount(0);
});

test("the_icon_drawing_comes_from_my_profile_icon", async ({
  page,
  context,
}) => {
  // 다른 아이콘이면 다른 그림이다(빈 자리·고정 그림이 아니다)
  await openMoreWithIcon(page, 1);
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  const a = await markedIcon(page).screenshot({ animations: "disabled" });
  const other = await context.newPage();
  await openMoreWithIcon(other, 6);
  await expect.poll(() => markIconsLeftOf(nicknameRow(other), ME)).toBe(1);
  const b = await markedIcon(other).screenshot({ animations: "disabled" });
  expect(a.equals(b), "아이콘 1과 6의 그림이 같으면 안 된다").toBe(false);
});

test("pressing_the_icon_opens_the_nickname_change_screen_like_the_rest_of_the_row", async ({
  page,
}) => {
  await openMoreWithIcon(page);
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  const box = await markedIcon(page).boundingBox();
  if (!box) throw new Error("아이콘 상자가 없다");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(changeTitle(page)).toBeVisible();
  expect(pathname(page)).toBe(CHANGE_PATH);
});

test("there_is_no_way_to_change_or_redraw_the_icon_on_more", async ({
  page,
}) => {
  await openMoreWithIcon(page);
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  for (const re of [/얼굴/, /아이콘/, /다시 뽑/, /꾸미/]) {
    await expect(page.getByRole("button", { name: re })).toHaveCount(0);
    await expect(page.getByRole("link", { name: re })).toHaveCount(0);
  }
});

test("person_without_a_nickname_has_no_icon_or_stand_in_picture_in_the_row", async ({
  page,
}) => {
  await openMore(page, { nickname: null });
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
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), ME)).toBe(1);
  const before = await markedIcon(page).screenshot({ animations: "disabled" });
  await nicknameRow(page).click();
  await expect(changeTitle(page)).toBeVisible();
  await changeAndSeeToast(page, "보리");
  await expect(nicknameRow(page)).toContainText("보리");
  await expect.poll(() => markIconsLeftOf(nicknameRow(page), "보리")).toBe(1);
  const after = await markedIcon(page).screenshot({ animations: "disabled" });
  expect(
    after.equals(before),
    "닉네임을 바꿔도 아이콘은 그대로(12-06 답 N13)",
  ).toBe(true);
});
