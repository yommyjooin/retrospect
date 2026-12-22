// 남의 아지트 시즌 안 화면(`/azit/{닉네임}/{초대 코드}`)의 그 시즌 마당 길과, 거기서 연 마당의 ←(#544 2차, 12-18 #567 안 3에 맞춤).
// 대표 결정(12-17, 원문): Q11-544a B "둔다. 함께 한 시즌만 보이니까 마당도 갈 수 있는거지?",
// Q11-544c B "다이어리에서 연 마당이면 뒤로가기처럼 다이어리로 가야하는게 아닌가...??"(남의 아지트도 같은 규칙: Q11-544a B 선택지 "←는 ❓Q11-544c와 같게").
// 12-18 대표 #567 "안 3으로 진행. 마당보기 링크 남김." Q11-567a는 PM 12-18이 Q11-544c B로 닫음.
// 명세: docs/design/flows/11-azit-diary.md "남의 아지트에서 마당으로 가는 길 (12-17 #544)"(분기표: 함께한 시즌·닫힌 시즌·빈 상태에 있다,
// 불러오는 중·실패·방문 불가·방 화면 목록 줄에는 없다, 길이 쓰는 값 = 그 시즌 초대 코드), "머리와 띠: 안 3(12-18 #567)" 표 "마당 보기:" 줄들
// (요소 <a href>, 접근 이름 = 보이는 글자 "마당 보기", ← 줄 오른쪽 끝, 맨 위·내린 뒤 같은 자리, 초점 순서 ← → 마당 보기 → 답 카드),
// "마당 ← (12-17 #544)"(아지트에서 연 마당 → 그 시즌 안 화면·보던 스크롤 자리, 새로 고침 → 시즌 탭, "돌아온 화면" 남의 아지트 시즌 안 화면: 다시 부른다),
// docs/content/diary-to-madang-copy.md 6절(← 이름 "{닉네임}의 아지트 시즌으로", 그 밖 "시즌 목록으로").
// 링크의 자리·고정·48px·내린 뒤 보임은 ../azit-layout/season-band.e2e.ts가 본다(README "12-18 #567 안 3에 맞춤").
// ~~8차(12/17): 머리 아래 새 줄 맨 오른쪽, aria-label "{시즌 이름} 마당 보기"~~ 12-18 #567 안 3이 덮음.
import { expect, test, type Locator, type Page } from "@playwright/test";
import fc from "fast-check";
import { markTourSeen } from "../tour-seen";
import {
  ME,
  installApi,
  normalizeCode,
  type FakeApi,
  type FakeApiOptions,
  type SeedQuestion,
} from "./fake-api";
import {
  CODE_BOOK,
  CODE_XMAS,
  O,
  O_BODY_C,
  O_SPACED,
  QA,
  QB,
  QC,
  SEASON_EMPTY,
  SEASON_OWNER,
  T_BOOK,
  T_XMAS,
  answerOf,
  backArrow,
  decodedPath,
  book,
  garam,
  lastYear,
  openRoom,
  openSeason,
  seasonPath,
  seasonRow,
  waitRoomReady,
  world,
  xmas,
} from "./helpers";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

test.beforeEach(async ({ page }) => {
  // 둘러보기·도착 장면이 마당 머리를 덮지 않게(../tour-seen.ts, 마당 테스트들이 쓰는 방법)
  await markTourSeen(page);
});

/** 보이는 글자(문구 6-3 = 1절). 끝의 "›"는 aria-hidden으로 붙을 수 있다(다이어리 yard-link와 같다) */
const YARD_TEXT = "마당 보기";
const YARD_TEXT_ONLY = /^\s*마당 보기\s*›?\s*$/;
/** 화면 읽기 이름 = 보이는 글자 "마당 보기"(flows 11 안 3 표 "마당 보기: 요소·이름", 12-18 #567). "{시즌 이름} 마당 보기"가 아니다 */
const yardLink = (p: Page) =>
  p.getByRole("link", { name: YARD_TEXT, exact: true });
/** 마당 길로 읽힐 만한 것 전부(이름에 "마당"이 든 링크·버튼, /i/ 주소 링크) */
const anyYardControl = (p: Page) =>
  p
    .getByRole("link", { name: /마당/ })
    .or(p.getByRole("button", { name: /마당/ }))
    .or(p.locator('a[href*="/i/"]'));

/** 마당 ←의 화면 읽기 이름(문구 6-4) */
const backToAzitSeason = (nickname: string) => `${nickname}의 아지트 시즌으로`;
const BACK_TO_LIST = "시즌 목록으로";
const SEASON_TAB_PATH = "/seasons";
const yardBack = (p: Page, name: string) =>
  p
    .getByRole("button", { name, exact: true })
    .or(p.getByRole("link", { name, exact: true }));
