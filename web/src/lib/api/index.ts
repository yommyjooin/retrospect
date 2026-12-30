// lib/api 진입점. 생성 타입(schema.d.ts)은 여기서 내보내지 않는다(web-client-rules.md 1-1).
export { API_BASE_URL } from './config';
export { buildUrl, createApiClient } from './client';
export type {
	ApiClient,
	ApiClientOptions,
	ApiMethod,
	ApiPath,
	ApiResponse,
	RequestOptions,
	SessionTransport
} from './client';
export { send } from './result';
export { REQUEST_TIME_LIMIT_MS, TIME_LIMIT_ERROR, withTimeLimit } from './time-limit';
export type { SendOptions, WriteOptions } from './result';
export { clearLists, keepList, listTicket, listTicketValid, readList } from './list-cache';
export type { ListKey, ListTicket } from './list-cache';
export { setSessionEpochReader } from './session-epoch';
export { AccountBinding, carriesAccount, currentAccount, setAccountChangedHandler, setUnauthorizedHandler, setScreenMark, setAccountSource, screenMark, writeConfirming } from './account';
export type { AccountRefusal, AccountSettled } from './account';
export type { ApiResult } from './result';
export { recordRevealSeen } from './reveal-seen';
export type { RevealSeenResult } from './reveal-seen';
export type * from './wire';
export { describeError, flushReports, reportError, reportPageView, reportVital, startReports } from './report';
export type { ErrorSource, ReportConfig, VitalName } from './report';
export { toAnswerView, toAnswerViews } from './answers';
export type {
	AnswerItemWire,
	AnswerView,
	AnswerViewOptions,
	MyAnswer,
	OpenAnswer,
	SealedAnswer
} from './answers';
