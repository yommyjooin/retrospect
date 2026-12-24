# 개인정보 처리방침 사실 표 (#120)

> 독자: content-writer, PM, 대표. 상태: 초안 (2026-12-20, planner). 법 해석이 아니다. 레포(코드·계약·운영 문서)에서 확인한 사실만 적는다.

- 쓰는 법: content-writer는 이 표에 있는 사실만 처리방침 초안에 쓴다. 표에 없는 사실은 쓰지 않는다.
- 기준: `origin/main` d2965e6(2026-12-20) 작업 폴더 `retrospect-120`.
- 근거 칸은 `경로:줄`이다. 경로는 레포 뿌리 기준이다.
- "계획"은 운영 문서(`docs/ops/*`)에만 있고 실제로 만들었는지 레포로 확인할 수 없는 값이다. 아래 "레포에 없는 사실" 1을 본다.
- 이슈 #120 본문의 "이미 있는 처리" 목록은 근거로 쓰지 않았다.

## 1. 계정·로그인

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 휴대폰 번호(암호문) | 로그인 시트 → `POST /auth/otp/request`·`/auth/otp/verify` 본문 | DB `users.phone_enc`. AES-256-GCM(Tink AEAD). AAD로 계정 id에 묶는다. 원문은 DB에 없다 | 계정 행이 있는 동안. 계정 삭제 때 행과 함께 지운다 | Cloud SQL(계획: 서울 `asia-northeast3`). 키셋은 Cloud KMS 키로 암호화(계획: 서울) | 문자 발송(계정 삭제 인증번호), 가린 번호 응답 | `server/app/db/models.py:149`, `server/app/features/auth/service.py:211`, `server/app/security/keys.py:3,6,165-171`, `server/app/features/accounts/service.py:1191-1194`, `docs/ops/deploy.md:119-123` | — |
| 휴대폰 번호(조회 해시) | 위와 같다 | DB `users.phone_hash`(UNIQUE), `otps.phone_hash`, `auth_phone_states.phone_hash`. HMAC-SHA256(Tink MAC, 키 있음) 소문자 hex 74자 | `users`: 계정 행과 같다. `otps`: 아래 줄. `auth_phone_states`: 아래 줄 | Cloud SQL(계획: 서울) | 같은 번호의 계정 찾기, 요청 제한·잠금 | `server/app/db/models.py:150,470,490`, `server/app/security/keys.py:181-184` | — |
| 가린 번호 | 서버가 만든다 | 저장하지 않는다. 응답 `user.phone`에만 실린다(앞 5자 + `****` + 끝 4자리) | — | — | 로그인한 본인에게 어느 번호인지 보이기 | `server/app/security/phone.py:37-39`, `server/app/features/auth/service.py:319,336` | — |
| 문자 인증번호(6자리) | 서버가 만든다(`secrets.randbelow`) | 원문은 저장하지 않는다. DB `otps.code_tag`(번호+인증번호의 Tink MAC)만 둔다. 원문은 문자 본문으로 솔라피에 보낸다 | 유효 180초. 행은 발급 뒤 2일에 정리 작업이 지운다. 같은 번호의 다음 수락 때 발급 뒤 1일 지난 행도 지운다 | Cloud SQL(계획: 서울), 솔라피(문자) | 로그인·계정 삭제 본인 확인 | `server/app/security/tokens.py:21-23`, `server/app/security/keys.py:192-195`, `server/app/features/auth/service.py:48,57,163-176`, `server/app/jobs/cleanup.py:40,107` | — |
| 인증번호 행의 다른 값 | 서버 | DB `otps`: `issued_at`, `wrong_attempts`, `used_at`, `purpose`(`login`/`account_delete`) | `code_tag`와 같은 행이라 같다 | Cloud SQL(계획: 서울) | 다시 받기 간격 60초, 1시간 10번·하루 20번 제한, 틀린 시도 5번 | `server/app/db/models.py:469-479`, `server/app/features/auth/service.py:49-51` | — |
| 번호별 연속 실패·잠금 | 인증번호 확인 실패 | DB `auth_phone_states`(`phone_hash`, `consecutive_failures`, `locked_until`). 계정이 없는 번호도 실패하면 행이 생긴다 | **기간 없음.** 정리 작업이 지우지 않는다. 계정 삭제 때만 그 번호의 행을 지운다. 계정이 없는 번호의 행은 계속 남는다 | Cloud SQL(계획: 서울) | 10번 연속 실패면 1시간 잠금 | `server/app/db/models.py:482-494`, `server/app/features/auth/service.py:52-53,279-287`, `docs/architecture/contracts/cleanup-job.md:15`, `server/app/features/accounts/service.py:1186-1190` | 어긋남 5 |
| 카카오 회원번호 | 카카오 로그인: 서버가 카카오 `GET /v2/user/me` 응답에서 `id`만 읽는다 | 원문은 저장하지 않는다. DB `users.kakao_hash`(번호와 같은 MAC 키, 입력 접두어 다름, hex 74자, UNIQUE)만 둔다 | 계정 행과 같다 | Cloud SQL(계획: 서울) | 같은 카카오 계정의 계정 찾기 | `server/app/kakao.py:190-201,242-250`, `server/app/security/keys.py:197-211`, `server/app/db/models.py:151-153`, `docs/decisions/0011-kakao-user-id-keyed-hash.md:27` | — |
| 카카오 회원번호 밖의 카카오 값 | 카카오 `/v2/user/me` 응답 | 서버는 응답에서 `id` 말고 읽지 않는다. 저장하지 않는다 | — | — | — | `server/app/kakao.py:242-250` | 동의 항목 설정은 레포에 없다("레포에 없는 사실" 4) |
| 카카오 액세스 토큰·인가 코드 | 카카오 로그인 돌아오기(`POST /auth/kakao/login` 본문 `code`) | 저장하지 않는다. 요청 안 메모리에서만 쓴다. 계정 삭제 다시 확인 때 같은 요청에서 연결 끊기(`POST /v1/user/unlink`)에 쓴다 | 그 요청이 끝날 때까지 | 카카오 | 로그인, 탈퇴 때 연결 끊기 | `server/app/kakao.py:44-52,170-224`, `server/app/features/accounts/api.py:668-674`, `docs/decisions/0011-kakao-user-id-keyed-hash.md:12,29` | — |
| 카카오 state | 서버가 만든다 | 쿠키 `__Host-kakao_state`(값 `<목적 글자>.<state>`). DB·서버 메모리에 없다 | `Max-Age=600`(10분). 로그인 끝에 지우기 | — | 카카오 로그인 위조 막기 | `server/app/features/auth/kakao_state.py:7-13,37-58`, `docs/architecture/contracts/auth.md:180,188` | 어긋남 1 |
| 카카오 state의 쓰임 | 카카오 로그인, 카카오 계정 삭제 다시 확인 | 같은 쿠키 `__Host-kakao_state`. 목적 글자로 로그인과 계정 삭제 확인을 나눈다 | 10분 | — | 두 흐름의 위조 막기 | `server/app/features/auth/kakao_state.py:3-5,34-35` | 어긋남 1 |
| 세션 토큰 | 로그인 성공 때 서버가 만든다(32바이트 난수) | DB `auth_sessions.token_hash`(SHA-256)만. 원문은 웹 쿠키 `__Host-session` 값, 앱은 Bearer | 발급 뒤 30일(절대 만료). 행은 만료 1일 뒤 정리 작업이 지운다. 로그아웃·계정 삭제 때 바로 지운다 | Cloud SQL(계획: 서울) | 로그인 유지 | `server/app/security/tokens.py:35-42`, `server/app/db/models.py:497-508`, `server/app/features/auth/service.py:54,308-317,356-360`, `server/app/jobs/cleanup.py:39,106`, `server/app/features/accounts/service.py:1173-1178` | — |
| 정리 작업 주기 | 예약 작업 `retrospect-cleanup` | 인증번호·세션 행을 지운다 | 하루 한 번. 인증번호는 발급 2일, 세션은 만료 1일이 지나면 지운다 | Google Cloud(계획) | 만료 행 정리 | `server/app/jobs/cleanup.py:39-40,106-108`, `docs/ops/deploy.md:361-362,639` | 만들었는지는 "레포에 없는 사실" 1 |
| 세션 쿠키 | 서버 `Set-Cookie` | 브라우저 쿠키 `__Host-session`. `HttpOnly; Secure; SameSite=Strict; Path=/`, `Domain` 없음(`api.retro.dogu.im`에 묶임) | `Max-Age=2592000`(30일). 로그아웃·`401` 때 지우기 | — | 로그인 유지(웹) | `server/app/features/auth/web_session.py:29-30,79-89`, `docs/architecture/contracts/auth.md:256-257`, `docs/ops/domain.md:10` | 어긋남 1 |
| CSRF 검사 값 | 요청 헤더 `Origin`, `X-Client` | 저장하지 않는다. 로그에 남기지 않는다 | — | — | 상태를 바꾸는 쿠키 요청의 출처 확인 | `server/app/features/auth/web_session.py:7-15,46-53` | — |
| 계정 만든 시각 | 서버 | DB `users.created_at` | 계정 행과 같다 | Cloud SQL(계획: 서울) | — (용도 확인 못 함) | `server/app/db/models.py:156`, `server/app/features/auth/service.py:213` | — |

