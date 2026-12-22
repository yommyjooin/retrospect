// #447(#431 후속): 혼자 시즌 시즌 주인 × 시즌 요약 실패 × "다시 시도하기"의 두 빈 곳.
// 명세: flows 02-yard-before.md 130줄 "시트를 불러오지 못함: 못 불러온 칸 안에 한 줄 + '다시 시도하기'",
// docs/architecture/web-client.md 70줄 "요약을 못 받으면 [질문] 칸은 '불러오지 못함'('다시 시도하기'는 요약과 내 답을 다시 받는다, #431)".
// 401 뒤 화면: web-client-auth.md 50줄 "요청이 401이면 markLoggedOut()(쓰던 글은 남는다)", flows 12-more.md 39줄
// "같은 브라우저의 다른 탭: 그 탭은 다음 요청의 401 … 으로 웹 첫 주소 화면(토스트 없음)", 01-entry.md 483줄
// "다른 기기에서 계정을 지운 뒤·세션이 끝난 뒤 401 → 웹 첫 주소(추천)". 마당(02)에는 401 줄이 따로 없다(README "모호한 점과 테스트하지 않은 것" 12(#447)).
// 늦은 응답: 시즌 A의 다시 시도 응답이 시즌 B로 옮긴 뒤에 오면 B 화면을 바꾸지 않는다(02 130줄 "[질문]과 [함께한 사람]은 따로 불러오고
// 따로 실패한다"의 칸은 지금 연 시즌의 칸이다. 다른 시즌의 값을 그리면 틀린 칩이 된다, solo-summary-failed.e2e.ts와 같은 기준).
// 가짜 API는 ../flow-04/fake-api.ts(혼자 시즌·시즌 주인)를 쓰고 고치지 않는다. 시즌 요약·답 목록만 시즌 코드별로 덮는다.
import { expect, test, type Page } from "@playwright/test";
import {
  installApi,
  normalizeInviteCode,
  OWNER_ICON,
  OWNER_NICKNAME,
  q,
  type Call,
  type FakeApi,
  type Reply,
  type SeasonDetail,
} from "../flow-04/fake-api";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FAILED_LINE = "질문을 불러오지 못했어요.";
const RETRY = "다시 시도하기";
const LOGGED_OUT_TOAST = "로그아웃했어요";

const CODE_A = "7K3M-Q9TD";
const CODE_B = "R4WN-8BZC";
const TITLE_A = "혼자 쓰는 겨울 시즌";
const TITLE_B = "혼자 쓰는 봄 시즌";
const MINE_A = "A 시즌에 혼자 적어 둔 작은 기쁨";
const MINE_B = "B 시즌에 혼자 적어 둔 다른 답";
/** 두 시즌의 질문 글이 겹치지 않게 한다(A의 값이 B에 그려지면 글로 드러난다) */
const QUESTIONS_A = [
  q("겨울에 나를 신나게 한 물건은?", "past"),
  q("요즘 기다려지는 작은 낙은?", "present"),
];
const QUESTIONS_B = [
  q("봄에 가 보고 싶은 곳은?", "future"),
  q("요즘 자주 듣는 노래는?", "present"),
];

const tree = (p: Page) => p.getByRole("button", { name: /^트리: / });
const questionSheet = (p: Page) =>
  p.getByRole("dialog", { name: "질문에 답하기" });
const paper = (p: Page) => p.locator("textarea");
const retryButton = (p: Page) =>
  questionSheet(p).getByRole("button", { name: RETRY, exact: true });
const failedLine = (p: Page) =>
  questionSheet(p).getByText(FAILED_LINE, { exact: true });
const anyWriteRow = (p: Page) =>
  questionSheet(p).getByRole("button", { name: /, 쓰기$/ });
const row = (p: Page, text: string, chip: "쓰기" | "내 답 보기") =>
  questionSheet(p).getByRole("button", {
    name: `${text}, ${chip}`,
    exact: true,
  });
/** 마당 머리 ←(flows 2 "마당 구성", ../flow-02/helpers.ts backButton) */
const yardBack = (p: Page) =>
  p.getByRole("button", { name: "시즌 목록으로", exact: true });
/** 시즌 탭 카드: 링크 하나, 이름 "{시즌 이름}, {공개 칩}[, 내가 만듦]"(web-client.md 적용(#260) 2) */
const seasonCard = (p: Page, title: string) =>
  p.getByRole("link", { name: new RegExp(`^${title}, `) });
const pathOf = (p: Page) => new URL(p.url()).pathname;