/** 마당의 트리(공개 후 함께한 사람 "트리: 모두의 답 읽기" 등, 흐름 03 이름 "트리: …") */
const anyTree = (p: Page) => p.getByRole("button", { name: /^트리: / });

const pathname = (page: Page) => new URL(page.url()).pathname;
const isYardPath = (path: string) => /^\/i\/[^/]+\/?$/.test(path);
/** 시즌 안 화면 경로를 URL 디코딩한 것(decodedPath와 견준다) */
const seasonAt = (nickname: string, code: string) =>
  decodeURIComponent(seasonPath(nickname, code));

/** 경로가 /i/{code}면 그 코드의 정규형, 아니면 null(보여 주는 형·정규형 모두 받는다) */
function yardCodeOf(path: string): string | null {
  const m = /^\/i\/([^/]+)\/?$/.exec(path);
  if (!m?.[1]) return null;
  try {
    return normalizeCode(decodeURIComponent(m[1]));
  } catch {
    return null;
  }
}

async function hrefPath(link: Locator): Promise<string> {
  return link.evaluate(
    (el) => new URL(el.getAttribute("href") ?? "", location.href).pathname,
  );
}

/** O의 답 목록 요청(시즌 안 화면만 author_nickname을 붙인다. 마당의 답 목록 요청은 붙이지 않는다) */
const ownerAnswerCalls = (api: FakeApi) =>
  api
    .callsTo("GET /invites/{code}/answers")
    .filter((c) => c.query.getAll("author_nickname").length > 0).length;

/** 그 시즌의 마당 길이 하나, 접근 이름·보이는 글자 "마당 보기"(시즌 이름이 붙지 않는다), href /i/{그 시즌 코드}, 새 창 아님 */
async function expectYardLinkOf(
  page: Page,
  title: string,
  code: string,
): Promise<void> {
  const link = yardLink(page);
  await expect(link, `${title}: 마당 길(이름 정확히 "마당 보기")`).toHaveCount(
    1,
  );
  await expect(
    page.getByRole("link", { name: `${title} ${YARD_TEXT}` }),
    "접근 이름에 시즌 이름이 붙지 않는다(12-18 #567)",
  ).toHaveCount(0);
  await expect(link).toBeVisible();
  await expect(link).toContainText(YARD_TEXT);
  expect((await link.innerText()).trim(), "보이는 글자는 마당 보기뿐").toMatch(
    YARD_TEXT_ONLY,
  );
  expect(
    yardCodeOf(await hrefPath(link)),
    `${title}: href는 /i/{그 시즌 코드}`,
  ).toBe(normalizeCode(code));
  const target = await link.getAttribute("target");
  expect(target === null || target === "_self", "새 창으로 열지 않는다").toBe(
    true,
  );
  await expect(anyYardControl(page), "이 화면의 마당 길은 하나").toHaveCount(1);
}

/** 화면이 그 상태로 머문 뒤(요청이 오간 뒤) 마당 길이 없다 */
async function expectNoYardLinkAfterSettle(page: Page): Promise<void> {
  await page.waitForTimeout(1_500);
  await expect(anyYardControl(page)).toHaveCount(0);
  await expect(page.getByText(YARD_TEXT)).toHaveCount(0);
}

type Box = { x: number; y: number; width: number; height: number };
const midY = (b: Box) => b.y + b.height / 2;

