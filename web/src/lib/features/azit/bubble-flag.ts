// 아지트 말풍선 숨김 판 스위치(#552, flows 11 "아지트 말풍선" 공통 상태 "판", PM 판단 12-19).
// 12-22에 늦다고 보면 `AZIT_BUBBLE_ENABLED`를 false로 바꿔 말풍선을 숨기고 낸다. 이 값 하나가 운영의 스위치다.
// 숨김 판: 안내 말풍선·아지트 말풍선·연필 배지·쓰기 시트·계정 삭제의 "아지트 말풍선" 줄이 없다. 서버 응답은 판과 상관없이 같다.
export const AZIT_BUBBLE_ENABLED: boolean = true;

/** 데모 빌드(`VITE_DEMO_ROUTES=1`)에서 숨김 판을 켜는 기기 키(테스트용). 운영 빌드는 읽지 않는다 */
const DEMO_KEY = "dev:azit-bubble";

/**
 * 지금 말풍선을 보이는 판인가. 운영 빌드는 `AZIT_BUBBLE_ENABLED`만 본다(아래 데모 줄은 빌드에서 지워진다).
 * 데모 빌드에서만 `localStorage['dev:azit-bubble'] === 'off'`이면 숨김 판이다.
 */
export function bubbleEnabled(): boolean {
  if (!AZIT_BUBBLE_ENABLED) return false;
  if (import.meta.env.VITE_DEMO_ROUTES === "1") {
    try {
      // eslint-disable-next-line no-restricted-globals -- 데모 빌드 전용 스위치 키 하나(PM 판단 12-19). 운영 빌드에서는 이 줄이 지워진다
      return localStorage.getItem(DEMO_KEY) !== "off";
    } catch {
      return true;
    }
  }
  return true;
}
