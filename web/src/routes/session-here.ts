// 세션 확인을 기다린 화면이 아직 그 화면인지 알려 준다(#598 계약 11, web-client-auth.md 2-2).
// 기다리는 사이 다른 탭 로그아웃으로 화면이 바뀌었으면 false: 그 화면은 늦은 확인 결과로 이동하거나 시트를 열지 않는다.
// 기다림 자체는 화면이 `await checkSession()`으로 직접 한다(도우미가 await를 더하면 마이크로태스크가 늘어
// 목록 복귀 때 스크롤 복원이 먼저 일어난다).
import { untrack } from "svelte";
import { page } from "$app/state";

/**
 * 부르는 때의 주소를 기억하고, 나중에 "아직 이 주소인가"를 돌려주는 함수를 준다.
 * 주소 읽기는 `untrack`: 화면의 `$effect`가 주소를 따라가 다시 돌면 안 된다(이 탭의 로그아웃 토스트가 지워진다).
 * 쓰는 법: `const here = stayingHere(); await checkSession(); if (!here()) return;`
 */
export function stayingHere(): () => boolean {
  const path = untrack(() => page.url.pathname);
  return () => untrack(() => page.url.pathname) === path;
}