/** 앞 요소가 문서 순서(탭 순서)에서 뒤 요소보다 먼저인가 */
async function precedes(a: Locator, b: Locator): Promise<boolean> {
  const other = await b.elementHandle();
  return a.evaluate(
    (x, y) =>
      !!y &&
      (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    other,
  );
}

/** 마당 길을 눌러 마당에 들어가고 트리가 보일 때까지 */
async function goToYard(page: Page): Promise<void> {
  await yardLink(page).click();
  await expect.poll(() => isYardPath(pathname(page))).toBe(true);
  await expect(anyTree(page)).toBeVisible();
}

/** 열린 시트(dialog)를 닫는다: Esc, 안 닫히면 "닫기" */
async function closeSheet(page: Page, sheet: Locator): Promise<void> {
  await page.keyboard.press("Escape");
  try {
    await expect(sheet).toBeHidden({ timeout: 1_500 });
  } catch {
    await page
      .getByRole("button", { name: "닫기", exact: true })
      .first()
      .click();
    await expect(sheet).toBeHidden();
  }
}

// --- 마당 안 다른 화면(QA 3차 반려 12-17). 흐름 01·03 공개 이름: 읽기 시트 칩 "{질문}, 내 답 보기", 읽기 머리 ⋯ "이 답에 할 수 있는 것", 닫기 "닫기",
// 바뀐 글이 있는 고치기 닫기 "고치지 않고 내 답으로 돌아가기"(12-22 #691), 답 카드 "{닉네임}, …, 넘겨 읽기", 넘겨보기 ← "뒤로"(flow-03·flow-03-flip helpers) ---
const myAnswerChip = (p: Page, question: string) =>
  p
    .getByRole("dialog")
    .getByRole("button", { name: `${question}, 내 답 보기`, exact: true });
/** 글쓰기 머리 ⋯(내 답 읽기·바뀐 글 없는 고치기에만 있다, 12-22 #691) */
const answerMore = (p: Page) =>
  p.getByRole("button", { name: "이 답에 할 수 있는 것", exact: true });
/** 글 칸: 입력칸이거나 읽기 글 칸 article "내 답"(#479) */
const textBox = (p: Page) =>
  p
    .locator("textarea")
    .or(p.getByRole("article", { name: "내 답", exact: true }))
    .first();
const closeReadMode = (p: Page) =>
  p.getByRole("button", { name: "닫기", exact: true });
const closeWithoutEditing = (p: Page) =>
  p.getByRole("button", {
    name: "고치지 않고 내 답으로 돌아가기",
    exact: true,
  });
const paperField = (p: Page) => p.locator("textarea");
const foldRow = (p: Page, question: string) =>
  p.getByRole("dialog").getByRole("button", { name: question, exact: true });
const answerCardOf = (p: Page, nickname: string) =>
  p
    .getByRole("dialog")
    .getByRole("button", {
      name: new RegExp(`^${nickname}\\s*(\\(나\\))?\\s*,.*,\\s*넘겨 읽기$`),
    });
const flipBack = (p: Page) =>
  p.getByRole("button", { name: "뒤로", exact: true });

/** 남은 시트·글쓰기·넘겨보기를 모두 닫고 마당(트리)만 남긴다 */
async function closeEverythingInYard(page: Page): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    const open =
      (await page.getByRole("dialog").count()) +
      (await paperField(page).count()) +
      (await flipBack(page).count());
    if (open === 0) break;
    if ((await flipBack(page).count()) > 0)
      await flipBack(page).first().click();
    else await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(paperField(page)).toHaveCount(0);
  await expect(anyTree(page)).toBeVisible();
}

/** 시즌 안 화면을 열고 가람의 첫 답이 보일 때까지 */
async function openReadySeason(
  page: Page,
  o: FakeApiOptions = world(),
): Promise<FakeApi> {
  const api = await openSeason(page, O, CODE_XMAS, o);
  await expect(answerOf(page, QA)).toBeVisible();
  return api;
}

