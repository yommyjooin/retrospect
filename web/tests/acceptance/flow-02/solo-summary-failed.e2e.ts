// #431(#424 후속): 혼자 시즌 시즌 주인 × 답이 있음 × 시즌 요약(GET /invites/{code}/summary) 실패.
// 명세: flows 02-yard-before.md 130줄 "시트를 불러오지 못함: 시트 모양은 남기고, 못 불러온 칸 안에 한 줄 + '다시 시도하기'",
// 07-after-reveal.md Q7-19(같은 규칙), 이 폴더 sheet.e2e.ts 2-6(링크 시즌에서 [질문] 칸을 못 불러온 모양: role="alert"
// "질문을 불러오지 못했어요." + "다시 시도하기", 틀린 칩을 그리지 않는다).
// 이슈 #431: 혼자 시즌 갈래는 요약을 받아야 내 답을 부른다. 요약이 실패하면 내 답을 모르는 채로 "쓰기"를 그리면 안 된다
// (남기면 409 already_answered). 기대: 링크 시즌의 [질문] 칸 실패와 같은 모양으로 "불러오지 못함"을 보이고 쓰기 동작을 내지 않는다.
// 가짜 API는 ../flow-04/fake-api.ts(혼자 시즌·시즌 주인)를 쓰고 고치지 않는다. 시즌 요약·답 목록만 덮는다(solo-note.e2e.ts와 같은 방법).
import { expect, test, type Page } from "@playwright/test";
import {
  installApi,
  OWNER_ICON,
  OWNER_NICKNAME,
  type FakeApi,
  type SeedSeason,
} from "../flow-04/fake-api";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const FAILED_LINE = "질문을 불러오지 못했어요.";
const RETRY = "다시 시도하기";
const MINE = "혼자 적어 둔 올해의 작은 기쁨";

const tree = (p: Page) => p.getByRole("button", { name: /^트리: / });
const questionSheet = (p: Page) =>
  p.getByRole("dialog", { name: "질문에 답하기" });
const paper = (p: Page) => p.locator("textarea");
const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** "{질문}, 쓰기" 줄(어느 질문이든) */
const anyWriteRow = (p: Page) =>
  questionSheet(p).getByRole("button", { name: /, 쓰기$/ });

interface Setup {
  api: FakeApi;
  firstText: string;
}

/**
 * 시즌 주인이 첫 공개 전 질문에 답 하나를 남긴 시즌. 요약은 fail()이 참인 동안 실패(500 또는 끊김)한다.
 * 답 목록은 늘 성공한다(실패를 일으키는 것은 요약뿐).
 */
async function setup(
  page: Page,
  seed: SeedSeason,
  fail: () => "server" | "cut" | null,
): Promise<Setup> {
  const api = await installApi(page, { loggedIn: true, seasons: [seed] });
  const first = api.season.questions.find(
    (x) => x.answer_phase === "before_reveal",
  );
  if (!first) throw new Error("공개 전 질문이 없다");
  const mine = {
    id: "5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f",
    question_id: first.id,
    author_nickname: OWNER_NICKNAME,
    author_icon: OWNER_ICON,
    created_at: "2026-12-02T09:00:00+09:00",
    body: MINE,
    is_mine: true,
    is_private: false,
  };
  api.on("GET /invites/{code}/summary", (call, a) => {
    const f = fail();
    if (f === "server") return { status: 500, body: { error: "unavailable" } };
    if (f === "cut") return { status: 0, abort: true };
    const reply = a.defaultReply(call);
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
    for (const x of body.summary?.questions ?? [])
      x.has_mine = x.question_id === first.id;
    return reply;
  });
  api.on("GET /invites/{code}/answers", (call) => {
    const qid = new URL(call.url).searchParams.get("question_id");
    return {
      status: 200,
      body: {
        answers: qid === null || qid === first.id ? [mine] : [],
        next_cursor: null,
      },
    };
  });
  await page.goto(`/i/${api.season.invite_code}`);
  await expect(tree(page)).toBeVisible();
  await tree(page).click({ force: true });
  await expect(questionSheet(page)).toBeVisible();
  return { api, firstText: first.text };
}

async function expectFailedShape(page: Page, firstText: string): Promise<void> {
  await expect(
    questionSheet(page).getByText(FAILED_LINE, { exact: true }),
  ).toBeVisible();
  await expect(
    questionSheet(page).getByRole("alert").filter({ hasText: FAILED_LINE }),
  ).toBeVisible();
  await expect(
    questionSheet(page).getByRole("button", { name: RETRY, exact: true }),
  ).toBeVisible();
  // 틀린 칩을 그리지 않는다: 내 답이 있는 질문에 "쓰기"가 없고, 어느 질문에도 "쓰기"를 내지 않는다
  await expect(
    questionSheet(page).getByRole("button", {
      name: `${firstText}, 쓰기`,
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(anyWriteRow(page)).toHaveCount(0);
}

test.describe("solo season owner yard when the summary fails (#431)", () => {
  test("solo_season_owner_with_an_answer_sees_the_failed_line_not_a_write_row_when_the_summary_fails", async ({
    page,
  }) => {
    const { api, firstText } = await setup(
      page,
      { visibility: "private" },
      () => "server",
    );
    await expectFailedShape(page, firstText);
    // 쓰기 동작을 내지 않았으니 새 답 요청도 없다
    expect(api.callsTo("POST /invites/{code}/answers")).toHaveLength(0);
  });

  test("solo_season_owner_network_cut_on_the_summary_also_shows_the_failed_line", async ({
    page,
  }) => {
    const { firstText } = await setup(
      page,
      { visibility: "private" },
      () => "cut",
    );
    await expectFailedShape(page, firstText);
  });

  test("solo_season_owner_retry_after_the_summary_recovers_shows_my_answer_row_and_no_write_row", async ({
    page,
  }) => {
    let failing = true;
    const { firstText } = await setup(page, { visibility: "private" }, () =>
      failing ? "server" : null,
    );
    const retry = questionSheet(page).getByRole("button", {
      name: RETRY,
      exact: true,
    });
    await expect(retry).toBeVisible();
    failing = false;
    await retry.click();
    await expect(
      questionSheet(page).getByText(FAILED_LINE, { exact: true }),
    ).toHaveCount(0);
    const mineRow = questionSheet(page).getByRole("button", {
      name: new RegExp(`^${escapeRe(firstText)}, 내 답 보기$`),
    });
    await expect(mineRow).toBeVisible();
    await expect(
      questionSheet(page).getByRole("button", {
        name: `${firstText}, 쓰기`,
        exact: true,
      }),
    ).toHaveCount(0);
    // #479: "내 답" → 내 답 읽기 → 글 칸을 누르면 고치기(12-22 #691)
    await mineRow.click();
    await page
      .locator("textarea")
      .or(page.getByRole("article", { name: "내 답", exact: true }))
      .first()
      .click();
    await expect(paper(page)).toBeFocused();
    await expect(paper(page)).toHaveValue(MINE);
  });

  test("solo_season_owner_with_a_working_summary_sees_my_answer_row_not_the_failed_line", async ({
    page,
  }) => {
    // 반례: 요약이 되면 실패 줄이 없고 내 답 줄이 보인다(이 길이 정말 내 답에 닿는다는 증거)
    const { firstText } = await setup(
      page,
      { visibility: "private" },
      () => null,
    );
    await expect(
      questionSheet(page).getByRole("button", {
        name: `${firstText}, 내 답 보기`,
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      questionSheet(page).getByText(FAILED_LINE, { exact: true }),
    ).toHaveCount(0);
  });
});
