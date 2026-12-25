// 응답 모양 별칭(#89). 서버 OpenAPI 생성 타입에서 가져온다. 생성 타입은 lib/api 밖에서 import하지 않으므로(lint)
// 기능 폴더는 이 이름을 쓴다. 손으로 옮겨 적지 않는다(frontend.md 2절).
import type { components, operations, paths } from './schema';

type S = components['schemas'];

export type InviteResultWire = S['InviteResult'];
export type InviteSeasonWire = S['InviteSeason'];
/** 시즌 상세(GET /seasons/{id})의 질문: text가 늘 있다 */
export type SeasonQuestionWire = S['SeasonQuestion'];
/** 초대로 연 시즌의 질문: 공개 전 공개일 질문(after_reveal)은 text가 null(계약 seasons InviteSeason, #137) */
export type InviteSeasonQuestionWire = S['InviteSeasonQuestion'];
export type SummaryResultWire = S['SummaryResult'];
export type AnswerPageWire = S['AnswerPage'];
export type AnswerResultWire = S['AnswerResult'];
/** GET /me/diary 응답(계약 diary.md, #281) */
export type DiaryPageWire = S['DiaryPage'];
export type DiarySeasonWire = S['DiarySeason'];
/** GET /azits/{nickname}(남의 아지트, 계약 azits.md #501): 방 주인·받은 기념품·함께한 시즌 한 페이지 */
export type AzitWire = S['Azit'];
export type JointSeasonWire = S['JointSeason'];
export type KeepsakeWire = S['Keepsake'];
/** GET /me/azit(내 아지트): 받은 기념품과 곧 올 기념품 */
export type MyAzitWire = S['MyAzit'];
/** PUT /me/azit/bubbles 200(#552) */
export type BubblesWire = S['Bubbles'];
export type MyKeepsakeWire = S['MyKeepsake'];
export type DiaryAnswerWire = S['DiaryAnswer'];
/** PATCH /answers/{answer_id} 요청 본문 {"body"?, "is_private"?}(계약 answers #76 3덩어리, #181) */
export type AnswerPatchWire = NonNullable<
	paths['/answers/{answer_id}']['patch']['requestBody']
>['content']['application/json'];
/** 시즌 요약의 보는 계정(is_owner, is_participant, reveal_seen) */
export type SummaryViewerWire = S['SummaryViewer'];
/** POST /invites/{code}/reveal-seen 성공(201·200) 본문 {"reveal_seen_at"}(계약 answers 연출 본 기록) */
export type RevealSeenResultWire = S['RevealSeenResult'];
export type CurrentUserWire = S['CurrentUser'];
/** GET /auth/methods 200 본문 {"phone", "kakao"}(계약 auth, #649). 서버 스키마 이름은 `Methods` */
export type AuthMethodsWire = S['Methods'];
export type LoginCodeSentWire = S['LoginCodeSent'];
/** 앱(Bearer) 로그인 결과: 본문에 token이 있다. 웹은 받지 않는다 */
export type LoginResultWire = S['LoginResult'];
/** 웹(X-Client: web) 로그인 결과: token 없음, 세션은 __Host-session 쿠키(계약 auth "웹 세션") */
export type WebLoginResultWire = S['WebLoginResult'];
export type MyNicknameWire = S['MyNickname'];
export type SavedNicknameWire = S['SavedNickname'];
/** POST /me/nickname-suggestions 응답(겹친 닉네임의 제안 0–3개, 계약 answers) */
export type NicknameSuggestionsWire = S['NicknameSuggestions'];
/** 사람 아이콘 9개 값(계약 answers.md "사람 아이콘", #76 2a). 서버가 뽑는다(12-06) */
export type IconWire = S['Icon'];
/** 한마디 한 줄(계약 comments.md "한마디 (`CommentItem`)", #481) */
export type CommentItemWire = S['CommentItem'];
/** GET /answers/{answer_id}/comments 성공 본문 */
export type CommentListWire = S['CommentList'];
export type IconCandidatesWire = S['IconCandidates'];
export type MyProfileWire = S['MyProfile'];
export type SavedProfileWire = S['SavedProfile'];
/** PUT /me/icon 응답(얼굴 바꾸기, 계약 answers #487) */
export type IconChangedWire = S['IconChanged'];
/** 시즌 주인이 받는 시즌(계약 seasons SeasonDetail) */
export type SeasonDetailWire = S['SeasonDetail'];
export type SeasonPageWire = S['SeasonPage'];
export type OwnedSeasonItemWire = S['OwnedSeasonItem'];
export type SeasonOptionsWire = S['SeasonOptions'];
export type CreateSeasonBodyApiWire =
	paths['/seasons']['post']['requestBody']['content']['application/json'];
export type SeasonResultWire = S['SeasonResult'];
/** PATCH /seasons/{season_id} 본문 `{title}`(계약 seasons "시즌 관리 (#280)") */
export type RenameSeasonBodyWire = NonNullable<
	paths['/seasons/{season_id}']['patch']['requestBody']
>['content']['application/json'];
/** POST /seasons/{season_id}/questions 본문 (#280, #295) */
export type AddQuestionBodyApiWire =
	paths['/seasons/{season_id}/questions']['post']['requestBody']['content']['application/json'];
/** PATCH /seasons/{season_id}/questions/{question_id} 본문 (#280, #295) */
export type PatchQuestionBodyApiWire =
	paths['/seasons/{season_id}/questions/{question_id}']['patch']['requestBody']['content']['application/json'];
/** 공개일 바꾸기 본문 PUT /seasons/{season_id}/reveal-at(계약 seasons #172) */
export type RevealAtBodyWire =
	paths['/seasons/{season_id}/reveal-at']['put']['requestBody']['content']['application/json'];
/** 지난 시즌 전환일 바꾸기 본문 (#330) */
export type PastSeasonAtBodyWire =
	paths['/seasons/{season_id}/past-season-at']['put']['requestBody']['content']['application/json'];
/** "누가" 바꾸기 본문 PUT /seasons/{season_id}/visibility(계약 seasons #172). 값은 "link"·"private"만 */
export type VisibilityBodyWire =
	paths['/seasons/{season_id}/visibility']['put']['requestBody']['content']['application/json'];
/** 계정 삭제(계약 accounts-delete) */
export type DeletePreviewWire = S['DeletePreview'];
export type DeleteCodeSentWire = S['DeleteCodeSent'];
/** 계정 모양(#30): login_method "phone" | "kakao", 카카오 계정의 phone은 null */
export type AuthUserWire = S['AuthUser'];
/** POST /auth/kakao/start 성공: 카카오 인가 주소(state 쿠키는 서버가 준다, 웹은 읽지 않는다) */
export type KakaoStartedWire = S['KakaoStarted'];
type O = operations;
type JsonBody<K extends keyof O> = O[K] extends { requestBody: { content: { 'application/json': infer B } } } ? B : never;
/** POST /auth/kakao/start 요청: purpose "login" | "account_delete" */
export type KakaoStartRequestWire = JsonBody<'kakao_start_auth_kakao_start_post'>;
/** POST /auth/kakao/login 요청: 카카오가 돌려준 code·state */
export type KakaoCallbackRequestWire = JsonBody<'kakao_login_auth_kakao_login_post'>;
/** POST /me/delete/kakao 요청: 카카오가 돌려준 code·state */
export type KakaoDeleteRequestWire = JsonBody<'delete_kakao_me_delete_kakao_post'>;
