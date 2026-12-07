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
	/** 27·28: 처음 불러오기 실패(flows 1-A 1-3). 한 줄은 까닭으로 나눈다 */
	loadFailedTitle: '트리를 불러오지 못했어요',
	/** 응답 없음(연결 끊김) */
	noResponseLine: '와이파이나 데이터를 확인하고 다시 시도해 주세요.',
	/** 서버 오류(5xx 등)·시간 초과(20초) */
	serverLine: '잠시 뒤에 다시 시도해 주세요.',
	/** 29 */
	retry: '다시 시도하기',
	/** 임시(정한 문구 없음): 로그인 단계 요청이 끊겼을 때 칸 아래 한 줄 */
	offline: '연결이 잠깐 끊겼어요',
	/** 임시(문서에 문구 없음): 503 unavailable(문자 발송 실패 말고). */
	unavailable: '잠깐 문제가 생겼어요. 조금 뒤에 다시 해 주세요.',
	/** 임시(문서에 문구 없음): 모르는 오류 코드. 응답 본문을 그대로 보이지 않는다. */
	unknown: '알 수 없는 문제가 생겼어요. 다시 해 주세요.'
} as const;
