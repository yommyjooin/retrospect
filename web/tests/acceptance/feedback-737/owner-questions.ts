// #737 대표 질문 11개와 구역(Playwright 없이 모의 단위 시험도 쓰도록 따로 둔다).
/** 구역 머리글 글자(flows 02 "질문 시트의 구역 머리글") */
export const ZONE_LABEL = {
  past: "지난날",
  present: "오늘",
  future: "다가올 날",
} as const;
export type Zone = keyof typeof ZONE_LABEL;
export const ZONES: Zone[] = ["past", "present", "future"];

// 대표 질문 11개(flows 02 "모의 API 예시 시즌의 질문" 표 "모의 문장"·"구역" 칸, 3271039e)
/**
 * 모의 문장 11개와 구역. 12-24 대표 "추천대로"(#737 7번 질문 다듬기)로 content-writer가 다듬은 안이다(4번은 안 A).
 * 시험 2-M1은 이 글자와 한 글자도 다르지 않아야 한다(띄어쓰기 포함).
 */
export const OWNER_QUESTIONS: { text: string; zone: Zone }[] = [
  {
    text: "올해 나를 신나게 한 작은 물건이나 장소는? 혹은 최고의 소비는?",
    zone: "past",
  },
  { text: "작년의 나라면 안 했을 일, 올해 해 본 것은?", zone: "past" },
  {
    text: "올해 나를 가장 성장하게 한 사건과 그렇게 생각한 이유는?",
    zone: "past",
  },
  {
    text: "함께한 사람 가운데 한 사람을 떠올린다면, 그 사람이 성장했다고 느꼈던 부분과 이유는?",
    zone: "past",
  },
  { text: "우리가 함께했던 시간 중 가장 좋았던 것은?", zone: "past" },
  { text: "요즘 하루 중 기다려지는 일이 있나요?", zone: "present" },
  {
    text: "1년 전 나를 오늘의 내가 만난다면 어떤 말을 해 주고 싶나요?",
    zone: "present",
  },
  {
    text: "2026년 올해의 나는, 내가 추구하는 삶에 얼마나 가까워졌나요?",
    zone: "present",
  },
  {
    text: "내년 크리스마스, 어디서 누구와 무엇을 하고 있을까요?",
    zone: "future",
  },
  {
    text: "내년에 만들고 싶은 습관이나 이루고 싶은 것이 있나요?",
    zone: "future",
  },
  {
    text: "2027년 내가 해 봤으면 하는 한 가지? 완전 새로운 시도 한 가지!",
    zone: "future",
  },
];
/** 2-M2: 대표 원문(기록)에만 있고 모의 문장에는 없어야 하는 글자. [질문 번호(1부터), 글자] */
export const ORIGINAL_ONLY: [number, string][] = [
  [4, "상대방"],
  [5, "함께 했던"],
  [7, "해주고"],
  [9, "있을까?"],
  [11, "한가지"],
  [11, "해봤으면"],
];
/** 공개일 질문(12번째, 공개 전에는 보이지 않는다) */
export const REVEAL_DAY_TEXT = "오늘 받은 선물은 무엇인가요?";
