// 혼자 시즌의 [함께한 사람] 맨 아래 안내(이슈 #241 1·2).
// 명세: flows 00-common-states.md 0-3 "혼자 시즌에서 다른 점" [함께한 사람] 줄, 0-15 "혼자 시즌의 초대 안내" 표(공개 전: 안내 문장 + 링크 줄
// "시즌 관리 열기 ›", ›는 읽지 않음, 스크린리더 이름 "시즌 관리 열기, 링크 시즌으로 바꾸는 곳", 줄 전체 누름, 48px 이상, 누르면 시즌 관리 10-B /
// 공개 후: 문장 "혼자 쓰는 시즌이에요."만, 링크 줄 없음, "바꿀 수 있어요" 없음 / 누가 본다: 시즌 주인만),
// 02-yard-before.md "[함께한 사람] × 혼자 시즌" 줄·분기표 "시즌 주인 × 혼자 시즌 × 공개 전 × 링크 줄을 누름"·"× 공개 후",
// 문구 docs/content/solo-season-logout-copy.md 1·2·3절, 시안 design/current/flow-02-before.md 2-7·2-7P, web-client.md 1-2(/i/{code}/manage).
// 가짜 API는 ../flow-04/fake-api.ts(주인 시즌·혼자 시즌·시즌 요약 participants)를 쓰고 고치지 않는다. 시즌 요약·답 목록만 덮어
// 시즌 주인이 답 하나를 남긴 함께한 사람이 되게 한다(나 하나 목록). 공개 후는 연출을 이미 본 것으로 둔다(reveal_seen: true).
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  installApi,
  OWNER_ICON,
  OWNER_NICKNAME,
  type FakeApi,
  type SeedSeason,
} from "../flow-04/fake-api";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 정한 문구(solo-season-logout-copy.md) */
const SOLO_BEFORE =
  "혼자 쓰는 시즌이에요. 함께 쓰려면 링크 시즌으로 바꿀 수 있어요."; // 1절
const LINK_TEXT = "시즌 관리 열기"; // 2절(› 는 aria-hidden)
const LINK_ARIA = "시즌 관리 열기, 링크 시즌으로 바꾸는 곳"; // 2절
const SOLO_AFTER = "혼자 쓰는 시즌이에요."; // 3절
const INVITE = "초대 링크 보내기";

/** fake-api(flow-04) NOW = 2026-12-08 10:00 서울. 공개 전: 기본 12-25 19:00. 공개 후: 12-01 19:00(지난 시즌 전환은 12-15라 아직 아님) */
const REVEALED_AT = "2026-12-01T19:00:00+09:00";

const tree = (p: Page) => p.getByRole("button", { name: /^트리: / });
/** 질문 시트(공개 전 "질문에 답하기")나 읽기 시트(공개 후): [함께한 사람] 칸이 있는 dialog */
const sheet = (p: Page) =>
  p
    .getByRole("dialog")
    .filter({ has: p.getByRole("tab", { name: "함께한 사람", exact: true }) });
const peopleTab = (p: Page) =>
  sheet(p).getByRole("tab", { name: "함께한 사람", exact: true });
const buttonOrLink = (scope: Page | Locator, name: string) =>
  scope
    .getByRole("link", { name, exact: true })
    .or(scope.getByRole("button", { name, exact: true }));
const manageLink = (p: Page) => buttonOrLink(sheet(p), LINK_ARIA);