test.describe("the yard link on the season page", () => {
  test("season_page_has_a_link_named_madang_bogi_to_its_invite_code", async ({
    page,
  }) => {
    await openReadySeason(page);
    await expectYardLinkOf(page, T_XMAS, CODE_XMAS);
  });

  test("another_season_page_of_the_same_owner_links_to_that_season_code", async ({
    page,
  }) => {
    // 첫 시즌이 아닌 다른 함께한 시즌: 그 시즌의 코드(다른 시즌 것이 아니다)
    await openSeason(page, O, CODE_BOOK);
    await expect(answerOf(page, QA)).toBeVisible();
    await expectYardLinkOf(page, T_BOOK, CODE_BOOK);
    expect(
      yardCodeOf(await hrefPath(yardLink(page))),
      "크리스마스 시즌 코드가 아니다",
    ).not.toBe(normalizeCode(CODE_XMAS));
  });

  test("empty_season_page_with_no_owner_answers_still_has_the_yard_link", async ({
    page,
  }) => {
    // 분기표 "시즌 안 빈 상태 | 있다": 솔방울은 크리스마스 시즌 주인이고 답이 없다
    await openSeason(page, SEASON_OWNER, CODE_XMAS);
    await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
    await expectYardLinkOf(page, T_XMAS, CODE_XMAS);
  });

  test("closed_season_page_still_has_the_yard_link", async ({ page }) => {
    // 분기표 "함께한 시즌 × 닫힌 시즌 | 있다"
    const o = world();
    o.seasons = (o.seasons ?? []).map((s) =>
      s.code === CODE_XMAS ? { ...s, closed: true } : s,
    );
    await openReadySeason(page, o);
    await expectYardLinkOf(page, T_XMAS, CODE_XMAS);
  });

  test("on_the_empty_season_page_the_yard_link_sits_in_the_back_bar_row_at_the_right", async ({
    page,
  }) => {
    // 안 3 표 "시즌 안 빈 상태 | 띠 그대로(마당 보기 있음)": 답이 없어도 자리는 ← 줄 오른쪽이다.
    // 답이 있을 때의 자리·고정은 ../azit-layout/season-band.e2e.ts가 본다. 빈 상태의 자리는 거기서 보지 않아 여기서 본다
    await openSeason(page, SEASON_OWNER, CODE_XMAS);
    await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
    const back = await backArrow(page);
    const link = yardLink(page);
    await expect(link).toBeVisible();
    const vw = page.viewportSize()?.width ?? 390;
    const lb = await link.boundingBox();
    const bb = await back.boundingBox();
    if (!lb || !bb) throw new Error("마당 길·← 중 보이지 않는 것이 있다");
    expect(Math.abs(midY(lb) - midY(bb)), "←와 같은 줄").toBeLessThanOrEqual(
      12,
    );
    expect(lb.x, "← 오른쪽").toBeGreaterThanOrEqual(bb.x + bb.width - 1);
    expect(lb.x + lb.width / 2, "오른쪽 절반").toBeGreaterThan(vw / 2);
    expect(lb.x + lb.width, "화면 밖으로 나가지 않는다").toBeLessThanOrEqual(
      vw,
    );
    expect(lb.height, "누르는 영역 높이 48 이상").toBeGreaterThanOrEqual(
      48 - 0.5,
    );
  });

  test("tab_order_is_back_then_yard_link_then_the_first_answer", async ({
    page,
  }) => {
    await openReadySeason(page);
    const back = await backArrow(page);
    const link = yardLink(page);
    expect(await precedes(back, link), "← 다음이 마당 길").toBe(true);
    expect(
      await precedes(link, page.getByRole("article").first()),
      "마당 길 다음이 첫 답",
    ).toBe(true);
  });

  test("hovering_or_focusing_the_yard_link_does_not_leave_the_season_page", async ({
    page,
  }) => {
    // 이 화면은 요약·답 목록을 이미 부르므로 요청 수가 아니라 주소로 본다: 누르기 전에는 마당으로 가지 않는다
    await openReadySeason(page);
    const link = yardLink(page);
    await link.hover();
    await link.focus();
    await page.waitForTimeout(1_000);
    expect(decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(anyTree(page)).toHaveCount(0);
  });
});

test.describe("no yard link", () => {
  const SEASON_KEYS = [
    "GET /azits/{nickname}",
    "GET /invites/{code}/summary",
    "GET /invites/{code}/answers",
  ];

  test("no_yard_link_while_the_season_page_is_loading", async ({ page }) => {
    const api = await installApi(page, { loggedIn: true, ...world() });
    for (const key of SEASON_KEYS)
      api.on(key, (call, a) => ({ ...a.defaultReply(call), delayMs: 3_000 }));
    await page.goto(seasonPath(O, CODE_XMAS));
    await page.waitForTimeout(800);
    await expect(page.getByRole("article")).toHaveCount(0);
    await expect(anyYardControl(page), "불러오는 중에는 없다").toHaveCount(0);
    // 준비되면 생긴다(위 검사가 빈 화면이라 통과한 것이 아님)
    await expect(answerOf(page, QA)).toBeVisible({ timeout: 10_000 });
    await expect(yardLink(page)).toBeVisible();
  });

  test("no_yard_link_when_the_season_page_fails_to_load", async ({ page }) => {
    const api = await installApi(page, { loggedIn: true, ...world() });
    for (const key of SEASON_KEYS)
      api.on(key, () => ({ status: 503, body: { error: "unavailable" } }));
    await page.goto(seasonPath(O, CODE_XMAS));
    await expect.poll(() => api.calls.length).toBeGreaterThan(0);
    await expectNoYardLinkAfterSettle(page);
    await expect(page.getByRole("article")).toHaveCount(0);
  });

  test("no_yard_link_when_the_network_drops_while_loading", async ({
    page,
  }) => {
    const api = await installApi(page, { loggedIn: true, ...world() });
    for (const key of SEASON_KEYS)
      api.on(key, () => ({ status: 0, abort: true }));
    await page.goto(seasonPath(O, CODE_XMAS));
    await expectNoYardLinkAfterSettle(page);
  });

  test("no_yard_link_on_the_not_visitable_screen", async ({ page }) => {
    const api = await installApi(page, { loggedIn: true, ...world() });
    for (const key of SEASON_KEYS)
      api.on(key, () => ({ status: 404, body: { error: "not_found" } }));
    await page.goto(seasonPath(O, CODE_XMAS));
    await expectNoYardLinkAfterSettle(page);
    await expect(page.getByRole("article")).toHaveCount(0);
  });

  test("room_page_season_rows_have_no_yard_link", async ({ page }) => {
    // 분기표 "방 화면의 함께한 시즌 목록 줄 | 두지 않는다"
    await openRoom(page);
    await waitRoomReady(page, T_XMAS);
    await expect(anyYardControl(page)).toHaveCount(0);
    await expect(page.getByText(YARD_TEXT)).toHaveCount(0);
  });
});

test.describe("pressing the yard link and the yard back", () => {
  test("pressing_the_yard_link_opens_that_season_yard", async ({ page }) => {
    const api = await openReadySeason(page);
    await goToYard(page);
    expect(yardCodeOf(pathname(page))).toBe(normalizeCode(CODE_XMAS));
    await expect
      .poll(() => api.callsTo("GET /invites/{code}").length)
      .toBeGreaterThan(0);
    for (const c of api.callsTo("GET /invites/{code}"))
      expect(
        normalizeCode(decodeURIComponent(c.path.split("/")[2] ?? "")),
        c.url,
      ).toBe(normalizeCode(CODE_XMAS));
  });

  test("yard_back_is_named_nickname_azit_season_and_returns_to_that_azit_season_page", async ({
    page,
  }) => {
    await openReadySeason(page);
    await goToYard(page);
    await expect(yardBack(page, backToAzitSeason(O))).toHaveCount(1);
    await expect(yardBack(page, backToAzitSeason(O))).toBeVisible();
    await expect(
      yardBack(page, BACK_TO_LIST),
      "다른 곳에서 연 마당의 이름이 아니다",
    ).toHaveCount(0);
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
    await expect(yardLink(page)).toBeVisible();
  });

  test("yard_back_name_carries_a_nickname_with_spaces_as_it_is_and_returns_to_that_address", async ({
    page,
  }) => {
    const o = world();
    o.seasons = [xmas([{ by: O_SPACED, q: 0, body: "털모자를 쓰고 걷던 길" }])];
    o.owners = [{ nickname: O_SPACED, joint: [CODE_XMAS] }];
    await openSeason(page, O_SPACED, CODE_XMAS, o);
    await expect(answerOf(page, QA)).toBeVisible();
    await goToYard(page);
    await expect(yardBack(page, backToAzitSeason(O_SPACED))).toBeVisible();
    await yardBack(page, backToAzitSeason(O_SPACED)).click();
    await expect
      .poll(() => decodedPath(page))
      .toBe(seasonAt(O_SPACED, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
  });

  test("returning_to_the_azit_season_page_by_yard_back_asks_the_owner_answers_again", async ({
    page,
  }) => {
    // "돌아온 화면" 남의 아지트 시즌 안 화면: 다시 부른다(O의 답·한마디)
    const api = await openReadySeason(page);
    await goToYard(page);
    await page.waitForTimeout(500);
    const onYard = ownerAnswerCalls(api);
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect
      .poll(() => ownerAnswerCalls(api), {
        message: "돌아오면 author_nickname 답 목록을 다시 부른다",
      })
      .toBeGreaterThan(onYard);
    await expect(answerOf(page, QA)).toBeVisible();
  });

  test("after_opening_and_closing_a_sheet_in_the_yard_one_yard_back_press_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    await openReadySeason(page);
    await goToYard(page);
    await anyTree(page).click({ force: true });
    const sheet = page.getByRole("dialog").first();
    await expect(sheet).toBeVisible();
    await closeSheet(page, sheet);
    await expect(anyTree(page)).toBeVisible();
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
  });

  // 분기표 "마당 안에서 다른 화면(질문 시트, 읽기 시트, 넘겨보기 …)을 열고 닫은 뒤 → 들어온 곳". 내 답 읽기·고치기·넘겨보기도 마당 안 화면이다
  for (const how of ["app_close", "browser_back"] as const) {
    test(`after_opening_my_answer_read_in_the_yard_and_closing_it_by_${how}_yard_back_still_returns_to_the_azit_season_page`, async ({
      page,
    }) => {
      // 털실(나)은 크리스마스 시즌 QB에 답했다(helpers xmas)
      await openReadySeason(page);
      await goToYard(page);
      const yardPath = pathname(page);
      await anyTree(page).click({ force: true });
      await expect(myAnswerChip(page, QB)).toBeVisible();
      await myAnswerChip(page, QB).click();
      await expect(answerMore(page)).toBeVisible();
      if (how === "app_close") await closeReadMode(page).first().click();
      else await page.goBack();
      await expect(answerMore(page)).toHaveCount(0);
      expect(pathname(page), "아직 그 마당").toBe(yardPath);
      await closeEverythingInYard(page);
      await expect(
        yardBack(page, backToAzitSeason(O)),
        "← 이름이 그대로",
      ).toBeVisible();
      await expect(yardBack(page, BACK_TO_LIST)).toHaveCount(0);
      await yardBack(page, backToAzitSeason(O)).click();
      await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
      await expect(answerOf(page, QA)).toBeVisible();
    });
  }

  test("after_opening_my_answer_edit_in_the_yard_and_closing_it_yard_back_still_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    await openReadySeason(page);
    await goToYard(page);
    await anyTree(page).click({ force: true });
    await myAnswerChip(page, QB).click();
    await expect(answerMore(page)).toBeVisible();
    // 12-22 #691: 글 칸을 누르면 고치기. 바뀐 글 → × → 버릴지 묻는 시트 "그만 고치기" → 내 답 읽기 → 닫기
    await textBox(page).click();
    await expect(paperField(page)).toBeFocused();
    await expect(paperField(page)).toBeEditable();
    await paperField(page).press("End");
    await paperField(page).pressSequentially(" 더");
    await closeWithoutEditing(page).click();
    await page
      .getByRole("button", { name: "그만 고치기", exact: true })
      .click();
    await expect(answerMore(page)).toBeVisible();
    await closeReadMode(page).first().click();
    await closeEverythingInYard(page);
    await expect(yardBack(page, backToAzitSeason(O))).toBeVisible();
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
  });

  test("after_opening_and_closing_the_flip_view_from_the_read_sheet_yard_back_still_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    // 공개 후 마당: 읽기 시트 → 질문 줄 펼침 → 가람의 답 카드 → 넘겨보기 → "뒤로"
    await openReadySeason(page);
    await goToYard(page);
    await anyTree(page).click({ force: true });
    await foldRow(page, QA).click();
    await answerCardOf(page, O).first().click();
    await expect(flipBack(page)).toBeVisible();
    await flipBack(page).click();
    await closeEverythingInYard(page);
    await expect(yardBack(page, backToAzitSeason(O))).toBeVisible();
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
  });

  test("pressing_yard_back_twice_goes_back_only_once_and_not_past_the_azit_season_page", async ({
    page,
  }) => {
    // 분기표 "← 두 번 누름 | 한 번만 돌아간다. 들어온 곳보다 더 앞으로 가지 않는다"
    await openReadySeason(page);
    await goToYard(page);
    await yardBack(page, backToAzitSeason(O)).evaluate((el) => {
      (el as HTMLElement).click();
      (el as HTMLElement).click();
    });
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await page.waitForTimeout(1_000);
    expect(decodedPath(page), "방 화면이나 그 앞으로 가지 않는다").toBe(
      seasonAt(O, CODE_XMAS),
    );
    await expect(answerOf(page, QA)).toBeVisible();
  });

  test("yard_back_returns_to_about_the_scroll_position_the_azit_season_page_was_at", async ({
    page,
  }) => {
    const texts = Array.from(
      { length: 12 },
      (_, i) =>
        `겨울 이야기 질문 ${"가나다라마바사아자차카타"[i] ?? ""}의 답은?`,
    );
    const questions: SeedQuestion[] = texts.map((text) => ({
      text,
      zone: "present",
    }));
    const o = world();
    o.seasons = [
      {
        ...xmas([]),
        questions,
        answers: texts.map((_, i) => ({
          by: O,
          q: i,
          body: "창가에 앉아 오래 생각했다. 눈이 내리는 골목을 보며 따뜻한 차를 마셨다. 그날의 이야기를 천천히 적어 두었다.",
        })),
      },
    ];
    o.owners = [garam([CODE_XMAS])];
    await openSeason(page, O, CODE_XMAS, o);
    const deep = answerOf(page, texts[9] ?? "");
    await expect(deep).toBeVisible();
    await deep.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 200));
    await page.waitForTimeout(300);
    const before = await page.evaluate(() => window.scrollY);
    expect(before, "준비: 화면을 아래로 내렸다").toBeGreaterThan(300);
    // 길은 ← 줄에 고정되어 있다(안 3). 스크롤을 움직이지 않게 요소의 click으로 누른다(라우터가 받는 실제 클릭 사건)
    await yardLink(page).evaluate((el) => (el as HTMLElement).click());
    await expect.poll(() => isYardPath(pathname(page))).toBe(true);
    await expect(anyTree(page)).toBeVisible();
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(deep).toBeVisible();
    await expect
      .poll(
        async () =>
          Math.abs((await page.evaluate(() => window.scrollY)) - before),
        {
          message: `보던 스크롤 자리(${before}px) 근처로 돌아온다`,
        },
      )
      .toBeLessThanOrEqual(120);
  });

  test("reloading_a_yard_opened_from_the_azit_makes_its_back_the_season_list", async ({
    page,
  }) => {
    // 분기표 "위 둘의 마당을 새로 고침 → 시즌 탭(지금 규칙)"
    await openReadySeason(page);
    await goToYard(page);
    await page.reload();
    await expect(anyTree(page)).toBeVisible();
    await expect(yardBack(page, BACK_TO_LIST)).toBeVisible();
    await expect(yardBack(page, backToAzitSeason(O))).toHaveCount(0);
    await yardBack(page, BACK_TO_LIST).click();
    await expect.poll(() => pathname(page)).toBe(SEASON_TAB_PATH);
  });

  test("yard_opened_by_its_address_after_visiting_the_azit_keeps_back_named_season_list", async ({
    page,
  }) => {
    // 분기표 "주소로 바로 엶 … 그 밖의 모든 마당 → 시즌 탭". 아지트를 먼저 보고 주소로 마당을 연다
    await openReadySeason(page);
    await page.goto(`/i/${CODE_XMAS}`);
    await expect(anyTree(page)).toBeVisible();
    await expect(yardBack(page, BACK_TO_LIST)).toBeVisible();
    await expect(yardBack(page, backToAzitSeason(O))).toHaveCount(0);
  });

  test("browser_back_from_a_yard_opened_on_the_azit_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    await openReadySeason(page);
    await goToYard(page);
    await page.goBack();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
  });
});

