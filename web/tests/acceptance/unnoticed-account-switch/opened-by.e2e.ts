// 쓰기는 화면이나 시트를 연 계정의 것이다(login-change-754.md "싣는 계정", "보내기 직전에 연 계정과 지금 계정을 견준다", PM 판단 12-26).
// 줄마다의 표는 every-write.e2e.ts가 본다. 여기는 표에 담기지 않는 길이다: 닉네임 시트, 로그아웃 알림, 계정을 모르는 때, 여는 중, 기기에 남은 글.
import type { Page } from "@playwright/test";
import {
  holdNext,
  loginByPhone,
  pathname,
  phoneLogin,
  settle,
} from "../auth-late-check/helpers";
import { LEAVE_FAILED, saveButton } from "../flow-02/helpers";
import { myAnswerTextBox, nicknameConfirm } from "../flow-01/helpers";
import {
  createButton,
  linkCard,
  manageRow,
  nicknameField,
  startWithName,
  toStep4,
} from "../flow-04/helpers";
import { API_ORIGIN } from "../flow-04/fake-api";
import { laterButton, skipButton } from "../flow-03-reveal/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  A,
  B,
  FRIEND,
  HOST,
  LEFT,
  LOGGED_IN,
  Q,
  SEEN,
  SUMMARY,
  TITLE,
  YARD,
  closeWriter,
  endSessionOnServer,
  leaveButton,
  loginElsewhere,
  logoutElsewhere,
  newcomer,
  only,
  openMore,
  openSheet,
  openTabs,
  openWriter,
  openYard,
  paper,
  skipKeepsake,
  toast,
  tree,
  watch,
  write,
  yardSheet,
  type Account,
  type Tabs,
} from "../login-change/helpers";
import { isAccountWrite } from "../x-account";
import {
  CHANGED,
  changedToast,
  deviceText,
  expect,
  expectNothingOfThePrevious,
  holdScripts,
  test,
} from "./helpers";
import { getCode, season as rows } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const NAME = "앞사람이지은이름";
const BODY = "앞 계정이 쓴 글이다";
const season = {
  ...rows,
  answers: rows.answers?.filter((x) => x.q !== 1) ?? [],
};

/** 닉네임을 아직 짓지 않은 둘째 계정 */
function secondNewcomer(t: Tabs): Account {
  const who = {
    ...B,
    id: "00000000-0000-4000-8000-0000000000a6",
    nickname: "",
  };
  t.world.unnamed.add(who.id);
  return who;
}
/** 지금부터 이 탭이 보내는 쓰기. 얼굴 후보 받기는 빼고 센다(이름을 싣지 않고, 새 계정의 닉네임 시트가 열릴 때 저절로 나간다) */
function writesFrom(p: Page): string[] {
  const sent: string[] = [];
  p.on("request", (r) => {
    const { pathname: path } = new URL(r.url());
    if (
      r.url().startsWith(API_ORIGIN) &&
      isAccountWrite(r.method(), path) &&
      path !== "/me/icon-candidates"
    )
      sent.push(`${r.method()} ${path}`);
  });
  return sent;
}
const confirmName = (p: Page) => startWithName(p).or(nicknameConfirm(p));

// ----- 닉네임 시트 -----

/** 닉네임을 짓지 않은 계정으로 로그인한 탭에서 닉네임 시트를 열고 이름을 적는다 */
async function namingOnMore(t: Tabs): Promise<Account> {
  const who = newcomer(t);
  t.world.become(who);
  await t.a.goto("/more");
  await settle(t.a, t.tracker);
  await t.a
    .getByRole("button", { name: /닉네임/ })
    .first()
    .click();
  await nicknameField(t.a).fill(NAME);
  await settle(t.a, t.tracker);
  return who;
}
async function namingOnFirstAddress(t: Tabs): Promise<Account> {
  const who = newcomer(t);
  t.world.become(who);
  await t.a.goto("/seasons/new");
  await nicknameField(t.a).fill(NAME);
  await settle(t.a, t.tracker);
  return who;
}