## 2. 닉네임·얼굴

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 닉네임 | 처음 짓기 `POST /me/profile`, 바꾸기 `PUT /me/nickname` | DB `users.nickname`, `users.nickname_key`(비교 키, UNIQUE). 내 모든 답 `answers.author_nickname`에 사본 | 계정 행과 같다. 바꾸면 모든 사본을 같은 트랜잭션에서 바꾼다 | Cloud SQL(계획: 서울) | 다른 참여자에게 보이는 이름. 남의 아지트 주소 | `server/app/db/models.py:154-155,353`, `docs/architecture/contracts/answers.md:60-61`, `server/app/features/accounts/service.py:52-54` | — |
| 시즌 만든 사람의 닉네임·시즌 제목·공개 전 질문 | 초대 코드로 열기 `GET /invites/{code}` | 새로 저장하는 값 없음(읽기). 초대 링크를 연 누구에게나(로그인 전 포함) 응답에 실린다 | — | — | 초대 링크로 시즌을 알아보게 | `docs/architecture/contracts/seasons.md:107,115`, `server/app/features/seasons/api.py:927-936` | — |
| 얼굴(사람 아이콘) | 서버 후보에서 고름(`POST /me/icon-candidates` → `POST /me/profile`), 바꾸기 `PUT /me/icon` | DB `users.icon_*` 9개 정수 열, `users.icon_key`(생성 열, UNIQUE) | 계정 행과 같다 | Cloud SQL(계획: 서울) | 다른 참여자에게 보이는 얼굴 | `server/app/db/models.py:157-169` | — |
| 닉네임 변경권·얼굴 변경권 | 서버 | DB `users.nickname_change_tickets`, `users.icon_change_tickets`(기본 1) | 계정 행과 같다 | Cloud SQL(계획: 서울) | 바꾸기 횟수 제한 | `server/app/db/models.py:175-185` | — |
| 잡아 둔 이름 | 닉네임 바꾸기 | DB `nickname_holds`(떠난 이름의 비교 키, `user_id`, `release_at`) | `release_at` = 바꾼 시각 + 30일. 풀린 뒤에도 행은 남는다. 그 키를 누가 얻거나 내가 다시 떠날 때 지운다. 계정 삭제 때 함께 지운다(FK CASCADE) | Cloud SQL(계획: 서울) | 떠난 이름을 30일 동안 남이 못 쓰게 | `server/app/db/models.py:529-545`, `server/app/features/accounts/service.py:370-371,396,477`, `docs/architecture/contracts/cleanup-job.md:15` | 어긋남 5 |
| 잡아 둔 이름 행의 비교 키 | 닉네임 바꾸기 | `nickname_holds`에 바꾸기 전 닉네임의 비교 키가 들어간다(위 행) | 위 행과 같다 | Cloud SQL(계획: 서울) | — | `server/app/db/models.py:541` | 어긋남 5 |
| 잡아 둔 아이콘 | 얼굴 바꾸기 | DB `icon_holds`(떠난 얼굴의 비교 키만, 9개 값 없음, `user_id`, `release_at`) | 바꾼 시각 + 30일. 풀린 뒤 행은 위와 같다. 계정 삭제 때 함께 지운다(FK CASCADE) | Cloud SQL(계획: 서울) | 떠난 얼굴을 30일 동안 남이 못 쓰게 | `server/app/db/models.py:548-564`, `server/app/features/accounts/service.py:731,796` | 어긋남 3, 5 |
| 얼굴 후보·닉네임 제안 요청 기록 | `POST /me/icon-candidates`, `POST /me/nickname-suggestions` | DB `icon_candidate_requests`, `nickname_suggestion_requests`(`user_id`, `requested_at`) | 다음 수락 때 1시간 지난 행을 지운다. 다음 요청이 없으면 남는다. 계정 삭제 때 함께 지운다 | Cloud SQL(계획: 서울) | 1분 10번·1시간 100번 요청 제한 | `server/app/db/models.py:511-526,567-582`, `docs/architecture/contracts/cleanup-job.md:15` | 어긋남 5 |

