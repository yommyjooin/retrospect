// 아지트 말풍선 글 규칙의 화면 쪽(계약 azits.md "말풍선 글 규칙", flows 11 "글 규칙"). 서버가 기준이고, 화면은 같은 셈으로 칸을 맞출 뿐이다.
/** 상한 N(대표 12-18 "3개", 계약 azits "상한 N") */
export const BUBBLE_MAX = 3;
/** 글 하나의 최대 길이(코드 포인트) */
export const BUBBLE_LEN = 20;
/** 한 글이 보이는 시간(flows 11 "도는 규칙" 간격) */
export const BUBBLE_STEP_MS = 4000;

/** 서버 정리와 같은 방법: NFKC → 공백 문자를 U+0020으로 → 앞뒤 U+0020 지움 → 연속 U+0020 하나로 */
export function cleanBubble(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/\p{Zs}/gu, " ")
    .replace(/^ +| +$/g, "")
    .replace(/ {2,}/g, " ");
}

/** 화면의 글자 셈: 정리한 값의 코드 포인트 수(UTF-16 단위가 아니다) */
export const bubbleLength = (raw: string): number =>
  [...cleanBubble(raw)].length;

/** 20자를 넘으면 뒤에서부터 잘라 앞 20자만 남긴다(붙여 넣기도 같다) */
export function fitBubble(raw: string): string {
  if (bubbleLength(raw) <= BUBBLE_LEN) return raw;
  const chars = [...raw];
  while (chars.length > 0 && bubbleLength(chars.join("")) > BUBBLE_LEN)
    chars.pop();
  return chars.join("");
}