for (const [id, open] of [
  ["more", namingOnMore],
  ["first_address", namingOnFirstAddress],
] as const) {
  for (const other of ["named", "unnamed"] as const) {
    test(`naming_sheet_closes_when_another_account_logs_in_elsewhere__${id}__${other}`, async ({
      context,
      seen,
    }) => {
      const t = await openTabs(context, { loggedIn: null, owner: HOST });
      await open(t);
      const sent = writesFrom(t.a);
      const who = other === "named" ? B : secondNewcomer(t);
      const nickname = who.nickname;
      const followed = t.a.waitForResponse(
        (r) => new URL(r.url()).pathname === "/auth/me" && r.ok(),
      );
      endSessionOnServer(t);
      t.world.next = who;
      await t.b.goto("/");
      if (other === "named") await loginByPhone(t.b);
      else await loginWithoutName(t.b);
      await t.a.bringToFront();
      await (await followed).finished();
      await expect(nicknameField(t.a)).toHaveCount(0);
      await settle(t.a, t.tracker);
      await expect(nicknameField(t.a)).toHaveCount(0);
      if (id === "more") expect(pathname(t.a)).toBe("/more");
      await expectNothingOfThePrevious(t.a, seen, { toast: 0, gone: [NAME] });
      expect(sent).toEqual([]);
      expect(who.nickname).toBe(nickname);
    });
  }

  test(`refused_naming_closes_the_sheet_and_never_names_the_current_account__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: null, owner: HOST });
    const first = await open(t);
    const who = secondNewcomer(t);
    const from = seen.writes.length;
    // 시즌 탭의 코드를 받지 못하는 느린 연결: 나가는 동안 시트가 남으면 다시 누를 수 있다
    const release = await holdScripts(t.a);
    t.world.become(who);
    await confirmName(t.a).click();
    await expect(nicknameField(t.a)).toHaveCount(0);
    release();
    await expect(changedToast(t.a)).toBeVisible();
    await settle(t.a, t.tracker);
    // 보기만 하는 화면(더보기)은 머문다
    expect(pathname(t.a)).toBe(id === "more" ? "/more" : "/seasons");
    await expectNothingOfThePrevious(t.a, seen, { toast: 1, gone: [NAME] });
    expect(seen.writes.slice(from).map((w) => w.account)).toEqual([first.id]);
    expect(who.nickname).toBe("");
  });
}

/** 닉네임이 없는 계정의 번호 로그인: 닉네임 짓기가 열리는 데까지 */
async function loginWithoutName(p: Page): Promise<void> {
  await p.bringToFront();
  await phoneLogin(p).click();
  await p.getByLabel("휴대폰 번호", { exact: true }).fill("01012345678");
  await p.getByRole("button", { name: /^인증번호 받기/ }).click();
  await p.locator('input[autocomplete="one-time-code"]').fill("123456");
  await expect(nicknameField(p)).toBeVisible();
}

// ----- 로그아웃을 안 뒤 -----

interface Screen {
  open: (t: Tabs) => Promise<void>;
  press: (p: Page) => Promise<void>;
}
const SCREENS: Record<string, Screen> = {
  season_create: {
    open: async (t) => {
      await toStep4(t.a, "앞 계정의 시즌");
      await linkCard(t.a).click();
    },
    press: (p) => createButton(p).click(),
  },
  season_manage: {
    open: async (t) => {
      await t.a.goto(`${YARD}/manage`);
      await manageRow(t.a, "시즌 이름").click();
      await t.a.getByRole("dialog").getByRole("textbox").fill("고친 이름");
    },
    press: (p) =>
      p
        .getByRole("dialog")
        .getByRole("button", { name: "저장", exact: true })
        .click(),
  },
  account_delete: {
    open: async (t) => {
      await t.a.goto("/more/delete");
      await expect(getCode(t.a)).toBeVisible();
    },
    press: (p) => getCode(p).click(),
  },
};
for (const [id, screen] of Object.entries(SCREENS)) {
  test(`press_after_a_logout_elsewhere_sends_nothing_while_the_first_address_loads__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: A, owner: A });
    await screen.open(t);
    await settle(t.a, t.tracker);
    await openMore(t);
    const from = seen.writes.length;
    const release = await holdScripts(t.a);
    await logoutElsewhere(t);
    await letFramesPass(t.a);
    // 다른 탭은 이미 B다. 이 탭은 로그아웃만 알고 새 계정을 확인하는 중이다
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    t.world.next = B;
    await loginByPhone(t.b);
    await check.arrived;
    await t.a.bringToFront();
    t.a.setDefaultTimeout(1_000);
    await screen.press(t.a).catch(() => undefined);
    t.a.setDefaultTimeout(0);
    await letFramesPass(t.a);
    expect(seen.writes.slice(from)).toEqual([]);
    check.release();
    release();
    await expect.poll(() => pathname(t.a)).toBe("/seasons");
    await settle(t.a, t.tracker);
    expect(seen.writes.slice(from)).toEqual([]);
  });
}