test.describe("property", () => {
  test("for_any_joint_season_name_and_code_the_season_page_links_to_that_code_named_madang_bogi_only", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const api = await installApi(page, { loggedIn: true, ...world() });
    const alphabet = [..."0123456789ABCDEFGHJKMNPQRSTVWXYZ"];
    const arb = fc.record({
      words: fc.array(
        fc.constantFrom(
          "눈",
          "겨울",
          "숲길",
          "모임",
          "2026",
          "달빛",
          "귤",
          "마을",
        ),
        {
          minLength: 1,
          maxLength: 4,
        },
      ),
      code: fc.array(fc.constantFrom(...alphabet), {
        minLength: 8,
        maxLength: 8,
      }),
      empty: fc.boolean(),
    });
    await fc.assert(
      fc.asyncProperty(arb, async ({ words, code, empty }) => {
        const title = `${words.join(" ")} 시즌`;
        const shown = `${code.slice(0, 4).join("")}-${code.slice(4).join("")}`;
        api.setWorld(
          [
            {
              code: shown,
              title,
              revealAt: "2026-12-20T19:00:00+09:00",
              answers: empty ? [] : [{ by: O, q: 0, body: "눈 오는 골목" }],
            },
          ],
          [garam([shown])],
        );
        await page.goto(seasonPath(O, shown));
        if (empty)
          await expect(page.getByText(SEASON_EMPTY).first()).toBeVisible();
        else await expect(answerOf(page, QA)).toBeVisible();
        await expectYardLinkOf(page, title, shown);
      }),
      { numRuns: 4 },
    );
  });
});

