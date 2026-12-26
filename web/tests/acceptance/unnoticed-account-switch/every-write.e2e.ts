// 로그인이 필요한 쓰기는 모두 X-Account에 화면을 연 계정을 싣는다(계약 auth.md "요청한 계정 확인", login-change-754.md "싣는 계정"). 예외는 /auth/*와 /client-reports다.
// 표(ROWS)의 줄마다 세 때를 본다: 평소, 다른 계정이 된 것을 안 뒤, 로그아웃이 확인된 뒤.
import { readFileSync } from "node:fs";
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

// 새 쓰기가 계약에 생기면 이 시험이 실패한다. 그때 screens.ts에 줄을 더한다.
test("every_write_of_the_contract_that_needs_login_has_a_row", () => {
  const spec = JSON.parse(
    readFileSync(
      new URL("../../../src/lib/api/openapi.json", import.meta.url),
      "utf8",
    ),
  ) as { paths: Record<string, Record<string, unknown>> };
  const writes = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.keys(methods)
      .map((m) => m.toUpperCase())
      .filter((m) => isAccountWrite(m, path))
      .map((m) => `${m} ${path}`),
  );
  // 카카오 확인은 페이지를 떠났다 돌아온다. delete-by-kakao.e2e.ts가 본다
  const covered = new Set([...ROWS.map((r) => r.key), "POST /me/delete/kakao"]);
  expect(writes.length).toBeGreaterThan(0);
  expect(writes.filter((w) => !covered.has(w))).toEqual([]);
});