type Mode = "ok" | "server" | "unauthorized";

interface Solo {
  api: FakeApi;
  /** 시즌 코드(정규형)별 요약 응답 방식 */
  mode: Map<string, Mode>;
  /** 시즌 코드(정규형)별 문. 걸려 있으면 그 시즌의 요약·답 목록 응답이 문이 열릴 때까지 기다린다 */
  gate: Map<string, Promise<void>>;
  a: SeasonDetail;
  b: SeasonDetail;
}

const norm = (code: string): string => {
  const n = normalizeInviteCode(code);
  if (n === null) throw new Error(`초대 코드 형식이 틀렸다: ${code}`);
  return n;
};

function codeOfCall(call: Call): string {
  const m = /^\/invites\/([^/]+)/.exec(call.path);
  return m?.[1] ? (normalizeInviteCode(decodeURIComponent(m[1])) ?? "") : "";
}

function answerItem(id: string, questionId: string, body: string) {
  return {
    id,
    question_id: questionId,
    author_nickname: OWNER_NICKNAME,
    author_icon: OWNER_ICON,
    created_at: "2026-12-02T09:00:00+09:00",
    body,
    is_mine: true,
    is_private: false,
  };
}

/**
 * 혼자 시즌 둘(A, B)의 주인으로 로그인. A는 첫 질문에, B는 둘째 질문에 내 답이 하나 있다.
 * 요약은 mode에 따라 200·500·401(401이면 그 뒤 세션도 끝난 것으로 둔다). 답 목록은 세션이 있으면 200.
 */
async function setupSolo(page: Page): Promise<Solo> {
  const api = await installApi(page, {
    loggedIn: true,
    seasons: [
      {
        visibility: "private",
        code: CODE_A,
        title: TITLE_A,
        questions: QUESTIONS_A,
      },
      {
        visibility: "private",
        code: CODE_B,
        title: TITLE_B,
        questions: QUESTIONS_B,
      },
    ],
  });
  const a = api.owned.find((s) => s.invite_code === CODE_A);
  const b = api.owned.find((s) => s.invite_code === CODE_B);
  if (!a || !b) throw new Error("시즌 준비 실패");
  const mineOf = new Map<
    string,
    { questionId: string; item: ReturnType<typeof answerItem> }
  >([
    [
      norm(CODE_A),
      {
        questionId: QUESTIONS_A[0]!.id,
        item: answerItem(
          "5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f",
          QUESTIONS_A[0]!.id,
          MINE_A,
        ),
      },
    ],
    [
      norm(CODE_B),
      {
        questionId: QUESTIONS_B[1]!.id,
        item: answerItem(
          "8a1b2c3d-4e5f-4a6b-9c7d-0e1f2a3b4c5d",
          QUESTIONS_B[1]!.id,
          MINE_B,
        ),
      },
    ],
  ]);
  const mode = new Map<string, Mode>([
    [norm(CODE_A), "ok"],
    [norm(CODE_B), "ok"],
  ]);
  const gate = new Map<string, Promise<void>>();
  const unauthorized: Reply = {
    status: 401,
    body: { error: "unauthorized" },
    headers: { "www-authenticate": "Bearer" },
  };

  api.on("GET /invites/{code}/summary", async (call, fake) => {
    const code = codeOfCall(call);
    const m = mode.get(code) ?? "ok";
    await gate.get(code);
    if (m === "server") return { status: 500, body: { error: "unavailable" } };
    if (m === "unauthorized") {
      fake.loggedIn = false;
      return unauthorized;
    }
    const reply = fake.defaultReply(call);
    if (reply.status !== 200) return reply;
    const body = reply.body as {
      viewer: {
        is_owner: boolean;
        is_participant: boolean;
        reveal_seen: boolean;
      };
      summary: {
        questions: { question_id: string; has_mine: boolean }[];
      } | null;
    };
    body.viewer.is_participant = true;
    body.viewer.reveal_seen = true;
    const mine = mineOf.get(code);
    for (const x of body.summary?.questions ?? [])
      x.has_mine = x.question_id === mine?.questionId;
    return reply;
  });
  api.on("GET /invites/{code}/answers", async (call, fake) => {
    const code = codeOfCall(call);
    await gate.get(code);
    if (!fake.loggedIn) return unauthorized;
    const mine = mineOf.get(code);
    const qid = new URL(call.url).searchParams.get("question_id");
    const answers =
      mine && (qid === null || qid === mine.questionId) ? [mine.item] : [];
    return { status: 200, body: { answers, next_cursor: null } };
  });
  return { api, mode, gate, a, b };
}

