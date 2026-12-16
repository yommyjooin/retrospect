// 한마디 인수 테스트의 시험 한마디. 답·사람은 흐름 03 기본 시즌(../flow-03/fake-api.ts standardSeeds) 그대로다.
// 기본 시즌: 털실(나) 질문 0·1, 가람 질문 0·1, 눈오리 질문 0·1, 하늘 질문 0·2, 다온 질문 1, 솔방울(주인, 답 없음).
// 본문에 숫자가 없다(개수 표시 검사가 본문에 걸리지 않게).
import { ME } from "../flow-03/fake-api";
import { COMMENT_LIMIT } from "./comment-rules";
import type { CommentSeed } from "./fake-comments";

/** 한마디를 다는 남의 답: 가람의 질문 0 답(질문별 넘겨보기에서 내 답 바로 다음 장) */
export const GARAM_Q0 = { by: "가람", q: 0 } as const;
/** 내 답: 털실의 질문 0 답(질문별 넘겨보기 첫 장) */
export const MY_Q0 = { by: ME, q: 0 } as const;

export const C = {
  skyOnGaram: "하늘이 가람에게 남긴 말, 어묵탕 냄새가 여기까지 나요",
  duckOnGaram: "눈오리도 같이 먹고 싶어요",
  meOnGaram: "털실이 가람 답에 남긴 한마디",
  garamOnMe: "가람이 털실 목도리에 남긴 한마디",
  skyOnMe: "하늘이 털실 목도리에 남긴 한마디",
  duckOnMe: "눈오리가 털실 목도리에 남긴 한마디",
  meOnMe: "털실이 자기 답에 덧붙인 한마디",
} as const;

/** 한마디가 쓴 날(서울): 12-25 23:59:59와 12-26 00:00:00(날짜 경계) */
export const AT_LATE_25 = "2026-12-25T14:59:59Z";
export const AT_EARLY_26 = "2026-12-25T15:00:00Z";
export const AT_NOON_26 = "2026-12-26T01:00:00Z";

/** 12-26 00:30 서울(내 답에 내가 쓴 한마디 자리: 하늘과 눈오리 사이) */
export const AT_HALF_PAST_26 = "2026-12-25T15:30:00Z";

/**
 * 가람 답에 남이 쓴 한마디 둘(내 것 없음). 넣는 순서는 일부러 화면 순서(최신순)와 다르다.
 * 쓴 순서: 하늘(12-25 23:59:59 서울) → 눈오리(12-26 00:00 서울). 화면(최신순): 눈오리 → 하늘
 */
export function othersOnGaram(): CommentSeed[] {
  return [
    { on: GARAM_Q0, by: "하늘", body: C.skyOnGaram, at: AT_LATE_25 },
    { on: GARAM_Q0, by: "눈오리", body: C.duckOnGaram, at: AT_EARLY_26 },
  ];
}

/** 가람 답에 하늘이 쓴 한마디 n개(목록이 카드 안에서 스크롤될 만큼). 본문 "하늘의 긴 목록 한마디 {가…}" */
export function manyOnGaram(n = 14): CommentSeed[] {
  const names = "가나다라마바사아자차카타파하".split("");
  return Array.from({ length: n }, (_, i) => ({
    on: GARAM_Q0,
    by: "하늘",
    body: `하늘의 긴 목록 한마디 ${names[i % names.length] ?? "끝"}${"가나"[Math.floor(i / names.length)] ?? ""}`,
    at: new Date(Date.parse(AT_LATE_25) - (n - i) * 60_000).toISOString(),
  }));
}

/** othersOnGaram + 내가 가람 답에 쓴 한마디(12-26 낮). hidden이면 가람이 숨겼다 */
export function withMineOnGaram(hidden = false): CommentSeed[] {
  return [...othersOnGaram(), { on: GARAM_Q0, by: ME, body: C.meOnGaram, at: AT_NOON_26, hidden }];
}

/** 가람 답에 내가 이미 상한(20개)만큼 씀 */
export function myLimitOnGaram(): CommentSeed[] {
  const names = "가나다라마바사아자차카타파하거너더러머버".split("");
  return Array.from({ length: COMMENT_LIMIT }, (_, i) => ({
    on: GARAM_Q0,
    by: ME,
    body: `털실의 한마디 ${names[i] ?? "끝"}`,
    at: new Date(Date.parse(AT_EARLY_26) + i * 60_000).toISOString(),
  }));
}

/**
 * 내 답에 남이 쓴 한마디 셋. 쓴 순서: 가람 → 하늘 → 눈오리. 화면(최신순): 눈오리 → 하늘 → 가람.
 * hiddenBy에 든 사람의 것은 내가 숨겼다
 */
export function onMyAnswer(hiddenBy: readonly string[] = []): CommentSeed[] {
  return [
    { on: MY_Q0, by: "하늘", body: C.skyOnMe, at: AT_EARLY_26, hidden: hiddenBy.includes("하늘") },
    { on: MY_Q0, by: "가람", body: C.garamOnMe, at: AT_LATE_25, hidden: hiddenBy.includes("가람") },
    { on: MY_Q0, by: "눈오리", body: C.duckOnMe, at: AT_NOON_26, hidden: hiddenBy.includes("눈오리") },
  ];
}

/** onMyAnswer + 내가 내 답에 쓴 한마디(12-26 00:30 서울, 하늘과 눈오리 사이). 화면(최신순): 눈오리 → 나 → 하늘 → 가람 */
export function withMineOnMyAnswer(hiddenBy: readonly string[] = []): CommentSeed[] {
  return [...onMyAnswer(hiddenBy), { on: MY_Q0, by: ME, body: C.meOnMe, at: AT_HALF_PAST_26 }];
}

/** 내 답에 내가 이미 상한(20개)만큼 씀 */
export function myLimitOnMyAnswer(): CommentSeed[] {
  return myLimitOnGaram().map((x) => ({ ...x, on: MY_Q0, body: x.body.replace("털실의", "털실이 내 답에 쓴") }));
}
