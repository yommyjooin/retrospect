# 계정 삭제 계약

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정 (2026-11-18)
- 관련 기능(features.json id): `account-delete`
- 관련 요구사항: `docs/product/requirements/account-delete.md` (대표 확정)
- 관련 이슈: #31
- 기반 계약: `contracts/auth.md`(인증번호, 세션, 제한), `contracts/seasons.md`, `contracts/answers.md`, `server-foundation.md`

## 범위

- 다루는 것: 지울 것 미리 보기, 삭제 확인용 인증번호 받기, 계정 삭제(계정·세션·내 답·인증 기록 지우기, 내가 주인인 시즌 정리), 주인 없는 시즌.
- 다루지 않는 것: 카카오 계정의 다시 확인(#30), "탈퇴한 사용자"로 답 남기기, 시즌 주인 넘기기, 화면(로드맵 6), 앱 안 삭제(로드맵 9b), 백업·로그 보관 기간.

## 실행 환경

- `create_app`, `sms_sender`, `clock`, 준비 실패 `503`, 처리 중 DB 오류 `503`은 auth 계약과 같다. 이 계약의 모든 시간 규칙(인증번호 만료·간격·횟수·잠금, 세션 만료)은 `clock()`으로 판단한다.
- 인증 순서는 answers 계약 "공통"과 같다: 준비 안 됨 `503` → 헤더 없음·형식 틀림 `401` → naive `clock` `503` → 세션 조회 DB 오류 `503`, 모르는·만료된 토큰 `401` → 그 뒤 엔드포인트별 검사.

## 용어 (이 계약 안에서)

- **삭제하는 계정**: 요청의 세션 계정.
- **내 답**: `Answer.user_id`가 삭제하는 계정인 답. 어느 시즌이든, 공개 전후 어느 질문이든.
- **남의 답**: 시즌 S의 답 중 내 답이 아닌 것(`user_id`가 다른 계정이거나 `NULL`인 행 모두).
- **지울 시즌**: 삭제하는 계정이 주인이고 남의 답이 없는 시즌.
- **남길 시즌**: 삭제하는 계정이 주인이고 남의 답이 하나 이상 있는 시즌.

## 데이터

- `Season.owner_user_id`는 `NULL`을 허용한다(**주인 없는 시즌**). FK `users.id`는 `ON DELETE SET NULL`. 이 계약 밖의 엔드포인트로는 `NULL`이 되지 않는다.
- `Otp.purpose: str` — `"login"` | `"account_delete"`. NOT NULL, ORM 기본값과 DB `server_default` 모두 `"login"`, CHECK 제약.
- 마이그레이션 `0007`(리비전 id `"0007"`, `down_revision` `"0006"`): 위 두 가지를 바꾼다. 기존 인증번호는 `"login"`. `downgrade`는 `owner_user_id`가 `NULL`인 시즌이 있으면 실패한다(실패하면 바뀐 것이 남지 않는다). 없으면 NOT NULL·FK·`purpose`를 0006 상태로 되돌린다.

## 인증번호 목적 (auth 계약에 더하는 것)

- 한 번호에 유효한 인증번호는 언제나 많아야 하나다(auth 계약: 가장 최근에 발급된 것). 그 인증번호는 목적 하나를 가진다.
- `POST /auth/otp/request`는 `"login"`, `POST /me/delete/otp`는 `"account_delete"` 인증번호를 만든다. 어느 쪽이든 새로 만들면 이 번호의 이전 인증번호는 목적과 상관없이 무효다.
- `POST /auth/otp/verify`는 가장 최근 인증번호의 목적이 `"login"`일 때만 유효하다고 본다. `"account_delete"` 인증번호의 `code`를 보내면 auth 계약의 "그 밖의 실패"(`400 invalid_code`)이고, 그 실패는 auth 계약대로 연속 실패 수에 센다. 이때 그 `"account_delete"` 인증번호의 틀린 시도 수는 늘지 않는다.
- `POST /me/delete`도 같은 방식으로 `"account_delete"`만 유효하다고 본다.
- 다시 받기 간격, 시간당·하루 횟수, 연속 실패 잠금은 번호 단위이고 두 목적을 함께 센다.

## 공통

- 모든 엔드포인트는 로그인이 필요하다. `401 {"error": "unauthorized"}` + `WWW-Authenticate: Bearer`.
- 요청·응답 본문은 JSON. 오류 본문은 항상 `{"error": "<코드>"}` 하나의 키만 갖는다.
- 오류 코드: `invalid_body`, `invalid_code`, `too_many_requests`, `unauthorized`, `unavailable`.
- `429`의 `Retry-After`는 auth 계약과 같다.
- 이 계약의 엔드포인트를 처리하는 동안의 응답 본문·헤더·로그(모든 로거, 모든 레벨)에 번호 원문, 인증번호, 세션 토큰, 답 본문이 나오지 않는다. 번호는 `mask_phone` 결과만. (다른 계약의 엔드포인트 로그는 그 계약을 따른다.)

## 인터페이스

### `GET /me/delete/preview`

- 성공: `200`, 키는 정확히 이것뿐이다:

```
{
  "answer_count": int,
  "seasons_to_delete": [{"id": str (UUID), "title": str}, ...],
  "seasons_to_keep": [{"id": str (UUID), "title": str}, ...]
}
```

- `answer_count`: 내 답 개수(모든 시즌).
- `seasons_to_delete`: 지울 시즌, `seasons_to_keep`: 남길 시즌. 둘 다 `created_at` 내림차순, 같으면 `id` 문자열 오름차순. 없으면 빈 배열.
- 요청을 처리하기 시작한 시점의 DB 상태다. 바뀌는 것은 없다. 실제 삭제는 `POST /me/delete` 시점의 상태로 다시 판단한다.
- 남의 답의 개수·닉네임·본문은 내려주지 않는다.

### `POST /me/delete/otp`

- 요청 본문: 없음. 있으면 무시한다.
- 성공: `202 {"expires_in": 180, "resend_after": 60}`
  - 삭제하는 계정의 번호(`users.phone_enc`를 복호화한 E.164)로 `"account_delete"` 인증번호를 만든다. 형식·난수 규칙은 auth 계약과 같다.
  - `sms_sender.send(e164, text)`를 정확히 한 번 부른다. `text`에는 인증번호 6자리와 `"계정 삭제"`라는 글자가 그대로 들어간다(로그인 문자와 구분해 번호 주인이 알아채게).
- 오류: 다시 받기 간격, 시간당·하루 횟수, 잠금 → `429 too_many_requests`. 문자 발송 실패 → `503 unavailable`(수락으로 센다). 모두 auth 계약 `POST /auth/otp/request`와 같은 규칙이고 같은 번호의 횟수를 함께 센다. `429`이면 문자를 보내지 않고 이전 인증번호도 무효로 만들지 않는다.

### `POST /me/delete`

- 요청: `{"code": str}`. 다른 키는 무시한다.
- 검사 순서. 앞 단계에서 걸리면 뒤는 보지 않는다:
  1. 인증 `401`
  2. 본문이 JSON 객체가 아니거나 깨졌으면 `400 invalid_body`
  3. `code`가 정확히 ASCII 숫자 6자리 문자열이 아니면 `400 invalid_code`. 시도 횟수에 세지 않는다.
  4. 이 번호가 잠금 중이면 `429 too_many_requests`(`code`가 맞아도). 시도 횟수에 세지 않는다.
  5. 이 번호의 유효한 `"account_delete"` 인증번호와 `code`가 같지 않으면 `400 invalid_code`. 틀림, 만료(180초), 이미 사용, 5번 틀려 무효, 없음, 가장 최근 인증번호가 `"login"` — 모두 같은 응답이다. 틀린 시도 수와 연속 실패 수는 auth 계약 `POST /auth/otp/verify`와 같은 규칙으로 늘어난다(잠금 10번 포함).
- 성공: `204` (본문 없음). 인증번호를 맞다고 판단해 쓰는 것과 아래 1–6이 모두 한 트랜잭션이다. 하나라도 실패하면 아무것도 바뀌지 않고 `503`이다: 그 인증번호는 쓰이지 않은 채로 남고(같은 `code`로 유효 기간 안에 다시 시도할 수 있다), 연속 실패 수도 그대로다.
  1. 내 답을 모두 지운다.
  2. 지울 시즌을 지운다(그 시즌의 질문과 답도).
  3. 남길 시즌의 `owner_user_id`를 `NULL`로 둔다. 시즌의 다른 열(`title`, `theme`, `reveal_at`, `invite_code`, `created_at` 등)과 질문, 남의 답은 그대로다.
  4. 삭제하는 계정의 세션을 모두 지운다(다른 기기의 세션 포함).
  5. 이 번호의 `phone_hash`로 저장된 인증번호(`otps`)와 번호 상태(`auth_phone_states`) 행을 모두 지운다.
  6. 계정 행(`users`: `phone_enc`, `phone_hash`, `nickname`, `nickname_key` 포함)을 지운다.
- 삭제 뒤 남는 것: 어느 테이블의 어느 열에도 삭제한 계정의 id, `phone_hash`, 번호 암호문, 닉네임, 닉네임 키, 세션 토큰 해시, 내 답의 본문이 남지 않는다(비활성화 표시가 아니라 행 삭제).
- "지울 시즌"과 "남길 시즌"은 이 트랜잭션 안에서 판단한다(미리 보기 결과가 아니다).

## 삭제 뒤의 동작

- 삭제한 계정의 토큰은 모든 엔드포인트에서 `401`이다.
- 같은 번호로 다시 로그인하면 `is_new_user: true`인 새 계정이다. 이전 계정과 `user.id`가 다르고, 닉네임은 `null`, 내 시즌·내 답은 없다. 인증번호 요청 제한도 처음부터 다시 센다(60초 다시 받기 간격 포함: 삭제 직후 `POST /auth/otp/request`는 `202`).
- 삭제한 계정의 닉네임(같은 `nickname_key`)은 바로 다른 계정이 정할 수 있다.
- 다른 참여자의 시즌 요약(`GET /invites/{code}/summary`)과 답 목록(`GET /invites/{code}/answers`)에서 내 답은 사라지고 `answer_count`(`InviteSeason`, `SeasonDetail`)도 그만큼 줄어든다.
- 주인 없는 시즌:
  - `GET /invites/{code}`, `GET /invites/{code}/summary`는 그대로 동작한다. 요약의 `viewer.is_owner`는 누구에게나 `false`.
  - `GET /seasons`에는 누구에게도 나오지 않고, `GET /seasons/{season_id}`는 누구에게나 `404 not_found`.
  - 답 작성·수정·삭제, 공개 전후 규칙은 answers 계약 그대로다. 공개 뒤 본문을 볼 수 있는 계정과 공개 뒤 질문에 답할 수 있는 계정은 참여자뿐이다.
  - 공개일은 그대로 온다.
- 삭제한 계정이 다른 시즌에 쓴 답 때문에 그 계정이 참여자였던 시즌은, 그 시즌 주인과 남은 참여자에게 그대로다.

## 경계와 오류

- 인증번호: 발급 후 179초 → `204`, 180초 → `400 invalid_code`. 4번 틀린 뒤 맞는 `code` → `204`, 5번 틀린 뒤 → `400`.
- `POST /me/delete/otp` 뒤 `POST /auth/otp/request`를 하면(간격이 지난 뒤) 삭제용 인증번호는 무효다. 그 반대도 같다.
- 로그인용 인증번호의 맞는 `code`를 `POST /me/delete`에 보내면 `400 invalid_code`.
- 내가 주인인 시즌에 내 답만 있거나 답이 없으면 → 지울 시즌. 남의 답이 하나라도 있으면(공개 뒤 질문의 답도, `user_id`가 `NULL`인 답도) → 남길 시즌.
- 내 답이 없고 시즌도 없는 계정도 삭제된다(`204`).
- 동시성
  - 같은 계정이 같은 맞는 `code`로 `POST /me/delete`를 동시에 여러 번 보내면 정확히 하나만 `204`, 나머지는 `400 invalid_code` 또는 `401`이다(`503`이 아니다).
  - 삭제와 같은 계정의 답 작성·닉네임 바꾸기·시즌 만들기가 동시에 일어나면, 모두 끝난 뒤 그 계정의 행, 그 계정의 답, 그 계정이 주인인 시즌이 남지 않는다. 동시에 받은 다른 요청의 응답은 각자 규칙의 성공 또는 `401`이고 `503`이 아니다.
  - 내가 주인인 시즌에 다른 계정이 답을 쓰는 것과 삭제가 동시에 일어나면, 다른 계정이 `201`을 받은 답은 삭제 뒤에도 남아 있다(그 시즌은 남길 시즌이 된다). 시즌이 지워졌다면 그 계정의 응답은 정확히 `404 not_found`다(`400 invalid_question`이나 `503`이 아니다).

## 테스트하지 않는 것

- DB 백업과 운영 로그에 남은 사본: 보관 기간은 개인정보처리방침과 함께 정한다(대표 승인, 별도 작업).
- 실제 문자 발송: auth 계약과 같다.
- 카카오 계정: #30에서 카카오 회원번호 열을 더할 때 그 열도 계정 행과 함께 지워지는지 그 작업의 계약에 넣는다.