// ----- 계정을 모르는 때 -----

test("press_while_the_account_is_unknown_keeps_the_text_and_is_sent_after_the_check_succeeds", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, season);
  const usual = t.world.api.overrides.get("GET /auth/me");
  if (!usual) throw new Error("GET /auth/me 응답이 없다");
  let checks = 0;
  t.world.api.on("GET /auth/me", () => {
    checks += 1;
    return { status: 503, body: { error: "unavailable" } };
  });
  await openYard(t);
  await skipKeepsake(t.a);
  await write(t.a, 1, BODY);
  const before = checks;
  await leaveButton(t.a).click();
  await expect(t.a.getByText(LEAVE_FAILED)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(checks - before).toBe(1);
  await expect(paper(t.a)).toHaveValue(BODY);
  // 로그인이 풀렸다고 하지 않는다
  await expect(phoneLogin(t.a)).toHaveCount(0);
  expect(seen.writes).toEqual([]);
  t.world.api.on("GET /auth/me", usual);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(seen.writes.map((w) => w.account)).toEqual([A.id]);
  expect(
    t.world.rows.filter((r) => r.body === BODY).map((r) => r.by.id),
  ).toEqual([A.id]);
});

test("press_after_a_failed_check_never_makes_the_season_of_another_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { loggedIn: A });
  await toStep4(t.a, "앞 계정의 시즌");
  await linkCard(t.a).click();
  await settle(t.a, t.tracker);
  // B가 로그인했다는 알림은 왔지만 이 탭의 확인은 실패했다
  let failing = true;
  await t.a.route(/\/auth\/me$/, (route) =>
    failing ? route.abort("internetdisconnected") : route.fallback(),
  );
  const failed = t.a.waitForEvent("requestfailed", (r) =>
    r.url().endsWith("/auth/me"),
  );
  endSessionOnServer(t);
  t.world.next = B;
  await t.b.goto("/");
  await loginByPhone(t.b);
  await failed;
  await t.a.bringToFront();
  await settle(t.a, t.tracker);
  failing = false;
  await createButton(t.a).click();
  await expect.poll(() => pathname(t.a)).toBe("/seasons");
  await expect(changedToast(t.a)).toBeVisible();
  await settle(t.a, t.tracker);
  await expectNothingOfThePrevious(t.a, seen, {
    toast: 1,
    gone: ["앞 계정의 시즌"],
  });
  expect(seen.writes.filter((w) => w.account !== A.id)).toEqual([]);
  expect(t.world.api.owned).toEqual([]);
});

// ----- 여는 중 -----

test("season_management_that_is_still_loading_never_shows_the_season_to_another_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { loggedIn: A, owner: A });
  const held = t.world.hold(SUMMARY, () => t.world.account?.id === A.id);
  await t.a.goto(`${YARD}/manage`);
  await expect.poll(() => held.count()).toBeGreaterThan(0);
  await letFramesPass(t.a);
  endSessionOnServer(t);
  const hits = await watch(t.a, {
    "앞 계정의 시즌 이름": TITLE,
    "앞 계정의 질문": Q[0].slice(0, 12),
    "앞 계정의 닉네임": A.nickname,
  });
  await loginElsewhere(t, B);
  held.release();
  await expect.poll(() => pathname(t.a)).toBe("/seasons");
  await settle(t.a, t.tracker);
  expect(hits()).toEqual([]);
  await expectNothingOfThePrevious(t.a, seen, { toast: 0, gone: [TITLE] });
});

// ----- 사람이 누르지 않은 쓰기 -----

