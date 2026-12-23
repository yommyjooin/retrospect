// 공개일 질문 말풍선 감시(#714 1b R3). 12-23 대표: "그 말풍선은 공개 후 읽기 시트를 닫을 때 보여주는 흐름이 이상한 것 같아.
// 이 흐름으로 유지할거라면 없애는게 낫고 아니면 로직 수정" → PM: 말풍선("공개일 질문이 열렸어요 / 트리를 누르면 맨 아래에 있어요")을 없앤다.
// 페이지 안에 MutationObserver를 심어 문서 어디에든 그 글이 생기면(한 프레임이라도) 적는다. 같은 문서 안 주소 이동에도 이어 적는다.
// 시간은 멈춘 페이지 시계로만 민다(실제 시간으로 기다리지 않는다).
import { expect, type Page } from "@playwright/test";
import { readTree } from "../flow-03/helpers";
import { freezeClock } from "../yard-loading/helpers";

/** 말풍선 첫 줄(앞 판 flows 7 Q7-2 문구) */
export const RQ_LINE = "공개일 질문이 열렸어요";
/** 닫은 뒤 페이지 시계로 지켜보는 시간(첫 진입 안내 2.5초, 앞 판 말풍선이 뜨던 지연보다 넉넉히) */
export const WATCH_MS = 6_000;
const STEP = 100;

/** 지금부터 문서에 RQ_LINE이 생기면 적는다(이미 심었으면 그대로 이어 적는다) */
export async function watchBubble(page: Page): Promise<void> {
  await page.evaluate((line) => {
    const w = window as unknown as { __rq714?: string[] };
    if (w.__rq714) return;
    w.__rq714 = [];
    const look = () => {
      const t = document.body?.textContent ?? "";
      if (t.includes(line)) w.__rq714?.push(location.pathname);
    };
    look();
    new MutationObserver(look).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }, RQ_LINE);
}

export const bubbleSeen = (page: Page): Promise<string[]> =>
  page.evaluate(
    () => (window as unknown as { __rq714?: string[] }).__rq714 ?? [],
  );

/** 시계를 멈추고 WATCH_MS를 민 뒤 마당에 있는지 본다 */
export async function watchOnYard(page: Page): Promise<void> {
  await freezeClock(page);
  for (let t = 0; t < WATCH_MS; t += STEP) await page.clock.runFor(STEP);
  await expect(readTree(page), "마당에 있다").toBeVisible();
}

export async function expectNoBubble(page: Page): Promise<void> {
  expect(await bubbleSeen(page), `"${RQ_LINE}"이 문서에 생긴 적 없음`).toEqual(
    [],
  );
}
