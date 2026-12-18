// 한마디 부품을 쓰는 화면 하나(넘겨보기 카드 또는 남의 아지트 시즌 안 화면의 답 묶음)를 같은 손잡이로 다룬다.
// flows 7 "한마디 요청 결과"(12-17 #546 #545): 같은 응답이면 두 화면이 같은 모양을 그린다. 그래서 같은 테스트(request-results.ts)를
// 두 화면에 돌리고(hanmadi/request-results.e2e.ts, azit-hanmadi/request-results.e2e.ts), 두 화면의 결과를 견준다(azit-hanmadi/parity-results.e2e.ts).
// 여기에는 넘겨보기 쪽(flipSurface)만 둔다. 아지트 쪽은 ../azit-hanmadi/surface.ts.
import type { Locator, Page } from "@playwright/test";
import { BODY, q, type FakeApi } from "../flow-03/fake-api";
import { flipScreen, openQuestionFlip } from "../flow-03-flip/helpers";
import type { CommentSeed, FakeComments } from "./fake-comments";
import { RETRY, commentInput, commentItems, installHanmadi, sendButton } from "./helpers";

/** 한마디 부품이 놓인 화면 하나. "그 답"은 가람의 질문 0 답이다 */
export interface Surface {
  readonly id: "flip" | "azit";
  /** 가짜 API를 깐다. 페이지를 열기 전에 부른다 */
  install(page: Page, seeds: readonly CommentSeed[]): Promise<{ api: FakeApi; comments: FakeComments }>;
  /** 그 답을 연다(답 본문이 보일 때까지) */
  open(page: Page): Promise<void>;
  /** 그 답(넘겨보기 화면 / 그 답의 article) */
  scope(page: Page): Locator;
  input(page: Page): Locator;
  send(page: Page): Locator;
  items(page: Page): Locator;
  retry(page: Page): Locator;
  /** 그 답의 본문 */
  readonly body: string;
}

export const flipSurface: Surface = {
  id: "flip",
  install: (page, seeds) => installHanmadi(page, seeds),
  open: async (page) => {
    await openQuestionFlip(page, q(0), "가람");
  },
  scope: (page) => flipScreen(page),
  input: (page) => commentInput(page, "가람"),
  send: (page) => sendButton(page),
  items: (page) => commentItems(page),
  retry: (page) => flipScreen(page).getByRole("button", { name: RETRY, exact: true }),
  body: BODY.garamQ0,
};
