// 이슈 #679 손잡이: 공개 후 마당 얼굴·공개일 연출의 사람을 진짜 서버 모양의 시즌 요약(summary.participants만)으로 본다.
// 가짜 API는 흐름 03 ①의 것(../flow-03/fake-api.ts)을 그대로 쓰고, 요약 응답마다 openapi SummaryResult에 없는 키가 있는지
// 기록한다(serverShapeProblems). 각 시험은 끝에 그 기록이 비었는지 본다. 셀렉터는 ①·③ helpers의 공개 이름을 쓴다.
import { expect, type Page } from "@playwright/test";
import {
  ME,
  installApi,
  type FakeApi,
  type FakeApiOptions,
  type Seed,
} from "../flow-03/fake-api";
import { SUMMARY_RESULT, extraKeys } from "./server-shape";

const problems = new WeakMap<Page, string[]>();

/** 이 페이지에서 받은 요약 응답 중 서버 모양을 넘은 키(경로). 비어 있어야 한다 */
export function serverShapeProblems(page: Page): string[] {
  return problems.get(page) ?? [];
}

/**
 * 흐름 03 가짜 API를 깔고, GET /invites/{code}/summary 200 응답이 openapi SummaryResult 모양인지 매번 기록한다.
 * 응답 자체는 바꾸지 않는다(가짜가 서버 모양이 아니면 시험이 그 사실로 실패한다).
 */
export async function installServerShaped(
  page: Page,
  options: FakeApiOptions = {},
): Promise<FakeApi> {
  const list: string[] = [];
  problems.set(page, list);
  const api = await installApi(page, options);
  api.on("GET /invites/{code}/summary", (call, a) => {
    const reply = a.defaultReply(call);
    if (reply.status === 200)
      list.push(...extraKeys(SUMMARY_RESULT, reply.body));
    return reply;
  });
  return api;
}

/** 시험 끝: 받은 요약이 모두 서버 모양이었다 */
export function expectServerShaped(page: Page): void {
  expect(
    serverShapeProblems(page),
    "요약 응답에 서버가 보내지 않는 키",
  ).toEqual([]);
}

/** 대표 신고(12-22)와 같은 꼴: 시즌 주인(나)과 다른 한 사람이 공개 전에 답을 남겼다. 함께한 사람 2명 */
export const OTHER = "하늘";
export function twoPeopleSeeds(): Seed[] {
  return [
    {
      by: ME,
      q: 0,
      body: "주인이 공개 전에 남긴 답",
      at: "2026-12-20T01:00:00Z",
    },
    {
      by: OTHER,
      q: 0,
      body: "하늘이 공개 전에 남긴 답",
      at: "2026-12-21T01:00:00Z",
    },
  ];
}
/** 대표 꼴: 보는 계정 = 시즌 주인(나) */
export const OWNER_VIEW: FakeApiOptions = {
  viewerIsOwner: true,
  seeds: twoPeopleSeeds(),
};
/** 같은 시즌을 다른 한 사람 쪽에서: 주인은 하늘, 보는 계정은 나(참여자) */
export const PARTICIPANT_VIEW: FakeApiOptions = {
  owner: OTHER,
  seeds: twoPeopleSeeds(),
};

/** 화면에 보이는 "나" 글자(정확히 "나"). 12-22 #714 R1-C로 마당·끝 장면에는 없어야 한다(고리는 ../feedback-714-scene/helpers.ts expectMeRing) */
export const naMark = (p: Page) =>
  p.getByText("나", { exact: true }).filter({ visible: true });

/** 접근성 트리의 버튼 이름 가운데 names에 든 것(닉네임 또는 "닉네임(나)")의 수 */
export async function faceButtonCount(
  page: Page,
  names: readonly string[],
): Promise<number> {
  const snap = await page.locator("body").ariaSnapshot();
  const want = new Set(names);
  return [...snap.matchAll(/- button "([^"]+)"/g)]
    .map((m) => (m[1] ?? "").replace(/\s*\(나\)$/, ""))
    .filter((n) => want.has(n)).length;
}
