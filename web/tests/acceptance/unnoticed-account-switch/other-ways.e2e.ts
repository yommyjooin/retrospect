// 계정이 바뀐 것을 아는 길과 때가 다를 때(#755 QA 12-26): 프로필을 받지 못함, 처음 짓기를 보내는 중, 삭제 거절 뒤 401, 머무는 화면, 두 번째 거절.
import type { Page, Request } from "@playwright/test";
import {
  clientNavigate,
  holdNext,
  loginByPhone,
  logoutFromMore,
  pathname,
  phoneLogin,
  settle,
  trackApi,
} from "../auth-late-check/helpers";
import { FakeApi as DiaryApi } from "../diary/fake-api";
import { API_ORIGIN } from "../flow-04/fake-api";
import { nicknameConfirm } from "../flow-01/helpers";
import { nicknameField, startWithName } from "../flow-04/helpers";
import { LEAVE_FAILED } from "../flow-02/helpers";
import { letFramesPass } from "../invite-card/card-device";
import { expectSameDocument, markDocument } from "../history-entries/helpers";
import {
  A,
  B,
  YARD,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  newcomer,
  openTabs,
  openYard,
  paper,
  skipKeepsake,
  tree,
  write,
  type Tabs,
  type WorldOptions,
} from "../login-change/helpers";
import {
  CHANGED,
  changedToast,
  deviceText,
  expect,
  expectNothingOfThePrevious,
  test,
} from "./helpers";
import { ROWS, season as rows } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const BODY = "앞 계정이 쓴 글이다";
const season: WorldOptions = {
  ...rows,
  answers: rows.answers?.filter((x) => x.q !== 1) ?? [],
};
const bodies = (t: Tabs) => t.world.rows.map((r) => r.body);

// ----- 프로필을 받지 못하거나 늦음: 계정은 세션 확인만으로 정한다 -----

/** 이 탭의 GET /me/profile만 실패하거나 끝내 답을 받지 못한다. 다른 탭과 세션 확인은 평소대로다 */
async function profileOfThisTab(
  page: Page,
  how: "fails" | "late",
): Promise<void> {
  await page.route(`${API_ORIGIN}/me/profile`, async (route) => {
    const req: Request = route.request();
    if (req.method() !== "GET") return route.fallback();
    if (how === "late") return;
    await route.fulfill({
      status: 500,
      headers: {
        "access-control-allow-origin": req.headers()["origin"] ?? "*",
        "access-control-allow-credentials": "true",
        "content-type": "application/json",
      },
      body: JSON.stringify({ error: "internal" }),
    });
  });
}

/** B가 된 것을 이 탭이 아는 길. 돌려주는 값은 W-755a가 뜨는 횟수 */
const WAYS: Record<string, (t: Tabs) => Promise<0 | 1>> = {
  refusal: async (t) => {
    t.world.become(B);
    await leaveButton(t.a).click();
    return 1;
  },
  other_tab_login: async (t) => {
    endSessionOnServer(t);
    await loginElsewhere(t, B);
    return 0;
  },
  late_session_check: async (t) => {
    t.world.become(B);
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    await leaveButton(t.a).click();
    await check.arrived;
    await t.a.clock.fastForward(20_500);
    await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
    check.release();
    return 0;
  },
};
for (const [way, learn] of Object.entries(WAYS)) {
  for (const how of ["fails", "late"] as const) {
    test(`text_of_the_previous_account_never_becomes_an_answer_of_the_current_account_when_the_profile_${how}__${way}`, async ({
      context,
      seen,
    }) => {
      const t = await openTabs(context, season);
      await openYard(t);
      await skipKeepsake(t.a);
      await write(t.a, 1, BODY);
      await expect.poll(() => deviceText(t.a)).toContain(BODY);
      await profileOfThisTab(t.a, how);
      const toast = await learn(t);
      await expect(paper(t.a)).toHaveCount(0);
      await expect(tree(t.a)).toBeVisible();
      expect(pathname(t.a)).toBe(YARD);
      if (toast === 1) await expect(changedToast(t.a)).toBeVisible();
      await expect.poll(() => deviceText(t.a)).not.toContain(BODY);
      await expectNothingOfThePrevious(t.a, seen, { toast, gone: [BODY] });
      // 같은 질문을 다시 열어도 빈 칸이고, 새로 써서 눌러도 앞 계정의 글은 어디에도 가지 않는다
      await skipKeepsake(t.a);
      await write(t.a, 1, "");
      await paper(t.a).pressSequentially("새 글");
      await expect(paper(t.a)).toHaveValue("새 글");
      const from = seen.writes.length;
      await leaveButton(t.a).click();
      await expect
        .poll(() => seen.writes.slice(from).map((w) => w.account))
        .toEqual([B.id]);
      expect(bodies(t).filter((b) => b.includes(BODY))).toEqual([]);
      expect(seen.times(CHANGED)).toBe(toast);
    });
  }
}