/** 마당을 열고 질문 시트를 연다 */
async function openSoloSheet(page: Page, code: string): Promise<void> {
  await page.goto(`/i/${code}`);
  await expect(tree(page)).toBeVisible();
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
}

/** B 시즌 질문 시트가 B의 값으로 그려졌다: B 둘째 질문에 내 답, 첫 질문은 쓰기, A의 질문·실패 줄 없음 */
async function expectSheetOfB(page: Page): Promise<void> {
  await expect(row(page, QUESTIONS_B[1]!.text, "내 답 보기")).toBeVisible();
  await expect(row(page, QUESTIONS_B[0]!.text, "쓰기")).toBeVisible();
  await expect(failedLine(page)).toHaveCount(0);
  for (const x of QUESTIONS_A)
    await expect(questionSheet(page).getByText(x.text)).toHaveCount(0);
}

/** 요청 수가 n보다 커질 때까지(그 요청이 가짜 API에 닿았다) */
async function waitForCall(
  api: FakeApi,
  key: string,
  code: string,
  n: number,
): Promise<void> {
  await expect
    .poll(
      () => api.callsTo(key).filter((c) => codeOfCall(c) === norm(code)).length,
      `${key} ${code} 요청`,
    )
    .toBeGreaterThan(n);
}

const summaryCalls = (api: FakeApi, code: string) =>
  api
    .callsTo("GET /invites/{code}/summary")
    .filter((c) => codeOfCall(c) === norm(code)).length;

/**
 * A 마당에서 요약이 실패해 "다시 시도하기"가 보이고, 문을 건 채 다시 시도를 누른다.
 * 그 뒤 브라우저 뒤로(질문 시트 닫기) → 마당 ← → 시즌 탭 → B 카드로 B 마당에 들어가 질문 시트를 연다.
 * 돌려주는 함수를 부르면 A의 늦은 응답(요약 200, 답 목록 200)이 간다.
 */
async function retryInAThenMoveToB(
  page: Page,
  solo: Solo,
): Promise<() => void> {
  const { api, mode, gate } = solo;
  mode.set(norm(CODE_A), "server");
  await openSoloSheet(page, CODE_A);
  await expect(retryButton(page)).toBeVisible();
  await expect(failedLine(page)).toBeVisible();

  let release!: () => void;
  gate.set(
    norm(CODE_A),
    new Promise<void>((r) => {
      release = r;
    }),
  );
  mode.set(norm(CODE_A), "ok");
  const before = summaryCalls(api, CODE_A);
  await retryButton(page).click();
  await waitForCall(api, "GET /invites/{code}/summary", CODE_A, before);

  // A를 떠난다: 질문 시트는 기록 하나라 뒤로 가기가 닫는다. 마당 ←는 웹 첫 주소를 거쳐 시즌 탭으로 간다(14절 들어오는 길)
  await page.goBack();
  await expect(questionSheet(page)).toBeHidden();
  await yardBack(page).click();
  await expect.poll(() => pathOf(page)).toBe("/seasons");
  await seasonCard(page, TITLE_B).click();
  await expect.poll(() => pathOf(page)).toBe(`/i/${CODE_B}`);
  await expect(tree(page)).toBeVisible();
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  return release;
}

/** 늦은 응답이 화면에 닿을 만큼 기다린다(실제 시간) */
const SETTLE_MS = 1_500;

