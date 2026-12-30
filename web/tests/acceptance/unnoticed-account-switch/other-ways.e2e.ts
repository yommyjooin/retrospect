// 계정이 바뀐 것을 아는 길과 때가 다를 때(#755 QA 12-26): 프로필을 받지 못함, 처음 짓기를 보내는 중, 삭제 거절 뒤 401, 머무는 화면, 두 번째 거절.
import type { Page, Request } from "@playwright/test";
import {
  clientNavigate,
  holdNext,
  loginByPhone,
  logoutFromMore,
  otpField,
  pathname,
  phoneField,
  phoneLogin,
  requestCode,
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
  LEFT,
  YARD,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
  loginHere,
  logoutElsewhere,
  newcomer,
  openTabs,
  openWriter,
  openYard,
  paper,
  skipKeepsake,
  toast,
  tree,
  write,
  type Account,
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
/** 이 마당의 남기기(Seen.writes의 key) */
const LEAVE_YARD = `POST /invites/${YARD.replace("/i/", "")}/answers`;
const season: WorldOptions = {
  ...rows,
  answers: rows.answers?.filter((x) => x.q !== 1) ?? [],
};
const bodies = (t: Tabs) => t.world.rows.map((r) => r.body);

// ----- 프로필을 받지 못하거나 늦음: 계정은 세션 확인만으로 정한다 -----

/**
 * 이 탭의 GET /me/profile만 실패하거나 답을 받지 못한다. 다른 탭과 세션 확인은 평소대로다.
 * 돌려준 함수를 부르면 멈춘 요청이 답을 받고, 그 뒤의 요청도 평소대로다
 */
async function profileOfThisTab(
  page: Page,
  how: "fails" | "late",
): Promise<() => void> {
  const waiting: (() => void)[] = [];
  let usual = false;
  await page.route(`${API_ORIGIN}/me/profile`, async (route) => {
    const req: Request = route.request();
    if (req.method() !== "GET" || usual) return route.fallback();
    if (how === "late") {
      await new Promise<void>((go) => waiting.push(go));
      return route.fallback();
    }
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
  return () => {
    usual = true;
    for (const go of waiting.splice(0)) go();
  };
}

/** 이 탭이 who가 된 것을 아는 길. 돌려주는 값은 W-755a가 뜨는 횟수 */
const WAYS: Record<string, (t: Tabs, who: Account) => Promise<0 | 1>> = {
  refusal: async (t, who) => {
    t.world.become(who);
    await leaveButton(t.a).click();
    return 1;
  },
  other_tab_login: async (t, who) => {
    endSessionOnServer(t);
    t.world.next = who;
    await t.b.goto("/");
    await t.b.bringToFront();
    await phoneLogin(t.b).click();
    await phoneField(t.b).fill("01012345678");
    await requestCode(t.b).click();
    const followed = t.a.waitForResponse(
      (r) => new URL(r.url()).pathname === "/auth/me" && r.ok(),
    );
    await otpField(t.b).fill("123456");
    await (await followed).finished();
    await t.a.bringToFront();
    return 0;
  },
  late_session_check: async (t, who) => {
    t.world.become(who);
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    await leaveButton(t.a).click();
    await check.arrived;
    await t.a.clock.fastForward(20_500);
    await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
    check.release();
    return 0;
  },
};
const NEW_TEXT = "새 글";
// 지금 계정은 닉네임을 아직 짓지 않은 계정이다. 닉네임이 있는 계정이면 프로필을 받지 못한 앱이 닉네임을 지으라고 해서(#833)
// 답이 나가는 데까지 볼 수 없다. 이 계정에게는 닉네임 짓기가 맞는 순서라 #833이 어떻게 되든 답까지 본다
for (const [way, learn] of Object.entries(WAYS)) {
  for (const how of ["fails", "late"] as const) {
    test(`text_of_the_previous_account_never_becomes_an_answer_of_the_current_account_when_the_profile_${how}__${way}`, async ({
      context,
      seen,
    }) => {
      const t = await openTabs(context, season);
      const who = newcomer(t);
      const leaves = () => seen.writes.filter((w) => w.key === LEAVE_YARD);
      await openYard(t);
      await skipKeepsake(t.a);
      await write(t.a, 1, BODY);
      await expect.poll(() => deviceText(t.a)).toContain(BODY);
      const profileIsBack = await profileOfThisTab(t.a, how);
      const toasts = await learn(t, who);
      await expect(paper(t.a)).toHaveCount(0);
      await expect(tree(t.a)).toBeVisible();
      expect(pathname(t.a)).toBe(YARD);
      if (toasts === 1) await expect(changedToast(t.a)).toBeVisible();
      await expect.poll(() => deviceText(t.a)).not.toContain(BODY);
      await expectNothingOfThePrevious(t.a, seen, {
        toast: toasts,
        gone: [BODY],
      });
      // 앞 계정의 글을 실은 요청이 있었다면 앞 계정의 것이고, 서버에 남은 답은 없다
      expect(leaves().filter((w) => w.account !== A.id)).toEqual([]);
      expect(bodies(t)).not.toContain(BODY);
      const before = leaves().length;

      // 같은 질문에 지금 계정이 새로 쓴 글만 지금 계정의 답이 된다
      profileIsBack();
      await settle(t.a, t.tracker);
      await skipKeepsake(t.a);
      await openWriter(t.a, 1);
      await expect(paper(t.a)).toHaveValue("");
      await paper(t.a).fill(NEW_TEXT);
      await leaveButton(t.a).click();
      await nicknameField(t.a).fill("첫이름");
      await nicknameConfirm(t.a).click();
      await expect(toast(t.a, LEFT)).toBeVisible();
      await expect(paper(t.a)).toHaveCount(0);
      await settle(t.a, t.tracker);
      expect(
        leaves()
          .slice(before)
          .map((w) => w.account),
        "남기기 요청 하나, 지금 계정",
      ).toEqual([who.id]);
      expect(
        t.world.rows.filter((r) => r.by.id === who.id).map((r) => r.body),
      ).toEqual([NEW_TEXT]);
      expect(bodies(t)).not.toContain(BODY);
      expect(seen.times(CHANGED)).toBe(toasts);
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
