// pointer 이벤트 없이 click만 와도 ⋯가 메뉴를 연다(화면 읽기의 두 번 누름, #700 QA 12-22).
// 명세: docs/design/flows/11-azit-diary.md "답 동작 메뉴 열기와 포커스 (12-22 #700)" "경계" 표 "화면 읽기(VoiceOver·TalkBack)로 ⋯를 두 번 눌러 엶 →
// 포인터로 엶으로 볼 수 있다. 포커스가 메뉴 상자에 있어 메뉴 이름이 읽힌다". 화면 읽기의 두 번 누름은 pointerdown·pointerup 없이 click(detail 1)만
// 보낼 수 있다(가정, 명세의 실기기 확인 몫). 문서를 연 바로 뒤(600ms 안)에도 같다: 열림 판단이 "문서를 연 뒤 지난 시간"에 기대면 안 된다.
//
// 방법: 다이어리 시즌 안 화면을 연 뒤 새로 고침한다. 시작 스크립트가 ⋯가 생기는 첫 프레임에 click(detail 1)을 보내고 그때의 시각
// (performance.now(), 문서를 연 뒤 ms)을 남긴다. 화면이 600ms 안에 그려지지 않으면 이 시험은 600ms 경계를 보지 못한다(주석으로 남긴다).
import { expect, test } from "@playwright/test";
import {
  ACTIONS_NAME,
  actionMenu,
  menuStaysFor,
  openPlace,
} from "./places";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test("a_bare_click_without_pointer_events_right_after_the_document_opens_opens_the_menu", async ({
  page,
}) => {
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
          new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }),
        );
        return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ACTIONS_NAME);
  await page.reload();
  // click을 보낸 때(문서를 연 뒤 ms)를 남긴다. 600 이상이면 이 시험은 "문서를 연 바로 뒤" 경계를 보지 못한 것이다
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { __tdBareClickAt?: number }).__tdBareClickAt,
      ),
    )
    .toBeGreaterThan(0);
  const at = await page.evaluate(
    () => (window as unknown as { __tdBareClickAt?: number }).__tdBareClickAt,
  );
  test.info().annotations.push({
    type: "bare-click-at-ms",
    description: String(at),
  });
  await expect(actionMenu(page), "click만으로 열린다").toBeVisible();
  // 어느 줄에 포커스를 둘지는 보지 않는다(명세 "경계" 표: 화면 읽기의 엶을 포인터로 엶으로 볼 수 "있다"(가정))
  expect(await menuStaysFor(page, 300), "열린 채 남는다").toBe(true);
});
