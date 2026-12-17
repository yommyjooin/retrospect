// 더보기를 따라가는 공용 손잡이. 셀렉터는 역할·접근 가능한 이름·글만 쓴다.
// 닉네임 바꾸기 화면(/more/nickname, #283)은 #487(12-17 대표 결정)로 프로필 수정(/more/profile) 한 화면에 합쳐졌다.
// 프로필 수정의 손잡이는 ../face-change/helpers.ts에 있다. 이 파일에는 다른 폴더(more-logout, account-delete, more-linked-login, history-entries)가
// 함께 쓰는 것만 남겼다.
import { expect, type Locator, type Page } from "@playwright/test";
import type { FakeApi } from "./fake-api";

export const MORE_PATH = "/more";
/** 프로필 수정 화면(flows 12-more.md "프로필 수정 화면 순서", #487 12-17) */
export const PROFILE_PATH = "/more/profile";

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** 앞뒤 공백 말고는 글이 정확히 이것 */
export const exactly = (t: string) => new RegExp(`^\\s*${escapeRe(t)}\\s*$`);

// --- 정한 문구 ---
export const COPY = {
  rowLabel: "닉네임", // nickname-change-copy.md 1(짓기 전 줄, 그대로)
  rowUnset: "정하기", // 1
  rowAriaUnset: "닉네임, 정하기", // 1
  /** 더보기 프로필 덩어리 링크(face-change-copy.md 6절, #487 12-17) */
  profileAria: (n: string) => `프로필 수정, 닉네임 ${n}`,
} as const;

/** 닉네임 짓기(4-B) 화면 제목(flows 04-login.md 4절 4, 12-06 9차)과 주 버튼 */
export const NAMING_TITLE = "닉네임을 지어 주세요";
export const START_WITH_NAME = "이 이름으로 시작하기";

/**
 * 더보기 맨 위 프로필 입구: 닉네임이 있으면 덩어리 링크 "프로필 수정, 닉네임 {닉네임}"(고칠 것 있음),
 * 짓기 전이면 줄 "닉네임, 정하기"(button 또는 link).
 * 고칠 것 없음(두 변경권 모두 0)·불러오는 중에는 링크가 없다(flows 12-more.md "프로필 덩어리").
 */
export const nicknameRow = (p: Page): Locator =>
  p
    .getByRole("link", { name: /^프로필 수정, 닉네임 / })
    .or(p.getByRole("button", { name: /^닉네임/ }))
    .or(p.getByRole("link", { name: /^닉네임/ }));
/** 더보기 맨 아래 "계정 삭제" 링크 */
export const accountDeleteLink = (p: Page) =>
  p.getByRole("link", { name: "계정 삭제", exact: true });

export async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => document.body.innerText);
}

export const pathname = (p: Page) => new URL(p.url()).pathname;

/**
 * 브라우저 시계를 지금에서 멈춘다(그 뒤로는 runFor로만 흐른다). 시계는 fake-api가 NOW로 install해 두었고 실제 시간만큼 흐른다.
 * 지금을 읽은 뒤 pauseAt이 닿기까지도 시계가 흘러서, 읽은 값이 이미 지난 때가 될 수 있다(#367, "Cannot fast-forward to the past").
 * pauseAt은 먼저 멈춘 뒤 앞으로 감는다. 그래서 그 오류가 나면 시계는 이미 멈춰 있다. 멈춘 지금을 다시 읽어 그 자리에 둔다(0ms 감기).
 */
export async function pauseClock(page: Page): Promise<void> {
  const t = await page.evaluate(() => Date.now());
  try {
    await page.clock.pauseAt(t + 1);
  } catch (e) {
    if (!String(e).includes("Cannot fast-forward to the past")) throw e;
    const paused = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(paused);
  }
}

/** 조금 기다려도 요청 수가 그대로인지 본다(자동으로 보내지 않음) */
export async function expectNoMoreCalls(
  page: Page,
  api: FakeApi,
  key: string,
  n: number,
  ms = 1500,
): Promise<void> {
  await page.waitForTimeout(ms);
  expect(api.callsTo(key), `${key} 요청 수`).toHaveLength(n);
}
