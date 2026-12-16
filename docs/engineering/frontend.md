# 프론트 규칙: 구조, API 연결, 화면

> 독자: 에이전트(frontend-dev, designer, qa-reviewer, PM). 상태: 확정 (2026-11-19, ADR 0008). 2026-12-11 #261 반영(로그인한 `/`·로그인 끝이 시즌 탭 `/seasons`로). 2026-12-10 #211 반영(웹 첫 주소 화면 `features/auth` `Landing`, `/`의 세션별 화면, CI 목록 `flow-01c`). 2026-12-09 #190 반영(나만 보기를 계약 이름 `is_private`로, 연출 본 기록 `recordRevealSeen`, 모의 API 상태). 2026-12-07 #168 반영(흐름 02 화면, `features/yard`, 계약 전 임시 이름 `pending-wire.ts`, 모의 API 상태). 2026-12-07 #118 반영(얼굴 안내 46–49, 칸 아래 오류 27·28, 대표 12-07 2차). 2026-12-06 #118 반영(처음 짓기 `POST /me/profile`, 모의 API 상태). 2026-12-05 #89 반영(첫 화면 흐름, 모의 API 상태, 요청 결과 `send`). 2026-12-05 #35 반영(대표 D-4: 장면 엔진·플랫폼 어댑터 폴더, 48px·13px. 대표 D-1: 웹 세션은 API 쿠키. 설계는 `docs/architecture/web-client.md`). `web/`에 코드가 생기기 전에 정한 규칙이다. 첫 구현에서 맞지 않는 점이 나오면 이 문서를 먼저 고친다.

## 1. 구조

```
web/src/
  routes/               # URL별 페이지. 데이터 불러오기와 조립만 한다
  lib/
    features/
      auth/             # 인증번호 입력, 세션
      season/           # 시즌 만들기, 내 시즌, 공개일·전환일 고르기 `DateTimeRows`(#461: 터치는 기기 선택기, 컴퓨터 `(hover: hover) and (pointer: fine)`는 `CalendarPopover` 달력·`TimeListPopover` 시각 목록, 계산은 `picker.ts`, 자리·닫기는 `popover.ts`), 시즌 탭(`SeasonTab`·`list.ts`, #260. #360: 닫힌 시즌 카드에 "닫힘" 칩), 시즌 만들기 1단계 질문 세트 카드 그림(`SetArt`·`question-set-art.ts`, #464)
      answer/           # 답 쓰기, 공개 후 읽기 시트·넘겨보기(#201), 공개일 연출 끝 장면 `RevealEnd`와 읽기 시트 맨 아래 다시 보기 버튼(#282). #410 #401: 닫힌 시즌(`season.closed`)에서 `QuestionSheet`·`ReadSheet`는 내 답이 있는 질문 줄에만 "내 답" 칩을 두고 답 없는 줄은 글자만이며, `PaperWriter` `closed`는 보이는 답·나만 보는 답 모두 입력칸을 읽기 전용(서버 본문, 기기에 쓰던 글은 안 씀)으로 하고 머리 버튼·"다시 남기기"를 없앤다(#426, 대표 12-15 Q-426a). 보이는 답은 "나만 보기로 바꾸기"만 된다. 닫힌 시즌 보이는 답의 칩 이름은 ", 내 답 보기"다. 글쓰기를 연 사이 시즌이 닫혀 409 `season_closed`를 받으면 토스트 + 같은 글쓰기가 읽기 전용으로 바뀐다(쓰던 글은 기기에 남고 다시 보내지 않는다)
      account/          # 더보기 `/more`(#487: 맨 위 프로필 덩어리 = 큰 얼굴 120 + 연필 배지 + 라벨·이름. #465의 닉네임 줄 아이콘을 덮음)·닉네임 바꾸기 `/more/nickname`(#283)·얼굴 바꾸기 `/more/face`(#487), 계정 삭제
      diary/            # 다이어리 `/diary`: 시즌 묶음별 내 답, 동작 시트, 고치기·나만 보기·지우기(#281, 계약 diary.md). #360: 답의 질문 상태 표시·묶음 머리 "닫힘"(지운 시즌이면 "지운 시즌"만)·상태별 동작 줄은 `model.ts`가 정한다. #397: 글쓰기에서 409 `question_archived`·`question_deleted`를 받은 뒤 글쓰기를 닫으면 `GET /me/diary`를 한 번 다시 불러온다
      yard/             # 마당: 장면 위 머리·말풍선·반짝임·초대 링크 보내기(#168), 공개 후 마당 얼굴 장식(RevealedYard, #201, 16명 이상 #282), 공개일 연출(RevealStage, #282), 둘러보기 말풍선(`Tour.svelte` 부품·`tour.ts` 차례 계산·`bubbles.ts` `startTour` 표시 적기, #462: 공개 전 판은 `Yard`, 공개 후 판은 `RevealedYard` 안에 그린다. 시작은 `routes/i/[code]` 마당이 시트 없이 보일 때)
    ui/                 # 디자인 시스템: 버튼, 카드, 시트, 입력칸 (designer 산출물). 탭 첫 화면 머리 `TabHead`(시즌·다이어리·더보기가 함께 씀, #478)
    scene/              # 장면 엔진: 픽셀 그림, 자리 계산, 그리기, 이미지 굽기
    platform/           # 플랫폼 어댑터: 웹/앱 차이(진동, 공유, 사진첩, 토큰, 딥링크)
    api/                # 서버 API 클라이언트와 자동 생성 타입
```

- 기능 폴더는 서버 계약 하나와 맞춘다(`contracts/auth.md` ↔ `features/auth/`).
- 기능끼리는 상대 기능 폴더의 `index.ts`가 내보낸 것만 쓴다.
- `routes/`에 업무 규칙을 두지 않는다. `ui/`는 기능을 모른다.
- 오브제(트리, 케이크 등)는 `scene/`에서 "틀 + 시즌 정보(색, 제목, 공개일, 무늬) 조합"으로 그린다(`docs/product/vision.md` 오브제 그림 방향). 기능 코드는 오브제 종류를 분기하지 않는다.
- 의존 방향과 lint 규칙은 `docs/architecture/web-client.md` 2절을 따른다.

## 2. API 연결