test("reveal_record_of_the_previous_account_is_dropped_without_a_word", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { ...rows, revealed: true, seen: [B] });
  const held = t.world.hold(SUMMARY, () => t.world.account?.id === A.id);
  await t.a.goto("/more");
  await skipKeepsake(t.a);
  await t.a.goto(YARD);
  await expect.poll(() => held.count()).toBeGreaterThan(0);
  endSessionOnServer(t);
  await loginElsewhere(t, B);
  held.release();
  await settle(t.a, t.tracker);
  await expect(tree(t.a)).toBeVisible();
  expect(t.world.sent(SEEN)).toBe(0);
  expect(seen.times(CHANGED)).toBe(0);
});

/** 열린 연출을 건너뛰고 마당으로 간다 */
async function closeReveal(p: Page): Promise<void> {
  await skipButton(p).click();
  await laterButton(p).click();
}
/**
 * A가 공개 후 마당을 처음 열어 연출이 뜨고, 본 기록 요청이 서버에 닿기 전에 멈춰 있다. 연출을 건너뛴다.
 * 돌려준 함수를 부르면 세션이 끝나고 그 요청이 401을 받는다. 401만으로는 알림도 로그인 시트도 없다
 */
async function revealRecordMeets401(t: Tabs): Promise<() => Promise<void>> {
  const record = t.world.hold(SEEN, () => true, true);
  t.world.special.set(SEEN, () => ({
    status: 401,
    body: { error: "unauthorized" },
  }));
  // 기념품 도착 장면은 여기서 보지 않는다. 마당보다 먼저 적는다
  await t.a.goto("/more");
  await skipKeepsake(t.a);
  await t.a.goto(YARD);
  await closeReveal(t.a);
  await expect(tree(t.a)).toBeVisible();
  await expect.poll(record.count).toBe(1);
  return async () => {
    const appeared = await watch(t.a, {
      "로그인 시트": only("휴대폰 번호로 로그인"),
      로그인했어요: only(LOGGED_IN),
      "계정이 바뀜": only(CHANGED),
      "다시 시도": "다시 시도",
      "실패 글": "못했어요",
    });
    const refused = t.a.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.endsWith("/reveal-seen") &&
        r.status() === 401,
    );
    endSessionOnServer(t);
    record.release();
    await (await refused).finished();
    await settle(t.a, t.tracker);
    expect(appeared()).toEqual([]);
    await expect(phoneLogin(t.a)).toHaveCount(0);
    expect(await t.a.evaluate(() => location.pathname)).toBe(YARD);
    t.world.special.delete(SEEN);
  };
}
/** 나간 남기기의 계정 */
const leftBy = (seen: { writes: { key: string; account?: string }[] }) =>
  seen.writes.filter((w) => w.key.endsWith("/answers")).map((w) => w.account);
const firstVisit = { ...season, revealed: true, seen: [B] };