// ----- 로그인 시트에서 처음 짓기를 보내는 중 -----

for (const [id, path, lands] of [
  ["yard", YARD, YARD],
  ["season_create", "/seasons/new", null],
] as const) {
  test(`login_change_while_the_first_profile_is_sent_does_not_leave_the_app__${id}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { ...season, loggedIn: null });
    if (id === "yard") {
      await openYard(t);
      await write(t.a, 1, "로그인 전에 쓴 글");
      await leaveButton(t.a).click();
    } else {
      await t.a.goto(path);
    }
    await expect(phoneLogin(t.a)).toBeVisible();
    await loginHere(t, newcomer(t));
    await expect(nicknameField(t.a)).toBeVisible();
    await nicknameField(t.a).fill("첫이름");
    const mark = await markDocument(t.a);
    const held = holdNext(t.world.api, "POST /me/profile", { page: t.a });
    await startWithName(t.a).or(nicknameConfirm(t.a)).click();
    await held.arrived;
    await t.b.bringToFront();
    await t.b.goto("/more");
    await logoutFromMore(t.b);
    await loginElsewhere(t, B);
    held.release();
    await settle(t.a, t.tracker);
    await expectSameDocument(t.a, mark, "계정이 바뀐 뒤");
    if (lands !== null) expect(pathname(t.a)).toBe(lands);
    expect(t.world.account?.id).toBe(B.id);
  });
}

// ----- 거절된 계정 삭제 뒤 확인이 401 -----

test("refused_account_deletion_goes_to_the_web_first_address_without_the_deleted_message_when_the_session_ended", async ({
  page,
  context,
  seen,
}) => {
  const row = ROWS.find((r) => r.id === "delete_confirm");
  if (!row) throw new Error("delete_confirm 줄이 없다");
  const r = await row.open(page, context);
  const api = r.session as unknown as {
    loggedIn: boolean;
    on(key: string, fn: () => unknown): unknown;
  };
  const tracker = trackApi(page);
  api.on("POST /me/delete", () => {
    api.loggedIn = false;
    return { status: 409, body: { error: "account_changed" } };
  });
  await r.press();
  await expect.poll(() => pathname(page)).toBe("/");
  await expect(phoneLogin(page)).toBeVisible();
  await settle(page, tracker);
  await expectNothingOfThePrevious(page, seen, {
    toast: 0,
    gone: ["계정을 지웠어요"],
  });
});

// ----- 머무는 화면: 지금 계정의 자료로 다시 받는다 -----

const A_TITLE = "앞 계정의 겨울 모임";
// 두 계정의 닉네임이 들어가지 않는 이름이라야 앞 계정의 자료가 남았는지 가를 수 있다
const B_TITLE = "지금 계정의 봄 모임";
const diaryOf = (title: string, body: string) =>
  new DiaryApi({
    seasons: [
      {
        title,
        revealAt: "2026-12-24T19:00:00+09:00",
        answers: [{ question: "이번 겨울 장면은?", body }],
      },
    ],
  });
const aDiary = diaryOf(A_TITLE, "앞 계정의 답이다");
const bDiary = diaryOf(B_TITLE, "지금 계정의 답이다");
/** 시즌 탭과 다이어리의 목록을 요청한 때의 계정으로 준다. 두 계정의 시즌 이름이 다르다. 로그인 전이면 평소의 401이다 */
function serveLists(t: Tabs): void {
  const { api } = t.world;
  const isB = () => t.world.account?.id === B.id;
  api.on("GET /seasons", () =>
    t.world.account === null
      ? { status: 401, body: { error: "unauthorized" } }
      : {
          status: 200,
          body: {
            seasons: [
              { ...t.world.joinedItem(), title: isB() ? B_TITLE : A_TITLE },
            ],
            next_cursor: null,
          },
        },
  );
  api.on("GET /me/diary", (call) =>
    t.world.account === null
      ? { status: 401, body: { error: "unauthorized" } }
      : (isB() ? bDiary : aDiary).defaultReply({
          ...call,
          query: new URL(call.url).searchParams,
        }),
  );
}
for (const [id, path, ofA, ofB] of [
  ["seasons", "/seasons", A_TITLE, B_TITLE],
  ["diary", "/diary", A_TITLE, B_TITLE],
  ["more", "/more", A.nickname, B.nickname],
] as const) {
  test(`screen_that_stays_shows_the_current_account_and_nothing_of_the_previous_one__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: A, owner: A });
    serveLists(t);
    await t.a.goto(path);
    await skipKeepsake(t.a);
    await expect(t.a.getByText(ofA).first()).toBeVisible();
    await settle(t.a, t.tracker);
    endSessionOnServer(t);
    await loginElsewhere(t, B);
    await expect(t.a.getByText(ofB).first()).toBeVisible();
    await settle(t.a, t.tracker);
    expect(pathname(t.a)).toBe(path);
    await expect(t.a.locator('[aria-busy="true"]')).toHaveCount(0);
    await expectNothingOfThePrevious(t.a, seen, {
      toast: 0,
      gone: [ofA, A.nickname],
    });
  });
}

