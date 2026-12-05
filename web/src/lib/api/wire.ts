// 응답 모양 별칭(#89). 서버 OpenAPI 생성 타입에서 가져온다. 생성 타입은 lib/api 밖에서 import하지 않으므로(lint)
// 기능 폴더는 이 이름을 쓴다. 손으로 옮겨 적지 않는다(frontend.md 2절).
import type { components } from './schema';

type S = components['schemas'];

export type InviteResultWire = S['InviteResult'];
export type InviteSeasonWire = S['InviteSeason'];
export type SeasonQuestionWire = S['SeasonQuestion'];
export type SummaryResultWire = S['SummaryResult'];
export type AnswerPageWire = S['AnswerPage'];
export type AnswerResultWire = S['AnswerResult'];
export type CurrentUserWire = S['CurrentUser'];
export type LoginCodeSentWire = S['LoginCodeSent'];
export type LoginResultWire = S['LoginResult'];
export type MyNicknameWire = S['MyNickname'];
export type SavedNicknameWire = S['SavedNickname'];
