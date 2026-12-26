// 이 탭이 "다른 탭에서 계정이 바뀜"을 모르는 순간(#755)의 손잡이.
// 가짜 서버는 ../login-change의 World다: 요청의 계정은 요청이 도착한 때의 쿠키(world.account)로 정한다. 본문이나 머리말에 계정은 없다(계약 auth "웹 세션").
import { expect } from "@playwright/test";
import {
  holdNext,
  loginByPhone,
  otpField,
  pathname,
  phoneField,
  phoneLogin,
  requestCode,
  settle,
} from "../auth-late-check/helpers";
import {
  endSessionOnServer,
  type Account,
  type Tabs,
} from "../login-change/helpers";

/**
 * 이 탭이 모르는 까닭.
 * - notice_lost: 쿠키만 바뀌고 알림이 끝내 오지 않는다(흉내. Chromium에서는 만들지 못했다, README "브라우저 측정")
 * - notice_not_sent_yet: 다른 탭이 로그인했지만 자기 프로필을 읽는 중이라 아직 알리지 않았다
 * - recheck_running: 알림은 왔고 이 탭의 GET /auth/me가 아직 답을 받지 못했다
 * 뒤의 둘은 앞 세션이 서버에서 먼저 끝난 때다(30일 만료 등). 이 탭은 로그아웃 알림을 받은 적이 없다.
 */
export type Order = "notice_lost" | "notice_not_sent_yet" | "recheck_running";

/** 이 브라우저의 쿠키가 who의 것이 된다. 이 탭은 모른다. 돌려준 함수는 멈춘 것을 풀고 이 탭이 조용해질 때까지 기다린다 */
export async function switchUnnoticed(
  t: Tabs,
  who: Account,
  order: Order,
): Promise<() => Promise<void>> {
  const { world, a, b, tracker } = t;
  if (order === "notice_lost") {
    world.become(who);
    return () => settle(a, tracker);
  }
  endSessionOnServer(t);
  world.next = who;
  await b.goto("/");
  await expect(phoneLogin(b)).toBeVisible();
  const held =
    order === "recheck_running"
      ? holdNext(world.api, "GET /auth/me", { page: a })
      : holdNext(world.api, "GET /me/profile", { page: b });
  if (order === "recheck_running") await loginByPhone(b);
  else {
    await b.bringToFront();
    await phoneLogin(b).click();
    await phoneField(b).fill("01012345678");
    await requestCode(b).click();
    await otpField(b).fill("123456");
  }
  await held.arrived;
  expect(world.account?.id).toBe(who.id);
  await a.bringToFront();
  return async () => {
    const followed = a.waitForResponse(
      (r) => new URL(r.url()).pathname === "/auth/me",
    );
    held.release();
    await (await followed).finished();
    await expect.poll(() => pathname(b)).toBe("/seasons");
    await settle(a, tracker);
  };
}

export interface Write {
  /** 요청이 도착한 때의 쿠키 계정 */
  by: string | undefined;
  body: unknown;
}

/** key 요청마다 도착한 때의 계정을 적는다. reply가 없으면 평소 응답 */
export function recordWrites(
  { world }: Tabs,
  key: string,
  reply?: (body: unknown) => { status: number; body: unknown },
): Write[] {
  const writes: Write[] = [];
  const usual = world.api.overrides.get(key);
  world.api.on(key, (call, api) => {
    writes.push({ by: world.account?.id, body: call.body });
    return reply?.(call.body) ?? usual?.(call, api);
  });
  return writes;
}
