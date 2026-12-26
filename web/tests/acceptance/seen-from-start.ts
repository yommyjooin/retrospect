// 새로고침한 문서에 한 번이라도 나타난 창과 버튼의 이름을 문서 시작부터 적는다(#744).
// 마지막 모습만 보면 잠깐 그려졌다 사라진 창을 놓친다.
import type { Page } from "@playwright/test";

export interface Seen {
  dialogs: string[];
  buttons: string[];
}
type Kept = Window & { __seenFromStart?: { read: () => Seen } };

/** 새로고침 앞에서 부른다. 돌려주는 함수는 지금 문서에 나타났던 이름 모두를 준다 */
export async function seenFromStart(page: Page): Promise<() => Promise<Seen>> {
  await page.addInitScript(() => {
    const dialogs = new Set<string>();
    const buttons = new Set<string>();
    const nameOf = (el: Element): string => {
      const by = el.getAttribute("aria-labelledby");
      const label =
        el.getAttribute("aria-label") ??
        (by === null ? null : document.getElementById(by)?.textContent) ??
        (el.matches("button") ? el.textContent : "(이름 없음)");
      return label.replace(/\s+/g, " ").trim();
    };
    const look = () => {
      for (const el of document.querySelectorAll(
        '[role="dialog"], [role="alertdialog"], dialog',
      ))
        dialogs.add(nameOf(el));
      for (const el of document.querySelectorAll("button"))
        buttons.add(nameOf(el));
    };
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
    });
    (window as Kept).__seenFromStart = {
      read: () => ({ dialogs: [...dialogs], buttons: [...buttons] }),
    };
  });
  return () =>
    page.evaluate(() => {
      const kept = (window as Kept).__seenFromStart;
      if (!kept) throw new Error("새로고침 앞에서 부르지 않았다");
      return kept.read();
    });
}
