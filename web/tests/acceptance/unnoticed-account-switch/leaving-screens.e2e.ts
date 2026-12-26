// 다른 계정이 된 것을 안 화면이 시즌 탭으로 나가는 동안(web-client-auth.md 2-4 "안 순간 문을 닫는다", Q1-755a A).
// 시즌 탭의 코드를 아직 받지 못한 느린 연결을 만든다: 그 사이 앞 화면이 남아 있으면 사람이 보고 누를 수 있다.
import type { Page } from "@playwright/test";
import {
  clientNavigate,
  loginByPhone,
  pathname,
  settle,
  trackApi,
} from "../auth-late-check/helpers";
import { API_ORIGIN } from "../flow-04/fake-api";
import {
  STEP1,
  STEP2,
  STEP3,
  createButton,
  linkCard,
  manageRow,
  next,
  seasonNameField,
  setCard,
  stepHeading,
  toStep3,
  toStep4,
} from "../flow-04/helpers";
import { letFramesPass } from "../invite-card/card-device";
import {
  A,
  B,
  Q,
  YARD,
  endSessionOnServer,
  loginElsewhere,
  openTabs,
  type Tabs,
} from "../login-change/helpers";
import {
  CHANGED,
  changedToast,
  deviceText,
  expect,
  expectNothingOfThePrevious,
  test,
} from "./helpers";
import { ROWS } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

/** 지금부터 이 탭이 받는 앱 코드(js)를 붙잡는다. 돌려준 함수가 모두 푼다 */
async function holdScripts(page: Page): Promise<() => void> {
  const waiting: (() => void)[] = [];
  let open = false;
  await page.route(/\/_app\/.*\.js/, async (route) => {
    if (!open) await new Promise<void>((go) => waiting.push(go));
    await route.continue();
  });
  return () => {
    open = true;
    for (const go of waiting) go();
  };
}

/** 이 화면에만 있는 줄: 여섯 글자가 넘는 글과 입력칸 값. 짧은 이름("시즌 관리", 탭 이름)과 문서 제목을 읽어 주는 글은 불러오는 중에도 있다 */
const linesOf = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.body.innerText.split("\n"),
      ...Array.from(
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          "input, textarea",
        ),
        (el) => el.value,
      ),
    ]
      .map((x) => x.trim())
      .filter((x) => x.length > 6 && !x.endsWith("· Retrospect")),
  );
async function expectNoneOf(page: Page, lines: string[]): Promise<void> {
  expect(lines.length).toBeGreaterThan(0);
  await expect
    .poll(async () => (await linesOf(page)).filter((x) => lines.includes(x)))
    .toEqual([]);
}

// ----- 다른 탭의 알림으로 앎 -----

/** 두 계정이 받는 자료가 모두 다르다: 닉네임, 변경권, 지울 답 수 */
function serveOwnData(t: Tabs): void {
  const { api } = t.world;
  const isB = () => t.world.account?.id === B.id;
  api.on("GET /me/profile", () =>
    t.world.account === null
      ? undefined
      : {
          status: 200,
          body: {
            nickname: t.world.account.nickname,
            icon: t.world.account.icon,
            nickname_changeable: !isB(),
            icon_changeable: !isB(),
          },
        },
  );
  api.on("GET /me/delete/preview", () =>
    t.world.account === null
      ? undefined
      : {
          status: 200,
          body: {
            answer_count: isB() ? 7 : 3,
            seasons_to_delete: [],
            seasons_to_keep: [],
          },
        },
  );
}

/** 시즌 탭의 코드를 기다리는 채로 B가 된 것을 알았다. 새 계정의 프로필은 이미 왔다 */
async function learnWhileLoading(t: Tabs): Promise<() => void> {
  const release = await holdScripts(t.a);
  endSessionOnServer(t);
  await loginElsewhere(t, B);
  await expect.poll(() => t.tracker.inFlight()).toBe(0);
  await letFramesPass(t.a);
  return release;
}