for (const when of ["before_the_401", "after_the_login"] as const) {
  test(`answer_is_left_once_by_the_same_account_that_logged_in_elsewhere_after_the_reveal_record_met_401__written_${when}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, firstVisit);
    const refuse = await revealRecordMeets401(t);
    if (when === "before_the_401") await write(t.a, 1, BODY);
    await refuse();
    await loginElsewhere(t, A);
    await settle(t.a, t.tracker);
    if (when === "after_the_login") await write(t.a, 1, BODY);
    await expect(paper(t.a)).toHaveValue(BODY);
    expect(leftBy(seen), "저절로 남기지 않는다").toEqual([]);
    await skipKeepsake(t.a);
    await leaveButton(t.a).click();
    // 본 기록이 서버에 없으니 남긴 뒤 연출이 열리고, 닫으면 "남겼어요"다("일어난 일" 2)
    await closeReveal(t.a);
    await expect(toast(t.a, LEFT)).toBeVisible();
    await expect(paper(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    await expect(phoneLogin(t.a)).toHaveCount(0);
    expect(leftBy(seen)).toEqual([A.id]);
    expect(
      t.world.rows.filter((r) => r.body === BODY).map((r) => r.by.id),
    ).toEqual([A.id]);
    expect(seen.times(CHANGED)).toBe(0);
  });
}

test("answer_of_the_previous_account_is_not_sent_when_another_account_logs_in_elsewhere_after_the_reveal_record_met_401", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, firstVisit);
  const refuse = await revealRecordMeets401(t);
  await write(t.a, 1, BODY);
  await expect.poll(() => deviceText(t.a)).toContain(BODY);
  await refuse();
  await loginElsewhere(t, B);
  await expect(paper(t.a)).toHaveCount(0);
  await settle(t.a, t.tracker);
  expect(leftBy(seen)).toEqual([]);
  expect(await deviceText(t.a)).not.toContain(BODY);
  expect(seen.times(CHANGED)).toBe(0);
  // 지금 계정이 새로 쓴 글만 지금 계정의 답이 된다
  await skipKeepsake(t.a);
  await openWriter(t.a, 1);
  await expect(paper(t.a)).toHaveValue("");
  await paper(t.a).fill("지금 계정이 쓴 글");
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  await settle(t.a, t.tracker);
  expect(leftBy(seen)).toEqual([B.id]);
  expect(t.world.rows.map((r) => r.body)).not.toContain(BODY);
});

// ----- 기기에 남은 글 -----

const draftsOf = (p: Page): Promise<[string, string][]> =>
  p.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("draft:"))
      .map((k): [string, string] => [k, localStorage.getItem(k) ?? ""]),
  );
const putDrafts = (p: Page, all: [string, string][]) =>
  p.evaluate((list) => {
    for (const [k, v] of list) localStorage.setItem(k, v);
  }, all);

/** A와 B 모두 셋째 질문에 답이 있다. B의 답이 둘째 줄이라야 가짜 서버가 고치기를 받는다 */
const both = {
  ...rows,
  answers: [
    { q: 0, by: FRIEND, body: "친구가 남긴 답" },
    { q: 2, by: B, body: "지금 계정의 답" },
    { q: 2, by: A, body: "앞 계정의 답" },
  ],
};
async function openEditor(t: Tabs): Promise<void> {
  const sheet = await openSheet(t.a);
  await sheet
    .getByRole("button", { name: `${Q[2]}, 내 답 보기`, exact: true })
    .click();
  await myAnswerTextBox(t.a).click();
  await expect(paper(t.a)).toBeEditable();
}

for (const kind of ["new_answer", "edit"] as const) {
  test(`text_of_the_previous_account_left_on_the_device_is_not_shown_to_the_current_account__${kind}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, both);
    await openYard(t);
    await skipKeepsake(t.a);
    if (kind === "new_answer") await write(t.a, 1, BODY);
    else {
      await openEditor(t);
      await paper(t.a).fill(BODY);
    }
    await expect
      .poll(async () => JSON.stringify(await draftsOf(t.a)))
      .toContain(BODY);
    const left = await draftsOf(t.a);
    endSessionOnServer(t);
    await loginElsewhere(t, B);
    await expect(paper(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    // 지운 뒤에 다시 남은 A의 글(다른 탭이 늦게 저장함 등)
    await putDrafts(t.a, left);
    await skipKeepsake(t.a);
    if (kind === "new_answer") {
      const shown = await valuesOfPaper(t.a);
      await openWriter(t.a, 1);
      await expect(paper(t.a)).toHaveValue("");
      expect(await shown()).not.toContain(BODY);
      await paper(t.a).fill("지금 계정이 쓴 글");
      await leaveButton(t.a).click();
      await expect(toast(t.a, LEFT)).toBeVisible();
    } else {
      await openEditor(t);
      await expect(paper(t.a)).toHaveValue("지금 계정의 답");
      await paper(t.a).fill("지금 계정이 쓴 글");
      await saveButton(t.a).click();
      await expect.poll(() => t.world.rows[1]?.body).toBe("지금 계정이 쓴 글");
    }
    await settle(t.a, t.tracker);
    expect(seen.writes.map((w) => w.account)).toEqual([B.id]);
    expect(
      t.world.rows
        .filter((r) => r.body === "지금 계정이 쓴 글")
        .map((r) => r.by.id),
    ).toEqual([B.id]);
    expect(t.world.rows.map((r) => r.body)).not.toContain(BODY);
  });
}