## 3. 시즌·답·한마디·아지트

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 시즌 | 시즌 만들기 `/seasons/new`, 시즌 관리 | DB `seasons`(`owner_user_id`, `title`, `theme`, `reveal_at`, `invite_code`, `created_at`, `deleted_at`, `closed_at` 등) | 주인이 "지우기"를 해도 행은 남는다(`deleted_at`만 채움). 계정 삭제 때: 남의 답이 없는 내 시즌은 행을 지우고, 남의 답이 있는 내 시즌은 `owner_user_id`만 비운다(제목·질문은 남음) | Cloud SQL(계획: 서울) | 시즌 운영. 초대 코드로 들어오기 | `server/app/db/models.py:229-268`, `server/app/features/seasons/service.py:1399`, `server/app/features/accounts/service.py:1155-1172` | — |
| 질문 | 시즌 만들기·관리 | DB `questions`(`text`, `position`, `zone`, `state`) | 질문 "지우기"·"보관"은 `state`만 바꾼다. 행·글은 남는다. 시즌 행이 지워질 때만 함께 지운다(CASCADE) | Cloud SQL(계획: 서울) | 시즌 질문 | `server/app/db/models.py:310-330` | — |
| 주인이 지운 시즌 | 시즌 관리 "지우기" | DB `seasons`·`questions`·`answers` 행이 그대로 남는다 | 기간 없이 남는다. 제목·질문·주인의 답 | Cloud SQL(계획: 서울) | — | `server/app/features/seasons/service.py:1396-1397` | 어긋남 5 |
| 답 | 글쓰기 → 남기기 `POST /invites/{code}/answers`, 고치기 | DB `answers`(`body` 1–2000자, `user_id`, `author_nickname`, `created_at`, `is_private`) | 작성자가 지우면 행을 지운다(물리 삭제). 계정 삭제 때 내 답을 모두 지운다 | Cloud SQL(계획: 서울) | 회고 기록. 공개 뒤 볼 수 있는 계정(참여자·시즌 주인)에게만 내려준다. 나만 보는 답은 쓴 사람만. 제한: 그 시즌에 내가 남긴 답(나만 보기가 아닌 답)이 링크 시즌(지운 시즌 제외)에서 하나뿐이면 그 답은 지울 수 없다(`409 last_visible_answer`). 그 답을 지우는 길은 계정 삭제다. 닫힌 시즌·지운 시즌·지운 질문·보관한 질문의 답은 고칠 수 없지만 지울 수는 있다(위 한 답 규칙은 그대로) | `server/app/db/models.py:333-363`, `server/app/features/answers/service.py:1092,1082-1093,904,1037-1040`, `server/app/features/answers/rules.py:108-114`, `server/app/features/accounts/service.py:1151-1154`, `docs/architecture/contracts/answers.md:25-33,26` | — |
| 연출 본 기록 | `POST /invites/{code}/reveal-seen` | DB `reveal_seen`(`season_id`, `user_id`, `seen_at`) | 고치거나 지우는 엔드포인트 없음. 계정·시즌 삭제 때 함께 지운다(CASCADE) | Cloud SQL(계획: 서울) | 공개일 연출을 한 번만 보이기 | `server/app/db/models.py:366-383` | 어긋남 3 |
| 얼굴 장식 명단 | 공개일 예약 작업이 만든다 | DB `ornament_rosters`(`season_id`, `user_id`, `first_answered_at`) | 계정·시즌 삭제 때만 함께 지운다(CASCADE) | Cloud SQL(계획: 서울) | 공개된 트리에 참여자 얼굴 장식 | `server/app/db/models.py:386-402` | — |
| 한마디 | `POST /answers/{id}/comments` | DB `comments`(`body` 1–200자, `answer_id`, `user_id`, `is_hidden`, `created_at`) | 쓴 사람이 지우면 행을 지운다. 답이 지워지거나 쓴 계정이 지워지면 함께 지운다(CASCADE) | Cloud SQL(계획: 서울) | 답에 짧은 글. 공개 뒤 그 답을 열 수 있는 계정에게. 숨긴 한마디는 답 주인·쓴 사람에게만 | `server/app/db/models.py:405-437`, `server/app/features/comments/service.py:368`, `docs/architecture/contracts/comments.md:79-80` | — |
| 아지트 말풍선 | `PUT /me/azit/bubbles` | DB `users.azit_bubbles`(글 1–20자, 3개까지) | 계정 행과 같다. 빈 목록으로 바꾸면 비운다 | Cloud SQL(계획: 서울) | 내 아지트에 보이는 글. 함께한 시즌이 있는 로그인 계정이 남의 아지트에서 본다 | `server/app/db/models.py:186-191`, `docs/architecture/contracts/azits.md:92,125-132,194,231` | — |
| 아지트·다이어리 조회 | `GET /me/azit`, `GET /azits/{nickname}`, `GET /me/diary` | 새로 저장하는 값 없음(읽기만) | — | — | 내 기록 보기, 함께한 사람의 아지트 보기 | `docs/architecture/contracts/azits.md:16,27`, `docs/architecture/contracts/diary.md:25` | — |
| 아지트 기념품 | `GET /azits/{nickname}` | 새로 저장하는 값 없음(읽기만) | — | — | 함께한 시즌이 있는 로그인 사용자가 남의 아지트에서 그 사람이 참여한 공개된 시즌(함께하지 않은 시즌 포함)의 해와 종류를 본다 | `docs/architecture/contracts/azits.md:31-37,50,143,162` | — |

