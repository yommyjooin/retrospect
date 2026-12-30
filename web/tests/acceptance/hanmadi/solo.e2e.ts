// 혼자 시즌의 한마디(#481 12-17 대표 Q7-481c B): 공개 후 혼자 시즌의 내 답 카드에 입력 줄 "내 답에 한마디" + "쓰기".
// 대표 원문(12-17): "혼자 시즌에도 자기 답에 자기가 답 달 수 있음. 만약 공유하는 시즌으로 돌렸다면, 다른사람들도 달 수 있음".
// 명세: docs/design/flows/07-after-reveal.md "혼자 시즌의 한마디"(공개 후 마당·읽기 시트·넘겨보기는 링크 시즌과 같다, 입구 ①–④,
// 한 통씩 넘겨 읽기에 링크 때 남은 나만 보는 답을 넣지 않는다, 질문별·사람별은 그 카드에도 입력 줄), "쓰는 곳과 보이는 것" "혼자 시즌의 내 답 카드",
// 00-common-states.md 0-3 "한마디(공개 후·지난 시즌)", 계약 contracts/comments.md(POST 5단계 solo_season 없앰).
// 가짜 API는 ../flow-04/fake-api.ts(혼자 시즌·시즌 주인)를 쓰고 고치지 않는다. 시즌 요약·답 목록을 덮어 공개 후 혼자 시즌(주인이 답 둘:
// 질문 0 보이는 답, 질문 1 링크 때 남은 나만 보는 답)을 만든다. 한마디 경로는 이 파일이 받는다(comment-rules.ts 판정).
// 확인(2026-12-17): 같은 덮어쓰기에서 visibility만 "link"로 바꾸면 지금 화면은 "공개 완료"·"트리: 모두의 답 읽기"를 보인다.
// "private"이면 "공개 예정"·"트리: 질문 보기"를 보인다. 가짜 데이터의 문제가 아니라, 화면이 공개 후 혼자 시즌을 공개 전처럼 그린다(구현이 고칠 일).
import { expect, test, type Page, type Route } from "@playwright/test";
import { API_ORIGIN, OWNER_ICON, OWNER_NICKNAME, installApi, type FakeApi } from "../flow-04/fake-api";
import {
  beforeChip,
  myCardWith,
  myOrnament,
  nameTag,
  peopleTab,
  personAnswerLines,
  readSheet,
  readTree,
  revealedChip,
  toast,
  unfold,
  unfoldPerson,
} from "../flow-03/helpers";
import {
  expectAt,
  flipBack,
  flipScreen,
  nextAnswer,
  openMixedFlip,
  parseLine,
  walkToEnd,
} from "../flow-03-flip/helpers";
import { expectReadMode } from "../my-answer/helpers";
import { cleanCommentBody, commentsFor, type StoredComment } from "./comment-rules";
import { commentRouteKey } from "./fake-comments";
import {
  OLD_MY_EMPTY_LINE,
  SHOW_HIDDEN,
  WROTE_TOAST,
  commentItem,
  commentItems,
  confirmDelete,
  deleteIn,
  hideIn,
  meMark,
  myCommentInput,
  sendButton,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** flow-04 NOW = 2026-12-08 10:00 서울. 공개 후: 12-01 19:00(지난 시즌 전환 12-15 전) */
const REVEALED_AT = "2026-12-01T19:00:00+09:00";
const MINE_Q0 = "혼자 적어 둔 올해의 작은 기쁨";
const MINE_Q1_PRIVATE = "링크 때 나만 보기로 둔 아침 이야기";
const A0 = "5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f";
const A1 = "6e1d7f2a-3c8b-4d4f-9a0e-2b3c4d5e6f70";
const NEW_TEXT = "다시 보니 그날 공기가 생각나요";

interface Q {
  id: string;
  position: number;
  text: string;
  answer_phase: "before_reveal" | "after_reveal";
}

interface Solo {
  api: FakeApi;
  q0: Q;
  q1: Q;
  comments: StoredComment[];
  posts: string[];
}

/** 공개 후 혼자 시즌, 보는 계정 = 시즌 주인(솔방울). seeds는 질문 0 답에 내가 쓴 한마디 글(오래된 것부터) */
async function installSolo(page: Page, seeds: readonly string[] = [], o: { revealSeen?: boolean } = {}): Promise<Solo> {
  const api = await installApi(page, { loggedIn: true, seasons: [{ visibility: "private", revealAt: REVEALED_AT }] });
  const before = api.season.questions.filter((x) => x.answer_phase === "before_reveal");
  const [q0, q1] = before;
  if (!q0 || !q1) throw new Error("공개 전 질문이 둘 이상 있어야 한다");
  const answers = [
    { id: A0, question_id: q0.id, created_at: "2026-11-28T09:00:00+09:00", body: MINE_Q0, is_private: false },
    { id: A1, question_id: q1.id, created_at: "2026-11-20T09:00:00+09:00", body: MINE_Q1_PRIVATE, is_private: true },
  ].map((a) => ({ ...a, author_nickname: OWNER_NICKNAME, author_icon: OWNER_ICON, is_mine: true }));
  api.on("GET /invites/{code}/summary", (call, a) => {
    const reply = a.defaultReply(call);
    if (reply.status !== 200) return reply;
    const body = reply.body as {
      viewer: { is_participant: boolean; reveal_seen: boolean };
      summary: {
        questions: { question_id: string; has_mine: boolean }[];
      } | null;
    };
    body.viewer.is_participant = true;
    body.viewer.reveal_seen = o.revealSeen ?? true;
    if (body.summary) {
      for (const x of body.summary.questions) x.has_mine = x.question_id === q0.id || x.question_id === q1.id;
      // (#679) 얼굴 장식은 서버 모양 그대로 summary.participants(주인 = 나 하나, ../flow-04/fake-api.ts)로 그린다
    }
    return reply;
  });
  api.on("GET /invites/{code}/answers", (call) => {
    const qid = new URL(call.url).searchParams.get("question_id");
    return { status: 200, body: { answers: answers.filter((x) => qid === null || x.question_id === qid), next_cursor: null } };
  });
  const comments: StoredComment[] = seeds.map((body, i) => ({
    id: `0000000${i}-0000-4000-8000-000000000000`,
    answerId: A0,
    by: OWNER_NICKNAME,
    body,
    createdAt: new Date(Date.parse("2026-12-02T09:00:00+09:00") + i * 60_000).toISOString(),
    isHidden: false,
  }));
  const posts: string[] = [];
  let tick = 0;
  await page.route(`${API_ORIGIN}/**`, async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const key = commentRouteKey(req.method(), path);
    if (req.method() === "OPTIONS" || key === null) {
      await route.fallback();
      return;
    }
    const origin = req.headers()["origin"];
    const headers = {
      "access-control-allow-origin": origin ?? "*",
      ...(origin ? { "access-control-allow-credentials": "true" } : {}),
      "content-type": "application/json",
    };
    const id = decodeURIComponent(path.split("/")[2] ?? "");
    const toItem = (c: StoredComment) => ({
      id: c.id,
      answer_id: c.answerId,
      author_nickname: c.by,
      author_icon: OWNER_ICON,
      created_at: c.createdAt,
      body: c.body,
      is_mine: true,
      is_hidden: false,
    });
    let status = 404;
    let body: unknown = { error: "not_found" };
    if (key === "GET /answers/{answer_id}/comments" && (id === A0 || id === A1)) {
      status = 200;
      body = { items: commentsFor(OWNER_NICKNAME, OWNER_NICKNAME, comments.filter((c) => c.answerId === id)).map(toItem) };
    } else if (key === "POST /answers/{answer_id}/comments" && (id === A0 || id === A1)) {
      posts.push(id);
      const raw: unknown = JSON.parse(req.postData() ?? "null");
      const text = cleanCommentBody((raw as { body?: unknown } | null)?.body);
      if (text === null) {
        status = 400;
        body = { error: "invalid_comment_body" };
      } else {
        tick += 1;
        const c: StoredComment = {
          id: `ffffffff-0000-4000-8000-${String(tick).padStart(12, "0")}`,
          answerId: id,
          by: OWNER_NICKNAME,
          body: text,
          createdAt: new Date(Date.parse("2026-12-08T10:00:00+09:00") + tick * 1_000).toISOString(),
          isHidden: false,
        };
        comments.push(c);
        status = 201;
        body = toItem(c);
      }
    } else if (key === "DELETE /comments/{comment_id}") {
      const i = comments.findIndex((c) => c.id === id);
      if (i >= 0) {
        comments.splice(i, 1);
        status = 204;
        body = undefined;
      }
    }
    // PATCH는 늘 404: 답 주인 자신의 한마디는 숨기지 않는다(계약). 혼자 시즌에는 남의 한마디가 없다
    await route.fulfill({ status, headers, body: body === undefined ? "" : JSON.stringify(body) });
  });
  return { api, q0, q1, comments, posts };
}