/** 시즌 주인이 답 하나를 남긴 상태로 시즌 요약·답 목록을 덮는다(나 하나가 함께한 사람) */
function ownerHasAnAnswer(api: FakeApi, o: { isPrivate?: boolean } = {}): void {
  const s = api.season;
  const first = s.questions.find((x) => x.answer_phase === "before_reveal");
  if (!first) throw new Error("공개 전 질문이 없다");
  const mine = {
    id: "5d0c6f1e-2b7a-4c3e-8f9d-1a2b3c4d5e6f",
    question_id: first.id,
    author_nickname: OWNER_NICKNAME,
    author_icon: OWNER_ICON,
    created_at: "2026-12-02T09:00:00+09:00",
    body: "혼자 적어 둔 올해의 작은 기쁨",
    is_mine: true,
    is_private: o.isPrivate ?? false,
  };
  api.on("GET /invites/{code}/summary", (call, a) => {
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
}

/** 시즌 주인으로 마당을 열고, 트리 → 시트 → [함께한 사람] 칸 */
async function openPeople(
  page: Page,
  seed: SeedSeason,
  o: { ownerAnswered?: boolean } = {},
): Promise<FakeApi> {
  const api = await installApi(page, { loggedIn: true, seasons: [seed] });
  if (o.ownerAnswered ?? true) ownerHasAnAnswer(api);
  await page.goto(`/i/${api.season.invite_code}`);
  await expect(tree(page)).toBeVisible();
  await tree(page).click({ force: true });
  await expect(sheet(page)).toBeVisible();
  await peopleTab(page).click();
  await expect(sheet(page).getByText(OWNER_NICKNAME).first()).toBeVisible();
  return api;
}

async function sheetText(page: Page): Promise<string> {
  return sheet(page).evaluate((el) => (el as HTMLElement).innerText);
}

test.describe("solo season people tab before reveal", () => {
  test("solo_before_reveal_shows_the_note_under_me_and_no_invite_button", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private" });
    const note = sheet(page).getByText(SOLO_BEFORE, { exact: true });
    await expect(note).toBeVisible();
    await expect(buttonOrLink(page, INVITE)).toHaveCount(0);
    // 목록은 나 하나, 안내는 그 아래(맨 아래)
    const me = sheet(page)
      .getByRole("listitem")
      .filter({ hasText: OWNER_NICKNAME });
    await expect(me).toHaveCount(1);
    const meBox = await me.boundingBox();
    const noteBox = await note.boundingBox();
    expect(
      meBox && noteBox && noteBox.y > meBox.y,
      "안내가 나 줄보다 아래",
    ).toBe(true);
  });

  test("solo_before_reveal_link_row_has_the_set_text_and_screen_reader_name", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private" });
    const link = manageLink(page);
    await expect(link).toHaveCount(1);
    await expect(link).toBeVisible();
    await expect(link).toHaveAccessibleName(LINK_ARIA);
    await expect(link).toContainText(LINK_TEXT);
    await expect(link).toContainText("›");
    // 안내 문장 아래에 있다
    const noteBox = await sheet(page)
      .getByText(SOLO_BEFORE, { exact: true })
      .boundingBox();
    const linkBox = await link.boundingBox();
    expect(
      noteBox && linkBox && linkBox.y > noteBox.y,
      "링크 줄이 안내 문장보다 아래",
    ).toBe(true);
  });

  test("solo_before_reveal_link_row_chevron_is_hidden_from_screen_readers", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private" });
    const link = manageLink(page);
    await expect(link).toBeVisible();
    const unhidden = await link.evaluate((root) => {
      const out: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.includes("›")) continue;
        let el: Element | null = n.parentElement;
        let hidden = false;
        while (el) {
          if (el.getAttribute("aria-hidden") === "true") {
            hidden = true;
            break;
          }
          if (el === root) break;
          el = el.parentElement;
        }
        if (!hidden) out.push(n.textContent);
      }
      return out;
    });
    expect(unhidden, "› 글이 aria-hidden 안에 있다").toEqual([]);
  });

  test("solo_before_reveal_link_row_is_at_least_48px_tall_and_spans_the_row", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private" });
    const link = manageLink(page);
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    const noteBox = await sheet(page)
      .getByText(SOLO_BEFORE, { exact: true })
      .boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(48);
    // 줄 전체를 누른다: 링크의 너비가 안내 문장 줄 너비만큼은 된다(글자만 누르는 링크가 아니다)
    expect(
      box && noteBox && box.width >= noteBox.width - 2,
      "링크 줄 너비 ≥ 안내 문장 너비",
    ).toBe(true);
  });

  test("solo_before_reveal_tapping_the_link_row_opens_season_manage", async ({
    page,
  }) => {
    const api = await openPeople(page, { visibility: "private" });
    await manageLink(page).click();
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(`/i/${api.season.invite_code}/manage`);
    await expect(
      page.getByRole("heading", { name: "시즌 관리" }),
    ).toBeVisible();
    // 링크 줄은 바꾸지 않는다: 바꾸기는 관리의 "누가" 줄에서 한다
    expect(api.callsTo("PUT /seasons/{id}/visibility")).toHaveLength(0);
  });

  test("solo_before_reveal_tapping_the_right_edge_of_the_link_row_also_opens_season_manage", async ({
    page,
  }) => {
    const api = await openPeople(page, { visibility: "private" });
    const link = manageLink(page);
    const box = await link.boundingBox();
    if (!box) throw new Error("링크 줄이 보이지 않는다");
    // 글자 밖, 줄의 오른쪽 끝 가까이를 누른다
    await page.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
    await expect
      .poll(() => new URL(page.url()).pathname)
      .toBe(`/i/${api.season.invite_code}/manage`);
  });

  test("solo_before_reveal_the_note_shows_even_before_the_owner_answers", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private" }, { ownerAnswered: false });
    await expect(
      sheet(page).getByText(SOLO_BEFORE, { exact: true }),
    ).toBeVisible();
    await expect(manageLink(page)).toBeVisible();
    await expect(buttonOrLink(page, INVITE)).toHaveCount(0);
  });
});