## 4. 로그·측정

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 행동 이벤트 | 서버가 요청 처리 뒤 쓴다 | 표준 출력 JSON 한 줄 → Cloud Logging 버킷 `retro-events`(계획). 값: `event`, `platform`, `time`, `server_build`, 이벤트별 키(`season_id`, `season_phase`, `signed_in`, `is_new_user`, `method`, `first_time`, `question_phase`). 계정 id·닉네임·번호 없음 | 문서: 90일. 실제 버킷 설정은 확인 못 함 | Google Cloud Logging(계획: 서울) | 합계 통계. 이벤트 10개 | `server/app/logs.py:56-67,170-177`, `server/app/features/seasons/api.py:952-959`, `docs/ops/logging.md:3,10-12`, `docs/decisions/0010-ops-logs-seoul-buckets.md:22,30` | 어긋남 6 |
| 요청 로그 | 모든 HTTP 요청(`/health`·사전 요청 빼고) | JSON 줄. 값: `method`, `route`(경로 틀), `status`, `duration_ms`, `platform`, `request_id`, `server_build`, `time`. IP·User-Agent·실제 경로·쿼리 없음 | 문서: 14일(`retro-requests`). 실제 설정 확인 못 함 | Google Cloud Logging(계획: 서울) | 장애 보기, 경보 | `server/app/main.py:583-634`, `docs/ops/logging.md:14` | 어긋남 6 |
| `X-Request-Id` | 서버가 요청마다 만든다(무작위 32자 hex) | 응답 헤더, 요청 로그·서버 오류 로그 줄. 웹 오류 보고의 `api_request_id` | 로그 줄과 같다 | — | 웹 오류와 서버 줄 잇기 | `server/app/main.py:548-576`, `server/app/logs.py:141-142` | — |
| 서버 오류 로그 | 처리 못한 예외 | JSON 줄 `server_error`. 예외 종류와 메시지 줄을 뺀 스택. `ERROR`면 Error Reporting 키 | 문서: 30일(`retro-errors`). Error Reporting 자체 보관은 가정(30일) | Google Cloud Logging·Error Reporting(계획) | 오류 고치기 | `server/app/logs.py:127-135`, `server/app/main.py:637-669`, `docs/ops/logging.md:13`, `docs/product/requirements/measurement-and-errors.md:126` | 어긋남 6 |
| 앱 일반 로그 | 서버 설정·외부 호출 실패 | JSON 줄 `app`. 예: 문자 발송 실패 이유·상태 코드, 카카오 호출 실패 이유. 번호·토큰·본문 없음 | 문서: 14일(`retro-requests`) | Google Cloud Logging(계획) | 운영 | `server/app/sms.py:229-234`, `server/app/kakao.py:297-303`, `server/app/main.py:240-389` | 어긋남 4 |
| 화면 보기·Web Vitals·웹 오류(클라이언트 보고) | 웹 `POST /client-reports`(`credentials: 'omit'`, 화면을 떠날 때) | JSON 줄 `page_view`·`web_vital`·`client_error`. 공통 값: `route`(허용 목록의 경로 틀, 아니면 `unknown`), `platform`, `build`, `signed_in`(참/거짓/없음), `browser`, `browser_major`, `os`. 웹 오류는 `source`, `error_message`(거른 뒤 500자), `stack`(거른 뒤 4096자), API 실패면 `api_route`·`status`·`api_request_id` | 문서: 화면 보기·Vitals 90일, 웹 오류 30일 | Google Cloud Logging(계획: 서울) | 오류 고치기, 성능 보기 | `web/src/lib/api/report.ts:4-7,241-281`, `web/src/hooks.client.ts:10-39`, `server/app/features/client_reports/api.py:480-488,507-580` | 어긋남 6 |
| 개인정보로 다루는 기록·웹 오류 메시지 거르기 | 위 로그 전부 | 이벤트·보고 줄은 시각, 시즌 번호, 요청 번호로 다른 기록과 이어질 수 있어 개인정보로 다룬다. 웹 오류 메시지는 4자리 이상 숫자·토큰·코드만 거르고 나머지 글자는 남을 수 있다 | 위 로그 행과 같다 | Google Cloud Logging(계획) | 보수적 취급 | `docs/product/requirements/measurement-and-errors.md:255`, `server/app/features/client_reports/api.py:126-138,409-416,477-505`, `server/app/logs.py:56-67`, `docs/decisions/0010-ops-logs-seoul-buckets.md:30` | 어긋남 6 |
| 버린 보고 수 | 서버가 분마다 센다 | JSON 줄 `report_drop`(`minute`, `dropped`, 이유별 수) | 문서: 14일 | Google Cloud Logging(계획) | 엔드포인트 두드림 경보 | `server/app/features/client_reports/api.py:193-220` | — |
| IP 주소(클라이언트 보고 횟수 제한) | 요청 헤더 `X-Forwarded-For` 첫 값(Worker가 `CF-Connecting-IP`로 덮어씀) | 서버 인스턴스 **메모리만**. 키: IPv4 그대로, IPv6 앞 64비트. 로그에 남기지 않는다 | 60초 창. 창 밖 기록은 다음 요청 때 버린다. 키는 10,000개까지 | — | IP마다 60초에 30번 제한 | `server/app/features/client_reports/api.py:79-81,158-191,280-308`, `infra/worker/src/index.js:50-55` | — |
| User-Agent | 요청 헤더 | 원문은 저장하지 않는다. 거친 값 셋(`browser`, `browser_major`, `os`)만 보고 줄에 남긴다. 512바이트 넘으면 `other` | 보고 줄과 같다 | — | 카카오톡 안 브라우저 문제 가리기 | `server/app/features/client_reports/api.py:321-353` | — |
| Cloud Run 기본 요청 로그 | Cloud Run이 자동으로 만든다(주소 전체·IP·User-Agent 포함, 가정) | 계획: 제외 필터로 어디에도 저장하지 않는다 | 계획: 저장 안 함. 이미 `_Default`에 쌓인 것은 `_Default` 기간(기본 30일, 가정) 뒤 사라짐 | Google Cloud Logging | — | `docs/ops/logging.md:16,34-38,87-94`, `docs/product/requirements/measurement-and-errors.md:212` | 어긋남 6 |
| uvicorn 접근 로그 | uvicorn | 버린다(어느 핸들러에도 닿지 않음) | — | — | 실제 경로(초대 코드)를 남기지 않기 | `server/app/logs.py:254-260` | — |
| 예약 작업·마이그레이션 로그 | Cloud Run Job(공개일, 정리, 마이그레이션) | 표준 출력: 개수 JSON 한 줄, 실패면 예외 종류. 시즌 id·번호 없음. 위치: `_Default`(싱크가 `cloud_run_revision`만 받음) | `_Default` 기간(확인 못 함, 기본 30일 가정) | Google Cloud Logging(`_Default` 위치 `global`, 가정) | 작업 확인 | `server/app/jobs/reveal.py:251-289`, `server/app/jobs/cleanup.py:122-141`, `docs/ops/logging.md:31,85` | 어긋남 2 |
| Cloud SQL 서버 로그 | PostgreSQL | 플래그로 파라미터·SQL 문장을 남기지 않게 한다(계획). 위치는 레포에 없다 | 확인 못 함 | Google Cloud | DB 오류 | `docs/ops/deploy.md:85-97` | 어긋남 2 |