/** 입구 ①: 마당 내 얼굴 장식 → 이름표 → 사람별 넘겨보기(내 것), 첫 장은 질문 0 */
async function openMyPersonFlip(page: Page, s: Solo): Promise<void> {
  await page.goto(`/i/${s.api.season.invite_code}`);
  await myOrnament(page, OWNER_NICKNAME).click();
  await nameTag(page, OWNER_NICKNAME).click();
  await expect(flipBack(page)).toBeVisible();
  await expectAt(page, OWNER_NICKNAME, s.q0);
}

test.describe("solo season after reveal looks like a link season (12-17 Q7-481c B)", () => {
  test("solo_season_after_reveal_yard_shows_the_revealed_chip_and_the_read_tree", async ({ page }) => {
    const s = await installSolo(page);
    await page.goto(`/i/${s.api.season.invite_code}`);
    await expect(revealedChip(page)).toBeVisible();
    await expect(readTree(page)).toBeVisible();
    await expect(beforeChip(page)).toHaveCount(0);
  });
});

test.describe("solo season my answer card (12-17 Q7-481c B)", () => {
  test("solo_season_my_answer_card_has_the_my_answer_input_and_send_button", async ({ page }) => {
    const s = await installSolo(page);
    await openMyPersonFlip(page, s);
    await expect(flipScreen(page).getByText(MINE_Q0)).toBeVisible();
    await expect(myCommentInput(page)).toBeVisible();
    await expect(sendButton(page)).toBeVisible();
  });

  test("solo_season_my_empty_answer_card_shows_no_text_and_has_the_input", async ({ page }) => {
    const s = await installSolo(page);
    await openMyPersonFlip(page, s);
    await expect(myCommentInput(page)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(0);
    await expect(page.getByText(OLD_MY_EMPTY_LINE)).toHaveCount(0);
  });

  test("solo_season_writing_puts_my_comment_at_the_top_with_the_toast", async ({ page }) => {
    const s = await installSolo(page, ["처음 덧붙인 한마디"]);
    await openMyPersonFlip(page, s);
    await expect(commentItems(page)).toHaveCount(1);
    await myCommentInput(page).fill(NEW_TEXT);
    await sendButton(page).click();
    await expect(toast(page, WROTE_TOAST)).toBeVisible();
    await expect(commentItems(page)).toHaveCount(2);
    await expect(commentItems(page).first()).toContainText(NEW_TEXT);
    await expect(myCommentInput(page)).toHaveValue("");
    expect(s.posts).toEqual([A0]);
  });

  test("solo_season_list_has_only_my_comments_each_with_delete_and_no_hide_or_show_hidden", async ({ page }) => {
    const s = await installSolo(page, ["첫째 한마디", "둘째 한마디"]);
    await openMyPersonFlip(page, s);
    await expect(commentItems(page)).toHaveCount(2);
    // 최신순
    await expect(commentItems(page).first()).toContainText("둘째 한마디");
    for (const body of ["첫째 한마디", "둘째 한마디"]) {
      const item = commentItem(page, body);
      await expect(item).toContainText(meMark(OWNER_NICKNAME));
      await expect(deleteIn(item)).toBeVisible();
      await expect(hideIn(item)).toHaveCount(0);
    }
    await expect(flipScreen(page).getByRole("button", { name: SHOW_HIDDEN, exact: true })).toHaveCount(0);
  });

  test("solo_season_my_comment_is_deleted_through_the_confirm_sheet", async ({ page }) => {
    const s = await installSolo(page, ["지울 한마디"]);
    await openMyPersonFlip(page, s);
    await deleteIn(commentItem(page, "지울 한마디")).click();
    await confirmDelete(page).click();
    await expect(commentItem(page, "지울 한마디")).toHaveCount(0);
    expect(s.comments).toHaveLength(0);
  });

  test("solo_season_person_flip_from_the_read_sheet_people_tab_also_has_the_input", async ({ page }) => {
    // #714 acceptance-change: 앞 판 solo_season_question_flip_from_the_read_sheet_also_has_the_input(입구 ②: [질문] 펼침 → 내 답 카드 →
    // 질문별 넘겨보기). 07 "[질문] 칸: 접힌 줄과 펼침"(12-22 밤 #714): 내 답 카드는 내 답을 열고(#870부터 읽기), 넘겨보기는 남의 카드에서 연다("잃는 것").
    // 혼자 시즌에는 남의 카드가 없어 읽기 시트에서 넘겨보기로 가는 길은 입구 ③([함께한 사람] 내 줄 → 펼친 답 줄 → 사람별 넘겨보기)이다.
    // 지키려던 것(읽기 시트에서 연 넘겨보기의 내 카드에도 입력 줄)을 이 길로 본다.
    const s = await installSolo(page);
    await page.goto(`/i/${s.api.season.invite_code}`);
    await readTree(page).click({ force: true });
    await expect(readSheet(page)).toBeVisible();
    await peopleTab(page).click();
    const panel = await unfoldPerson(page, OWNER_NICKNAME);
    await personAnswerLines(panel).first().click();
    await expect(flipBack(page)).toBeVisible();
    await expectAt(page, OWNER_NICKNAME, s.q0);
    await expect(myCommentInput(page)).toBeVisible();
  });

  test("solo_season_my_card_in_the_question_tab_opens_my_answer_read_mode_not_a_flip", async ({ page }) => {
    // 07 "펼침" 표 "내 답 있음 × 열린 시즌"(혼자 시즌도 링크 시즌과 같은 화면, 07 혼자 시즌 절)
    const s = await installSolo(page);
    await page.goto(`/i/${s.api.season.invite_code}`);
    await readTree(page).click({ force: true });
    await expect(readSheet(page)).toBeVisible();
    await unfold(page, s.q0);
    await myCardWith(page, MINE_Q0).click();
    // #870 acceptance-change(12-27 대표): 앞 판은 곧바로 고치기(입력칸에 포커스)
    await expectReadMode(page, MINE_Q0);
    await expect(flipBack(page)).toHaveCount(0);
  });

  test("solo_season_leftover_private_answer_card_in_the_person_flip_also_has_the_input", async ({ page }) => {
    const s = await installSolo(page);
    await openMyPersonFlip(page, s);
    await nextAnswer(page).click();
    await expectAt(page, OWNER_NICKNAME, s.q1);
    await expect(flipScreen(page).getByText(MINE_Q1_PRIVATE)).toBeVisible();
    await expect(myCommentInput(page)).toBeVisible();
  });

  test("solo_season_one_by_one_reading_leaves_out_the_leftover_private_answer", async ({ page }) => {
    // 한 통씩 넘겨 읽기는 공개일 연출 끝 장면에서 연다(연출을 아직 보지 않은 계정)
    const s = await installSolo(page, [], { revealSeen: false });
    await openMixedFlip(page);
    const seen = await walkToEnd(page);
    const questions = seen.map((l) => parseLine(l)?.question).filter((x): x is string => typeof x === "string");
    expect(questions).toContain(s.q0.text);
    expect(questions).not.toContain(s.q1.text);
    await expect(page.getByText(MINE_Q1_PRIVATE)).toHaveCount(0);
  });
});
