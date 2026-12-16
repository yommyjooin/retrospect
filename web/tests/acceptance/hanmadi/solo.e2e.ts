// 혼자 시즌의 내 답 카드에는 한마디 입력 줄도 한마디 자리도 없다(#481 12-17, ❓Q7-481c).
// 명세: docs/design/flows/07-after-reveal.md "쓰는 곳과 보이는 것" "혼자 시즌의 내 답 카드"(입력 줄 없음. 한마디 자리 없음),
// 권한 표 "혼자 시즌의 시즌 주인", 계약 contracts/comments.md POST 5단계 409 solo_season.
// 가짜 API는 ../flow-04/fake-api.ts(혼자 시즌·시즌 주인)를 쓰고 고치지 않는다. 시즌 요약·답 목록은 ../flow-02/solo-note.e2e.ts와 같은 방법으로 덮어
// 시즌 주인이 답 하나를 남긴 공개 후 혼자 시즌을 만든다. 한마디 경로는 이 파일이 받는다(GET 빈 목록, POST 409 solo_season).
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  API_ORIGIN,
  OWNER_ICON,
  OWNER_NICKNAME,
  installApi,
  type FakeApi,
} from "../flow-04/fake-api";
import { myOrnament, nameTag } from "../flow-03/helpers";
import { flipBack, flipScreen } from "../flow-03-flip/helpers";
import { commentRouteKey } from "./fake-comments";
import { RETRY, anyCommentInput, anyCommentList } from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** flow-04 NOW = 2026-12-08 10:00 서울. 공개 후: 12-01 19:00(지난 시즌 전환 전) */
const REVEALED_AT = "2026-12-01T19:00:00+09:00";
const MINE = "혼자 적어 둔 올해의 작은 기쁨";

const tree = (p: Page) => p.getByRole("button", { name: /^트리: / });

/** 시즌 주인이 보이는 답 하나를 남긴 상태로 시즌 요약·답 목록을 덮는다(solo-note.e2e.ts와 같다) */
function ownerHasAnAnswer(api: FakeApi): void {
  const first = api.season.questions.find((x) => x.answer_phase === "before_reveal");
  if (!first) throw new Error("공개 전 질문이 없다");
  const mine = {
    id: "5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f",
    question_id: first.id,
    author_nickname: OWNER_NICKNAME,
    author_icon: OWNER_ICON,
    created_at: "2026-11-28T09:00:00+09:00",
    body: MINE,
    is_mine: true,
    is_private: false,
  };
  api.on("GET /invites/{code}/summary", (call, a) => {
    const reply = a.defaultReply(call);
    if (reply.status !== 200) return reply;
    const body = reply.body as {
      viewer: { is_participant: boolean; reveal_seen: boolean };
      summary: {
        questions: { question_id: string; has_mine: boolean }[];
        has_new_answers?: boolean;
        ornament_roster?: unknown;
      } | null;
    };
    body.viewer.is_participant = true;
    body.viewer.reveal_seen = true;
    for (const x of body.summary?.questions ?? []) x.has_mine = x.question_id === first.id;
    // 공개 뒤 요약(answers 계약 #201 C-201a): 얼굴 장식 명단은 공개 뒤에만 있다. 혼자 시즌은 나 하나
    if (body.summary) {
      body.summary.has_new_answers = false;
      body.summary.ornament_roster = [{ nickname: OWNER_NICKNAME, icon: OWNER_ICON, is_me: true }];
    }
    return reply;
  });
  api.on("GET /invites/{code}/answers", (call) => {
    const qid = new URL(call.url).searchParams.get("question_id");
    return { status: 200, body: { answers: qid === null || qid === first.id ? [mine] : [], next_cursor: null } };
  });
}

/** 한마디 경로: 계약대로 GET은 빈 목록, POST는 409 solo_season. 부른 경로를 모은다 */
async function routeComments(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const key = commentRouteKey(req.method(), new URL(req.url()).pathname);
    if (req.method() === "OPTIONS" || key === null) {
      await route.fallback();
      return;
    }
    seen.push(key);
    const origin = req.headers()["origin"];
    const headers = {
      "access-control-allow-origin": origin ?? "*",
      ...(origin ? { "access-control-allow-credentials": "true" } : {}),
      "content-type": "application/json",
    };
    const solo = req.method() === "POST";
    await route.fulfill({
      status: solo ? 409 : 200,
      headers,
      body: JSON.stringify(solo ? { error: "solo_season" } : { items: [] }),
    });
  });
  return seen;
}

test.describe("solo season my answer card (12-17, Q7-481c)", () => {
  // README 모호한 점 15: 혼자 시즌 공개 후 내 답 카드(넘겨보기)에 닿는 길이 명세에 없다. 지금 화면은 혼자 시즌 공개 후에도
  // 마당에 "공개 예정" 칩과 질문 시트를 보이고 이름표가 없어, 이 테스트는 넘겨보기를 열기 전에 멈춘다.
  // 길이 정해지면(PM·planner) 입구 세 줄만 고치고 fixme를 뗀다. 기대(입력 줄·한마디 자리 없음)는 그대로다.
  test.fixme(true, "혼자 시즌의 내 답 카드 입구가 명세에 없다(README 모호한 점 15)");
  test("solo_season_my_answer_card_has_no_comment_input_and_no_comment_area", async ({ page }) => {
    const api = await installApi(page, { loggedIn: true, seasons: [{ visibility: "private", revealAt: REVEALED_AT }] });
    ownerHasAnAnswer(api);
    const calls = await routeComments(page);
    await page.goto(`/i/${api.season.invite_code}`);
    await expect(tree(page)).toBeVisible();
    // 혼자 시즌의 트리는 질문 시트를 연다(읽기 시트가 없다). 내 답 카드에는 마당의 내 얼굴 장식 → 이름표 → 사람별 넘겨보기로 닿는다
    await myOrnament(page, OWNER_NICKNAME).click();
    await nameTag(page, OWNER_NICKNAME).click();
    await expect(flipBack(page)).toBeVisible();
    await expect(flipScreen(page).getByText(MINE)).toBeVisible();
    await expect(anyCommentInput(page)).toHaveCount(0);
    await expect(anyCommentList(page)).toHaveCount(0);
    await expect(flipScreen(page).getByRole("button", { name: "쓰기", exact: true })).toHaveCount(0);
    await expect(flipScreen(page).getByRole("button", { name: RETRY, exact: true })).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(calls.filter((k) => k.startsWith("POST "))).toHaveLength(0);
  });
});