for (const [id, path, content] of [
  ["profile_edit", "/more/profile", "프로필 수정"],
  ["account_delete", "/more/delete", "계정을 지우기 전에 확인해 주세요"],
  ["season_manage", `${YARD}/manage`, Q[0]],
  ["season_create", "/seasons/new", STEP1],
] as const) {
  test(`screen_that_leaves_is_closed_at_once_and_asks_nothing_for_the_current_account__${id}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: A, owner: A });
    serveOwnData(t);
    await t.a.goto(path);
    await expect(t.a.getByText(content).first()).toBeVisible();
    await settle(t.a, t.tracker);
    const asked: string[] = [];
    t.a.on("request", (r) => {
      const url = new URL(r.url());
      if (url.origin === API_ORIGIN)
        asked.push(`${r.method()} ${url.pathname}`);
    });
    const lines = await linesOf(t.a);
    const release = await learnWhileLoading(t);
    await expectNoneOf(t.a, lines);
    await expect(t.a.getByText(content)).toHaveCount(0);
    expect(
      asked.filter((k) => k !== "GET /auth/me" && k !== "GET /me/profile"),
    ).toEqual([]);
    release();
    await expect.poll(() => pathname(t.a)).toBe("/seasons");
    await settle(t.a, t.tracker);
    await expectNothingOfThePrevious(t.a, seen, { toast: 0 });
  });
}

// ----- 거절로 앎: 화면마다 -----

for (const id of [
  "diary_edit",
  "diary_comment",
  "azit_comment",
  "profile_nickname",
  "create_season",
  "manage_title",
  "azit_bubbles",
  "delete_send_code",
]) {
  test(`refused_screen_is_closed_at_once_while_the_season_tab_loads__${id}`, async ({
    page,
    context,
    seen,
  }) => {
    const row = ROWS.find((r) => r.id === id);
    if (!row) throw new Error(`${id} 줄이 없다`);
    const r = await row.open(page, context);
    const tracker = trackApi(page);
    const lines = await linesOf(page);
    const release = await holdScripts(page);
    const from = seen.writes.length;
    r.switchAccount();
    const checked = page.waitForResponse(
      (x) => new URL(x.url()).pathname === "/auth/me",
    );
    await r.press();
    await (await checked).finished();
    await expect.poll(() => tracker.inFlight()).toBe(0);
    await letFramesPass(page);
    await expectNoneOf(page, lines);
    release();
    await expect.poll(() => pathname(page)).toBe("/seasons");
    await expect(changedToast(page)).toBeVisible();
    await settle(page, tracker);
    expect(seen.writes.slice(from)).toHaveLength(1);
  });
}

// ----- 그 사이 누름 -----

const TITLE_OF_A = "앞 계정이 지은 이름";

test("season_being_made_by_the_previous_account_is_never_created_for_the_current_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { loggedIn: A });
  await toStep4(t.a, TITLE_OF_A);
  await linkCard(t.a).click();
  await expect(createButton(t.a)).toBeEnabled();
  await settle(t.a, t.tracker);
  const release = await learnWhileLoading(t);
  // 단추가 아직 있으면 사람이 누를 수 있다
  if ((await createButton(t.a).count()) > 0) await createButton(t.a).click();
  await letFramesPass(t.a);
  expect(seen.writes).toEqual([]);
  release();
  await expect.poll(() => pathname(t.a)).toBe("/seasons");
  await settle(t.a, t.tracker);
  expect(seen.writes).toEqual([]);
});

test("season_name_typed_by_the_previous_account_is_never_saved_as_the_current_account", async ({
  context,
  seen,
}) => {
  const t = await openTabs(context, { loggedIn: A, owner: A });
  await t.a.goto(`${YARD}/manage`);
  await manageRow(t.a, "시즌 이름").click();
  await t.a.getByRole("dialog").getByRole("textbox").fill(TITLE_OF_A);
  const save = t.a
    .getByRole("dialog")
    .getByRole("button", { name: "저장", exact: true });
  await expect(save).toBeEnabled();
  await settle(t.a, t.tracker);
  const release = await learnWhileLoading(t);
  if ((await save.count()) > 0) await save.click();
  await letFramesPass(t.a);
  expect(seen.writes).toEqual([]);
  release();
  await expect.poll(() => pathname(t.a)).toBe("/seasons");
  await settle(t.a, t.tracker);
  expect(seen.writes).toEqual([]);
});

test("season_making_opened_by_the_current_account_has_nothing_typed_by_the_previous_one", async ({
  context,
}) => {
  const t = await openTabs(context, { loggedIn: A });
  await toStep4(t.a, TITLE_OF_A);
  await settle(t.a, t.tracker);
  endSessionOnServer(t);
  await loginElsewhere(t, B);
  await expect.poll(() => pathname(t.a)).toBe("/seasons");
  await settle(t.a, t.tracker);
  expect(await deviceText(t.a)).not.toContain(TITLE_OF_A);
  await clientNavigate(t.a, "/seasons/new", t.tracker);
  await expect(stepHeading(t.a, STEP1)).toBeVisible();
  await setCard(t.a, "연말 회고").click();
  await next(t.a).click();
  await expect(stepHeading(t.a, STEP2)).toBeVisible();
  await next(t.a).click();
  await expect(stepHeading(t.a, STEP3)).toBeVisible();
  // 이름 칸에는 세트가 준 기본 이름이 있다
  await expect(seasonNameField(t.a)).toHaveValue(/회고/);
  await expect(seasonNameField(t.a)).not.toHaveValue(TITLE_OF_A);
});

// ----- 같은 계정으로 다시 확인됨: 아무것도 닫거나 지우지 않는다 -----

/** 이 탭이 같은 계정 A를 다시 확인한다. interrupted면 첫 확인이 끊긴 뒤에 다시 확인한다 */
async function confirmSameAccount(
  t: Tabs,
  how: "at_once" | "after_an_interrupted_check",
): Promise<void> {
  if (how === "after_an_interrupted_check") {
    const url = `${API_ORIGIN}/auth/me`;
    await t.a.route(url, (route) => route.abort("internetdisconnected"));
    const failed = t.a.waitForEvent("requestfailed", (r) => r.url() === url);
    endSessionOnServer(t);
    t.world.next = A;
    await t.b.goto("/");
    await loginByPhone(t.b);
    await failed;
    await t.a.bringToFront();
    await settle(t.a, t.tracker);
    await t.a.unroute(url);
  }
  endSessionOnServer(t);
  await loginElsewhere(t, A);
  await settle(t.a, t.tracker);
}

for (const how of ["at_once", "after_an_interrupted_check"] as const) {
  test(`season_being_made_stays_when_the_same_account_is_confirmed_again__${how}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: A });
    await toStep3(t.a);
    await seasonNameField(t.a).fill(TITLE_OF_A);
    await settle(t.a, t.tracker);
    await confirmSameAccount(t, how);
    expect(pathname(t.a)).toBe("/seasons/new");
    await expect(stepHeading(t.a, STEP3)).toBeVisible();
    await expect(seasonNameField(t.a)).toHaveValue(TITLE_OF_A);
    await next(t.a).click();
    await linkCard(t.a).click();
    await expect(createButton(t.a)).toBeEnabled();
    expect(seen.times(CHANGED)).toBe(0);
  });

  test(`season_management_stays_when_the_same_account_is_confirmed_again__${how}`, async ({
    context,
    seen,
  }) => {
    const t = await openTabs(context, { loggedIn: A, owner: A });
    await t.a.goto(`${YARD}/manage`);
    await manageRow(t.a, "시즌 이름").click();
    const name = t.a.getByRole("dialog").getByRole("textbox");
    await name.fill(TITLE_OF_A);
    await settle(t.a, t.tracker);
    await confirmSameAccount(t, how);
    expect(pathname(t.a)).toBe(`${YARD}/manage`);
    await expect(name).toHaveValue(TITLE_OF_A);
    await t.a
      .getByRole("dialog")
      .getByRole("button", { name: "저장", exact: true })
      .click();
    await expect.poll(() => seen.writes.map((w) => w.account)).toEqual([A.id]);
    expect(seen.times(CHANGED)).toBe(0);
  });
}
