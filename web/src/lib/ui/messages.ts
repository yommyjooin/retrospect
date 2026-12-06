// 기능과 상관없는 화면 문구(web-client-ui.md 3-2)와 429 기다림 문구 자리(3-3).
// 상태: 임시. 키(자리)만 정한다. 문구 확정은 content-writer 몫이다.
// 임시 문구는 기존 문서 문구를 그대로 옮겼다(design/current/flow-01-entry.md 339·342행). 문서에 없는 것은 "임시"로 표시한다.
// 기다림 종류는 features/auth/wait.ts의 waitKind가 고른다. 이 파일은 고르지 않고 문구만 둔다.

/** waitKind의 결과와 같은 키(ui는 features를 import하지 않아 여기서 따로 적는다). */
export type WaitMessageKey = 'short' | 'hour' | 'day' | 'locked';

export const waitMessages = {
	short: '같은 번호로는 1분 뒤에 다시 받아 주세요.',
	hour: '인증번호를 여러 번 받아서, 1시간쯤 뒤에 다시 해 주세요.',
	day: '오늘 받을 수 있는 만큼 받아서, 내일 다시 해 주세요.',
	locked: '인증번호가 여러 번 맞지 않아서, 이 번호로는 1시간쯤 뒤에 다시 해 주세요.'
} as const satisfies Record<WaitMessageKey, string>;

export const commonMessages = {
	/** 처음 불러올 때 연결 끊김 화면(flow-01 1-3). */
	offlineTitle: '연결이 잠깐 끊겼어요',
	offlineLine: '와이파이나 데이터가 켜져 있는지 보고 다시 시도해 주세요.',
	retry: '다시 시도하기',
	/** 임시(문서에 문구 없음): 503 unavailable. */
	unavailable: '잠깐 문제가 생겼어요. 조금 뒤에 다시 해 주세요.',
	/** 임시(문서에 문구 없음): 모르는 오류 코드. 응답 본문을 그대로 보이지 않는다. */
	unknown: '알 수 없는 문제가 생겼어요. 다시 해 주세요.'
} as const;
