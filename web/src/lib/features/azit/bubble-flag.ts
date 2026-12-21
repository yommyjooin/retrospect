// 아지트 말풍선 숨김 판 스위치(#552, flows 11 "아지트 말풍선" 공통 상태 "판", PM 판단 12-19).
// 12-22에 늦다고 보면 `AZIT_BUBBLE_ENABLED`를 false로 바꿔 말풍선을 숨기고 낸다. 이 값 하나가 운영의 스위치다.
// 숨김 판: 안내 말풍선·아지트 말풍선·말풍선 편집 단추·멈춤 단추·쓰기 시트·계정 삭제의 "아지트 말풍선" 줄이 없다. 서버 응답은 판과 상관없이 같다.
export const AZIT_BUBBLE_ENABLED: boolean = true;

/** 데모 빌드(`VITE_DEMO_ROUTES=1`)에서 판을 정하는 기기 키(테스트용). 운영 빌드는 읽지 않는다 */
const DEMO_KEY = "dev:azit-bubble";

/**
 * 판 판정(#592, PM 판단 12-20). 순수 함수.
 * 운영 빌드는 상수만 따른다. 데모 빌드는 키가 정확히 'off'면 숨김 판, 정확히 'on'이면 보통 판, 그 밖은 상수를 따른다.
 */
export function bubbleEditionEnabled(o: {
  enabled: boolean;
  demoBuild: boolean;
  deviceKey: string | null;
}): boolean {
  if (!o.demoBuild) return o.enabled;
  if (o.deviceKey === "off") return false;
  if (o.deviceKey === "on") return true;
  return o.enabled;
}

/** 지금 말풍선을 보이는 판인가. 운영 빌드에서는 키를 읽는 줄이 빌드에서 지워진다. 저장소가 없거나 막혀도 던지지 않는다 */
export function bubbleEnabled(): boolean {
  if (import.meta.env.VITE_DEMO_ROUTES === "1") {
    let deviceKey: string | null;
    try {
      // eslint-disable-next-line no-restricted-globals -- 데모 빌드 전용 스위치 키 하나(PM 판단 12-19). 운영 빌드에서는 이 줄이 지워진다
      deviceKey = localStorage.getItem(DEMO_KEY);
    } catch {
      deviceKey = null;
    }
    return bubbleEditionEnabled({ enabled: AZIT_BUBBLE_ENABLED, demoBuild: true, deviceKey });
  }
  return bubbleEditionEnabled({ enabled: AZIT_BUBBLE_ENABLED, demoBuild: false, deviceKey: null });
}
