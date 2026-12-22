// 12-22 #691 답 화면 ⋯ 메뉴 상자(03 "글 칸을 눌러 고치기" 화면 표 아래 "⋯ 메뉴", system.md 6-0):
// ⋯ 아래, 오른쪽 끝을 ⋯ 오른쪽 끝에 맞춘다. 폭 내용 맞춤(최소 128, 최대 min(240, 화면 폭 − 40)), 줄 높이 48, 항목 [지우기] 하나.
// 화면 폭을 채우지 않는다(12-22 대표 "이거 크기는 화면 꽉 채우게 말고.."). 허용 오차 ±1px.
import { expect, test, type Page } from "@playwright/test";
import { installApi as installBeforeApi, q } from "../flow-02/fake-api";
import { openSheet, openYard } from "../flow-02/helpers";
import { installBefore } from "../closed-season/helpers";
import {
  expectReadMode,
  mineRow,
  moreIn,
  privateMineRow,
  settled,
  tapToEdit,
  writer,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const MY_Q0 = "뜨개질로 만든 목도리를 선물한 날";
const MY_Q1 = "창문 열고 환기하기";
const TWO_VISIBLE = [
  { question: 0, body: MY_Q0 },
  { question: 1, body: MY_Q1 },
];
const PRIVATE_Q0 = [
  { question: 0, body: MY_Q0, is_private: true },
  { question: 1, body: MY_Q1 },
];

async function expectMenuBox(page: Page, width: number): Promise<void> {
  await moreIn(page).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const items = menu.getByRole("menuitem");
  await expect(items, "항목은 [지우기] 하나").toHaveCount(1);
  await expect(items.first()).toHaveAccessibleName("지우기");
  // 글쓰기·메뉴의 여는 움직임이 끝난 뒤 ⋯와 메뉴를 같은 때 잰다(움직이는 중에 재면 시점에 따라 흔들린다)
  await settled(writer(page));
  await settled(menu);
  const more = await moreIn(page).boundingBox();
  if (!more) throw new Error("⋯가 없다");
  const m = await menu.boundingBox();
  const row = await items.first().boundingBox();
  if (!m || !row) throw new Error("메뉴 상자가 없다");
  expect(m.y, "⋯ 아래").toBeGreaterThanOrEqual(more.y + more.height - 1);
  expect(
    Math.abs(m.x + m.width - (more.x + more.width)),
    "오른쪽 끝을 ⋯ 오른쪽 끝에 맞춘다",
  ).toBeLessThanOrEqual(1);
  expect(m.width, "최소 128").toBeGreaterThanOrEqual(128 - 1);
  expect(m.width, "최대 min(240, 화면 폭 − 40)").toBeLessThanOrEqual(
    Math.min(240, width - 40) + 1,
  );
  expect(m.width, "화면 폭을 채우지 않는다").toBeLessThan(width - 40 + 1);
  expect(Math.abs(row.height - 48), "줄 높이 48").toBeLessThanOrEqual(1);
}

for (const size of [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
] as const) {
  test.describe(`more menu box at ${size.width}`, () => {
    test.use({ viewport: size });

    test(`read_mode_more_menu_at_${size.width}_sits_below_the_more_button_right_aligned_with_content_width_and_48_rows`, async ({
      page,
    }) => {
      await installBeforeApi(page, { mine: TWO_VISIBLE });
      await openYard(page);
      await openSheet(page);
      await mineRow(page, q(0)).click();
      await expectReadMode(page, MY_Q0);
      await expectMenuBox(page, size.width);
    });

    test(`private_answer_more_menu_at_${size.width}_has_the_same_box_and_only_delete`, async ({
      page,
    }) => {
      await installBeforeApi(page, { mine: PRIVATE_Q0 });
      await openYard(page);
      await openSheet(page);
      await privateMineRow(page, q(0)).click();
      await expectReadMode(page, MY_Q0);
      await expectMenuBox(page, size.width);
    });

    test(`unchanged_edit_more_menu_at_${size.width}_has_the_same_box`, async ({
      page,
    }) => {
      await installBeforeApi(page, { mine: TWO_VISIBLE });
      await openYard(page);
      await openSheet(page);
      await mineRow(page, q(0)).click();
      await tapToEdit(page);
      await expectMenuBox(page, size.width);
    });

    test(`closed_season_more_menu_at_${size.width}_has_the_same_box_and_only_delete`, async ({
      page,
    }) => {
      await installBefore(page, { closed: true, mine: TWO_VISIBLE });
      await openYard(page);
      await openSheet(page);
      await mineRow(page, q(0)).click();
      await expectReadMode(page, MY_Q0, { editable: false });
      await expectMenuBox(page, size.width);
    });
  });
}