// --- 마당 ← 표의 남은 줄(QA 4차 반려 12-17) ---
// flows 11 "마당 ← (12-17 #544)": 셋째 줄(초대 시트·"관리" 등을 열고 닫은 뒤 → 들어온 곳), 넷째 줄(공개 후 연출이 먼저 뜬 뒤 → 들어온 곳),
// 여섯째 줄(마당에서 다시 마당 길로 다른 마당을 엶 → 마지막 마당의 ←는 그 마당의 들어온 곳), "돌아온 화면" 남의 아지트 줄(다시 부른다).
// 관리 화면 공개 이름은 flow-04 README(버튼 "관리", heading "시즌 관리", "시즌 닫기" → 확인 시트 "시즌 닫기", 관리 ←는 위·왼쪽 아이콘 버튼).
// 연출 공개 이름은 flow-03-reveal helpers("건너뛰기", 끝 장면 "나중에 트리에서 골라 읽을게요").

const manageButton = (p: Page) =>
  p.getByRole("button", { name: "관리", exact: true });
const manageHeading = (p: Page) =>
  p.getByRole("heading", { name: "시즌 관리", exact: true });

/** 내가(털실) 크리스마스 시즌의 주인인 세계. 가람과는 그대로 함께한 시즌이다(분기표 "함께한 시즌 × V가 시즌 주인") */
function iOwnXmas(): FakeApiOptions {
  const o = world();
  o.seasons = [lastYear(), { ...xmas(), owner: ME }, book()];
  return o;
}

