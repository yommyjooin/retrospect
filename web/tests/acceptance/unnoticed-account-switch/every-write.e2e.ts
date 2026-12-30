// 로그인이 필요한 쓰기는 모두 X-Account에 화면을 연 계정을 싣는다(계약 auth.md "요청한 계정 확인", login-change-754.md "싣는 계정"). 예외는 /auth/*와 /client-reports다.
// 표(ROWS)의 줄마다 세 때를 본다: 평소, 다른 계정이 된 것을 안 뒤, 로그아웃이 확인된 뒤.
import { readFileSync, readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { settle, trackApi } from "../auth-late-check/helpers";
import { letFramesPass } from "../invite-card/card-device";
import { isAccountWrite } from "../x-account";
import { expect, holdScripts, test } from "./helpers";
import { ROWS, type Ready } from "./screens";

test.use({ timezoneId: "Asia/Seoul", locale: "ko-KR" });

const pattern = (key: string) =>
  new RegExp(`^${key.replace(/\{[^}]+\}/g, "[^/]+")}$`);

for (const row of ROWS) {
  test(`write_carries_the_account_that_opened_the_screen__${row.id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await row.open(page, context);
    const account = r.session.userId;
    const from = row.id === "yard_reveal_seen" ? 0 : seen.writes.length;
    await r.press();
    const sent = () =>
      seen.writes.slice(from).filter((w) => pattern(row.key).test(w.key));
    await expect.poll(() => sent().length).toBeGreaterThan(0);
    expect(sent()[0]?.account).toBe(account);
  });
}

/** 이 탭의 요청이 모두 끝나고 화면이 그 결과를 그렸다. 붙잡은 앱 코드는 세지 않는다 */
async function answered(
  page: Page,
  tracker: ReturnType<typeof trackApi>,
): Promise<void> {
  await expect.poll(() => tracker.inFlight()).toBe(0);
  await letFramesPass(page);
}

/** 누른 단추가 아직 있고 누를 수 있으면 사람이 하듯 한 번 더 누른다. 없으면 아무 일도 아니다 */
async function pressAgainIfPossible(r: Ready): Promise<void> {
  r.page.setDefaultTimeout(1_000);
  await r.press().catch(() => undefined);
  r.page.setDefaultTimeout(0);
}

for (const row of ROWS) {
  test(`no_write_leaves_as_another_account_after_the_tab_learned_of_it__${row.id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await row.open(page, context);
    const opened = r.session.userId;
    const tracker = trackApi(r.page);
    const release = await holdScripts(r.page);
    r.switchAccount();
    const checked = r.page.waitForResponse(
      (x) => new URL(x.url()).pathname === "/auth/me",
    );
    await r.press();
    await (await checked).finished();
    await answered(r.page, tracker);
    await pressAgainIfPossible(r);
    await answered(r.page, tracker);
    release();
    await settle(r.page, tracker);
    expect(seen.writes.length).toBeGreaterThan(0);
    expect(seen.writes.filter((w) => w.account !== opened)).toEqual([]);
  });

  test(`no_write_leaves_after_the_logout_was_confirmed__${row.id}`, async ({
    page,
    context,
    seen,
  }) => {
    const r = await row.open(page, context);
    const opened = r.session.userId;
    const tracker = trackApi(r.page);
    const release = await holdScripts(r.page);
    r.endSession();
    const refused = r.page.waitForResponse((x) => x.status() === 401);
    await r.press();
    await (await refused).finished();
    await answered(r.page, tracker);
    const from = seen.writes.length;
    // 쿠키는 이미 다른 계정의 것이다. 이 탭은 로그아웃만 안다
    r.switchAccount();
    await pressAgainIfPossible(r);
    await answered(r.page, tracker);
    expect(seen.writes.slice(from)).toEqual([]);
    release();
    await settle(r.page, tracker);
    expect(seen.writes.filter((w) => w.account !== opened)).toEqual([]);
  });
}

/**
 * 계약에는 있지만 웹이 아직 부르지 않는 쓰기(알림 #872: 서버가 먼저 나갔다). 화면이 없어 ROWS에 줄을 만들 수 없다.
 * 웹이 하나라도 부르면 아래 `..._is_not_called_by_the_web_yet`가 실패한다. 그때 screens.ts의 ROWS에 줄을 더하고 여기서 뺀다.
 * 다른 까닭으로 여기에 이름을 더하지 않는다.
 */
const NOT_CALLED_YET = [
  "POST /answers/{answer_id}/comments/seen",
  "POST /me/notices/clear",
  "POST /me/notices/dismiss",
  "POST /me/notices/opened",
  "POST /me/notices/restore",
] as const;

const SRC = new URL("../../../src/", import.meta.url);

/** 계약의 로그인이 필요한 쓰기 모두 "METHOD /path" */
function contractWrites(): string[] {
  const spec = JSON.parse(
    readFileSync(new URL("lib/api/openapi.json", SRC), "utf8"),
  ) as { paths: Record<string, Record<string, unknown>> };
  return Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.keys(methods)
      .map((m) => m.toUpperCase())
      .filter((m) => isAccountWrite(m, path))
      .map((m) => `${m} ${path}`),
  );
}