test("text_without_an_owner_goes_on_after_the_login_and_is_left_by_the_current_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { ...season, loggedIn: null });
  await openYard(t);
  await write(t.a, 1, BODY);
  await expect
    .poll(async () => JSON.stringify(await draftsOf(t.a)))
    .toContain(BODY);
  await loginElsewhere(t, B);
  await settle(t.a, t.tracker);
  await closeWriter(t.a).click();
  await expect(paper(t.a)).toHaveCount(0);
  await skipKeepsake(t.a);
  const sheetOpen = await t.a.getByRole("dialog").count();
  if (sheetOpen === 0) await openSheet(t.a);
  await t.a
    .getByRole("dialog")
    .getByRole("button", { name: new RegExp(Q[1].slice(0, 10)) })
    .click();
  await expect(paper(t.a)).toHaveValue(BODY);
  await leaveButton(t.a).click();
  await expect(toast(t.a, LEFT)).toBeVisible();
  expect(seen.writes.map((w) => w.account)).toEqual([B.id]);
});

// ----- 글쓰기를 열 때 기기의 글(시험할 문장 45–50) -----

const OTHERS = "지금 계정이 쓰던 글이다";
const isCheck = (url: string) => new URL(url).pathname === "/auth/me";
type Kind = "new_answer" | "edit";
/** 열린 질문 시트에서 그 질문의 줄. 고치기는 A와 B 모두 답이 있는 셋째 질문이다 */
const row = (p: Page, kind: Kind) =>
  kind === "new_answer"
    ? yardSheet(p)
        .getByRole("button", { name: `${Q[1]}, 쓰기`, exact: true })
        .or(yardSheet(p).getByRole("button", { name: Q[1], exact: true }))
    : yardSheet(p).getByRole("button", { name: `${Q[2]}, 내 답 보기` });
/** 글을 쓸 수 있는 칸. 내 답 읽기의 글 칸은 아니다 */
const writable = (p: Page) => p.locator("textarea:not([readonly])");
/** 이 계정으로 확인된 뒤 열리는 글. 새 답은 비어 있고 내 답은 서버의 글이다 */
const clean = { new_answer: "", edit: "앞 계정의 답" } as const;
const SERVER_TEXT_OF_B = "지금 계정의 답";
const seasonFor = { new_answer: season, edit: both } as const;

/** 줄을 누르고, 내 답 읽기가 먼저 열리면 글 칸을 누른다. 세션 확인이 어느 누름에서 시작하는지는 정하지 않는다 */
async function openHere(p: Page, kind: Kind): Promise<void> {
  const checking = p
    .waitForRequest((r) => isCheck(r.url()))
    .then(
      () => "check",
      () => "none",
    );
  await row(p, kind).click();
  if (kind === "new_answer") return;
  const first = await Promise.race([
    checking,
    myAnswerTextBox(p)
      .waitFor()
      .then(() => "text"),
  ]);
  if (first === "text" && (await writable(p).count()) === 0)
    await myAnswerTextBox(p).click();
}
/** 내 답은 읽기로 열리고 서버의 글이다. 고치기도 서버의 글에서 시작한다(Q3-479c A) */
async function expectServerAnswer(p: Page, body: string): Promise<void> {
  await expect(myAnswerTextBox(p)).toHaveValue(body);
  await expect(writable(p)).toHaveCount(0);
  await expect.poll(() => deviceText(p)).not.toContain(OTHERS);
  await myAnswerTextBox(p).click();
  await expect(writable(p)).toBeEditable();
  await expect(writable(p)).toHaveValue(body);
}
/** 확인이 끝나 이 계정의 것으로 열린다: 새 답은 빈 글쓰기, 내 답은 서버의 글 */
async function expectOpensClean(p: Page, kind: Kind): Promise<void> {
  if (kind === "edit") return expectServerAnswer(p, clean.edit);
  await expect(writable(p)).toBeEditable();
  await expect(writable(p)).toHaveValue(clean.new_answer);
  await expect.poll(() => deviceText(p)).not.toContain(OTHERS);
}
/** B가 같은 질문을 다시 연다. 새 답이면 쓰던 글이 보이고, 내 답이면 서버의 글이며 남은 고치던 글은 이때 지운다 */
async function expectReopenedByItsOwner(p: Page, kind: Kind): Promise<void> {
  await skipKeepsake(p);
  await openSheet(p);
  await row(p, kind).click();
  if (kind === "edit") return expectServerAnswer(p, SERVER_TEXT_OF_B);
  await expect(writable(p)).toHaveValue(OTHERS);
}
const retry = (p: Page) =>
  p.getByRole("button", { name: /^다시 시도(하기)?$/ });