test.describe("solo season owner retry after the summary failed (#447)", () => {
  test("solo_season_owner_retry_answered_401_does_not_leave_the_question_tab_loading", async ({
    page,
  }) => {
    const solo = await setupSolo(page);
    solo.mode.set(norm(CODE_A), "server");
    await openSoloSheet(page, CODE_A);
    await expect(retryButton(page)).toBeVisible();
    // 다시 시도 사이에 세션이 끝났다(다른 탭에서 로그아웃·다른 기기에서 계정 삭제·30일)
    solo.mode.set(norm(CODE_A), "unauthorized");
    const before = summaryCalls(solo.api, CODE_A);
    await retryButton(page).click();
    await waitForCall(solo.api, "GET /invites/{code}/summary", CODE_A, before);
    // 불러오는 중(줄도 실패 줄도 없는 [질문] 칸)에 남지 않는다. 401 뒤 가는 화면은 마당(02)에 정해져 있지 않다(README "모호한 점과 테스트하지 않은 것" 12(#447)):
    // 질문 시트를 떠났거나(웹 첫 주소 등), 시트에 남으면 "불러오지 못함" 모양이다
    await expect
      .poll(
        async () =>
          (await questionSheet(page).count()) === 0 ||
          (await failedLine(page).isVisible()),
        "401 뒤 [질문] 칸이 불러오는 중에 남지 않는다",
      )
      .toBe(true);
    // 세션이 끝난 사람에게 로그아웃 끝 토스트는 없다(12-more 39줄 "토스트 없음")
    await expect(
      page.getByRole("status").filter({ hasText: LOGGED_OUT_TOAST }),
    ).toHaveCount(0);
  });

  test("solo_season_owner_retry_answered_401_does_not_draw_a_write_row_for_the_answered_question", async ({
    page,
  }) => {
    // 401 뒤 내 답을 모르는 채로 질문 줄을 그리면 내 답이 있는 질문에 "쓰기"가 생긴다(#431과 같은 틀린 칩, 남기면 409 already_answered)
    const solo = await setupSolo(page);
    solo.mode.set(norm(CODE_A), "server");
    await openSoloSheet(page, CODE_A);
    await expect(retryButton(page)).toBeVisible();
    solo.mode.set(norm(CODE_A), "unauthorized");
    const before = summaryCalls(solo.api, CODE_A);
    await retryButton(page).click();
    await waitForCall(solo.api, "GET /invites/{code}/summary", CODE_A, before);
    await page.waitForTimeout(SETTLE_MS);
    await expect(row(page, QUESTIONS_A[0]!.text, "쓰기")).toHaveCount(0);
    await expect(anyWriteRow(page)).toHaveCount(0);
    expect(solo.api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("late_retry_reply_of_solo_season_a_does_not_change_the_sheet_of_solo_season_b", async ({
    page,
  }) => {
    const solo = await setupSolo(page);
    const releaseA = await retryInAThenMoveToB(page, solo);
    await expectSheetOfB(page);
    releaseA();
    await page.waitForTimeout(SETTLE_MS);
    await expect.poll(() => pathOf(page)).toBe(`/i/${CODE_B}`);
    await expectSheetOfB(page);
    // B의 내 답을 열면 B의 본문이다(A의 답이 섞이지 않는다)
    // #479: "내 답"은 내 답 읽기를 연다. 글 칸을 누르면(12-22 #691) 입력칸이 B의 본문이다
    await row(page, QUESTIONS_B[1]!.text, "내 답 보기").click();
    await page
      .locator("textarea")
      .or(page.getByRole("article", { name: "내 답", exact: true }))
      .first()
      .click();
    await expect(paper(page)).toBeFocused();
    await expect(paper(page)).toHaveValue(MINE_B);
  });

  test("late_retry_reply_of_solo_season_a_does_not_clear_the_failed_line_of_solo_season_b", async ({
    page,
  }) => {
    // B도 요약을 받지 못한 채다. A의 늦은 성공이 B의 "불러오지 못함"을 지우거나 줄을 그리면 안 된다
    const solo = await setupSolo(page);
    solo.mode.set(norm(CODE_B), "server");
    const releaseA = await retryInAThenMoveToB(page, solo);
    await expect(failedLine(page)).toBeVisible();
    await expect(retryButton(page)).toBeVisible();
    releaseA();
    await page.waitForTimeout(SETTLE_MS);
    await expect.poll(() => pathOf(page)).toBe(`/i/${CODE_B}`);
    await expect(failedLine(page)).toBeVisible();
    await expect(retryButton(page)).toBeVisible();
    await expect(anyWriteRow(page)).toHaveCount(0);
    await expect(
      questionSheet(page).getByRole("button", {
        name: /, (내 답 고치기|내 답 보기)$/,
      }),
    ).toHaveCount(0);
    for (const x of QUESTIONS_A)
      await expect(questionSheet(page).getByText(x.text)).toHaveCount(0);
  });

  test("late_retry_reply_of_solo_season_a_does_not_bring_back_season_a", async ({
    page,
  }) => {
    // 늦은 응답이 화면을 A로 되돌리지 않는다(주소·시즌 이름)
    const solo = await setupSolo(page);
    const releaseA = await retryInAThenMoveToB(page, solo);
    releaseA();
    await page.waitForTimeout(SETTLE_MS);
    expect(pathOf(page)).toBe(`/i/${CODE_B}`);
    await expect(page.getByText(TITLE_A)).toHaveCount(0);
    await expect(page.getByText(TITLE_B).first()).toBeVisible();
  });
});