test.describe("solo season people tab after reveal", () => {
  test("solo_after_reveal_shows_only_the_short_note", async ({ page }) => {
    await openPeople(page, { visibility: "private", revealAt: REVEALED_AT });
    await expect(
      sheet(page).getByText(SOLO_AFTER, { exact: true }),
    ).toBeVisible();
    await expect(buttonOrLink(page, INVITE)).toHaveCount(0);
  });

  test("solo_after_reveal_has_no_link_row_and_no_can_change_words", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "private", revealAt: REVEALED_AT });
    await expect(
      sheet(page).getByText(SOLO_AFTER, { exact: true }),
    ).toBeVisible();
    await expect(manageLink(page)).toHaveCount(0);
    await expect(
      sheet(page).getByRole("link", { name: new RegExp(LINK_TEXT) }),
    ).toHaveCount(0);
    await expect(
      sheet(page).getByRole("button", { name: new RegExp(LINK_TEXT) }),
    ).toHaveCount(0);
    const text = await sheetText(page);
    expect(text).not.toContain("바꿀 수 있어요");
    expect(text).not.toContain(LINK_TEXT);
    expect(text).not.toContain(SOLO_BEFORE);
  });
});

test.describe("link season has no solo note", () => {
  test("link_season_before_reveal_has_no_solo_note_and_keeps_the_invite_button", async ({
    page,
  }) => {
    await openPeople(page, { visibility: "link" });
    await expect(buttonOrLink(sheet(page), INVITE)).toBeVisible();
    const text = await sheetText(page);
    expect(text).not.toContain(SOLO_AFTER);
    expect(text).not.toContain(LINK_TEXT);
    await expect(manageLink(page)).toHaveCount(0);
  });

  test("link_season_after_reveal_has_no_solo_note", async ({ page }) => {
    await openPeople(page, { visibility: "link", revealAt: REVEALED_AT });
    const text = await sheetText(page);
    expect(text).not.toContain(SOLO_AFTER);
    expect(text).not.toContain(LINK_TEXT);
    await expect(manageLink(page)).toHaveCount(0);
  });
});