/** 지금부터 글 칸에 들어간 값을 모두 적는다. 잠깐 보였다 사라진 글도 남는다 */
async function valuesOfPaper(p: Page): Promise<() => Promise<string>> {
  await p.evaluate(() => {
    const w = window as unknown as { __values755: string[] };
    w.__values755 = [];
    const usual = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    );
    if (!usual?.set) throw new Error("textarea의 value가 없다");
    Object.defineProperty(HTMLTextAreaElement.prototype, "value", {
      ...usual,
      set(this: HTMLTextAreaElement, v: string) {
        w.__values755.push(v);
        usual.set?.call(this, v);
      },
    });
  });
  return () =>
    p.evaluate(() =>
      JSON.stringify([
        (window as unknown as { __values755: string[] }).__values755,
        document.body.innerText,
      ]),
    );
}

/** 이 탭은 A로 알고, 같은 질문의 기기 글은 B가 쓴 것이다. 쿠키는 B다. 질문 시트까지 연다 */
async function staleTabWithTextOfB(t: Tabs, kind: Kind) {
  await openYard(t);
  await skipKeepsake(t.a);
  t.world.become(B);
  await t.b.goto(YARD);
  await expect(tree(t.b)).toBeVisible();
  await skipKeepsake(t.b);
  if (kind === "new_answer") await openWriter(t.b, 1);
  else {
    await openSheet(t.b);
    await openHere(t.b, kind);
  }
  await writable(t.b).fill(OTHERS);
  await expect.poll(() => deviceText(t.b)).toContain(OTHERS);
  await t.b.goto("about:blank");
  await t.a.bringToFront();
  await openSheet(t.a);
  return valuesOfPaper(t.a);
}

for (const kind of ["new_answer", "edit"] as const) {
  test(`text_of_the_real_account_stays_on_the_device_when_a_stale_tab_opens_the_writer__${kind}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, seasonFor[kind]);
    const shown = await staleTabWithTextOfB(t, kind);
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    await openHere(t.a, kind);
    await check.arrived;
    await letFramesPass(t.a);
    expect(await shown()).not.toContain(OTHERS);
    expect(await deviceText(t.a)).toContain(OTHERS);
    check.release();
    await expect(yardSheet(t.a)).toHaveCount(0);
    await settle(t.a, t.tracker);
    await expect(tree(t.a)).toBeVisible();
    await expect(writable(t.a)).toHaveCount(0);
    expect(await shown()).not.toContain(OTHERS);
    expect(await deviceText(t.a)).toContain(OTHERS);
    expect(seen.writes).toEqual([]);
    await expectReopenedByItsOwner(t.a, kind);
    if (kind === "edit") expect(await shown()).not.toContain(OTHERS);
    // 글을 쓰던 탭을 다시 열어도 그대로다
    await t.b.goto(YARD);
    await expect(tree(t.b)).toBeVisible();
    await expectReopenedByItsOwner(t.b, kind);
    expect(seen.writes).toEqual([]);
  });

  test(`text_of_another_account_is_dropped_only_after_the_check_confirms_this_account__${kind}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, seasonFor[kind]);
    const shown = await staleTabWithTextOfB(t, kind);
    t.world.become(A);
    const check = holdNext(t.world.api, "GET /auth/me", { page: t.a });
    await openHere(t.a, kind);
    await check.arrived;
    await letFramesPass(t.a);
    await expect(writable(t.a)).toHaveCount(0);
    expect(await deviceText(t.a)).toContain(OTHERS);
    check.release();
    await expectOpensClean(t.a, kind);
    expect(await shown()).not.toContain(OTHERS);
    expect(seen.writes).toEqual([]);
  });

  test(`text_of_another_account_stays_on_the_device_when_the_check_says_logged_out__${kind}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, seasonFor[kind]);
    const shown = await staleTabWithTextOfB(t, kind);
    endSessionOnServer(t);
    const refused = t.a.waitForResponse(
      (r) => isCheck(r.url()) && r.status() === 401,
    );
    await openHere(t.a, kind);
    await (await refused).finished();
    await settle(t.a, t.tracker);
    await expect(writable(t.a)).toHaveCount(0);
    expect(await shown()).not.toContain(OTHERS);
    expect(await deviceText(t.a)).toContain(OTHERS);
    expect(seen.writes).toEqual([]);
  });

  test(`text_of_another_account_stays_on_the_device_when_the_check_fails_and_retry_decides__${kind}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, seasonFor[kind]);
    const shown = await staleTabWithTextOfB(t, kind);
    t.world.become(A);
    const usual = t.world.api.overrides.get("GET /auth/me");
    if (!usual) throw new Error("GET /auth/me 응답이 없다");
    t.world.api.on("GET /auth/me", () => ({
      status: 503,
      body: { error: "unavailable" },
    }));
    await openHere(t.a, kind);
    await expect(retry(t.a)).toBeVisible();
    await expect(writable(t.a)).toHaveCount(0);
    expect(await shown()).not.toContain(OTHERS);
    expect(await deviceText(t.a)).toContain(OTHERS);
    t.world.api.on("GET /auth/me", usual);
    await retry(t.a).click();
    await expectOpensClean(t.a, kind);
    expect(await shown()).not.toContain(OTHERS);
    expect(seen.writes).toEqual([]);
  });
}

