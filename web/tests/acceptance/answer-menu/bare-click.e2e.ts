// pointer 이벤트 없이 click만 와도 ⋯가 메뉴를 연다(화면 읽기의 두 번 누름, #700 QA 12-22).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "경계" 표 "화면 읽기(VoiceOver·TalkBack)로 ⋯를 두 번 눌러 엶 →
// 웹은 이것을 포인터로 엶으로 볼 수 있다. 그래도 포커스가 메뉴 상자에 있어 메뉴 이름이 읽힌다". 화면 읽기의 두 번 누름은 pointerdown·pointerup 없이
// click(detail 1)만 보낼 수 있다(가정, 명세의 실기기 확인 몫).
// 지키는 성질: 포인터 없이 온 click은 언제 와도 연다. 앞의 포인터 누르기와의 시간 거리로 판단하지 않는다.
// 그래서 시간을 기다리지 않고 이벤트 순서로 본다: (a) 문서를 연 바로 뒤 첫 click, (b) 포인터 탭으로 열고 닫은 바로 뒤의 click,
// (c) click이 따라오지 않은 pointerdown·pointerup(iOS 길게 누름 꼴) 뒤의 click.
// 어느 줄에 포커스를 둘지는 보지 않는다(경계 표가 화면 읽기의 엶을 포인터로 엶으로 볼 수 "있다"(가정)고만 한다).
import { expect, test, type Page } from "@playwright/test";
import {
  ACTIONS_NAME,
  actionMenu,
  centerOf,
  menuStaysFor,
  openPlace,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 이름이 ⋯인 첫 버튼에 pointer 이벤트 없이 click(detail 1)을 보낸다(브라우저 안에서 바로) */
async function bareClick(page: Page): Promise<void> {
  await page.evaluate((name) => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => b.getAttribute("aria-label") === name,
    );
    if (!btn) throw new Error("⋯가 없다");
    btn.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
    );
  }, ACTIONS_NAME);
}

async function expectOpensAndStays(page: Page, why: string): Promise<void> {
  await expect(actionMenu(page), `${why}: click만으로 열린다`).toBeVisible();
  expect(await menuStaysFor(page, 300), `${why}: 열린 채 남는다`).toBe(true);
}

test("a_bare_click_without_pointer_events_right_after_the_document_opens_opens_the_menu", async ({
  page,
}) => {
  // (a) 시작 스크립트가 ⋯가 생기는 첫 프레임에 click을 보낸다.
  // 그때의 시각(문서를 연 뒤 ms)은 기록만 한다. 부하에 따라 달라서 조건으로 두지 않는다
  await openPlace(page, "diary-card");
  await page.addInitScript((name) => {
    const w = window as unknown as { __tdBareClickAt?: number };
    const tick = () => {
      const btn = [...document.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === name,
      );
      if (btn) {
        w.__tdBareClickAt = performance.now();
        btn.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            detail: 1,
          }),
        );
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ACTIONS_NAME);
  await page.reload();
  const clickAt = () =>
    page.evaluate(
      () => (window as unknown as { __tdBareClickAt?: number }).__tdBareClickAt,
    );
  await expect.poll(clickAt).toBeGreaterThan(0);
  test.info().annotations.push({
    type: "bare-click-at-ms",
    description: String(await clickAt()),
  });
  await expectOpensAndStays(page, "문서를 연 바로 뒤");
});

test("a_bare_click_right_after_a_pointer_tap_opened_and_closed_the_menu_opens_it_again", async ({
  page,
}) => {
  // (b) 탭으로 열고, ⋯ 자리를 다시 탭해 닫는다(포인터 누르기가 막 끝남). 닫힘을 본 바로 다음 동작으로 click만 보낸다
  const o = await openPlace(page, "diary-card");
  await o.more.tap();
  expect(await menuStaysFor(page, 300), "탭으로 연 메뉴가 남는다").toBe(true);
  const c = await centerOf(o.more);
  await page.touchscreen.tap(c.x, c.y);
  await expect(actionMenu(page), "같은 ⋯ 탭이 닫는다").toHaveCount(0);
  await bareClick(page);
  await expectOpensAndStays(page, "포인터 탭으로 닫은 바로 뒤");
});

test("a_bare_click_after_a_pointer_press_that_got_no_click_opens_the_menu", async ({
  page,
}) => {
  // (c) iOS 길게 누름처럼 ⋯에 pointerdown·pointerup만 오고 click은 오지 않은 누르기 뒤.
  // 그 누르기의 결과(열림 여부)는 이 시험이 보지 않는다. 열렸으면 Esc로 닫고 시작한다
  const o = await openPlace(page, "diary-card");
  const c = await centerOf(o.more);
  await page.evaluate(
    ([name, x, y]) => {
      const btn = [...document.querySelectorAll("button")].find(
        (b) => b.getAttribute("aria-label") === name,
      );
      if (!btn) throw new Error("⋯가 없다");
      const init = {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        clientX: x,
        clientY: y,
        button: 0,
      };
      btn.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
      btn.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
    },
    [ACTIONS_NAME, c.x, c.y] as const,
  );
  // 그 누르기가 메뉴를 여는 일이 끝나도록 두 프레임을 넘긴다(시간이 아니라 프레임)
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
  if (await actionMenu(page).isVisible()) {
    await page.keyboard.press("Escape");
    await expect(actionMenu(page)).toHaveCount(0);
  }
  await bareClick(page);
  await expectOpensAndStays(page, "click 없는 누르기 뒤");
});