// ----- 목록 화면에 있을 때 다른 탭에서 로그아웃 -----

const LISTS = [
  ["seasons", "/seasons", "GET /seasons"],
  ["diary", "/diary", "GET /me/diary"],
] as const;

/** A의 목록을 보고 있다. 돌려준 배열에 이 탭이 그 뒤 보낸 목록 요청이 쌓인다 */
async function readingList(t: Tabs, path: string): Promise<string[]> {
  serveLists(t);
  await t.a.goto(path);
  await skipKeepsake(t.a);
  await expect(t.a.getByText(A_TITLE).first()).toBeVisible();
  await settle(t.a, t.tracker);
  const sent: string[] = [];
  t.a.on("request", (r) => {
    const url = new URL(r.url());
    const key = `${r.method()} ${url.pathname}`;
    if (url.origin === API_ORIGIN && LISTS.some((l) => l[2] === key))
      sent.push(key);
  });
  return sent;
}

for (const [id, path, key] of LISTS) {
  test(`logout_elsewhere_sends_no_more_list_requests__${id}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { loggedIn: A, owner: A });
    const sent = await readingList(t, path);
    await logoutElsewhere(t);
    await expect.poll(() => pathname(t.a)).toBe("/");
    await expect(phoneLogin(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    expect(sent).toEqual([]);
  });

  for (const [who, own, other] of [
    ["new", B_TITLE, A_TITLE],
    ["same", A_TITLE, B_TITLE],
  ] as const) {
    test(`login_elsewhere_right_after_the_logout_shows_the_list_of_the_${who}_account__${id}`, async ({
      context,
    }) => {
      const t = await openTabs(context, { loggedIn: A, owner: A });
      await readingList(t, path);
      // 로그아웃 뒤에 나간 목록 요청이 있으면 그 401이 새 계정의 세션을 확인하는 동안 온다
      const list = holdNext(t.world.api, key, { page: t.a });
      await logoutElsewhere(t);
      await expect.poll(() => pathname(t.a)).toBe("/");
      const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
      t.world.next = who === "new" ? B : A;
      await loginByPhone(t.b);
      await check.arrived;
      list.release();
      await expect.poll(() => t.tracker.inFlight()).toBe(1);
      await t.a.bringToFront();
      await letFramesPass(t.a);
      check.release();
      await expect.poll(() => pathname(t.a)).toBe("/seasons");
      await expect(t.a.getByText(own).first()).toBeVisible();
      await settle(t.a, t.tracker);
      expect(pathname(t.a)).toBe("/seasons");
      // 보던 목록 화면을 다시 열어도 지금 계정의 자료다
      await clientNavigate(t.a, path, t.tracker);
      await expect(t.a.getByText(own).first()).toBeVisible();
      await expect(phoneLogin(t.a)).toHaveCount(0);
      await expect(t.a.getByText(other)).toHaveCount(0);
    });
  }
}

// ----- 거절이 두 번 -----

test("second_refusal_after_the_first_account_came_back_shows_the_toast_once_more", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  await openYard(t);
  await skipKeepsake(t.a);
  await write(t.a, 1, BODY);
  t.world.become(B);
  await leaveButton(t.a).click();
  await expect(changedToast(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(seen.times(CHANGED)).toBe(1);
  endSessionOnServer(t);
  await loginElsewhere(t, A);
  await settle(t.a, t.tracker);
  // 첫 토스트가 사라진 뒤라야 두 번째를 따로 센다
  await expect(changedToast(t.a)).toHaveCount(0, { timeout: 10_000 });
  await skipKeepsake(t.a);
  await write(t.a, 1, "둘째로 쓴 글이다");
  t.world.become(B);
  await leaveButton(t.a).click();
  await expect(changedToast(t.a)).toBeVisible();
  await expect(paper(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  expect(seen.times(CHANGED)).toBe(2);
  expect(bodies(t)).not.toContain(BODY);
  expect(bodies(t)).not.toContain("둘째로 쓴 글이다");
  expect(seen.writes.map((w) => w.account)).toEqual([A.id, A.id]);
});

// ----- 나가는 화면은 새 계정의 자료로 그려지지 않는다 -----

for (const [id, path] of [
  ["profile_edit", "/more/profile"],
  ["account_delete", "/more/delete"],
] as const) {
  test(`screen_that_leaves_is_never_drawn_with_the_current_account__${id}`, async ({
    context,
  }) => {
    const t = await openTabs(context, { loggedIn: A });
    await t.a.goto(path);
    await expect(t.a.getByRole("heading").first()).toBeVisible();
    await settle(t.a, t.tracker);
    await t.a.evaluate(
      ([at, name]) => {
        const seen: string[] = [];
        (window as unknown as { __drawn755: string[] }).__drawn755 = seen;
        const look = () => {
          if (location.pathname !== at) return;
          const values = Array.from(
            document.querySelectorAll("input"),
            (el) => el.value,
          );
          if ([document.body.textContent, ...values].join("\n").includes(name))
            seen.push(name);
        };
        new MutationObserver(look).observe(document, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
        });
      },
      [path, B.nickname] as const,
    );
    endSessionOnServer(t);
    await loginElsewhere(t, B);
    await expect.poll(() => pathname(t.a)).toBe("/seasons");
    await settle(t.a, t.tracker);
    expect(
      await t.a.evaluate(
        () => (window as unknown as { __drawn755: string[] }).__drawn755,
      ),
    ).toEqual([]);
  });
}