async function openManageFromYard(page: Page, yardPath: string): Promise<void> {
  await manageButton(page).click();
  await expect(manageHeading(page)).toBeVisible();
  expect(pathname(page)).toBe(`${yardPath.replace(/\/$/, "")}/manage`);
}

async function expectBackToGaramSeason(page: Page): Promise<void> {
  await expect(
    yardBack(page, backToAzitSeason(O)),
    "← 이름이 그대로 연 곳",
  ).toBeVisible();
  await expect(yardBack(page, BACK_TO_LIST)).toHaveCount(0);
  await yardBack(page, backToAzitSeason(O)).click();
  await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
  await expect(answerOf(page, QA)).toBeVisible();
}

test.describe("yard back after manage, closing, invite sheet, reveal, and a chained yard", () => {
  for (const how of ["manage_back_arrow", "browser_back"] as const) {
    test(`owner_going_to_manage_and_back_by_${how}_keeps_yard_back_to_the_azit_season_page`, async ({
      page,
    }) => {
      await openReadySeason(page, iOwnXmas());
      await goToYard(page);
      const yardPath = pathname(page);
      await expect(
        yardBack(page, backToAzitSeason(O)),
        "준비: 주인 마당에서도 ← 이름은 연 곳",
      ).toBeVisible();
      await openManageFromYard(page, yardPath);
      if (how === "manage_back_arrow") await (await backArrow(page)).click();
      else await page.goBack();
      await expect.poll(() => pathname(page)).toBe(yardPath);
      await expect(anyTree(page)).toBeVisible();
      await expectBackToGaramSeason(page);
    });
  }

  test("owner_closing_the_season_in_manage_lands_on_the_yard_whose_back_still_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    const api = await openReadySeason(page, iOwnXmas());
    await goToYard(page);
    const yardPath = pathname(page);
    await openManageFromYard(page, yardPath);
    await page.getByRole("button", { name: "시즌 닫기", exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "시즌 닫기", exact: true })
      .click();
    await expect
      .poll(() => api.callsTo("POST /seasons/{id}/close").length)
      .toBe(1);
    await expect
      .poll(() => pathname(page), { message: "닫은 뒤 마당으로" })
      .toBe(yardPath);
    await expect(anyTree(page)).toBeVisible();
    await expectBackToGaramSeason(page);
  });

  test("owner_opening_and_closing_the_invite_sheet_keeps_yard_back_to_the_azit_season_page", async ({
    page,
  }) => {
    await openReadySeason(page, iOwnXmas());
    await goToYard(page);
    await page
      .getByRole("button", { name: "초대 링크 보내기", exact: true })
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: "초대 링크 보내기" });
    await expect(sheet).toBeVisible();
    await closeSheet(page, sheet);
    await expect(anyTree(page)).toBeVisible();
    await expectBackToGaramSeason(page);
  });

  test("when_the_reveal_plays_first_the_yard_back_after_it_still_returns_to_the_azit_season_page", async ({
    page,
  }) => {
    // 가짜 revealSeen false: 이 시즌 연출을 아직 안 봤다 → 마당 앞에 연출(6절)
    const o = world();
    o.seasons = [lastYear(), { ...xmas(), revealSeen: false }, book()];
    await openReadySeason(page, o);
    await yardLink(page).click();
    await expect.poll(() => isYardPath(pathname(page))).toBe(true);
    const skip = page.getByRole("button", { name: "건너뛰기", exact: true });
    const later = page.getByRole("button", {
      name: "나중에 트리에서 골라 읽을게요",
      exact: true,
    });
    await expect(skip.or(later).first(), "준비: 연출이 먼저 뜬다").toBeVisible({
      timeout: 15_000,
    });
    if (await skip.isVisible()) await skip.click();
    await expect(later).toBeVisible({ timeout: 15_000 });
    await later.click();
    await expect(anyTree(page)).toBeVisible();
    await expectBackToGaramSeason(page);
  });

  test("a_yard_opened_again_from_another_azit_reached_from_the_first_yard_has_back_to_the_nearest_azit_season_page", async ({
    page,
  }) => {
    // 가람의 시즌 안 → 마당 → 읽기 시트 [함께한 사람] 하늘의 아지트 → 하늘의 크리스마스 시즌 안 → 마당. 마지막 마당의 ←는 하늘의 시즌 안
    const SKY = "하늘";
    const o = world();
    o.owners = [...(o.owners ?? []), { nickname: SKY, joint: [CODE_XMAS] }];
    await openReadySeason(page, o);
    await goToYard(page);
    await anyTree(page).click({ force: true });
    const sheet = page.getByRole("dialog").first();
    await sheet.getByRole("tab", { name: "함께한 사람", exact: true }).click();
    await sheet.getByRole("link", { name: new RegExp(SKY) }).click();
    await expect.poll(() => decodedPath(page)).toBe(`/azit/${SKY}`);
    await seasonRow(page, T_XMAS).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(SKY, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
    await goToYard(page);
    await expect(
      yardBack(page, backToAzitSeason(SKY)),
      "가장 가까운 연 곳",
    ).toBeVisible();
    await expect(yardBack(page, backToAzitSeason(O))).toHaveCount(0);
    await yardBack(page, backToAzitSeason(SKY)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(SKY, CODE_XMAS));
  });

  test("returned_azit_season_page_shows_what_the_server_says_now_an_owner_answer_gone_meanwhile_is_not_shown", async ({
    page,
  }) => {
    // "돌아온 화면" 남의 아지트 시즌 안 화면: 다시 부른다. 마당에 있는 동안 가람의 QC 답이 서버에서 없어졌다
    const api = await openReadySeason(page);
    await expect(answerOf(page, QC)).toContainText(O_BODY_C);
    await goToYard(page);
    const s = api.seasonByCode(CODE_XMAS);
    if (!s) throw new Error("준비: 크리스마스 시즌이 없다");
    const i = s.answers.findIndex((a) => a.body === O_BODY_C);
    s.answers.splice(i, 1);
    await yardBack(page, backToAzitSeason(O)).click();
    await expect.poll(() => decodedPath(page)).toBe(seasonAt(O, CODE_XMAS));
    await expect(answerOf(page, QA)).toBeVisible();
    await expect(answerOf(page, QC)).toHaveCount(0);
  });
});
