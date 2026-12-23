// #714 5: 기념품 카드 이름이 카드 안 가운데(가로 가운데 정렬). 받은 기념품 카드를 누르면 알림 줄 "방 안에 놓여 있어요"가 없고 튀기만 남는다.
// 근거: 대표 12-22 #714(PM 브리핑), 시안 design/explorations/1222-714/azit-714.md B "누르면 '방 안에 놓여 있어요' 줄 없음(반짝 튀기만).
// 이름은 우표 오른쪽 칸 가운데". 글꼴은 간판체(B3)로 정했으나 글꼴 이름은 보지 않는다(PM 브리핑).
// 누름의 나머지(단추·접근 이름·튀기·주소 그대로)는 ../azit-691/card.e2e.ts가 본다(이 묶음에서 알림 줄 시험을 "줄 없음"으로 바꿨다).
import { expect, test, type Locator } from "@playwright/test";
import { received } from "../azit-tab/fake-api";
import { itemOf, keepsakeName } from "../azit-tab/helpers";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import { openMine } from "../azit-bubble/world";
import { rangeOverFrames, receivedCard } from "../azit-691/world";
import { OLD_NOTICE } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

/**
 * 가로 가운데 허용 차이(px). 칸 = 우표 오른쪽 끝 ~ 카드 안쪽 오른쪽 끝. 우표와 글 사이 틈(시안에 숫자 없음, 지금 12px)이
 * 칸 안이든 밖이든 받도록 틈의 반(6) + 반올림 2. 왼쪽 맞춤(지금 이름 가운데가 칸 가운데보다 40px 넘게 왼쪽)은 걸린다.
 */
const CENTER_TOL = 8;
const BOUNCED = 3;
const STILL = 0.5;

interface NameGeom {
  glyphLeft: number;
  glyphRight: number;
  stampRight: number;
  innerRight: number;
  lines: number;
}

/** 카드(단추) 안: 이름 글자 줄의 좌우, 우표 칸(이름 왼쪽의 aria-hidden 덩어리) 오른쪽 끝, 카드 안쪽(테두리·안쪽 여백 뺀) 오른쪽 끝 */
async function nameGeom(card: Locator, name: string): Promise<NameGeom> {
  return card.evaluate((btn, nm) => {
    const norm = (s: string | null) => (s ?? "").replace(/\s+/g, " ").trim();
    const all = Array.from(btn.querySelectorAll<HTMLElement>("*"));
    const el = all.find(
      (e) =>
        norm(e.textContent) === nm &&
        !Array.from(e.children).some((c) => norm(c.textContent) === nm),
    );
    if (!el) throw new Error("이름 줄이 없다");
    const nr = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 0 && r.height > 0,
    );
    const glyphLeft = Math.max(nr.left, Math.min(...rects.map((r) => r.left)));
    const glyphRight = Math.min(
      nr.right,
      Math.max(...rects.map((r) => r.right)),
    );
    const hidden = all.filter((e) => e.getAttribute("aria-hidden") === "true");
    const outer = hidden.filter(
      (e) => !hidden.some((o) => o !== e && o.contains(e)),
    );
    const leftOfName = outer
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.width > 8 && r.height > 8 && r.right <= glyphLeft + 1);
    if (leftOfName.length === 0) throw new Error("이름 왼쪽에 우표 칸이 없다");
    const stampRight = Math.max(...leftOfName.map((r) => r.right));
    const cs = getComputedStyle(btn);
    const br = btn.getBoundingClientRect();
    const innerRight =
      br.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
    const tops = new Set(rects.map((r) => Math.round(r.top)));
    return { glyphLeft, glyphRight, stampRight, innerRight, lines: tops.size };
  }, name);
}

for (const [id, year] of [
  ["tree-2026-name-table", 2026],
  ["tree-2025-default-name", 2025],
] as const) {
  test(`received_card_name_is_horizontally_centered_right_of_the_stamp_${id}`, async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(year)] });
    const card = receivedCard(page, year);
    await expect(card).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const name = keepsakeName(year);
    const g = await nameGeom(card, name);
    const glyphCx = (g.glyphLeft + g.glyphRight) / 2;
    const regionCx = (g.stampRight + g.innerRight) / 2;
    expect(g.lines, "이름은 한 줄").toBe(1);
    expect(
      Math.abs(glyphCx - regionCx),
      `이름 글자 가운데 ${glyphCx.toFixed(1)}, 우표 오른쪽 칸 가운데 ${regionCx.toFixed(1)} (우표 끝 ${g.stampRight.toFixed(1)}, 카드 안쪽 끝 ${g.innerRight.toFixed(1)})`,
    ).toBeLessThanOrEqual(CENTER_TOL);
  });
}

test("pressing_a_received_card_bounces_the_keepsake_and_shows_no_room_notice_line", async ({
  page,
}) => {
  await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
  const card = receivedCard(page, 2025);
  await expect(card).toBeVisible();
  const name = keepsakeName(2025);
  const textBefore = (await itemOf(page, 2025).innerText()).replace(
    /\s+/g,
    " ",
  );
  const [range] = await Promise.all([
    rangeOverFrames(page, name, 1_500),
    card.click(),
  ]);
  expect(range, "튀기는 그대로(방 안 그 기념품 그림)").not.toBeNull();
  expect(range ?? 0, "튀기는 그대로").toBeGreaterThanOrEqual(BOUNCED);
  // 튀기가 끝난 뒤(조건으로 기다림): 줄이 생기지 않았다
  await expect
    .poll(async () => (await rangeOverFrames(page, name, 300)) ?? 99, {
      message: "튀기가 끝났다",
    })
    .toBeLessThan(STILL);
  await expect(page.getByText(OLD_NOTICE), "알림 줄 없음").toHaveCount(0);
  await expect(
    itemOf(page, 2025).getByRole("status"),
    "카드 안 알림 자리 없음",
  ).toHaveCount(0);
  expect(
    (await itemOf(page, 2025).innerText()).replace(/\s+/g, " "),
    "카드 글이 누르기 전과 같다",
  ).toBe(textBefore);
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });
  test("reduced_motion_pressing_a_card_shows_no_room_notice_line_either", async ({
    page,
  }) => {
    await openMine(page, { bubbles: [], keepsakes: [received(2025)] });
    const card = receivedCard(page, 2025);
    await expect(card).toBeVisible();
    const textBefore = (await itemOf(page, 2025).innerText()).replace(
      /\s+/g,
      " ",
    );
    // 누름이 처리된 뒤를 기다리는 조건: 초점이 그 카드에 남는다(flows 11 "키보드" 줄과 같은 단추 기본 동작)
    await card.focus();
    await page.keyboard.press("Enter");
    await expect(card).toBeFocused();
    // 앞 판 알림 줄은 2초 뒤 숨었다. 그래서 "없음"은 기다리지 않고 바로 센다(기다리면 숨은 뒤에 통과한다)
    expect(
      await page.getByText(OLD_NOTICE).count(),
      "누른 직후 알림 줄 없음",
    ).toBe(0);
    expect(
      await itemOf(page, 2025).getByRole("status").count(),
      "카드 안 알림 자리 없음",
    ).toBe(0);
    const name = keepsakeName(2025);
    expect(
      (await rangeOverFrames(page, name, 600)) ?? 0,
      "튀기 없음",
    ).toBeLessThan(STILL);
    await expect(page.getByText(OLD_NOTICE)).toHaveCount(0);
    expect((await itemOf(page, 2025).innerText()).replace(/\s+/g, " ")).toBe(
      textBefore,
    );
  });
});