- 서버 OpenAPI(`/openapi.json`)에서 TypeScript 타입을 생성한다(`openapi-typescript`). 생성 파일은 손으로 고치지 않는다.
- 서버 응답 모양이 바뀌면 타입을 다시 생성하고, 깨지는 화면을 같은 PR에서 고친다. CI에서 "생성 결과가 커밋된 것과 같은가"를 검사한다.
- 생성(#84): `cd web && npm run api:types`. 이 명령은 `server/`에서 `app.main:app.openapi()`를 실행해 `web/src/lib/api/openapi.json`(스냅샷)을 쓰고, `openapi-typescript`로 `web/src/lib/api/schema.d.ts`를 만든다. 두 파일을 커밋한다. 서버 없이 스냅샷만으로 다시 만들 때는 `npm run api:types -- --no-server`.
- CI 웹 작업이 `npm run api:types`를 돌리고 `git diff --exit-code`로 두 파일이 커밋과 같은지 본다. 서버 코드를 고친 PR이 스냅샷을 고치지 않으면 CI가 실패한다.
- 사실(#86 뒤, 2026-12-05 스냅샷): 서버 OpenAPI에 요청·응답 모델, 상태 코드, 오류 스키마(`Error`)가 있다. 응답 모양은 생성 타입 `components['schemas'][...]`에서 가져온다. 계약 문서를 손으로 옮겨 적지 않는다. 예: `answers.ts`의 `AnswerItemWire`는 `components['schemas']['AnswerItem']`의 별칭이다(밖에는 이 별칭으로 내보낸다).
- 생성 타입(`schema.d.ts`)은 `lib/api` 밖에서 import하지 않는다(lint).
- 계약 전 임시 이름(#168): 서버 계약이 아직 없는 필드·요청 모양은 기능 폴더의 `pending-wire.ts` 한 곳에서 생성 타입에 덧붙인다. 지금은 `features/answer/pending-wire.ts`의 `summary.has_new_answers`와 `summary.ornament_roster`(#201, 얼굴 장식 명단 `[{nickname, icon, is_me}]`, 공개 전·함께하지 않은 사람은 `null`, C-63, #76에 남김) 둘이다. 계약이 생기면 타입을 다시 생성하고 이 파일을 줄인다(#190: 나만 보기 `AnswerItem.is_private`와 `PATCH /answers/{answer_id}` `{"body"?, "is_private"?}`는 계약 #181이 생겨 생성 타입 `AnswerItemWire`·`AnswerPatchWire`로 옮겼다).
- 모의 API(#84): MSW 3(`msw/vite` 플러그인 + `src/mocks/handlers.ts`). 핸들러는 기능별 파일(`auth.ts` 로그인·인증번호·카카오, `profile.ts` 닉네임·아이콘 후보·`/me`, `seasons.ts` 초대·시즌·시즌 만들기·관리, `answers.ts` 답, `account.ts` 계정 삭제, `reports.ts` 클라이언트 보고 `POST /client-reports`(#193))에 두고 `state.ts`가 공용 메모리 상태다. 핸들러 주소는 `apiUrl('/경로')`(API 기본 주소 + 경로, `apiUrl.ts`)다. `*/경로`로 쓰면 Vite 모듈 요청(`/src/routes/seasons/+page.svelte`)을 가로챈다(#450). 테스트는 `vite.config.ts` `test.env`로 `VITE_API_BASE_URL=http://localhost:8080`을 쓴다. `handlers.ts`는 모아서 내보내기만 한다. `npm run dev`는 `.env.development`의 `VITE_MOCK_API=1`이면 서버 없이 돈다. `0`이면 `VITE_API_BASE_URL`(기본 `http://localhost:8080`)의 로컬 서버에 붙는다. 운영 빌드에는 MSW와 worker 파일이 들어가지 않는다.
- 모의 API 상태(#89, 흐름 01을 손으로 돌기). 같은 목록이 `src/mocks/`의 기능 파일 머리에도 있다. 새 항목은 한 줄로 보태고 다른 줄은 건드리지 않는다.
  - 로그인(`auth.ts`)
    - 인증번호 `123456`이 맞다. (#89)
    - 인증번호 `999999`는 확인 429(잠금). (#89)
    - 번호 끝자리 `0000`: 쓰던 번호(닉네임 "털실"과 아이콘). (#89)
    - 번호 끝자리 `1111`: 쓰던 번호(닉네임 전). (#89)
    - 번호 끝자리 `4201`·`4202`·`4203`: 받기 429(42·1800·86400초). (#89)
    - `X-Client: web` 로그인 응답에는 token이 없다. (#80)
    - 세션은 메모리 값이라 새로고침하면 로그인 전이다(`state.ts`). (#89)
    - 카카오에 다녀오는 한 번만 모의 세션·state를 탭 저장소(`mock:kakao`)로 넘긴다(전체 페이지 이동). (#30)
    - 카카오 start의 `authorize_url`은 가짜 카카오 화면 `/dev/kakao`(데모 플래그). 결과를 골라 돌아온 주소 `/auth/kakao`로 간다. (#30)
    - 카카오 code `mock-new` 새 계정, `mock-known` 쓰던 계정(닉네임 "귤빛"), `mock-other` 다른 계정. (#30)
    - 카카오 code `mock-expired` 400 `invalid_code`, `mock-down` 503, state가 다르거나 목적이 다르면 400 `invalid_state`. (#30)
  - 닉네임·아이콘(`profile.ts`)
    - 번호 끝자리 `4204`: 아이콘 후보 요청이 늘 429(37초, 닉네임 짓기의 "다른 얼굴" 꺼짐과 남은 시간을 볼 때). (#118)
    - `POST /me/icon-candidates`는 후보 8개씩(고정 목록을 돌림, 서버 뽑기는 흉내 내지 않음). (#118)
    - 후보 요청은 수락된 요청이 60초 안 10번 또는 3600초 안 100번이면 429(`Retry-After`는 풀릴 때까지 올림 초). (#118)
    - `POST /me/profile`은 닉네임 + 아이콘 한 요청(201, 같은 값이면 200, 다른 값이면 409 `profile_exists`). (#118)
    - 닉네임 "얼굴겹침"은 한 번 409 `icon_taken`. (#118)
    - `GET /me/profile`은 닉네임·아이콘. (#118)
    - 닉네임 없는 계정의 `PUT /me/nickname`은 409 `profile_required`. (#118)
    - 닉네임 눈오리·몽글·솔방울·크리스마스눈사람은 이미 있음(`nickname_taken`). (#89)
    - 닉네임 운영자는 막힘. (#89)
    - 번호 끝자리 `4205`: 쓰던 번호(닉네임 "털실"), 이틀 전 센 바꾸기로 바꾸기 잠김(예전 이름 "보리"를 잡아 둠, `auth.ts`). (#283)
    - `GET /me/profile`에 `nickname_changeable_at`(센 바꾸기 + 30일, 지금 할 수 있으면 `null`). (#283)
    - 번호 끝자리 `4206`: 쓰던 번호(닉네임 "털실"), 얼굴 바꾸기 변경권 0장(연필 배지 없음). 새 계정·카카오 계정은 1장. (#487)
    - `GET /me/profile`에 `icon_changeable`(닉네임이 있고 변경권 1장 이상). (#487)
    - `PUT /me/icon`은 계약 검사 순서 1–6(`profile_required` → `invalid_body` → `invalid_icon` → 같은 비교 키 200 → 변경권 0이면 409 `icon_change_unavailable` → 모의 참여자 셋의 얼굴은 409 `icon_taken` → 200 `{icon, icon_changeable}`). 바꾸면 떠난 얼굴을 30일 잡아 두고, 내 답의 작성자 얼굴·함께한 사람은 같은 지금 아이콘이다. (#487)
    - 후보(`POST /me/icon-candidates`)에서 지금 아이콘·잡아 둔 아이콘·모의 참여자의 얼굴을 뺀다. (#487)
    - `PUT /me/nickname`은 계약 검사 순서 1–6: 모양만 바꾸기·되돌리기(내 잡아 둔 이름)는 30일과 상관없이 200, 센 바꾸기는 30일 잠김(409 `nickname_change_too_soon`), 떠난 이름은 30일 잡아 둠. (#283)
    - 막는 이름: 운영자·관리자·Retrospect·탈퇴한 사용자를 품은 이름, "나", 시발·rape(시발점·grape는 됨). 닉네임 "잡아둔이름"은 다른 계정이 잡아 둔 이름(409 `nickname_taken`). (#283)
    - 바꾸기 닉네임에 "실패"가 있으면 한 번 503, "끊김"이 있으면 네트워크 끊김. (#283)
    - `POST /me/nickname-suggestions`는 "꾸밈말 + 띄어쓰기 + 이름" 3개. 이름 "제안없음"이면 0개, "제안제한"이면 429(37초). 60초 10번·3600초 100번 제한(아이콘 후보와 따로 셈). (#283)
  - 시즌(`seasons.ts`)
    - 초대 코드 `7K3M-Q9TD`: 공개 전 시즌. (#89)
    - 초대 코드 `0FF1-1NE0`: 연결 끊김. (#89)
    - 초대 코드 `S10W-S10W`: 2.5초 늦게 열림. (#89)
    - 그 밖의 초대 코드: 404. (#89)
    - 참여자의 첫 시즌 요약은 `has_new_answers: false`(처음 들어옴), 그 뒤 요약은 앞 요약에서 60초가 지났을 때만 `true`(숫자 없음). 로그인하면 처음으로. (#190)
    - 시즌 요약 `viewer`에 `reveal_seen`이 있다(연출 본 기록이 있으면 true). (#190)
    - `POST /invites/{code}/reveal-seen`: `7K3M-Q9TD`는 공개 전이라 409 `not_revealed`, 내 시즌 `M1NE-CCCC`(공개 후)는 처음 201·다음 200(같은 값), 그 밖의 내 공개 전 시즌은 409. 로그인하면 기록이 지워진다. (#190)
    - 응답 모양은 #76 계약(#93·#119)을 따른다. (#76)
    - 시즌에 `owner_nickname`이 있다(모의 주인 솔방울). (#99)
    - 공개일 질문(`after_reveal`)의 `text`는 `null`이다(모의 시즌은 늘 공개 전). 화면 모델(`toSeason`)은 문장 없는 질문을 뺀다. (#137)
    - 시즌에 `people_count`가 있다(답 개수 없음). (#76)
    - 함께한 사람에 아이콘이 있다. (#76)
    - 시즌 만들기·관리: 계약 이름(#172: `visibility`·`question_set`·`contribute_closes_at`·`past_season_at`, 공개일 `PUT /seasons/{id}/reveal-at`, "누가" `PUT /seasons/{id}/visibility`)과 관리 요청(#280, #294: `PATCH`·`DELETE /seasons/{id}`, 질문 `POST`·`PATCH`·`DELETE`, `close`·`reopen`, `closed`·`others_answered`·`archived`·`has_answers`)은 생성 타입이다. 모의도 #295(질문 `zone`, 구역 바꾸기 `{zone}`, 순서 바꾸기 `{zone_index}`)·#330(`PUT /seasons/{id}/past-season-at`)·`GET /season-options`(세트 질문 `{text, zone}`)을 계약대로 따른다. 모의에 계약 밖 이름은 없다: SeasonDetail에 `people`이 없고 함께한 사람은 시즌 요약 `participants`, `PATCH /seasons/{id}`는 `title`만 보고 다른 키는 무시(없으면 400 `invalid_title`), 지난 시즌(지금 ≥ `past_season_at`)은 409 `season_past`. 지운 질문은 응답에서 빠지고 `position` 자리는 남는다. (#294) `POST /seasons`의 새 시즌 `question_set` 기본은 `custom`. 로그인한 누구나 아래 내 시즌의 주인이다. (#171, #194)
    - 내 시즌 `M1NE-AAAA`: 공개 전, 남의 답 없음(맨 아래 시즌 지우기). (#171)
    - 내 시즌 `M1NE-BBBB`: 공개 전, 남의 답 있음(시즌 닫기, "누가" 값만). (#171)
    - 내 시즌 `M1NE-CCCC`: 공개 후(공개일·공개일 질문·"누가" 값만). (#171)
    - 내 시즌 `M1NE-DDDD`: 닫힌 시즌, 공개 전(다시 열기). (#171)
    - 내가 답한 시즌(`GET /seasons`의 `is_owner` false 항목, 키 7개, #360 `closed`): `J01N-AAAA`(공개 전 6일 뒤), `J01N-BBBB`(공개 후 3일, 닫힌 시즌), `J01N-CCCC`(공개 전, 닫힌 시즌, 나만 보는 답만 있는 사람: `summary` `null`, 답 목록은 둘째 질문의 나만 보는 답 하나, #428). `GET /invites`·요약·답 목록·`reveal-seen`이 열리고 내 답이 공개 전 질문마다 있다(공개 후는 남의 답 본문도). (#260)
    - 내 시즌 `M1NE-EEEE`: 혼자 시즌(초대 코드는 404, 마당은 `GET /seasons`로 찾음). (#171)
    - 내 시즌 `M1NE-FFFF`: 지우는 사이 남김(시즌 지우기·링크 → 혼자가 한 번 409 `others_answered`). (#171)
    - 시즌 만들기: 시즌 이름 "하루끝"이면 429(7200초), "실패"면 한 번 503. 새 코드는 `N3W0-0001`부터. (#171)
    - 내 링크 시즌(`M1NE-*`, 새로 만든 시즌)의 `GET /invites/{code}`·`summary`도 공개(`reveal_at`) 전에는 공개일 질문 `text`가 `null`, 공개부터 문장이다. `SeasonDetail`은 늘 문장. (#191)
  - 답(`answers.ts`)
    - 답 본문에 "실패"가 있으면 한 번 503. (#89)
    - 공개 전이라 답 목록은 내 답만(남의 답 행 없음). (#76)
    - 답에 아이콘이 있다. (#76)
    - 답에 `is_private`가 있다(내 답에서만 true). (#168)
    - `PATCH /answers/{id}`는 계약 `{"body"?, "is_private"?}`를 받는다(나만 보기·저장·다시 남기기, 다른 키는 무시). (#190)
    - `PATCH` 본문에 "실패"가 있으면 한 번 503. (#168)
    - `GET /me/diary`: 모의 시즌 하나(공개 전 링크 시즌)에 내 답을 묶어 준다. 답이 없으면 빈 목록, 다음 쪽 없음. (#281)
    - `DELETE /answers/{id}`: 내 답을 지운다(204), 없으면 404. (#281)
    - `GET /me/diary`의 답에 `question_state`, 묶음에 `is_closed`가 있다. 위 시즌 외에 예시 묶음 둘("닫아 둔 겨울 모임" 닫힘, "지난 겨울 책 모임" 공개 후)에 보관·지운 질문의 답이 있고(답이 있는 계정에만), 예시 답의 PATCH는 #353 검사 순서 표를 따른다: 지운 질문의 답은 409 `question_deleted`, 보관한 질문의 답은 `body`·`is_private: false`이면 409 `question_archived`, 닫힌 시즌은 `is_private` 키 없이 보이는 답의 `body`·`is_private: false`이면 409 `season_closed`(나만 보는 답의 `{body}` 저장은 200, #385). 마지막 보이는 답(`question_state` visible이고 `is_private` false, 혼자·지운 시즌 아님)의 나만 보기·지우기는 공개 전후 모두 409 `last_visible_answer`(#360, 12-15 #420).
    - 모의 시즌 `7K3M-Q9TD`: 함께한 사람·`is_participant`·`people_count`는 보이는 답(나만 보는 답이 아닌 답)이 하나 이상인 계정이고 공개 전후 같다. 마지막 보이는 답의 `PATCH` `is_private: true`·`DELETE`는 409 `last_visible_answer`. 나만 보는 답만 있어도 `GET /invites/{code}/answers`는 내 답을 준다(`"mine"`). (#420)
  - 공개 후 마당(#201): 모의 요약(`seasons.ts`)의 `ornament_roster`는 내 링크 시즌(`M1NE-CCCC` 등)이 공개 후에만 함께한 사람 명단을 주고, 공개 전과 `7K3M-Q9TD`(늘 공개 전)는 `null`이다. 참여자의 공개 후 마당은 e2e 가짜 API(`tests/acceptance/flow-03/fake-api.ts`)로 본다. (#201)
  - 계정 삭제(`account.ts`)
    - 미리 보기: 모의 내 시즌 중 남의 답이 없는 시즌은 함께 지워지는 시즌, 있는 시즌은 주인 없이 남는 시즌. (#171)
    - 삭제 인증번호 `123456`이 맞다(204, 로그아웃). (#171)
    - 삭제 인증번호 `503503`은 확인 503("다시 확인"). (#171)
    - 삭제 인증번호 `999999`는 확인 429(잠금, 700초). (#171)
    - 두 번째 "인증번호 받기"(다시 받기)는 503. (#171)
    - `POST /me/delete/kakao`: 같은 카카오 회원이면 204(로그아웃), 다르면 400 `kakao_mismatch`, 번호 계정이면 409. (#30)
    - 카카오 계정의 `POST /me/delete/otp`·`POST /me/delete`는 409 `wrong_login_method`(본문이 깨져 있어도). (#30)
  - 클라이언트 보고(`reports.ts`)
    - `POST /client-reports`는 본문을 읽지 않고 204(콘솔에 찍지 않는다). (#193)
- 모의 API 콘솔(#89 QA): `hooks.client.ts`는 `src/mocks/network.ts`의 `mockNetworkOptions(handlers)`로 켠다. MSW 3의 `context: { quiet: true }`(MSW 2의 `quiet: true`)라 가로챈 요청·응답 본문을 콘솔에 찍지 않는다(번호·인증번호·답 본문, `web-client-auth.md` 2-6 1). `src/mocks/network.test.ts`가 같은 설정으로 흐름 요청을 보내 콘솔에 값이 없음을 본다(이를 위해 `@mswjs/interceptors`를 devDependency로 고정했다).
- 연출 본 기록(#190): `lib/api`의 `recordRevealSeen(client, code)`(`POST /invites/{code}/reveal-seen`)는 201·200을 같은 결과 `{ ok: true, seenAt }`로, 409 `not_revealed`·403 `not_participant`·401·404를 `{ ok: false, reason }`으로 돌려준다. 기능 쪽은 `features/season`의 `markRevealSeen(code)`(세션 클라이언트)와 `SeasonViewer.revealSeen`(시즌 요약 `viewer.reveal_seen`). 연출 화면이 쓰는 것은 흐름 03이다.
- 요청 결과(#89): 기능 폴더는 `lib/api`의 `send(client, method, path, options)`로 부른다. 던지지 않고 `{ ok: true, data }` 또는 `{ ok: false, status, error, retryAfter }`(끊김은 `status: 0`)를 돌려준다. 응답 모양은 `lib/api/wire.ts`의 별칭(`InviteResultWire` 등, 생성 타입에서 가져옴)으로 정한다.
- 세션: 웹은 API가 주는 `HttpOnly`·`Secure`·`SameSite` 쿠키를 쓴다. 브라우저 JS는 세션 토큰을 읽지도 저장하지도 않는다. 웹 `fetch`는 `credentials: 'include'`다.
- 앱(Capacitor)은 `Authorization: Bearer`로 보낸다. 토큰은 Keychain/Keystore에 두고 `lib/platform`만 다룬다.
- 근거와 세부(CORS·CSRF·XSS 줄이기)는 ADR 0009, `docs/architecture/web-client-auth.md`. 서버의 쿠키 발급·CSRF는 구현됨(#80, `contracts/auth.md` "웹 세션"): 웹은 세션 API 요청(`lib/api` 클라이언트)마다 `X-Client: web`을 붙인다(platform `session.client`). `POST /auth/otp/verify`는 웹에서 `WebLoginResult`(token 없음)를 받는다. 오류·측정 보고는 이 클라이언트를 쓰지 않는다(`credentials: 'omit'`, `X-Client` 없음, 계약 `contracts/client-reports.md`).
- 클라이언트 보고(#193): 화면 보기·Web Vitals·클라이언트 오류는 `lib/api/report.ts`가 거르고 묶어 `POST /client-reports`로 보낸다(계약 `contracts/client-reports.md`, 세부 `web-client-auth.md` 6·7절 "적용(#193)"). 잡기는 `hooks.client.ts`, 화면 보기는 루트 레이아웃 `afterNavigate` → `features/auth` `screenViewed`(routes는 api 값을 import하지 않으므로), API 5xx·끊김은 `send`.
- 오류는 서버의 `{"error": "<코드>"}`를 코드별 화면 문구로 바꾼다. 문구는 `features/<기능>/messages.ts`에 모은다.

## 3. 화면 원칙

- 공개일 전 다른 사람의 답 본문은 서버가 주지 않는다. 화면이 가리는 것에 기대지 않는다.
- 점수, 연속 기록, 달성 표시, 빈칸·진행 막대를 만들지 않는다.
- 시각은 서버가 UTC로 주고, 화면은 한국 시간으로 보여준다.
- 휴대폰 화면이 기준이다. 접근성: 색만으로 뜻을 전하지 않는다, 누르는 영역 48×48px 이상, 글자 13px 이상(13px은 메타·탭 라벨만), 대비 AA, 이미지에 대체 텍스트.
- 버튼 그림자는 면이 정한다(#314, system.md 3절). 면 컨테이너가 `--btn-shadow`·`--btn-shadow-press`·`--btn-press-y`를 정하고, `ui/button.css`의 `button.btn.primary`가 그 값을 쓴다. `.surface-theme`와 장면 위 `.on-scene`은 굵은 그림자, `.surface-paper`는 그림자 없음이다. 면 클래스가 없으면 html의 `surface-theme`를 물려받아 그림자가 생긴다. 그래서 종이 위 버튼은 조상에 `surface-paper`가 꼭 있어야 한다. 이유: 화면마다 덮어쓰지 않고 면 한 곳이 정한다. 화면 CSS에 강조 버튼 `box-shadow`를 쓰지 않는다. 머리 "남기기" 알약은 `PaperWriter`가 보이는 36px, 누르는 영역 48px로 둔다.
- 가운데 한 칸(#457, `docs/design/system.md` 10-1): 모든 화면은 칸 `--col-w`(`global.css`, 창 900px 미만은 `min(100vw, 440px)`, 이상은 480px) 안에만 그린다. 루트 `+layout.svelte`가 칸을 만들고, 창 기준 `position: fixed` 요소(탭 막대·아래 버튼·토스트·시트·글쓰기·넘겨보기·마당·연출)는 `left: var(--col-x); width: var(--col-w)`를 쓴다. 시트 가림막만 창 전체다. 칸에 `transform`을 걸지 않는다(fixed가 갇힌다). 장면 배율은 창이 아니라 장면 상자 `clientWidth`로 고르고, 첫 그림 전 값은 `ui/viewport.ts` `columnWidth()`다. 칸 밖은 화면과 관계없이 늘 테마색 `--bg`다. 종이 화면 루트는 클래스 `paper-screen`을 달고, `global.css`가 그 화면이 있을 때 칸 안만 창 높이 전체 `--paper`로 칠한다(휴대폰 너비는 칸 = 창이라 html도 종이). `PaperWriter`는 fixed라 클래스를 달지 않는다: 칸 안만 종이, 칸 밖은 `--bg`. 새 `position: fixed` 화면 부품은 이 규칙을 따른다.
- 개인정보(번호)는 입력 화면 밖에서 보여주지 않는다. 보여줄 때는 서버가 준 가린 번호만. 예외: 인증번호 화면의 상황 문구는 방금 입력한 번호를 가려 보인다(`010-****-5678`).

## 4. 테스트

- 기능별 컴포넌트 테스트(Vitest)와 주요 흐름 E2E(Playwright): 인증 → 닉네임 → 답 남기기 → 공개일에 열기.
- 인수 테스트는 `web/tests/acceptance/`, test-designer가 계약과 화면 명세로 먼저 쓴다(`docs/engineering/testing.md`).
- 원칙 검사(48px·13px·대비·본문 누출·JS에 토큰 없음)는 `docs/architecture/web-client-rules.md` 1절.

## 5. 실행 명령 (`web/`, #84)

| 명령 | 하는 일 |
|---|---|
| `npm ci` | 의존성 설치. Node 22.17 이상. `prepare`가 `svelte-kit sync`를 돈다 |
| `npm run dev` | 개발 서버. 기본은 모의 API(`.env.development` `VITE_MOCK_API=1`). 카카오 로그인은 가짜 카카오 화면 `/dev/kakao`로 다녀온다(#30) |
| `npm run lint` | ESLint(경계 규칙 `web-client.md` 2-3) |
| `npm run check` | `svelte-check`(타입). 경고도 실패다 |
| `npm run test` | Vitest(`src/**/*.test.ts`, `tests/rules/`, `tests/acceptance/**/*.test.ts`). Node 환경. 브라우저 인수 테스트 `tests/acceptance/ui/`는 뺀다(`test:acceptance`가 돈다). 빌드 결과 검사가 운영 빌드를 한 번 돈다(데모 플래그 없이) |
| `npm run test:acceptance` | 인수 테스트 `tests/acceptance/ui/*.test.ts`. Vitest browser mode, 실제 Chromium(`@vitest/browser-playwright`) 390×844. 브라우저를 받지 못하는 곳은 `PW_CHROMIUM_PATH=<chrome 경로>`. `npm run test`에 들지 않는다(브라우저가 있어야 한다). CI `web` 작업이 따로 돈다 |
| `npm run build` | `build/`(fallback `index.html`, `_headers`). 빌드 뒤 `_headers` CSP 줄을 채운다. `VITE_DEMO_ROUTES=1`이면 데모 경로(`/demo/*`, `/dev/*`)를 넣고 `build-demo/`에 낸다(`web-client-scene.md` 4-6). 배포는 플래그 없는 `build/`만 쓴다 |
| `npm run test:e2e` | Playwright(`tests/e2e/`, `tests/acceptance/`의 `*.e2e.ts`, 흐름 01 `tests/acceptance/flow-01/`은 API를 `page.route`로 흉내 내 운영과 같은 빌드에서 돈다). 데모 경로가 있는 빌드(`VITE_DEMO_ROUTES=1`, `build-demo/`)를 포트 4173에 띄운다. 그 포트에 다른 서버가 있으면 실패한다. 다른 포트는 `PW_PORT=<포트>`. 브라우저를 받지 못하는 곳은 `PW_CHROMIUM_PATH=<chrome 경로>` |
| `npm run api:types` | 서버 OpenAPI → `src/lib/api/openapi.json`, `schema.d.ts`(2절) |

- 데모 경로: `src/routes/demo/*`(#87, 부품 데모, `tests/acceptance/ui/sheet.e2e.ts`가 쓴다)와 `src/routes/dev/*`(#88, 장면 데모, `web-client-scene.md` 4-6)는 화면 없이 띄우는 e2e용 페이지다. 같은 플래그 `VITE_DEMO_ROUTES=1`로 빌드·개발할 때만 열린다. 빌드에는 셸 환경 변수로만 준다(`scripts/finalize-headers.mjs`가 셸 값으로 출력 폴더를 고른다). `npm run dev`는 `.env.development`에서 켠다(개발 서버 전용, `vite build`는 이 파일을 읽지 않는다). 운영 빌드(`npm run build`, 플래그 없음)에서는 두 `+layout.ts`가 404를 내고, 각 `+page.ts`가 플래그가 켜졌을 때만 데모 조각을 동적 import하므로 데모 코드가 묶음에 들어가지 않는다. `tests/rules/build-output.test.ts`가 플래그 없는 `build/`의 JS에 두 데모의 글·표식이 없음을 본다. 데모 빌드는 `build-demo/`에 나와 운영 배포 폴더 `build/`에 섞이지 않는다.
- CI(`.github/workflows/ci.yml`) 인수 테스트 목록 확인(#89, #118, #171, #201): `web-e2e` 작업은 `playwright test --list`로 `scene.e2e.ts`·`sheet.e2e.ts`와 흐름 01 아홉 파일(`entry`, `write`, `login-hang`, `login-errors`, `profile`, `profile-keep`, `nickname-face`, `privacy`, `principles`), 초대 코드 두 파일(#192: `flow-01b/` `code-field`, `code-enter`), 흐름 02 다섯 파일(#201: `flow-02/` `principles`, `private`, `sheet`, `write`, `yard`), 흐름 03 다섯 파일(#201: `flow-03/` `outsider`, `principles`, `read-sheet`, `write`, `yard`), 읽기 시트 로그인 링크 세 파일(#262: `read-sheet-login/` `link`, `sheet`, `after-login`), 웹 첫 주소 `flow-01c/` 여섯 파일(#211: `landing`, `login`, `kakao`, `arrivals`, #277: `guest-back`, `announce`)과 `page-titles/root-title.e2e.ts`(#277), 흐름 14 세 파일(#260: `flow-14/` `cards`, `states`, `entries`), 흐름 04 일곱 파일(#171: `entry`, `create-steps`, `create-errors`, `after-create`, `manage`, `principles`, #194: `manage-fields`), 계정 삭제 `account-delete/delete.e2e.ts`(#171), 클라이언트 보고 다섯 파일(#193: `client-reports/` `transport`, `page-view`, `errors`, `api-errors`, `web-vitals`)이 대상인지 본 뒤 돈다. `tests/rules/ci-steps.test.ts`가 이 목록을 지킨다.
- Playwright 프로젝트(#89): `devices['Desktop Chrome']`이 `hasTouch: false`라 위 `use.hasTouch`를 덮는다. 그래서 chromium 프로젝트에 `hasTouch: true`를 다시 준다(`touchscreen.tap`을 쓰는 테스트가 있다).
- 카카오 로그인(#30): 로그인 시트 처음 단계에 카카오 버튼(카카오 디자인 가이드 모양)과 두 계정 안내 한 줄. 돌아온 주소 `/auth/kakao`(운영 `KAKAO_REDIRECT_URI` = `https://retro.dogu.im/auth/kakao`). 돌아갈 곳은 `platform.tab`(`sessionStorage`). 개발에서는 `npm run dev`의 가짜 카카오 화면 `/dev/kakao`가 결과를 고르게 한다. 세부는 `docs/architecture/web-client.md` 3-3 "카카오". 시즌 만들기 로그인 시트에도 카카오 버튼(동작 `create`, 돌아오면 `/seasons/new`로 잇는다). 카카오 계정의 계정 삭제(`/more/delete`)는 "인증번호 받기" 대신 "카카오로 확인하기". 테스트: `src/lib/features/auth/kakao.test.ts`, `src/lib/features/account/kakaoDelete.test.ts`, `src/lib/features/account/delete.test.ts`, `tests/e2e/kakao.e2e.ts`, `tests/e2e/kakao-delete.e2e.ts`(삭제 카카오 분기·시즌 만들기 카카오).
- 화면 흐름(#89, #116·#118·#123): 첫 주소 `/`(#211부터 처음 온 사람은 웹 첫 주소 화면 `Landing`, 로그인한 사람은 #261부터 `/seasons`로 replace. 아래 화면 흐름 1-C), 초대 링크 `/i/[code]`(마당 → 질문 시트 → 종이 글쓰기 → 남길 때 로그인 시트 → 처음이면 얼굴 + 닉네임 짓기: 서버 얼굴 후보 + `POST /me/profile`), 모르는 경로 `+error.svelte`(링크를 열 수 없음). 처음 불러오기 실패는 한 화면에 한 줄만 까닭(응답 없음 / 서버 오류·20초 시간 초과)으로 나눈다. 로그인 전·남기기 전 마당은 `people_count`만큼 뒷모습. 조립은 routes, 규칙은 `features/season`(시즌), `features/yard`(마당·말풍선·반짝임·초대 링크, #168), `features/answer`(질문 시트·글쓰기·남기기(코드 `hang.ts`)·나만 보기·쓰던 글), `features/auth`(로그인 상태·로그인 시트·처음 짓기 얼굴 고르기 `faces.ts`와 정책 `face-policy.ts`, 얼굴 임시 저장 `iconDraft`. 얼굴 안내 46–49(대표 12-07 2차): `icon_taken`은 토스트 46 뒤 "새 얼굴: …", 후보 429는 60초 이하 "다른 얼굴" 안 남은 시간(47)·61초 이상 버튼 아래 `.faceslot` 기다림 꼬리표(48), 처음 후보 실패 + 기기 얼굴 없음은 같은 `.faceslot`에 49(`role="alert"`, 저장 꺼짐). `profile_exists`는 안내 없음. 로그인·닉네임 단계 칸 아래 오류는 끊김 27, 그 밖 28), 사람 그림은 `scene/sprites/person/`(그리기 `PersonIcon.svelte`, 뒷모습 `back.ts`). 세부는 `docs/architecture/web-client.md` 1-2·3-3·3-5 "적용(#89)", `web-client-scene.md` 3절.
- 화면 흐름 03 ①(#201, `design/current/flow-03-reveal.md` 2-1–2-7·3-x·6-x): 기기 시계가 `reveal_at`을 지난 링크 시즌은 `RevealedYard`(불 켜진 트리 + 얼굴 장식) + `ReadSheet`(읽기 시트)를 그린다. 읽는 사람(함께한 사람·시즌 주인)은 `summary.ornament_roster`마다 장식 하나(이름 = 닉네임, 내 것은 "{닉네임}(나)", Tab 순서 가나다)이고, 누르면 이름표, 같은 장식을 다시 누르거나 이름표를 누르면 그 사람의 답(`AnswerFlip`, 아래 ② 문단). 함께하지 않은 사람은 무작위 얼굴("얼굴 장식") + 말풍선 "답을 하나 남기면 누구인지 보여요"이고 답·닉네임이 화면에 없다. 읽기 시트는 [질문 | 함께한 사람] 칸, 답 목록은 `GET /invites/{code}/answers`를 끝 페이지까지(`loadSeasonAnswers`). 시즌 주인 머리 ←도 "시즌 목록으로". 16명 이상 모양은 아래 ④ 문단, 연출은 ③ 문단.
- 화면 흐름 03 ②(#201, `design/current/flow-03-reveal.md` 4-1–4-7): 넘겨보기는 `features/answer/AnswerFlip.svelte` 한 부품이고 `App.PageState.flip`(`{mode: 'person' | 'question' | 'mixed', target, start?}`) 기록 하나다. 질문별은 `target` = 질문 id, `start` = 처음 보일 답 id. 사람별은 `target` = 닉네임. 한 통씩은 `mixed`. 차례 규칙은 화면 없는 `features/answer/flip.ts`(`questionDeck`·`personDeck`·`nextPerson`·`mixedDeck`)에 있다. 질문 구역은 계약에 없어(#194 남은 일) 공개 전 질문 모두를 한 구역(position 순), 공개일 질문을 다른 구역으로 본다. 넘기기는 아래 ←/→, 좌우 스와이프(Pointer Events, 가로 60px 이상이고 세로의 1.5배 이상), 키보드 ←/→이고 왼쪽 위 ←·Esc는 들어온 곳이다. 읽기 시트에서 열면 시트를 닫지 않고 위에 얹어 돌아올 때 칸이 그대로다(`inert.ts`가 뒤 화면을 막는다). "질문 보고 쓰기"(내 빈 장)는 넘겨보기를 닫고 읽기 시트 [질문] 칸으로 간다. 닫힌 시즌(`AnswerFlip`의 `closed`)의 내 빈 장은 예외다. 제목과 돌아가기 버튼만 두고 "질문 보고 쓰기"와 안내 문장은 없다(#427, flows 07). 마당에서 와도 같고, 페이지의 `readTab`이 `ReadSheet`의 `tab`을 bind한다. 한 통씩 넘겨 읽기를 여는 데 실패하면 끝 장면을 닫지 않고 토스트만 띄운다. 스크린리더 문장 `role="status"` "{닉네임}님의 답. {질문}", 순번·진행 막대 없음, 움직임 줄이기는 `global.css`가 미끄러짐을 끈다. 끝 장 문구는 자리 문구(`answer/messages.ts`). 한 통씩의 입구는 연출 끝 장면(`RevealEnd.svelte`, 제목 + "한 통씩 넘겨 읽기" + "나중에 트리에서 골라 읽을게요")이고, 연출은 ③ 문단이다. 한마디(입력 줄)는 한마디 작업 몫이다.
- 화면 흐름 03 ③ 공개일 연출·다시 보기(#282, `docs/design/reveal-spec.md`, `design/current/flow-03-reveal.md` 1-x, flows 06): 부품은 `features/yard/RevealStage.svelte`(장면 엔진 두 겹 `Scene passive` — 불 꺼진 트리 + 불 켜진 트리 크로스페이드 — 위에 어둠·걷는 사람·불빛·장식·눈가루를 DOM으로 얹는다)와 단계·시간·움직임 계산 `reveal-plan.ts`(화면 없음). 끝 장면 글·버튼은 `RevealEnd`가 `end` 조각으로 그린다. 단계(걸어옴 최대 3.2 → 어두워짐 0.6 → 손에 불빛 1.8 → 안내 최대 5.0 → 내 불빛 1.0 → 모두의 불빛 2.5 → 별·눈가루 1.4 → 끝 장면)와 5초는 페이지 시계(`requestAnimationFrame` + `performance.now`)로 센다. `animationend`·`transitionend`·WAAPI `finished`로 단계를 넘기지 않는다(테스트가 시계를 밀어 본다). 앱을 가렸다 돌아오면 지금 단계를 처음부터 이어 간다. 건너뛰기(머리 오른쪽 48px)는 끝 장면 직전까지 있고, 화면 탭 = 지금 단계 끝내고 다음, 안내 단계에서는 내 사람 둘레 버튼(Enter·Space도)이나 5초 무반응이 탭과 같다. 움직임 줄이기(`prefers-reduced-motion`)는 열 때 한 번 읽어 열자마자 끝 장면이다(건너뛰기·안내 없음). 연출이 열려 있는 동안 뒤 화면은 `inert`(`lib/ui/inert.ts`, 예전 `features/answer/inert.ts`)다. 사람은 나 먼저(뒷줄 왼쪽 자리 8) + 눈길 자리, 눈길에 서지 못한 사람(11명 이상)은 화면 아래에서 빛만 올라온다. 끝 장면의 장식은 마당(`RevealedYard`)과 같은 자리다. 연출은 읽는 사람이 `viewer.reveal_seen`이 false인 채 마당에 들어오면 마당 앞에 끼고(`+page.svelte`의 `firstReveal`, 기록을 쌓지 않아 뒤로 가기는 들어오기 전 화면) 연 순간 `markRevealSeen`을 한 번 보낸다. 예외: 카카오로 "남기기"에서 돌아온 함께한 사람(`hasKakaoLeaveHandoff`)은 들어올 때 연출을 열지 않는다. 남긴 뒤에 `openRevealAfterLeave`로 연다(`revealAfterLeave`, #430, flows 06). 새로 온 사람은 답을 처음 남긴 직후 명단을 다시 받아 같은 연출을 보고(내 사람이 없어 안내·내 불빛 없음) 그 연출은 `{reveal: true}` 기록 하나로 연다(다시 보기와 같은 pushState, #411). 쌓은 기록이 다 돌아간 뒤에 쌓고, 연출 기록이 닫히는 순간(끝 장면 "나중에…"·브라우저 뒤로 가기) 미뤄 둔 "남겼어요" 토스트를 한 번 띄운다. 앞으로 가기로 그 기록에 다시 와도 연출을 열지 않는다(`firstRevealLive`, 읽기 시트가 없는 낡은 `reveal` 기록). 번호·카카오 경로 모두 같다. 읽기 시트 로그인 끝의 연출(`landAfterLogin`)도 같은 방식(`openRevealAfterLeave`)으로 기록 하나, 토스트 없음이다. 카카오로 돌아온 사람은 들어올 때 연출을 열지 않고(`hasKakaoLoginDone`) `resumeKakaoLogin`이 한 번만 연다(본 기록 한 번, #430 #440). 다시 보기는 읽기 시트 맨 아래 버튼 "공개일 연출 다시 보기"(읽는 사람만, `ReadSheet`의 `onreplay`) → `{sheet, reveal: true}` 기록 하나(`App.PageState.reveal`): 읽기 시트를 닫고 같은 연출, 뒤로 가기 = 읽기 시트(칸 그대로), 본 기록 요청 없음. 끝 장면 "한 통씩 넘겨 읽기"는 연출 기록을 읽기 시트 기록으로 바꿔 놓고 그 위에 넘겨보기를 쌓는다.
- 화면 흐름 03 ④ 16명 이상 마당(#282, `reveal-spec.md` 6절): 기준 n = 읽는 사람은 `summary.ornament_roster` 수, 함께하지 않은 사람은 `people_count`. 모양은 `scene/layout/crowd.ts`의 `crowdMode(n, S)`: 15 이하 big(기존), 16–30 mid(트리 안 육각 배열 `midSeats`, 장식 32px, 누르지 않고 `aria-hidden`, 사람 찾기는 [함께한 사람]), 31 이상 stand(트리엔 불빛만, 눈길 여덟 `STAND_SEATS` + 팻말). S 4(작은 화면)에서 20명 이상은 stand다. stand의 눈길 사람은 장면 엔진 `ScenePerson.state: 'standing'`(공개 후에 그린다, 읽는 사람은 닉네임, 함께하지 않은 사람은 "얼굴 장식") — 나 먼저 + 들어올 때마다 섞은 일곱. 팻말은 버튼 "함께한 {N}명"(N = `people_count`, 화면 폭과 상관없이 시즌 함께한 사람 전체 수, 대표 12-11)이고 이름은 읽는 사람 "함께한 사람 {n}명 모두 보기, 닉네임 가나다순", 함께하지 않은 사람 "함께한 사람 보기"(숫자 없음). 누르면 읽기 시트 [함께한 사람] 칸. 함께하지 않은 사람 어디에도 닉네임이 없다.
- 화면 흐름 02(#168, `design/current/flow-02-before.md`): 로그인한 사람의 마당 머리는 ←("시즌 목록으로", 지금은 `/`로) · 시즌 이름(두 줄까지, 넘치면 "…") · 공유 버튼("초대 링크 보내기", 기기 공유 창, 없으면 주소 복사 + 토스트). 사람을 누르면 그 사람 위 말풍선(같은 사람을 다시 누르거나 빈 곳이면 닫힘). 질문 시트 [질문]은 내 답 목록(`GET /invites/{code}/answers`)으로 "쓰기"/"내 답"/나만 보는 답 줄 이름을 정하고, 그 요청이 실패하면 칸 안 2-6("질문을 불러오지 못했어요." + "다시 시도하기"). [함께한 사람]은 시즌 요약으로 따로: 남기기 전 한 줄 + 초대 링크, 남긴 뒤 나 → 가나다순 + 초대 링크, 줄을 누르면 시트가 닫히고 마당에 말풍선 + 반짝. 글쓰기는 새 답 / 고치기("나만 보기로 바꾸기" → 확인 시트 `PrivateSheet`) / 나만 보는 답(머리 "저장", 아래 줄 "나만 보는 답이에요 · 다시 남기기"). 기록은 `{sheet, writer, confirm}`까지 쌓고, 해내면 한 번에 마당으로 돌아와 토스트(남겼어요·고쳐 남겼어요·이제 나만 봐요·나만 보기로 저장했어요·다시 남겼어요). 실패는 모두 글쓰기 띠 "남기지 못했어요. 다시 남겨 주세요."(나만 보기 실패는 확인 시트를 닫고 띠). 요청 본문은 계약 키만: 나만 보기 `{"is_private": true}`(고치던 글을 싣지 않고 그 글은 기기에 남는다, ❓Q3-12), 저장·고쳐 남기기 `{"body"}`, 다시 남기기 `{"body", "is_private": false}`(#190). 반짝임(`features/yard/sparkle.ts`): 새 답(들어올 때 트리 아래, `summary.has_new_answers`), 내 사람(남김·고쳐 남김·다시 남김만).
- 화면 흐름(#211, flows 1-C): `/`는 세션 확인 중(바탕만, 20초) → 처음 온 사람(`Landing`: 번호 로그인 + 카카오 로그인 + 두 계정 안내 + 보조 "코드로 들어가기"는 `/`의 shallow 상태 `code`, ←) / 로그인한 사람(#261: 그리지 않고 `/seasons`로 replace)으로 갈린다. 번호 로그인은 로그인 시트를 번호 입력부터(`purpose: 'login'`), 끝나면 `/seasons`로 replace + 토스트 "로그인했어요"(#261). 카카오는 동작 `login`, 시작한 곳 `/`, `/`가 `takeKakaoRootHandoff()`로 login·create 결과를 꺼낸다(`/i/`에서 시작한 그냥 로그인(#262)은 건너뛰고, 그 마당이 `takeKakaoLoginHandoff(to)`로 꺼낸다). 세부는 `docs/architecture/web-client.md` 1-2 "적용(#211)".
- 읽기 시트의 로그인 버튼(#262, #459 12-16, flows 1-C): 로그인 전 함께하지 않은 사람의 읽기 시트 맨 아래 가운데(스크롤 밖 바닥 영역, `Sheet`의 `foot` 자리)에 주황 주 버튼 "이미 답을 남겼다면 로그인"(너비 `auto`·`min-width` 248, 두 칸·닫힌 시즌 모두 같은 자리. `ReadSheet`의 `onlogin`, 로그인한 사람에게는 넘기지 않는다). 앞 판은 [질문] 칸 맨 위 한 줄 아래 글자 링크였다. 누르면 로그인 시트를 처음(4-1)부터 연다(`LoginSheet` `purpose="login"`, 기록 `{sheet, login: {start, purpose: 'login'}}`, 카카오는 동작 `login`·시작한 곳 그 마당). 끝나면 `afterReadLogin`이 기록을 돌아가 요약을 다시 받고, 읽는 사람이 연출을 안 봤으면 연출(토스트 없음), 아니면 토스트 "로그인했어요". 닫힌 시즌(`InviteSeason.closed`, `ReadSheet`의 `closed`)이면 함께하지 않은 사람의 질문 줄은 "쓰기" 없는 글자만이고 맨 위 한 줄이 없다. 버튼 자리는 같다.
- 읽기 시트 [함께한 사람] 사람 줄(#460, flows 07 "사람 아래 답 목록"): 줄은 펼침 버튼(`aria-expanded`·`aria-controls`, 이름 "{닉네임}[(나)], 답 목록")이고 누르면 그 줄 아래에 질문 순서(`flip.ts` `personDeck`)로 답 줄(질문 + 답 미리보기 + 날짜)이 펼쳐진다. 여럿 펼침, 처음엔 모두 접힘. 데이터는 이미 받는 답 목록(모든 페이지)을 `author_nickname`으로 나눈 것이라 계약 변경 없음. 답 줄을 누르면 `onperson(닉네임, 답 id)` → `flip: {mode: 'person', target: 닉네임, start: 답 id}`로 사람별 넘겨보기를 그 답부터 열고, ←·Esc로 돌아오면 `ReadSheet`가 그대로라 펼침·스크롤이 남는다. 마당 얼굴 장식에서 사람별 넘겨보기로 가는 길은 그대로(`start` 없음).
- 화면의 날짜(#459 12-16, flows 00 0-16): 화면 날짜는 모두 `lib/ui/day.ts`의 `dayLabel(t, now = Date.now(), {weekday})` 한 함수다. 서울 날짜, 기기 지금의 서울 해와 다르면 "2025년 12월 24일", 같으면 "12월 22일", `weekday`는 같은 글자에 요일만 더한다(`season/when.ts` `dayLabel`). 옛 `seoulDay`는 없다. 소인 "12.25"(`seoulStamp`)는 규칙 밖이다. 내 표시는 닉네임 바로 뒤 "(나)"(`answer/messages.ts` `me`, `season/owner-messages.ts` `me`, 400 `--meta`, 닉네임만 줄임표)이고 장면의 "나"(`yard`)는 그대로다.
- 코드 화면 ←(#277): 처음 온 사람의 `/` 코드 화면에서 ←는 `history.back()`이다. 링크 오류 화면이 연 코드 화면(`page.state.code === 'link-error'`)만 `replaceState`로 웹 첫 주소 화면을 바꿔 넣는다.
- 코드 칸 유지(#277): `CodeEntry`가 SvelteKit `snapshot()`(`$app/navigation`, id `invite-code`)으로 칸 값을 기록에 남긴다. 마당에서 브라우저 뒤로 돌아오면 직전 코드가 칸에 있다.
- 화면 이동 알림(#277): `/`의 로그인 화면 ↔ 코드 화면이 바뀔 때 `aria-live="polite"` `.sr-only` 한 줄이 `screenNames`의 화면 이름을 읽는다. 처음 열 때·로그인 시트 열고 닫을 때·로그인을 마친 뒤·다른 탭 변화는 알리지 않는다.
- 화면 전체 기다림 부품(#211): `lib/ui/Loading.svelte`. props `label`(`delay`ms 뒤 한 줄, 없으면 글자 없음, 기본 1000), `srLabel`(`label`이 없을 때 스크린리더 문구, 기본 "불러오는 중"), `background`(CSS 값, 기본 `var(--bg2)`). 밤하늘은 부르는 쪽이 `SKY`(`#lib/scene/index.js`)를 넘긴다(`ui/`는 `scene/`을 import하지 못한다). 문구는 부르는 쪽 기능 문구에서 넘긴다(기다림 화면은 `label={seasonMessages.loading}`을 넘긴다: 시즌 마당, `/i/[code]/manage`, `/more/delete`). 버튼 안 `aria-busy`, 시트 안 목록 기다림, 카카오 돌아옴 점 세 개(`/auth/kakao`)는 화면 전체 기다림이 아니거나 모양이 달라 쓰지 않는다.
- 처음 불러오기 실패 화면 부품(#211): `lib/ui/Offline.svelte`. props `title`(부르는 쪽 기능 문구, 시즌은 `seasonMessages.loadFailedTitle`), `reason`(`LoadFailure`), `onretry`. 한 줄은 `lib/ui/messages.ts`의 `failureLine(reason)`(응답 없음 27 / 서버 오류·시간 초과 28) 한 곳이다. `LoadFailure` 타입도 같은 파일에 있고 `features/season`이 다시 내보낸다. 코드 칸 실패·계정 삭제 불러오기 실패도 `failureLine`을 쓴다. `ui/`는 `features/`를 import하지 못해 제목을 props로 받는다.
- 스크린리더 전용 글자(#211): 전역 클래스 `.sr-only`(`lib/ui/global.css`) 하나다. 컴포넌트 안에 복사하지 않는다. 쓰는 곳: `Loading`, `LoginSheet`, `InviteSheet`, `AnswerFlip`, `dev/scene/SceneDemo`. 공통 문구 "다시 시도하기"는 `commonMessages.retry`다(기능 문구에 두 번째 복사본을 두지 않는다).
- 문서 제목(#219): 화면마다 `<title>`이 "화면 이름 · 서비스 이름"이다(서비스 이름 `Retrospect`). 제목 문자열은 `lib/ui/page-title.ts` 한 곳(`screenNames`, `pageTitle()`)에 모으고, 각 라우트가 `svelte:head`로 쓴다. 앱 껍데기 `app.html`의 기본 제목은 `Retrospect`다. 시즌 이름·닉네임·주소는 제목에 넣지 않는다. SvelteKit이 화면 이동 뒤 이 제목을 알림 자리(`#svelte-announcer`)에 적는다. 새 화면(라우트)을 만들면 `screenNames`에 이름을 더한다. `/`는 세션별로 갈린다(#211, C-234c): 처음 온 사람의 웹 첫 주소 화면 `screenNames.login`("로그인"), 처음 온 사람의 코드 화면 `screenNames.home`("코드로 들어가기"), 세션 확인 중은 껍데기 제목 `Retrospect`. 시즌 탭 `/seasons`(#260)는 `screenNames.seasons`("시즌"), 그 위에서 코드 화면을 열면 `screenNames.home`이다. 로그인한 사람의 `/`는 제목 없이 `/seasons`("시즌 · Retrospect")로 replace된다(#261).
- 버튼 공용 모양(#242, `system.md` 5-1 버튼 표): 보조 `button.btn.line` 52px 너비 꽉 참, 작은 `.btn.line.sm` 48px 너비 내용만, 글자 링크 `.tlink`·`.btn.ghost` 48px는 `lib/ui/button.css` 한 곳이다(`global.css`가 불러온다). 화면은 높이·글자를 다시 쓰지 않고 간격 같은 조정만 한다. 인증번호 화면은 시안 `.otprow`(왼쪽 남은 시간, 0:00 뒤에만 오른쪽에 작은 "인증번호 다시 받기", #290)를 따른다. "번호 고치기" 글자 링크는 없고 머리 ←(아래 머리 ← 부품)가 번호 입력으로 돌아간다. "다른 얼굴"도 `.btn.line.sm`이다.
- 로그인 503(#188, `flows/04-login.md` "`503` 받기 규칙"·"확인 `503` 규칙"): 받기 `POST /auth/otp/request` 503이면 인증번호 화면으로 넘어가 상황 줄 "…로 문자를 보내지 못했을 수 있어요"(문구 21, 뒤의 " · 번호 고치기"는 #290으로 없앴다), 남은 시간 3:00을 평소처럼 센다(서버 값이 없어 `LoginSheet.svelte`의 상수). 다시 받기는 0:00 뒤에만 나타난다. 다시 받기 503도 같은 줄이고 3:00을 처음부터 센다. 저절로 다시 받지 않는다. 확인 `POST /auth/otp/verify` 503이면(`verifyCode`의 `unavailable`) 칸 값을 그대로 두고 칸 아래 `role="alert"` 문구 50 + 보조 버튼 "다시 확인"(문구 51, 누를 때만 같은 값으로 확인 한 번, 문자 없음)을 보인다. 칸은 `aria-invalid`가 아니다(`Field`의 `soft`). 칸을 고치거나 다시 받거나 0:00이 되면 둘 다 사라진다. "다시 확인" 뒤 요청이 네트워크 끊김이면 칸 값·버튼은 그대로이고 칸 아래 한 줄은 문구 27("와이파이나 데이터를 확인하고 다시 시도해 주세요.")뿐이며 토스트는 없다. 칸을 고치거나 다시 받으면 줄과 버튼이 사라진다(`LoginSheet.svelte`의 `verify(code, again)`, 대표 결정 2026-12-10). 다시 확인 없이 일반 확인이 끊기면 기존대로 27번 줄만 있고 "다시 확인"은 없다. 인증번호 화면에 아래 "확인" 버튼은 없다.
- 초대 말풍선 말하는 이 줄(#188): 시즌 주인 닉네임이 빈 시즌(`InviteSeason.owner_nickname` null, 화면 모델 `ownerNickname`)은 본문 위에 "회고에 초대받았어요"(문구 52, `features/yard/messages.ts` `inviteOwnerless`). 닉네임이 있는 시즌의 "{주인}님이 회고에 초대했어요" 줄은 아직 없다.
- 화면 흐름(#192, flows 1-B 12-06 12차): 첫 주소·링크 오류 "코드로 들어가기"의 코드 칸은 4칸 + 고정 "-" + 4칸, 실제 입력 하나(`lib/ui/BoxedInput.svelte`), 값은 "-" 없는 8글자. 링크 붙여넣기는 `/i/` 뒤 조각만. 429는 칸 아래 기다림 꼬리표, 끊김·서버 오류는 토스트 + "다시 시도하기". 세부는 `docs/architecture/web-client.md` 1-2 "적용(#192)".
- 화면 흐름(#171, 흐름 04·계정 삭제): 시즌 탭 "새 시즌 만들기"(#261) → (로그인 전이면 만들기용 로그인 시트) → `/seasons/new` 4단계(진행 막대·단계 번호 없음, 기기 날짜·시각 선택기만) → 마당 + 초대 시트(혼자 시즌은 마당만). 시즌 주인 마당 머리 `OwnerHead`(← | 이름 | 공유 | 관리, `features/yard/Yard.svelte`의 `head` 자리에 끼운다), `/i/[code]/manage` 시즌 관리(닫기·다시 열기·지우기), `/more/delete` 계정 삭제(마지막 지우기 버튼 없음, 6자리면 저절로 확인). 시즌 만들기의 세트 질문과 기본 공개 시각은 `GET /season-options`에서 받는다. 관리의 이름·공개일·전환일·질문은 생성 타입과 경로를 쓰고, 함께한 사람은 시즌 요약의 `participants`를 쓴다(#294). 답이 달린 질문도 열린 공개 전 시즌에서는 구역과 순서를 바꿀 수 있다. 구역 안 순서는 끌어 놓거나 위로·아래로 버튼을 눌러 바꾼다. #296의 공개일 질문 목록은 3단계에서 더하고 고치고 뺀다(0–3개). 초안 목록을 고치기 전까지 질문 세트를 바꾸면 기본 문장을 다시 채운다. 고친 목록은 비어 있어도 세트 변경 뒤 그대로 보인다. 관리에는 저장한 공개일 질문을 모두 순서대로 표시한다. 질문 입력은 앞뒤 공백을 뺀 유니코드 코드 포인트로 200자까지 받는다. 화면을 옮긴 뒤 토스트는 `lib/ui/notice`. 세부는 `docs/architecture/web-client.md` 1-2 "적용(#171)".
- 화면 흐름(#283, 흐름 12 "닉네임 바꾸기 흐름", `docs/content/nickname-change-copy.md`): 더보기 `/more`(`features/account` `MoreScreen` + 아래 탭, 로그인 전이면 `/`)는 맨 위 프로필 덩어리(#487 아래 문단. 지금 닉네임은 라벨 아래 이름 링크, 짓기 전은 옛 "닉네임 · 정하기" 줄 → 닉네임 짓기 `LoginSheet` 닉네임 단계를 기록 하나로 연다, 끝나면 더보기에 머문다), 그 아래 "연결된 로그인" 줄(값만, 누르는 동작 없음, 가린 번호는 `formatMaskedPhone` 한 함수가 계약 모양 `+82XX****NNNN`만 받는다), 로그아웃 줄(확인 시트 → `POST /auth/logout`, 20초 시간 제한이고 시간 초과는 5xx와 같다 → `/` + 토스트 "로그아웃했어요", #338 #399. 시트는 `{sheet: {id: 'logout'}}` 기록 하나이고 닫기·Esc도 `history.back()`, 보내는 중 뒤로 가기는 시트만 닫고 결과를 기다려 실패면 더보기에서 시트 안과 같은 문장을 토스트로 띄운다, #409)과 맨 아래 "계정 삭제" 링크(`/more/delete`)다. 자세한 동작은 `web-client.md` 1-2 `/more` 줄. 아래 탭 "더보기"는 `/more`다(`routes/app-tabs.ts`). `/more/nickname`(`NicknameChange`)은 열면 `GET /me/profile`(이 화면에 머문 채 실패하면 더보기로 돌아가 토스트 "닉네임을 불러오지 못했어요" + "다시 시도하기"), 칸은 지금 닉네임으로 채워지고 같은 글자면 주 버튼이 꺼진다. 제목 아래 한 줄은 `nickname_changeable_at`이 `null`이면 바꿀 수 있음 문장, 시각이면 "{때}부터 …"({때}는 기기 시간대 "1월 9일 오후 4시", 분·초가 있으면 다음 정시로 올림, 자정 "오전 12시", 해 없음, `nickname.ts` `formatWhen`). 주 버튼은 빈 칸이면 시트 없이 칸 아래 오류, 아니면 두 상태 모두 바꾸기 확인 시트(`Sheet`, 기록 `{sheet: {id: 'nickname-confirm'}}`, 30일 안내는 바꿀 수 있음에서만)를 거쳐 `PUT /me/nickname`을 보낸다(칸 값 그대로). 보내는 중에는 시트 닫기·취소·Esc·가림막이 꺼진다(`Sheet`의 `closeDisabled`). 200이면 확인 시트와 바꾸기 화면의 기록을 함께 되돌린다. 주소로 바로 열었으면 시트 기록을 먼저 닫고 더보기로 바꿔 넣는다. 더보기는 `handoff.ts`의 한 번짜리 알림을 받아 되돌리기 토스트(`lib/ui/ActionToast`, 5초, 버튼에 포커스·포인터가 있는 동안 멈춤)를 띄운다. 뒤로 가기로 시트나 화면을 떠나면 응답 뒤에도 머물던 곳에 있고 토스트는 없다. 시트만 닫고 성공 응답을 받으면 현재 닉네임과 잠김만 갱신하며 칸 값은 유지한다. 더보기를 열면 `GET /me/profile`을 다시 받고, 되돌리기를 보낼 때 앞선 조회를 취소한다. "되돌리기"는 포커스를 닉네임 줄로 옮기고 시트 없이 보내기 전 닉네임을 `PUT`한다. 200이 아니면 시트만 닫히고 이 화면에 머문다: `400` 막는 이름, `409 nickname_taken`은 `POST /me/nickname-suggestions` 제안 칩(0개·429·실패는 칩 없는 문장, 칩은 칸에 채우기만 하고 문장은 다음 주 버튼까지 그대로), `409 nickname_change_too_soon`은 기다림 꼬리표 + `GET /me/profile` 다시, `409 profile_required`는 더보기로 가서 닉네임 짓기, `401`은 `/`, 그 밖(503·20초 시간 초과·끊김)은 토스트 "닉네임을 바꾸지 못했어요" + "다시 시도하기"(시트를 다시 거친다). 되돌리기 실패 토스트의 "다시 시도하기"는 시트 없이 같은 요청이다. 문구는 `features/account/nickname-messages.ts`(짓기와 같은 문장은 `authMessages`를 가져다 쓴다), 요청은 `features/account/nickname.ts`.
- 더보기 프로필과 얼굴 바꾸기(#487, 흐름 12 "더보기 프로필과 얼굴 바꾸기", `docs/content/face-change-copy.md`): 더보기 맨 위는 닉네임이 있으면 프로필 덩어리(큰 얼굴 120, `aria-hidden` + 라벨 "닉네임" + 이름, › 없음), 짓기 전이면 옛 "닉네임 · 정하기" 줄이다. `auth.iconChangeable`(`GET /me/profile`의 `icon_changeable`, 모름이면 `null`)이 `true`일 때만 얼굴이 링크("얼굴 바꾸기", 오른쪽 아래 연필 배지 `PixelIcon` `pencil`, ≥ 120 × 120)이고 `/more/face`로 간다. 라벨·이름은 별도 링크 하나("닉네임 바꾸기, 지금 이름 {닉네임}")로 `/more/nickname`이다. `/more/face`(`FaceChange`)는 열면 `GET /me/profile`을 먼저 받고(짓기 전이면 문장 없이 더보기, `icon_changeable: false`면 더보기 + 토스트 "이미 얼굴을 바꿨어요", 실패면 더보기 + 토스트 + "다시 시도하기"), 바꿀 수 있을 때만 `POST /me/icon-candidates`를 부른다. 후보는 처음 짓기와 같은 `FacePicker`(기기 임시 저장 없음, 새로고침하면 새 후보)가 다룬다. 주 버튼은 확인 시트(`{sheet: {id: 'face-confirm'}}`)를 거쳐 `PUT /me/icon`을 보내고(20초 시간 제한), 200이면 `markIcon`으로 응답을 상태에 넣고 더보기로 돌아가 토스트 "얼굴을 바꿨어요"(되돌리기 없음) + `GET /me/profile` 다시. `409 icon_taken`은 시트를 닫고 새 후보 + 토스트, `409 icon_change_unavailable`은 더보기 + "이미 얼굴을 바꿨어요", `400`은 새 후보 + 서버 오류 한 줄, 그 밖은 토스트 "얼굴을 바꾸지 못했어요" + "다시 시도하기"(시트를 다시 거친다). 알림은 `handoff.ts`의 `face-changed`·`face-already`·`face-load-failed`. 문구는 `features/account/face-messages.ts`, 요청은 `features/account/face.ts`.
- 픽셀 아이콘(#233, D-198a A): ←·공유·×는 `lib/ui/PixelIcon.svelte`(7×7칸 × 3px = 21px, `currentColor`, `aria-hidden`) 한 벌만 쓴다. 장면 위 머리 아이콘만 `shadow` 속성(`drop-shadow(2px 2px 0 var(--ink))`), 종이 위는 그림자 없음. 원본 `design/current/season-head-icons.md` 5절. `Yard`·`Sheet` 닫기·`TabBar`는 아직 옮기지 않았다.
- 머리 ← 부품(#290, 시안 `design/current/otp-header-back-1214.md`): `lib/ui/BackButton.svelte`(← 버튼 하나. props `label`, `onclick`, `disabled?`. 48×48, PixelIcon `back` 21px 그림자 없음, 왼쪽 -12px로 그림이 여백선에 선다, 색은 부르는 쪽 `currentColor`, 포커스 `--cta` 3px. `history.back()`은 부품 안에서 부르지 않고 읽는 이름·동작은 부르는 쪽이 정한다)과 `lib/ui/BackHead.svelte`(머리 줄: ← + `children` + 오른쪽 `end` 자리. `onclick`이 없으면 ← 자리만 비운다. `sticky`면 위에 붙는 종이 줄). 쓰는 곳: `LoginSheet` 인증번호 단계(`Sheet`의 `lead` 자리, "번호 입력으로 돌아가기" `otpBackAria`), `DeleteAccount`·`NicknameChange`·`CreateSeason`(`end`에 ×)·`ManageSeason`(`sticky`)의 `BackHead`, `CodeEntry`의 `BackButton`. 장면 위 머리 `OwnerHead`와 오버레이 `AnswerFlip`은 모양이 달라 쓰지 않는다. 같은 모양 검사는 `tests/acceptance/flow-04/pixel-icon.ts`의 `expectOtpHeadBack`이다.
- 받은 기록(#290, flows 4 Q4-12 C): `features/auth/sentRecord.ts`. 같은 번호로 3분(`expires_in`) 안에 인증번호를 받은 기록을 페이지 메모리에만 둔다(저장소 없음, 번호 원문 대신 이 페이지의 무작위 소금으로 섞은 기기 안 표시). 머리 ← 뒤 같은 번호로 "인증번호 받기"를 누르면 요청 없이 인증번호 단계로 돌아가 남은 시간이 이어진다(인증번호 칸은 빈 칸, 받기 503이었던 기록은 문구 21 줄도 이어진다). 받기·다시 받기가 202·503이면 기록을 새로 센다(다시 받기 요청 중에 ←를 눌러도). 확인이 성공하면 지운다.
- 테스트 파일: 기능·부품 단위 테스트는 같은 폴더의 `*.test.ts`, 원칙 검사는 `tests/rules/`, 화면 검사는 `tests/e2e/`, 인수 테스트는 `tests/acceptance/`(test-designer).
- 버전은 `package.json`에 정확한 값으로 고정한다(`.npmrc` `save-exact`). `openapi-typescript` 7.13.0은 peer로 TypeScript 5를 적지만 `overrides`로 TypeScript 6을 쓴다. 이유: SvelteKit 3는 TypeScript 6 이상, `svelte-check`·`typescript-eslint`는 6.0까지다.
