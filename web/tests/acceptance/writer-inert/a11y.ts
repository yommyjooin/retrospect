// 실제 접근성 트리와 브라우저의 inert 판단으로 "뒤 화면이 빠졌는가", "토스트가 읽히는가"를 본다(#437).
// Playwright의 getByRole·ariaSnapshot은 inert를 숨김으로 보지 않는다(1.65.2에서 확인: <main inert> 안 버튼도 찾는다).
// 그래서 두 가지를 쓴다.
//   1. Chromium: CDP Accessibility.getFullAXTree. 스크린리더가 받는 트리 그대로다. inert 안 노드는 ignored로 온다.
//   2. 모든 브라우저: 요소에 포커스를 줘 본다. inert 안 요소(속성 inert, 모달 dialog 바깥)는 포커스를 받지 못한다.
//      포커스를 받지 않는 요소(토스트)는 잠깐 tabindex="-1"을 붙여 보고 되돌린다.
import { type Locator, type Page } from "@playwright/test";

/** Chromium이면 접근성 트리에서 무시되지 않은 노드의 이름(글 포함) 목록. 다른 브라우저면 null */
export async function axNames(page: Page): Promise<string[] | null> {
  if (page.context().browser()?.browserType().name() !== "chromium")
    return null;
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
      nodes: { ignored?: boolean; name?: { value?: unknown } }[];
    };
    return nodes
      .filter((n) => !n.ignored)
      .map((n) =>
        typeof n.name?.value === "string" ? n.name.value.trim() : "",
      )
      .filter((v) => v !== "");
  } finally {
    await cdp.detach();
  }
}

/** 접근성 트리에 이름이 정확히 name인 노드가 있는가(Chromium만, 아니면 null) */
export async function inAxTree(
  page: Page,
  name: string,
): Promise<boolean | null> {
  const names = await axNames(page);
  return names === null ? null : names.includes(name);
}

/** 접근성 트리에 text를 담은 노드가 있는가(Chromium만, 아니면 null) */
export async function axTreeHasText(
  page: Page,
  text: string,
): Promise<boolean | null> {
  const names = await axNames(page);
  return names === null ? null : names.some((n) => n.includes(text));
}

/**
 * 브라우저가 이 요소를 inert로 보는가. 포커스를 줘 보고 받지 못하면 inert다.
 * 원래 포커스와 tabindex는 되돌린다. 요소는 그려져 있어야 한다(먼저 toBeVisible로 본다).
 */
export async function isInertForBrowser(l: Locator): Promise<boolean> {
  return l.evaluate((el) => {
    const h = el as HTMLElement;
    const prev = document.activeElement as HTMLElement | null;
    const had = h.hasAttribute("tabindex");
    const old = h.getAttribute("tabindex");
    if (!had) h.setAttribute("tabindex", "-1");
    h.focus({ preventScroll: true });
    const got = document.activeElement === h;
    if (had) h.setAttribute("tabindex", old ?? "");
    else h.removeAttribute("tabindex");
    if (got) h.blur();
    prev?.focus({ preventScroll: true });
    return !got;
  });
}