// 49의 "확인 전에 글이 보인다"는 지금 동작의 기록이라 단언하지 않는다(#854에서 다시 본다). 확인된 뒤만 본다.
// 첫 확인이 멈춘 동안에는 마당이 그려지지 않아 글쓰기를 열 수 없다. 그래서 첫 확인이 실패한 마당에서 본다.
for (const how of ["by_a_login_elsewhere", "by_the_press"] as const) {
  for (const [who, name] of [
    [
      A,
      "own_text_opened_before_the_account_is_known_stays_when_it_is_confirmed",
    ],
    [
      B,
      "text_opened_before_the_account_is_known_closes_when_another_account_is_confirmed",
    ],
  ] as const) {
    test(`${name}__${how}`, async ({ context, seen }) => {
      const t = await openTabs(context, season);
      await openYard(t);
      await skipKeepsake(t.a);
      await write(t.a, 1, BODY);
      await expect.poll(() => deviceText(t.a)).toContain(BODY);
      await t.a.goto("about:blank");
      if (how === "by_the_press") t.world.become(who);
      else endSessionOnServer(t);
      const usual = t.world.api.overrides.get("GET /auth/me");
      if (!usual) throw new Error("GET /auth/me 응답이 없다");
      t.world.api.on("GET /auth/me", () => ({
        status: 503,
        body: { error: "unavailable" },
      }));
      await t.a.goto(YARD);
      await expect(tree(t.a)).toBeVisible();
      await openWriter(t.a, 1);
      const kept = who === A && how === "by_a_login_elsewhere";
      const more = kept ? BODY : `${BODY} 이어 쓴다`;
      if (!kept) await paper(t.a).fill(more);
      await settle(t.a, t.tracker);
      t.world.api.on("GET /auth/me", usual);
      if (how === "by_the_press") await leaveButton(t.a).click();
      else await loginElsewhere(t, who);
      if (who === B) {
        await expect(paper(t.a)).toHaveCount(0);
        await settle(t.a, t.tracker);
        // 다른 탭의 로그인을 안 때는 보기만 하는 질문 시트가 남는다(시험할 문장 15). 누른 때는 모두 닫힌다
        if (how === "by_the_press")
          await expectNothingOfThePrevious(t.a, seen, {
            toast: 1,
            gone: [BODY],
          });
        else expect(seen.times(CHANGED)).toBe(0);
        expect(await t.a.evaluate(() => document.body.innerText)).not.toContain(
          BODY,
        );
        expect(await deviceText(t.a)).not.toContain(BODY);
        expect(seen.writes).toEqual([]);
        expect(t.world.rows.map((r) => r.body)).not.toContain(more);
        return;
      }
      if (how === "by_the_press") {
        await expect(toast(t.a, LEFT)).toBeVisible();
        expect(seen.writes.map((w) => w.account)).toEqual([A.id]);
        return;
      }
      await settle(t.a, t.tracker);
      await expect(paper(t.a)).toHaveValue(more);
      expect(seen.writes).toEqual([]);
    });
  }
}