/**
 * 코드에 문자열로 적힌 이 경로. 인자 자리는 `{answer_id}`(계약 이름), `${id}`(끼운 값), `:id`(모의 API)를 모두 받고,
 * 첫 칸 밖의 칸은 끼운 값이어도 받는다(`/me/notices/${what}`).
 */
function pathInCode(path: string): RegExp {
  const filled = String.raw`\$\{[^}]+\}`;
  const parts = path
    .split("/")
    .slice(1)
    .map((part, i) => {
      if (part.startsWith("{")) return String.raw`(?:\{[^}]+\}|${filled}|:\w+)`;
      return i === 0 ? part : `(?:${part}|${filled})`;
    });
  return new RegExp(`["'\`}]/${parts.join("/")}["'\`?]`);
}

/** web/src의 코드 파일. 서버가 만든 계약과 타입은 뺀다 */
function sourceFiles(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
    (f) =>
      /\.(?:ts|js|svelte)$/.test(f) &&
      f.replaceAll("\\", "/") !== "lib/api/schema.d.ts",
  );
}

// 새 쓰기가 계약에 생기면 이 시험이 실패한다. 그때 screens.ts에 줄을 더한다.
test("every_write_of_the_contract_that_needs_login_has_a_row", () => {
  const writes = contractWrites();
  // 카카오 확인은 페이지를 떠났다 돌아온다. delete-by-kakao.e2e.ts가 본다
  const covered = new Set<string>([
    ...ROWS.map((r) => r.key),
    "POST /me/delete/kakao",
    ...NOT_CALLED_YET,
  ]);
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.filter((w) => !covered.has(w))).toEqual([]);
});

test("a_write_without_a_row_is_in_the_contract_and_is_not_called_by_the_web_yet", () => {
  const writes = contractWrites();
  expect(
    NOT_CALLED_YET.filter((w) => !writes.includes(w)),
    "계약에 없는 이름. 목록에서 뺀다",
  ).toEqual([]);
  const rows = new Set<string>(ROWS.map((r) => r.key));
  expect(
    NOT_CALLED_YET.filter((w) => rows.has(w)),
    "줄이 생긴 쓰기. 목록에서 뺀다",
  ).toEqual([]);

  const files = sourceFiles().map((name) => ({
    name,
    code: readFileSync(new URL(name, SRC), "utf8"),
  }));
  const callers = (write: string) => {
    const path = pathInCode(write.slice(write.indexOf(" ") + 1));
    return files.filter((f) => path.test(f.code)).map((f) => f.name);
  };
  // 찾는 방법이 맞는지 이미 부르는 쓰기로 본다. 못 찾으면 아래 검사는 뜻이 없다
  expect(callers("POST /answers/{answer_id}/comments")).not.toEqual([]);
  expect(callers("POST /me/delete/otp")).not.toEqual([]);
  expect(
    NOT_CALLED_YET.flatMap((w) => callers(w).map((f) => `${w} ← ${f}`)),
    "웹이 부르기 시작했다. screens.ts의 ROWS에 줄을 더하고 NOT_CALLED_YET에서 뺀다",
  ).toEqual([]);
});
