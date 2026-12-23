// #714 F4: 받은 기념품 카드를 누르면 방 안 그 기념품이 반짝인다(1차의 튀기와 같은 때). 방 안 기념품을 눌러 카드에 표시하는 것은 없다.
// 명세: docs/design/flows/11-azit-diary.md "아지트 방 F2·F3·F4 (12-22 #714)" F4 줄, "기념품 카드 누름 (12-22 #691)",
// PM 판단 Q11-714k A(카드 → 방 한 방향만, 방 그림에 누르는 곳이 늘지 않는다). 구현 코드를 보지 않았다.
// 카드 → 방의 자세한 규칙(다시 누름, 다른 카드, 움직임 줄이기, 키보드)은 ../azit-691/card.e2e.ts가 본다.
// "없음"을 보려면 시간이 필요하다: 브라우저가 그릴 때마다 재는 방식(../azit-691/world.ts rangeOverFrames와 같은 틀)으로 1.5초 동안 본다.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { useNormalBubbleEdition } from "../azit-bubble/hidden-edition";
import { myRoom, openMine } from "../azit-bubble/world";
import { received } from "../azit-tab/fake-api";
import { keepsakeImg, keepsakeName } from "../azit-tab/helpers";
import { rangeOverFrames, receivedCard } from "../azit-691/world";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ context }) => {
  await useNormalBubbleEdition(context);
});

const YEAR = 2026;
/** 반짝(튀기 8px)으로 보는 그림 윗변 움직임 / 서 있다고 보는 폭(../azit-691/card.e2e.ts와 같다) */
const BOUNCED = 3;
const STILL = 0.5;
const WATCH_MS = 1_500;

/** 방 안 기념품 그림 가운데 */
async function keepsakeCenter(page: Page): Promise<{ x: number; y: number }> {
  const b = await keepsakeImg(page, YEAR).boundingBox();
  if (!b) throw new Error("방 안 기념품 그림이 없다");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

/**
 * 실제 시간 ms 동안 브라우저가 그릴 때마다 카드(와 자손·::before·::after)의 테두리·outline·그림자·배경·filter·transform을 적어
 * 서로 다른 모양 수를 돌려준다(1이면 바뀌지 않음).
 */
async function cardLooksOverFrames(card: Locator, ms: number): Promise<number> {
  return card.evaluate(async (root, dur) => {
    const sig = () => {
      const parts: string[] = [];
      for (const el of [root, ...Array.from(root.querySelectorAll("*"))])
        for (const pseudo of [null, "::before", "::after"] as const) {
          const cs = getComputedStyle(el, pseudo);
          parts.push(
            [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor, cs.outlineStyle, cs.outlineColor, cs.boxShadow, cs.backgroundColor, cs.filter, cs.transform, cs.opacity].join("|"),
          );
        }
      return parts.join(";");
    };
    const probe = document.createElement("div");
    probe.setAttribute("aria-hidden", "true");
    probe.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;";
    document.body.appendChild(probe);
    const now = () => Number(document.timeline.currentTime ?? 0);
    const start = now();
    const seen = new Set([sig()]);
    let frames = 0;
    while (now() - start < dur && frames * 16 < dur * 4) {
      await probe.animate([{ transform: "translateX(0)" }, { transform: "translateX(1px)" }], { duration: 16 }).finished;
      frames += 1;
      seen.add(sig());
    }
    probe.remove();
    return seen.size;
  }, ms);
}

test("pressing_the_received_card_makes_that_keepsake_in_the_room_sparkle", async ({ page }) => {
  await openMine(page, { bubbles: [], keepsakes: [received(YEAR)] });
  await expect(receivedCard(page, YEAR)).toBeVisible();
  const [range] = await Promise.all([rangeOverFrames(page, keepsakeName(YEAR), WATCH_MS), receivedCard(page, YEAR).click()]);
  expect(range, "방 안 기념품이 튄다(반짝)").not.toBeNull();
  expect(range ?? 0).toBeGreaterThanOrEqual(BOUNCED);
});

test("the_keepsake_in_the_room_is_not_a_press_target", async ({ page }) => {
  await openMine(page, { bubbles: [], keepsakes: [received(YEAR)] });
  const c = await keepsakeCenter(page);
  const taker = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    const t = el?.closest('button, a[href], [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])');
    return t ? (t.getAttribute("aria-label") ?? t.textContent ?? t.tagName).trim() : null;
  }, c);
  expect(taker, "방 안 기념품 자리에 단추·링크가 없다").toBeNull();
});

test("pressing_the_keepsake_in_the_room_neither_marks_its_card_nor_sparkles", async ({ page }) => {
  await openMine(page, { bubbles: [], keepsakes: [received(YEAR)] });
  const card = receivedCard(page, YEAR);
  await expect(card).toBeVisible();
  const c = await keepsakeCenter(page);
  const [looks, range] = await Promise.all([
    cardLooksOverFrames(card, WATCH_MS),
    rangeOverFrames(page, keepsakeName(YEAR), WATCH_MS),
    page.mouse.click(c.x, c.y),
  ]);
  expect(looks, "카드 모양이 바뀌지 않는다(금색 테두리 없음)").toBe(1);
  expect(range ?? 0, "방 안 기념품이 반짝하지 않는다").toBeLessThan(STILL);
  await expect(card, "카드로 초점이 가지 않는다").not.toBeFocused();
});

test("tab_never_lands_on_the_keepsake_in_the_room", async ({ page }) => {
  await openMine(page, { bubbles: [], keepsakes: [received(YEAR)] });
  const focused: string[] = [];
  for (let i = 0; i < 30; i += 1) {
    await page.keyboard.press("Tab");
    const inRoom = await myRoom(page).evaluate((room) => {
      const a = document.activeElement;
      return !!a && a !== document.body && room.contains(a);
    });
    if (inRoom) focused.push(`Tab ${i + 1}`);
  }
  expect(focused, "방 그림 안(기념품)에 초점이 가지 않는다").toEqual([]);
});
