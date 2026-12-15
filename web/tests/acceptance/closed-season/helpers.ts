// 닫힌 시즌의 질문 시트·읽기 시트(이슈 #410, #401) 인수 테스트의 가짜 API 덧씌우기.
// 흐름 02(공개 전)·흐름 03(공개 후) 가짜 API를 그대로 쓰고, 닫힌 시즌의 계약 효과만 더한다.
// 계약: seasons.md "시즌 관리"(#280) InviteSeason.closed, answers.md "닫힌 시즌·보관한 질문"(#280, #353):
//   - GET /invites/{code}·/summary의 season에 "closed": bool(열린 시즌도 false로 준다).
//   - POST /invites/{code}/answers(새 답): 닫힌 시즌이면 409 season_closed.
//   - PATCH /answers/{id} ⑤b: 닫힌 시즌이면서 is_private: false(다시 남기기)이거나,
//     body 키가 있고 is_private 키가 없고 지금 is_private가 false(고쳐 남기기)이면 409 season_closed. 나머지는 원래 가짜 API 그대로.
import { expect, type Locator, type Page } from "@playwright/test";
import {
  installApi as installBeforeApi,
  type Call,
  type FakeApi as BeforeApi,
  type FakeApiOptions as BeforeOptions,
  type Reply,
} from "../flow-02/fake-api";
import {
  installApi as installAfterApi,
  type FakeApi as AfterApi,
  type FakeApiOptions as AfterOptions,
} from "../flow-03/fake-api";
import { expectReallyVisible } from "../visible";

export interface SeasonState {
  /** InviteSeason.closed. 열린 시즌(false)도 키를 준다 */
  closed: boolean;
}

/** 응답 본문의 season에 closed를 넣는다(200이고 season이 있을 때만) */
function withClosedFlag(r: Reply, closed: boolean): Reply {
  const body = r.body as { season?: Record<string, unknown> } | undefined;
  if (r.status !== 200 || !body?.season) return r;
  return { ...r, body: { ...body, season: { ...body.season, closed } } };
}

/** PATCH 본문이 ⑤b에 걸리는가 */
function closedPatchProblem(call: Call, currentlyPrivate: boolean): boolean {
  const b = call.body;
  if (b === null || typeof b !== "object" || Array.isArray(b)) return false;
  const o = b as Record<string, unknown>;
  const hasBody = Object.hasOwn(o, "body");
  const hasPrivate = Object.hasOwn(o, "is_private");
  if (hasPrivate && o["is_private"] === false) return true;
  return hasBody && !hasPrivate && !currentlyPrivate;
}

const SEASON_CLOSED: Reply = { status: 409, body: { error: "season_closed" } };

/** 공개 전(흐름 02 가짜 API) 시즌. closed면 닫힌 시즌의 계약 효과를 더한다 */
export async function installBefore(
  page: Page,
  o: BeforeOptions & SeasonState,
): Promise<BeforeApi> {
  const { closed, ...rest } = o;
  const api = await installBeforeApi(page, rest);
  api.on("GET /invites/{code}", (c, a) =>
    withClosedFlag(a.defaultReply(c), closed),
  );
  api.on("GET /invites/{code}/summary", (c, a) =>
    withClosedFlag(a.defaultReply(c), closed),
  );
  if (closed) {
    api.on("POST /invites/{code}/answers", (_c, a) =>
      a.loggedIn ? SEASON_CLOSED : undefined,
    );
    api.on("PATCH /answers/{answer_id}", (c, a) => {
      if (!a.loggedIn) return undefined;
      const id = c.path.split("/").at(-1) ?? "";
      const mine = a.mine.find((x) => x.id === id);
      if (!mine) return undefined;
      return closedPatchProblem(c, mine.is_private) ? SEASON_CLOSED : undefined;
    });
  }
  return api;
}

/** 공개 후(흐름 03 가짜 API, 시계 고정) 시즌. closed면 닫힌 시즌의 계약 효과를 더한다 */
export async function installAfter(
  page: Page,
  o: AfterOptions & SeasonState,
): Promise<AfterApi> {
  const { closed, ...rest } = o;
  const api = await installAfterApi(page, rest);
  api.on("GET /invites/{code}", (c, a) =>
    withClosedFlag(a.defaultReply(c), closed),
  );
  api.on("GET /invites/{code}/summary", (c, a) =>
    withClosedFlag(a.defaultReply(c), closed),
  );
  if (closed) {
    api.on("POST /invites/{code}/answers", (_c, a) =>
      a.loggedIn ? SEASON_CLOSED : undefined,
    );
    api.on("PATCH /answers/{answer_id}", (c, a) => {
      if (!a.loggedIn) return undefined;
      const id = c.path.split("/").at(-1) ?? "";
      const mine = a.answers.find((x) => x.id === id && a.isMine(x));
      if (!mine) return undefined;
      return closedPatchProblem(c, mine.is_private) ? SEASON_CLOSED : undefined;
    });
  }
  return api;
}

/** 보낸 PATCH 본문들 */
export function patchBodies(api: {
  callsTo(key: string): Call[];
}): Record<string, unknown>[] {
  return api
    .callsTo("PATCH /answers/{answer_id}")
    .map((c) => c.body as Record<string, unknown>);
}

/**
 * 시트 안의 질문 글이 정말 보인다(#309 visible.ts). "없음" 검사만으로 통과하지 않게 먼저 부른다.
 * 질문 줄이 시트 아래에 있으면 스크롤해서 본다.
 */
export async function expectQuestionTextShown(
  sheet: Locator,
  text: string,
): Promise<void> {
  const t = sheet.getByText(text, { exact: true }).first();
  await expect(t, text).toBeVisible();
  await t.scrollIntoViewIfNeeded();
  await expectReallyVisible(t);
}