// #424(#420 후속): 혼자 시즌 글쓰기에는 "나만 보기로 바꾸기"가 없다.
// 명세: flows 03-answer.md 3절 화면 순서 6("고치기일 때만 아래 글자 링크 '나만 보기로 바꾸기'. 혼자 시즌에는 없다", 12-07 #169),
// 같은 절 분기표 "혼자 시즌 × 내 답 고치기 | 채워진 입력칸. '나만 보기로 바꾸기' 링크 없음", 00-common-states.md 0-3 표 "나만 보기" 줄
// (혼자 시즌: 없음), Q0-169g (b)(링크 → 혼자로 바꾼 뒤 남은 나만 보는 답: 표시·동작만 보이지 않음, 글쓰기 머리 "남기기", 본문만 고침).
// 12-22 #691 Q3-691a B: 고칠 때 머리 알약은 "저장"이라 Q0-169g의 "남기기"를 "저장"으로 읽는다(README 모호한 점).
// 반례로 같은 길의 링크 시즌 주인 글쓰기에는 링크가 있음을 본다(이 길이 정말 고치기 글쓰기에 닿는다는 증거).
test.describe("solo season writer has no make private link", () => {
  const questionSheet = (p: Page) =>
    p.getByRole("dialog", { name: "질문에 답하기" });
  const paper = (p: Page) => p.locator("textarea");
  const MINE = "혼자 적어 둔 올해의 작은 기쁨";
  const toPrivate = (p: Page) => buttonOrLink(p, "나만 보기로 바꾸기");
  const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /** 시즌 주인으로 마당을 열고 트리 → 질문 시트 → 첫 공개 전 질문의 내 답 → 내 답 읽기 → 글 칸 누름 → 고치기 글쓰기(#479, #691) */
  async function openMyAnswerWriter(
    page: Page,
    seed: SeedSeason,
    o: { isPrivate?: boolean } = {},
  ): Promise<FakeApi> {
    const api = await installApi(page, { loggedIn: true, seasons: [seed] });
    ownerHasAnAnswer(api, o);
    const first = api.season.questions.find(
      (x) => x.answer_phase === "before_reveal",
    );
    if (!first) throw new Error("공개 전 질문이 없다");
    await page.goto(`/i/${api.season.invite_code}`);
    await expect(tree(page)).toBeVisible();
    await tree(page).click({ force: true });
    await expect(questionSheet(page)).toBeVisible();
    // 혼자 시즌의 남은 나만 보는 답에서 질문 줄 이름이 무엇인지는 명세가 정하지 않는다. 둘 다 받는다
    const row = questionSheet(page).getByRole("button", {
      name: new RegExp(
        `^${escapeRe(first.text)}, (내 답 보기|나만 보는 내 답 보기)$`,
      ),
    });
    await expect(row).toHaveCount(1);
    await row.click();
    // 12-22 #691: 글 칸을 누르면 고치기
    await page
      .locator("textarea")
      .or(page.getByRole("article", { name: "내 답", exact: true }))
      .first()
      .click();
    await expect(paper(page)).toBeFocused();
    await expect(paper(page)).toHaveValue(MINE);
    return api;
  }

  test("solo_season_owner_editing_a_visible_answer_sees_no_make_private_link", async ({
    page,
  }) => {
    await openMyAnswerWriter(page, { visibility: "private" });
    // 12-22 #691: 머리 알약은 바뀐 글이 생긴 뒤 "저장"(Q3-691a B)
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expect(
      page.getByRole("button", { name: "저장", exact: true }),
    ).toBeVisible();
    await expect(toPrivate(page)).toHaveCount(0);
    await expect(page.getByText("나만 보기로 바꾸기")).toHaveCount(0);
  });

  test("solo_season_owner_editing_a_leftover_private_answer_sees_no_private_marks_and_saves_with_the_edit_pill", async ({
    page,
  }) => {
    // Q0-169g (b): 링크 시즌일 때 나만 보기로 둔 답이 혼자 시즌에 남아 있다. 표시·동작이 보이지 않는다
    await openMyAnswerWriter(
      page,
      { visibility: "private" },
      { isPrivate: true },
    );
    // #691 acceptance-change: 앞 판은 "남기기" 있음·"저장" 없음. 12-22부터 고칠 때 알약은 보이는 답·나만 보는 답 모두 "저장"(Q3-691a B).
    // 나만 보는 표시는 여전히 없다: "다시 남기기"·"나만 보는 답이에요"·나만 보기 링크
    await paper(page).press("End");
    await paper(page).pressSequentially(" 더");
    await expect(
      page.getByRole("button", { name: "저장", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "남기기", exact: true }),
    ).toHaveCount(0);
    await expect(toPrivate(page)).toHaveCount(0);
    await expect(buttonOrLink(page, "다시 남기기")).toHaveCount(0);
    await expect(page.getByText("나만 보는 답이에요")).toHaveCount(0);
  });

  test("link_season_owner_editing_a_visible_answer_sees_the_make_private_link", async ({
    page,
  }) => {
    // 반례: 같은 길로 링크 시즌 주인 글쓰기에 닿으면 링크가 있다(flows 03 3절 6, 마지막 보이는 답이어도 링크는 그대로)
    await openMyAnswerWriter(page, { visibility: "link" });
    await expect(toPrivate(page)).toBeVisible();
  });
});
