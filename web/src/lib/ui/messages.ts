// 기능과 상관없는 화면 문구(web-client-ui.md 3-2)와 429 기다림 문구(3-3).
// 정한 문구: design/current/flow-01-entry.md "문구" 표(12-06 8차·9차, 번호는 docs/design/copy-a-1206.md 1절).
// 기다림 종류와 길이 말("5분쯤", "1시간쯤", "2시간쯤")은 features/auth/wait.ts가 고르고 만든다. 이 파일은 문장만 둔다.

/** waitKind의 결과와 같은 키(ui는 features를 import하지 않아 여기서 따로 적는다). */
export type WaitMessageKey = 'short' | 'hour' | 'day' | 'locked';

/** 기다림 문장. len은 길이 말(wait.ts waitLength): "{N}분쯤" / "1시간쯤" / "{N}시간쯤" */
export const waitMessages = {
	/** 17: 짧은 429(60초 이하) */
	short: () => '같은 번호로는 잠시 후에 다시 받아 주세요.',
	/** 18: 받기 61–3600초 */
	hour: (len: string) => `인증번호를 여러 번 받아서, ${len} 뒤에 다시 해 주세요.`,
	/** 19: 받기 3601초 이상 */
	day: (len: string) => `하루에 받을 수 있는 만큼 받아서, ${len} 뒤에 다시 해 주세요.`,
	/** 20: 잠금(확인 요청의 429) */
	locked: (len: string) => `인증번호가 여러 번 맞지 않아서, 이 번호로는 ${len} 뒤에 다시 해 주세요.`
} as const satisfies Record<WaitMessageKey, (len: string) => string>;

export const commonMessages = {
	/** 27·28: 처음 불러오기 실패(flows 1-A 1-3). 한 줄은 까닭으로 나눈다. 제목은 부르는 쪽 기능 문구가 `Offline`에 넘긴다.
	 * 12-07 2차: 로그인·닉네임 단계 칸 아래 오류도 이 두 문장(끊김 27, 그 밖 28) */
	/** 응답 없음(연결 끊김) */
	noResponseLine: '와이파이나 데이터를 확인하고 다시 시도해 주세요.',
	/** 서버 오류(5xx 등)·시간 초과(20초) */
	serverLine: '잠시 뒤에 다시 시도해 주세요.',
	/** 29 */
	retry: '다시 시도하기'
} as const;

/**
 * 처음 불러오기 실패의 까닭(flows 1-A 1-3, 12-06 8차 27·28·10차):
 * - `no_response`: 응답이 없음(연결 끊김, fetch가 던짐).
 * - `server`: 서버 오류(5xx, 그 밖의 4xx)와 시간 초과(20초).
 */
export type LoadFailure = 'no_response' | 'server';

/** 실패 한 줄 고르기: 응답 없음 27, 그 밖 28 */
export function failureLine(reason: LoadFailure): string {
	return reason === 'no_response' ? commonMessages.noResponseLine : commonMessages.serverLine;
}