## 5. 외부 업체와 위치

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 문자 발송 | 서버 → `https://api.solapi.com` `POST /messages/v4/send-many/detail` | 보내는 값: 받는 번호(국내 형식), 발신번호, 본문(`[Retrospect] 인증번호 {6자리}...` 또는 계정 삭제 문구), 종류 `SMS` | 솔라피 쪽 보관은 레포에 없다 | 솔라피(나라·위치는 레포에 없다) | 인증번호 보내기 | `server/app/sms.py:125-139,214-226`, `server/app/features/auth/api.py:227`, `server/app/features/accounts/api.py:201`, `docs/decisions/0005-sms-provider.md:13-15` | 어긋남 7 |
| 카카오 로그인 | 브라우저가 `kauth.kakao.com/oauth/authorize`로 간다. 서버 → `kauth.kakao.com/oauth/token`, `kapi.kakao.com/v2/user/me`, `/v1/user/unlink` | 서버는 회원번호 해시만 저장(1절) | 카카오 쪽 보관은 레포에 없다 | 카카오 | 로그인, 탈퇴 때 연결 끊기 | `server/app/kakao.py:133-134,159-224` | 어긋남 7 |
| API 앞단 | 모든 API 요청(`api.retro.dogu.im`) | Cloudflare Worker `retro-api`가 Cloud Run으로 넘긴다. 클라이언트 `X-Forwarded-For`는 버리고 `CF-Connecting-IP`로 덮어쓴다. Worker 코드는 실패할 때만 `{event, reason}` 한 줄을 남긴다(PR #648, 배포 전). 요청 기록(`invocation_logs = false`)과 추적(`[observability.traces] enabled = false`)은 끈다 | Cloudflare 쪽 기록·보관은 레포에 없다. 실패 줄에 Cloudflare가 덧붙이는 필드는 확인 전(`docs/ops/logging.md` "Worker 로그" (나)) | Cloudflare(무료 플랜, 공개일 전 유료로 올림 계획) | 도메인·요청 전달 | `infra/worker/src/index.js:1-10,20,45-57`, `infra/worker/wrangler.toml:7-8,12-14,18-26`(20줄·18-26줄은 `origin/main` f915973 기준, PM이 12-21에 확인), `docs/ops/domain.md:5,10,12` | — |
| 웹 호스팅 | 브라우저 → `retro.dogu.im` | Cloudflare Pages | Cloudflare 쪽 기록은 레포에 없다 | Cloudflare | 웹 파일 내려주기 | `docs/ops/domain.md:5,9`, `docs/decisions/0004-hosting.md:22` | — |
| API 서버·예약 작업 | Worker → Cloud Run 기본 주소 | Cloud Run 서비스 `retrospect-api`, Job `retrospect-reveal`·`retrospect-cleanup`·`retrospect-migrate` | — | Google Cloud(계획: 서울 `asia-northeast3`) | 서비스 | `docs/decisions/0004-hosting.md:19-21`, `docs/ops/deploy.md:3,6,280,306,348-365` | — |
| DB | 서버 | Cloud SQL PostgreSQL 16 `db-g1-small`, 단일 영역 | 계획: 자동 백업·시점 복구 켬. 보관 기간 옵션은 명령에 없다 | Google Cloud(계획: 서울) | 데이터 저장 | `docs/ops/deploy.md:80-99` | — |
| 키·비밀 | 서버 설정 | 번호 키셋 둘은 Cloud KMS 키로 암호화한 채 Secret Manager에. 비밀은 `--locations=asia-northeast3`로 서울에만 복제(계획) | — | Google Cloud(계획: 서울) | 번호 암호화 | `docs/ops/deploy.md:119-123,191`, `server/app/security/keys.py:129-144` | — |
| 웹 글꼴 | 빌드에 묶음(`@fontsource`) | 우리 출처에서 내려준다. 외부 글꼴 요청 없음 | — | — | — | `web/src/lib/ui/fonts.css:2-7`, `web/csp.config.js:15` | — |

## 6. 기기 저장소(웹)

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| 쓰던 글 `draft:{초대 코드}:{질문 id}`(`~edit` 붙은 것 포함) | 글쓰기 화면 입력 | `localStorage`. 값: `body`(답 본문), `updatedAt`, `ownerUserId`(계정 id 또는 null), `baseAnswerId`, `loaded` | 남기기 성공 때 지움. 로그아웃·계정 삭제 때 모두 지움. 마지막으로 고친 뒤 30일 지나면 앱 시작 때 지움. 다른 계정으로 로그인하면 남의 글 지움 | 사용자 기기 | 로그인 전에 쓴 글·새로고침 뒤 글 지키기 | `web/src/lib/platform/types.ts:21-30`, `web/src/lib/features/answer/draft.ts:7,49,130-171`, `web/src/lib/features/answer/drafts.ts:14-16`, `web/src/lib/platform/web/storage.ts:3,13` | 어긋남 1 |
| 쓰던 글 `draft:*` 다른 기기 | 같은 계정으로 쓴 다른 기기 | `localStorage`. 로그아웃·계정 삭제는 그 기기에서만 지운다 | 다른 기기의 글은 마지막으로 고친 뒤 30일 지나면, 또는 다른 계정으로 로그인할 때 지운다 | 사용자 기기 | 위 행과 같다 | `web/src/lib/features/auth/state.svelte.ts:202`, `web/src/lib/features/answer/draft.ts:157-170` | 어긋남 1 |
| 얼굴 짓기 중 후보 `iconDraft` | 서버 얼굴 후보 응답 | `localStorage`. 값: 후보 얼굴 목록(9개 값), 커서, `ownerUserId` | 저장 성공(처음 짓기 끝)·로그아웃·계정 삭제·다른 계정이면 지움 | 사용자 기기 | 새로고침 뒤 같은 후보 보이기 | `web/src/lib/platform/types.ts:43-52`, `web/src/lib/features/answer/draft.ts:138`, `web/src/lib/features/auth/face-policy.ts:8`, `web/src/lib/features/auth/LoginSheet.svelte:387-389` | 어긋남 1 |
| 안내 봄 표시 `seen:invite-{초대 코드}`, `seen:hint-{초대 코드}`, `seen:hint-revealed-{초대 코드}`, `seen:tour-{종류}` | 화면이 적는다 | `localStorage`. 값: `{v, seenAt}`. 키에 초대 코드가 들어간다 | 지우는 코드 없음. 로그아웃·계정 삭제에도 남는다 | 사용자 기기 | 안내를 한 번만 보이기 | `web/src/lib/features/yard/bubbles.ts:12-13,61,65`, `web/src/lib/platform/types.ts:53-57`, `web/src/lib/features/answer/draft.ts:34` | 어긋남 1 |
| 아지트 장면 봄 표시 `seen:furniture-bookshelf`, `seen:keepsake-{오브제}-{해}` | 화면이 적는다 | `localStorage`. 값: `{v, seenAt}` | 로그아웃·계정 삭제 때 지움 | 사용자 기기 | 장면을 한 번만 보이기 | `web/src/lib/features/azit/scene-keys.ts:2-9,40-42`, `web/src/routes/+layout.ts:14` | 어긋남 1 |
| 카카오 돌아갈 곳 `kakaoReturn` | 카카오로 떠나기 전 | `sessionStorage`(이 탭만). 값: `v`, `action`, `from`(경로), `code`(초대 코드), `questionId`, `previousUserId`(남기기가 401을 받은 계정 id, #757), `sent`. 토큰·번호·본문은 거절 | 탭을 닫으면 사라짐. 돌아와 쓴 뒤 지움 | 사용자 기기 | 카카오에서 돌아와 하던 일 잇기 | `web/src/lib/platform/web/tab.ts:3-4,23-30`, `web/src/lib/platform/types.ts:83-100`, `web/src/lib/features/auth/kakao.ts:70-101` | 어긋남 1 |
| 로그인 여부 | `GET /auth/me` | 메모리만. 기기 저장소에 쓰지 않는다. 탭 사이 알림은 BroadcastChannel | 탭이 열린 동안 | — | 화면 상태 | `docs/architecture/web-client-auth.md:46`, `web/src/lib/platform/types.ts:12-15` | — |
| 데모·개발 전용 키 `dev:azit-bubble`, `mock:kakao` | 데모·모의 API 빌드 | 운영 빌드는 읽지 않는다 | — | — | 테스트 | `web/src/lib/features/azit/bubble-flag.ts:6-18`, `web/src/mocks/state.ts:6`, `web/src/hooks.client.ts:59-67` | — |
| 앱 토큰 저장 | 앱(Capacitor)만, 아직 출시 전 | 예정: `{ token, expires_at }`만 | — | — | 앱 로그인 유지 | `docs/architecture/web-client-auth.md:105,113-117` | — |

## 7. 계정 삭제 때

| 항목 | 지우나 | 근거 |
|---|---|---|
| 계정 행(번호 암호문·번호 해시·카카오 해시·닉네임·얼굴·변경권·아지트 말풍선) | 지운다 | `server/app/features/accounts/service.py:1191-1194`, `docs/architecture/contracts/accounts-delete.md:99-100` |
| 내 답 | 지운다(행 삭제. 익명화가 아니다) | `server/app/features/accounts/service.py:1151-1154` |
| 내가 쓴 한마디, 내 답에 달린 남의 한마디 | 지운다(FK CASCADE) | `server/app/db/models.py:427-432`, `docs/architecture/contracts/accounts-delete.md:142` |
| 세션(다른 기기 포함) | 지운다 | `server/app/features/accounts/service.py:1173-1178` |
| 이 번호의 `otps`·`auth_phone_states` | 지운다(번호 계정만) | `server/app/features/accounts/service.py:1179-1190` |
| 잡아 둔 이름·아이콘, 후보·제안 요청 기록, 연출 본 기록, 얼굴 장식 명단 | 지운다(FK CASCADE) | `server/app/db/models.py:380-381,399-400,523-524,542-543,561-562,579-580` |
| 남의 답이 없는 내 시즌(질문 포함) | 지운다 | `server/app/features/accounts/service.py:1155-1164` |
| 남의 답이 있는 내 시즌 | 남긴다. `owner_user_id`만 비운다. 제목·질문·남의 답은 남는다 | `server/app/features/accounts/service.py:1165-1172` |
| 카카오 연결 | 지운 뒤 끊는다. 실패해도 삭제는 그대로, 다시 시도 없음 | `server/app/features/accounts/api.py:668-675`, `docs/architecture/contracts/accounts-delete.md:128-132,173` |
| 운영 로그 | 지우지 않는다. 버킷 보관 기간이 지나면 사라진다. 로그에는 계정 id가 없고 이벤트에 시즌 id가 있다 | `docs/decisions/0010-ops-logs-seoul-buckets.md:12,29-30`, `docs/architecture/contracts/accounts-delete.md:179` |
| DB 백업 사본 | 정하지 않았다 | `docs/architecture/contracts/accounts-delete.md:16,178` |
| 기기 저장소 | 쓰던 글·`iconDraft`·아지트 장면 봄 표시는 지운다. 안내 봄 표시(`seen:invite-*` 등)는 남는다 | 6절 |
| 삭제 이벤트 | `account_deleted` 줄 하나(계정 id 없음) | `server/app/features/accounts/api.py:580,675` |

## 8. 백업

| 항목 | 어디서 받나 | 어디에 두나 | 얼마나 두나 | 누구에게 맡기나 | 목적 | 근거 | 어긋남 |
|---|---|---|---|---|---|---|---|
| DB 자동 백업·시점 복구 | Cloud SQL | 계획: `--backup --enable-point-in-time-recovery`. 백업 위치 옵션 없음 | 확인 못 함. 명령에 보관 개수·일수 옵션이 없고, 계약은 "처리방침과 함께 정한다"고 적는다 | Google Cloud | 복구 | `docs/ops/deploy.md:82,96,642`, `docs/architecture/contracts/accounts-delete.md:178` | — |

## 어긋남 목록

고치지 않았다. 양쪽 근거만 적는다.

1. 자동 수집 장치가 세션 쿠키 하나라고 적은 문서와 실제가 다르다.
   - 문서: `docs/product/requirements/measurement-and-errors.md:248` "세션 쿠키(로그인 유지)만 있다".
   - 실제: 쿠키 `__Host-kakao_state`(`server/app/features/auth/kakao_state.py:37-39`), `localStorage`의 `draft:*`·`iconDraft`·`seen:*`(`web/src/lib/platform/web/storage.ts:3`), `sessionStorage`의 `kakaoReturn`(`web/src/lib/platform/web/tab.ts:29`).
2. 서울 버킷 밖에 남는 로그가 있다.
   - 문서: `docs/decisions/0010-ops-logs-seoul-buckets.md:22`(서울 버킷 셋), `docs/ops/logging.md:85`는 마이그레이션 Job 로그만 `_Default`에 남는다고 적는다.
   - 실제: 싱크 필터가 `resource.type="cloud_run_revision"`만 받는다(`docs/ops/logging.md:31`). 공개일 Job·정리 Job도 Cloud Run Job이다(`docs/ops/deploy.md:306,353`). Cloud SQL 서버 로그도 싱크 밖이다(`docs/ops/deploy.md:85-97`). 이 로그들의 위치·기간은 `_Default`를 따른다(가정).
3. 계정 삭제 계약의 "함께 지워지는 것" 목록에 `icon_holds`가 없다.
   - 계약: `docs/architecture/contracts/accounts-delete.md:99`(잡아 둔 이름, 후보·제안 요청 기록, 명단만 적음).
   - 코드: `icon_holds.user_id` FK `ON DELETE CASCADE`(`server/app/db/models.py:561-563`). 동작은 지운다. 목록만 빠졌다.
4. 개발용 문자 발송기가 번호 끝 4자리를 로그에 남긴다.
   - 코드: `ConsoleSender`가 `mask_phone` 값(끝 4자리 포함)을 INFO로 남긴다(`server/app/sms.py:43`). 운영 서버도 `SMS_SENDER=console`이면 이 발송기를 쓴다(`server/app/main.py:308-309`).
   - 문서: 배포 뒤 확인에서 세 버킷에 번호 끝 4자리가 나오면 안 된다(`docs/ops/logging.md:231`).
   - 운영은 `solapi`를 쓰는 계획이라(`docs/decisions/0005-sms-provider.md:25`) 실제로 남는지는 설정에 달렸다.
5. 기간이 없는 표가 있다.
   - 정리 작업 계약이 `auth_phone_states`, `nickname_holds`, `icon_candidate_requests`, `nickname_suggestion_requests`를 "후속 이슈"로 뺐다(`docs/architecture/contracts/cleanup-job.md:15`). `icon_holds`는 그 목록에도 없다.
   - 그래서 계정이 없는 번호의 `auth_phone_states` 행(번호 해시)은 계속 남는다(`server/app/features/auth/service.py:279-281`). 풀린 잡아 둔 이름·아이콘 행도 누가 넘겨받기 전까지 남는다(`server/app/db/models.py:532-535,551-554`).
   - 문서와 코드는 서로 맞다. 처리방침에 "보유 기간"을 적을 값이 없다는 점이 어긋남이다.
6. 로그 보관 기간은 문서 값만 있고 만들었다는 기록이 없다.
   - 문서: 90/30/14일(`docs/ops/logging.md:10-14`, `docs/decisions/0010-ops-logs-seoul-buckets.md:22`, `docs/architecture/contracts/accounts-delete.md:179`).
   - 같은 문서 머리: "아직 아무 명령도 실행하지 않았다"(`docs/ops/logging.md:3`). 레포 안에 버킷 설정 파일(IaC)은 없다.
7. 처리 위탁 업체 목록이 짧다.
   - 문서: `docs/product/requirements/measurement-and-errors.md:247`, `:257`은 Google Cloud와 Cloudflare만 적는다.
   - 실제로 개인정보가 나가는 곳: 솔라피(번호·인증번호 문자, `server/app/sms.py:220-222`), 카카오(로그인, `server/app/kakao.py:159-224`).

## 레포에 없는 사실

1. 운영 자원이 실제로 있는지와 그 설정: Cloud Run·Cloud SQL·KMS·Secret Manager·로그 버킷·싱크·제외 필터·Scheduler. `docs/ops/deploy.md:3`은 "아직 아무 GCP 자원도 만들지 않았다", `docs/ops/logging.md:36`은 "이미 운영 배포가 있었다면"이라고 적는다. 실제 리전·보관 기간은 콘솔이나 `gcloud describe`로 확인한다.
2. DB 백업 보관 기간·백업 위치·시점 복구 로그 기간.
3. `_Default` 로그 버킷의 실제 보관 기간·위치(기본 30일·`global`은 가정, `docs/product/requirements/measurement-and-errors.md:118-119`).
4. 카카오 개발자 콘솔의 동의 항목(무엇을 동의받는지). 서버 인가 주소에 `scope`가 없다(`server/app/kakao.py:159-168`).
5. 솔라피와의 계약 여부, 솔라피의 발송 기록 보관 기간, 처리 위치(나라). 발신번호 등록·전송자격인증 진행 상태(`docs/decisions/0005-sms-provider.md:15`).
6. Cloudflare가 Worker·Pages 요청에 대해 남기는 기록(IP 포함)과 기간, Cloudflare가 붙이는 쿠키(예: 봇 관리 쿠키)가 있는지. Workers 로그 기능을 켰는지(`docs/product/requirements/measurement-and-errors.md:221`은 "켜지 않는다" 추천).
7. Google Cloud·Cloudflare의 처리 위탁 계약(약관 동의) 상태, 국외 이전 여부의 법적 판단.
8. 개인정보 보호책임자, 사업자 정보(상호·대표·주소·연락처), 문의 창구.
9. 만 14세 미만 처리 방침. `web/src`, `server/app`, `docs/product`, `docs/architecture`에서 `14세|만 14|birth|생년|나이`를 찾았다. 나이를 묻거나 막는 코드·규칙은 없다. 정책은 레포에 없다.
10. 처리방침 시행일, 개정 고지 방법.
11. 앱(Capacitor) 출시 시 저장 방식(`docs/architecture/web-client-auth.md:113-117`의 선택지). 12/25에는 웹뿐이다(가정).

## 없음을 확인한 것

| 무엇 | 어떻게 확인했나 | 결과 |
|---|---|---|
| 광고·외부 분석 스크립트 | `web/src/**`, `web/package.json`, `server/app/**`, `server/pyproject.toml`, `infra/**`에서 `sentry|gtag|google-analytics|googletagmanager|posthog|amplitude|mixpanel|datadog|hotjar|clarity|facebook|pixel|adsense|admob|firebase`(대소문자 무시) | 이름 일치는 `PixelIcon`·`devicePixelRatio` 같은 화면 코드뿐이다. 분석·광고 패키지 없음. `web/package.json`의 런타임 의존성은 `web-vitals`와 `bits-ui` 2.24.1 둘이다(`web/package.json:62-65`. `web-vitals` 값은 우리 API로만 보낸다, `web/src/hooks.client.ts:28-33`) |
| 제3자 출처로 나가는 요청 | `web/csp.config.js:9-20` CSP: `script-src 'self'`, `connect-src 'self' https://api.retro.dogu.im`, `font-src 'self'`, `img-src 'self' data: blob:`. `web/src/app.html:1-15`에 외부 스크립트·링크 없음. `web/src`에서 `https?://` 검색 결과는 API 주소와 카카오 돌아오는 주소(설명 글)뿐 | 브라우저가 우리 웹·API 말고 부르는 곳은 카카오 로그인 화면 이동 하나다 |
| 측정용 쿠키 | `web/src`에서 `document.cookie` 검색: 0건. 서버 `Set-Cookie`는 `__Host-session`, `__Host-kakao_state` 둘뿐(`server/app/features/auth/web_session.py:84,89`, `server/app/features/auth/kakao_state.py:51-58`) | 없음 |
| 기기 id·지문 | `web/src`에서 `fingerprint|deviceId|device_id|serviceWorker|caches.open|navigator.geolocation|navigator.sendBeacon|getUserMedia`: 0건. 클라이언트 보고는 `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`(`web/src/lib/api/report.ts:266-273`) | 없음 |
| IndexedDB | `web/src`에서 `indexedDB|IndexedDB`: 0건 | 없음 |
| 제3자 제공(업체에 맡기는 것 밖) | 서버 밖으로 나가는 HTTP 호출: `server/app`에서 `httpx.AsyncClient`를 쓰는 곳은 `server/app/sms.py:174`(솔라피), `server/app/kakao.py:263`(카카오) 둘뿐 | 그 밖에 데이터를 보내는 곳 없음 |
| 로그의 IP·User-Agent 원문 | `server/app`에서 `x-forwarded-for|user-agent|client.host|scope["client"]` 검색: 클라이언트 보고의 횟수 키·거친 값 계산에만 쓴다(`server/app/features/client_reports/api.py:294-353`). 요청 로그 줄 키에 없다(`server/app/main.py:625-632`) | 없음 |
| 로그의 계정 id | 이벤트 키 표(`server/app/logs.py:56-67`)와 요청 로그 키(`server/app/main.py:625-632`)에 `user_id` 없음 | 없음 |
| 공개일 알림 문자 | `server/app/jobs/reveal.py`에 문자 발송 호출 없음(문자 발송은 `auth/api.py`·`accounts/api.py`의 인증번호뿐) | 12/25 코드에는 없음. ADR 0005는 "공개일 알림"을 쓸 곳으로 적는다(`docs/decisions/0005-sms-provider.md:9`, 예정) |
