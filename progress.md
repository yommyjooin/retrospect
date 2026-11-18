# 진행 로그

> 최신이 위. 세션을 끝낼 때 맨 위에 핸드오프 노트를 추가한다. (`/handoff`)

---

## 2026-11-18 — #21 디자인 방향 a4 결정, 확정안 정리 중 (PM, designer, 브랜치 `docs/21-design-direction`, PR #25)

- **한 일**: a4(시즌 색 바탕 + 픽셀 장면) 시안 정리, `design/` 폴더 분리와 점검 도구(`design/tools/check.py`, `/design-check`). 오브제에 거는 방식 비교(얼굴·고른 장식·질문 방울·분위기·3구역) → 클릭 프로토타입 `design/current/proto-yard.html`. 확정안 `design/current/final.html` 작성 중(designer).
- **결정과 이유**: `docs/design/mobile-a4.md` "대표 결정"이 원본. 요약: 기본 테마 남색, 이름 아지트·마당·시즌·기념품, 동작 말 걸다/꽂다/담다. 마당은 공개 전 눈길에 모임 → 공개일 불 켜기 연출(탭 있음) → 공개 후 얼굴 장식 트리(사람별) + 메뉴 줄(질문별). 16명 이상도 첫 버전은 작은 얼굴 + 목록. 내 답 먼저, 뒤로는 들어온 곳으로. 사람 아이콘 무작위 지급. 버튼 체계 통일(장면 아래 메뉴 줄 = 낮은 흰 버튼) 제안 → 확정안에 반영.
- **남은 일 (순서)**: ① 대표가 확정안 승인 ② 디자인에서 생긴 로직을 요구사항 문서 하나로(첫 모임 전 / 나중 구분: 질문 1–30개, 아이콘 지급, 공개 전 숨김, 읽기 순서 / 기념품·아지트·단체 사진) ③ 로드맵 2·3 계약에 반영 → `/feature 시즌 생성`. qa-reviewer 검수 후 PR #25 머지(대표). PR #24(designer 정의)도 머지 대기.
- **막힌 것**: 아지트 아래쪽(낮은 버튼 + 카드 2장 추천)은 확정안으로 대표 승인 대기.
- **다음 시작점**: `design/current/final.md`, `docs/design/mobile-a4.md`

## 2026-11-17 — #21 디자인: 이름·브랜드·화면 방향 (PM, designer, marketer, 브랜치 `docs/21-design-direction`)

- **한 일**: `docs/design/`에 이름 후보(`naming.md`, marketer), 레퍼런스 20개(`references.md`), 브랜드 시안 3개·토큰, 화면 명세 5개(`screens/`), 하늘 시안 2개, 오브제 틀 규칙, HTML 목업 3개(`mockups/`). PM이 390px 스크린샷으로 원칙 점검.
- **결정과 이유**: 대표 피드백 "레퍼런스가 가장 중요" → 시안 전에 레퍼런스 조사, 시안마다 참고 표시. designer 정의 수정은 별도 PR #24. 단계 표시는 "3/6" 대신 "지난날 · 오늘 · 다가올 날". 3분 쓰기는 끝나도 잠그지 않음.
- **남은 일**: 대표 선택(이름 세트, 브랜드 시안, 섞어 쓰기, 하늘, 공개일 화면 이름, "n밤 자면" 말투). 선택 뒤 PM이 용어집 ✳ 확정. 로그인 화면 명세, 로고, `focus()` 키보드 확인(frontend-dev).
- **막힌 것**: 세트 A "Retrospect" 상표 문제(미국 출원, 같은 이름 회고 앱). #21에 `needs-owner`.
- **다음 시작점**: `docs/design/README.md`, `docs/design/naming.md`

## 2026-11-17 — #14 크리스마스 질문 세트 초안 (content-writer, 브랜치 `docs/christmas-questions`, PR #17)

- **한 일**: `docs/content/questions/christmas-2026.md` 초안. 기본 7개(모임 6 + 공개일 1, 10분 안팎), 예비 "더 깊게(아는 사이)"·"더 가볍게" 각 5개. 근거 절(구체성, 평범한 순간의 재발견, 감사 표현, 좋은 일 나누기, 지속, 긍정 표현적 글쓰기). `docs/README.md` 목록에 `content/` 추가.
- **결정과 이유**: 대표 피드백("답하고 싶을까?")으로 8개 워크시트를 짧게 바로 묻는 말투로 줄임(대표 예시 세 질문이 기본 1–3번). 참여자는 처음 보는 사이·아는 사이 모두 가능 → 기본은 처음 보는 사람 기준, 깊이는 각자. 공개일 질문(7번)은 앱에서 받는다 → 이슈 #18. 고마운 사람 질문 실명은 각자 알아서. 6번은 "~까?"로, 3번 도움말 "낮잠 장인상은 어때요?"(대표).
- **남은 일**: 대표 머지. 노션 Plan A/B·모임 형식 확인, 외부 수업 표현 겹침 확인.
- **막힌 것**: 없음
- **다음 시작점**: 이슈 #18(`/feature`)

## 2026-11-17 — 기획 정리와 릴리즈 버전 (PM)

- **한 일**: #11(인증) 머지. 기획 논의 결과를 PR #13으로 반영(성장, 해본 것, 점 잇기 세 방법, 하늘 화면, 낯선 나, 오브제 그림 방향, AI스러운 이름 정리, 외부 강의 출처 정리). 이슈 #14(크리스마스 질문 세트). 릴리즈를 0.x로 되돌림(#15, 태그 v0.1.0), 0.2.0 릴리즈.
- **결정과 이유**: 출시 전 0.x, 출시 때 `Release-As: 1.0.0`. 비슷한 답 찾기는 외부 AI vs 서버 안 모델을 나중에 ADR로(개인정보). 하늘 화면은 천문도/밤하늘 시안 비교 후 결정.
- **남은 일**: 로드맵 2 시즌 생성 API(시즌에 오브제 색·무늬 자리 두기), #14 질문 세트, 로드맵 5 디자인(공개일 화면 이름, 하늘 시안, 사용자 호칭).
- **막힌 것**: 없음
- **다음 시작점**: `docs/product/roadmap.md` 2번 → `/feature 시즌 생성`

## 2026-11-16 — #7 인증 마무리: QA 통과 (PM)

- **한 일**: `/feature` 전 과정 완료. 요구사항(`docs/product/requirements/auth.md`) → 계약(`contracts/auth.md`, `server-foundation.md`에 `otp_tag`/`otp_matches`) → 인수 테스트(test-designer) → 구현(backend-dev) → QA 2번 반려 뒤 통과. pytest 920개. `features.json` auth 3개 `passes: true`.
- **결정과 이유**: 값은 대표 지시("6자리, 나머지 업계 표준")로 NIST SP 800-63B-4와 국내 관행에서 골랐다(요구사항 문서 표). 문자 발송 실패는 503 + 수락으로 셈(문자 폭탄 방지).
- **반려 사유 기록**: ① 계약 문장(525faf2)에 테스트 없음, 계약 밖 동작(발송 실패, naive clock), 공개 모듈 API 추가가 계약에 없음 ② `otp_tag` 입력 인코딩이 계약(UTF-8)과 다름. 교훈: 구현자가 공개 계약 모듈에 메서드를 더하면 PM이 같은 작업에서 계약에 올린다.
- **남은 일**: 대표 확인(ADR 0007, 발송 실패 동작, `session` 설명 문구), 만료 세션 정리 배치, 잠금 악용 방지(IP 제한, 로드맵 7), MAC 키 교체 배치에 인증 테이블 포함, 실제 문자 발송(솔라피).
- **막힌 것**: 없음
- **다음 시작점**: 로드맵 2 시즌 생성 API (`docs/product/roadmap.md`)

## 2026-11-16 — 인증 구현: 문자 인증번호 + 세션 (backend-dev, 브랜치 `feat/7-auth-otp`, 이슈 #7)

- **한 일**: `create_app(sms_sender=, clock=)`과 `/auth/otp/request`, `/auth/otp/verify`, `/auth/me`, `/auth/logout` 구현. 테이블 `otps`, `auth_phone_states`, `auth_sessions`(마이그레이션 `0003`). `PhoneCrypto.otp_tag`/`otp_matches` 추가. 단위 테스트 `server/tests/unit/test_auth_internals.py`. `overview.md`(구성·데이터 모델·인증 절), `server/README.md`, ADR 0007(제안) 작성.
- **결정과 이유**
  - 인증번호는 번호 MAC 키셋으로 도메인 분리된 입력을 MAC해 저장. 계약의 환경 변수가 DB URL과 키셋 둘뿐이라 새 비밀 없이 6자리 대입을 막는 방법(ADR 0007).
  - 세션 토큰은 `token_urlsafe(32)`, DB에는 SHA-256. 로그아웃은 행 삭제.
  - 번호별 직렬화는 `pg_advisory_xact_lock(int4 네임스페이스, phone_hash 앞 4바이트)`. 상태 행이 없는 번호도 잠근다.
  - 수락된 요청 = `otps` 한 행. 간격·횟수는 `issued_at`으로 센다. "가장 최근 발급"은 id 순서.
  - 잠금 때 연속 실패 수를 0으로 되돌려 둔다(풀리면 0에서 시작).
  - 문자는 커밋 뒤에 보낸다. 발송 실패 = 503, 그 요청은 수락으로 남는다(계약에 없는 부분, ADR 0007에 기록).
- **결과**: ruff check/format, mypy strict 통과. 마이그레이션 왕복 통과. pytest 전체 859개 통과, auth 인수 테스트 261개 3회 반복 통과. `git diff 525faf2 -- server/tests/acceptance/` 비어 있음.
- **남은 일**: qa-reviewer 검수와 `app/services/auth.py`·`app/security/tokens.py` 뮤테이션. 만료 세션 행 정리 배치(지금은 로그아웃 때만 지움). MAC 키 교체 배치에 `otps`·`auth_phone_states` 포함(ADR 0007). 실제 문자 발송(솔라피, 대표 승인). AGENTS.md "레포 구조"의 server 설명 갱신(범위 밖이라 PM 몫).
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/auth.py`, `server/app/api/auth.py`, `docs/decisions/0007-auth-otp-and-session-storage.md`

## 2026-11-16 — 하네스 v3: 태스크·요구사항·용어

- **한 일**: 이슈 템플릿(`.github/ISSUE_TEMPLATE/`), 태스크 관리 규칙(`docs/engineering/tasks.md`), 로드맵(`docs/product/roadmap.md`), 요구사항 템플릿(`docs/product/requirements/_template.md`), 용어집(`docs/domain/glossary.md`), 작성 규칙(`docs/engineering/writing.md`). 문서 지도에 독자 열·archive 규칙 추가, 브리핑 양식에 금지·멈출 조건·검증 명령 추가. `/feature`에 이슈·요구사항 단계, `/weekly-retro`에 계획·용어 어긋남 점검 추가. 라벨 14개 생성. 첫 이슈 #7(인증).
- **결정**: 작업 보드는 GitHub Issues + Projects로 바꿈(아래 v2의 "features.json + PR"을 대체). Spec Kit은 쓰지 않음 — 요구사항 → 계약 → 인수 테스트 흐름이 같은 역할. 용어집 ✳ 항목은 대표 확인 대기.
- **남은 일**: 대표가 Projects 보드 생성(GraphQL 토큰이 없어 에이전트가 못 만듦), 용어집 ✳ 확정, #6 머지.
- **막힌 것**: 없음
- **다음 시작점**: 이슈 #7 → `/feature 인증` → `docs/product/requirements/auth.md`

## 2026-11-16 — 하네스 보강 v2

- **한 일**: `/feature`·`/weekly-retro` 스킬, designer·marketer 에이전트, 계약 변경 등급·동시 작업·브랜치 쌓기·Context7 규칙(`workflow.md`), 계약 템플릿(`docs/architecture/contracts/_template.md`), Context7 MCP(`.mcp.json`, settings, 에이전트 tools), Dependabot, `features.json`에 인증·트리 기능 5개 추가, 문서 지도 갱신. 주간 회고 예약 작업 생성(매주 일요일 20:47 KST, 클라우드, 푸시 알림).
- **결정**: 기존 `docs/architecture/server-foundation.md`는 옮기지 않음(인수 테스트 docstring이 경로를 참조 → 이동하면 보호 라벨이 필요한 변경이 됨). 새 계약만 `contracts/`. 작업 보드는 Notion DB 대신 `features.json` + PR.
- **남은 일**: 대표가 PR #2 → #3 → #5 → 이 PR 순서로 머지. 머지 후 다음 작업 브랜치는 `main`에서.
- **막힌 것**: 없음
- **다음 시작점**: (로컬) `/feature 인증 OTP` — `docs/architecture/contracts/auth.md`를 템플릿으로 작성, 범위는 문자 OTP + 세션(`auth-otp`, `auth-otp-limits`, `session`). 카카오는 첫 모임 이후.


## 2026-11-16 — phone-keyset QA 통과 (ADR 0006)

- **한 일**: 번호 암호화를 Tink 키셋 + KMS 봉투 암호화로 교체. QA 1차 통과 후 권고 3건(계약 명시, 인수 테스트, ADR 문구)을 반영하고 최종 통과. 568 테스트 통과, 수동 뮤턴트 13종 전부 인수 테스트가 잡음, 이번 변경 부분 mutmut 생존 0.
- **결정**: 빈 `KMS_KEK_URI` = 없음, 값은 앞뒤 공백 제거. 재료 없는 DESTROYED 키는 형식 검사 없이 허용(tink가 DESTROYED 키를 primitive에 쓰지 않음을 소스로 확인). 키셋의 모든 키는 SYMMETRIC·TINK prefix, HMAC 키 ≥ 32바이트.
- **정정**: 직전 노트의 "재료 없는 DESTROYED는 인수 테스트에 없음"은 `1321a0c`에서 해소됨.
- **남은 일**:
  - (대표) PR 머지, `acceptance-change` 라벨.
  - (운영 전, 대표 승인) `tink[gcpkms]` 추가, Cloud KMS 키(서울)·Secret Manager 설정, 실제 KMS로 `kek=None` 경로 통합 테스트, KMS URI 접두어 거부 테스트.
  - (후속, 낮음) 빈 URI + 암호화 키셋 + `kek` 인수 테스트, KMS 실패 원인 진단 방법, 앱 시작 시 `load_phone_crypto` 연결(인증 API 작업 때).
- **막힌 것**: 없음
- **다음 시작점**: 인증 API(문자 OTP, 카카오) 계약 문서 작성 → test-designer.


## 2026-11-16 — 계약 보강 구현: 빈 KMS_KEK_URI, 재료 없는 DESTROYED 키 (backend-dev, 브랜치 `feat/phone-keyset`)

- **한 일**: `Settings.kms_kek_uri` 검증기 추가(빈 값·공백뿐이면 None, 값은 앞뒤 공백 제거). `load_phone_crypto`의 키 형식 검사에서 키 재료(`keyData.value`)가 없는 DESTROYED 키는 건너뜀. 빈 URI + `kek`는 None 판정 뒤 기존 분기로 `ValueError`(코드 변경 없음, 단위 테스트로 고정). `.env.example`·`overview.md` 갱신.
- **결정과 이유**
  - "키 재료 없음" = `key_data.value`가 빈 바이트. `key_data` 필드 자체가 없는 경우도 같다(Tink가 둘 다 파싱함을 확인). 이 경우 prefix·재료 타입 검사도 생략(계약의 "형식 검사 없이").
  - 재료 없는 ENABLED/DISABLED 키는 예외 대상이 아니므로 거부(단위 테스트).
  - URI 안쪽 공백은 그대로 둔다(계약은 앞뒤만 언급).
- **결과**: ruff check/format, mypy strict, 마이그레이션 왕복, pytest 542개 통과. `git diff 25bfc5c -- server/tests/acceptance/` 비어 있음. 새 단위 테스트는 예외 제거·DESTROYED 조건 제거 뮤턴트를 잡음(수동 확인).
- **남은 일**: qa-reviewer 검수. 재료 없는 DESTROYED 키는 인수 테스트에 직접 확인이 없음(단위 테스트만) → test-designer 검토 대상.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/security/keys.py`(`_is_destroyed_without_material`), `server/app/config.py`

## 2026-11-16 — ADR 0006 구현: Tink 키셋 (backend-dev, 브랜치 `feat/phone-keyset`)

- **한 일**: `tink` 런타임 의존성 추가, `cryptography` 제거. `Settings`가 `phone_aead_keyset`/`phone_mac_keyset`(SecretStr), `kms_kek_uri`를 받는다. `app/security/keys.py`에 `load_phone_crypto`, `PhoneCrypto`, `python -m app.security.keys generate`. `phone.py`의 옛 원본 키 API 삭제. 단위 테스트 갱신, `overview.md`·`server/README.md`·`.env.example` 갱신.
- **결정과 이유**
  - 설정 검증 오류: `Settings.__init__`에서 `ValidationError`를 잡아 input 없는 새 오류(`from_exception_data`, 같은 type/loc/msg)로 만들고 `except` 밖에서 올린다. `hide_input_in_errors`는 `errors()`의 input을 지우지 않고, missing 오류의 input은 입력 전체(다른 키셋 포함)이기 때문.
  - mypy: tink에 py.typed가 없어 `server/typings/tink/`에 쓰는 API만 최소 스텁. `ignore_missing_imports`만 쓰면 인수 테스트 `support.py`에서 no-any-return이 나고, `follow_untyped_imports`는 pb2 속성·type-abstract 오류가 난다.
  - KMS: `gcp-kms://`만 지원, `tink.integration.gcpkms`를 지연 import. `tink[gcpkms]` extra(google-cloud-kms, grpc)는 설치하지 않음. 다른 prefix는 `ValueError`.
  - DB 컬럼은 그대로(TEXT, bytea). 마이그레이션 없음.
- **결과**: ruff check/format, mypy strict, 마이그레이션 왕복, pytest 417개 통과(`--with tink` 없이). `git diff 6697f15 -- server/tests/acceptance/` 비어 있음. `uv sync --locked` 성공.
- **남은 일**: qa-reviewer 검수와 `app/security/keys.py` 뮤테이션. 운영 전 `tink[gcpkms]` 추가와 Cloud KMS·Secret Manager 설정(대표 승인). 앱 시작 시 `load_phone_crypto` 호출(아직 사용처 없음).
- **막힌 것**: 없음
- **다음 시작점**: `server/app/security/keys.py`, `server/app/config.py`, `server/typings/tink/`

## 2026-11-16 — server-foundation QA 통과

- **한 일**: 반려 2회 후 통과. test-designer가 차분 재실행 테스트(`1b9072d`)로 공개 전 파생값(길이·해시·일부분) 유출을 잡게 함. 빈 토큰 viewer, `utcoffset()` None, Protocol 검사 보강. PM이 계약에 naive 정의·파생값 규칙 추가(`faf1d43`).
- **결과**: 276 테스트 통과, 구현 변경 없음. 파생값 뮤턴트 8종 중 6종을 인수 테스트가 잡음. 생존 2종 중 하나(정렬 2차 키)는 결과가 같은 동등 변형이고, 다른 하나(상수 비교 boolean)는 차분 방식의 원리상 한계(1비트 정보).
- **결정**: 대표가 ADR 0006을 Tink 키셋 + KMS 봉투 암호화로 승인. 이 PR이 아니라 별도 브랜치에서 진행.
- **남은 일**: 대표의 PR 머지(`acceptance-change` 라벨 필요). 후속 과제로 공개 전 SELECT 결과 컬럼 허용 목록 검사(낮음).
- **막힌 것**: 없음
- **다음 시작점**: `feat/phone-keyset` 브랜치에서 ADR 0006 재작성 → 계약 수정 → test-designer → backend-dev → qa-reviewer.


## 2026-11-16 — QA 반려 대응: 구현·단위 테스트 (backend-dev, 브랜치 `feat/server-foundation`)

- **한 일**: `answers.guest_token` 빈 문자열 금지 CHECK(`ck_answers_guest_token_not_empty`)를 모델과 새 마이그레이션 `0002`(downgrade 포함)에 추가. 단위 테스트에서 SQL 문자열 대조 테스트 2개와 인수 테스트와 겹치는 claim 테스트 2개(빈 토큰, 롤백)를 삭제하고, 빈 토큰 viewer 테스트는 빈 토큰 행을 넣지 않는 동작 테스트로 바꿈. `tests.acceptance.*` mypy override 제거(없어도 strict 통과). `overview.md`에 CHECK와 본문 비공개 판정 기준 반영.
- **결정과 이유**
  - `0001`은 고치지 않고 `0002`로 추가: 이미 적용된 DB와 이력을 맞추기 위함(브리핑 지시).
  - 공개 후 `author_nickname`/`question_id` 등은 구현 변경 없이 새 인수 테스트를 통과함.
- **결과**: ruff check/format, mypy strict, 마이그레이션 왕복(up→down→up→down), pytest 234개 통과. `git diff f97482d -- server/tests/acceptance/` 비어 있음.
- **남은 일**: qa-reviewer 재검수와 뮤테이션 재실행. `Viewer(guest_token="")`는 계약에 있지만 인수 테스트에 직접 확인이 없음(단위 테스트만 있음) → test-designer 검토 대상. ADR 0006 승인.
- **막힌 것**: 없음
- **다음 시작점**: `server/migrations/versions/0002_forbid_empty_guest_token.py`, `server/tests/unit/test_services_internals.py`

---

## 2026-11-15 — server-foundation QA 반려

- **한 일**: qa-reviewer 검수. 구현 결함·원칙 위반은 없음. 204 테스트 통과, 인수 테스트 무변경 확인. mutmut 설정 수정(PM).
- **반려 사유**:
  1. (높음) "내 답이 있는 viewer에게도 남의 본문이 결과 행으로 오지 않는다"를 인수 테스트가 확인하지 않음. 공개 전 시즌 전체 본문을 조회해 파이썬에서 거르는 구현(실제 DB 레벨 누출)도 인수 테스트를 통과함. 지키는 건 SQL 문자열을 대조하는 단위 테스트 하나뿐.
  2. (중간) 공개 후 `author_nickname`, `question_id`를 지키는 테스트가 없음 (뮤턴트 생존).
  3. (중간) mutmut 설정 오류로 주간 CI가 실패를 가림 → PM이 수정함.
  4. (낮음) claim_guest "커밋하지 않음"이 인수 테스트에 없음. 빈 `guest_token` 허용.
- **남은 일**: (대표 승인 필요) test-designer 인수 테스트 보강 + `acceptance-change` 라벨. backend-dev 단위 테스트를 동작 기반으로 교체. 계약에 빈 guest_token 규칙 추가 여부. ADR 0006 승인.
- **막힌 것**: 대표 결정 대기
- **다음 시작점**: 승인되면 test-designer에게 QA 보고서의 "test-designer 권고" (a)(b)(c) 브리핑.


## 2026-11-15 — 서버 기반 구현 (backend-dev, 브랜치 `feat/server-foundation`)

- **한 일**: `docs/architecture/server-foundation.md` 계약대로 `server/app/`(config, main, security/phone, sms, db, services/answers·accounts), Alembic 첫 마이그레이션, 단위 테스트 40개, Dockerfile, `.env.example`, `server/README.md`. 인수 테스트 164개는 수정 없이 전부 통과 (`git diff cb07b4f -- server/tests/acceptance/` 비어 있음). ruff, mypy strict, 마이그레이션 왕복 통과.
- **결정과 이유**
  - 공개 전 목록은 두 단계 조회: 본문 없는 목록(소유 여부는 SQL에서 계산) → 내 답이 있을 때만 `id IN (...) AND 소유 조건`으로 본문 조회. 남의 본문은 SQL 결과로도 오지 않는다.
  - 번호 암호문 형식에 버전 바이트를 둠 → ADR 초안 `docs/decisions/0006-phone-ciphertext-format.md` (대표 승인 대기).
  - 설정 검증 오류에 입력값(키) 숨김(`hide_input_in_errors`). 빈 문자열 `guest_token`은 식별자로 보지 않음.
  - 마이그레이션은 컨테이너 시작 때 돌리지 않는다 (배포 시 별도 Job 필요).
  - mypy: `explicit_package_bases`, `tests.acceptance.*` 한정 override (테스트 쪽 표기 때문, 테스트는 안 고침).
- **남은 일**: qa-reviewer 검수와 뮤테이션 테스트, Docker 이미지 실제 빌드 확인(이 환경엔 Docker 데몬 없음), 배포용 마이그레이션 Job 설계, ADR 0006 승인.
- **막힌 것**: 없음. 솔라피 실제 발송 구현은 비용 설정이라 대표 승인 전까지 손대지 않음.
- **다음 시작점**: `server/app/services/answers.py`, `server/tests/unit/test_services_internals.py`, `docs/decisions/0006-phone-ciphertext-format.md`

---

## 2026-11-15 — 기술 스택 결정

- **한 일**: ADR 0002–0005 작성, `docs/architecture/overview.md` 갱신
- **결정**: FastAPI(0002), PostgreSQL(0003), API는 Cloud Run 서울 + Cloud SQL 서울, 웹은 Cloudflare(0004), 문자는 솔라피를 어댑터 뒤에(0005). BaaS 의존 없음.
- **남은 일**: `server/` 초기화 — uv 프로젝트, FastAPI 앱, 헬스체크, SQLAlchemy 모델 4개 + 첫 Alembic 마이그레이션, Docker Postgres 기반 pytest
- **막힌 것**: 없음 (GCP 프로젝트, 솔라피 발신번호 등록은 대표가 배포 전까지 준비)
- **다음 시작점**: `server/` 생성. backend-dev에게 브리핑해서 맡긴다.

## 2026-11-15 — 레포 초기 세팅

- **한 일**: 하네스 뼈대 생성 — `AGENTS.md`, `CLAUDE.md`, `docs/`(비전, MVP, 아키텍처, ADR), `features.json`, `.claude/`(에이전트 정의, 스킬, 설정)
- **결정**: 레포 구조와 문서 관리 방식 → `docs/decisions/0001-repo-and-docs-structure.md`
- **남은 일**: 기술 스택 확정(백엔드 프레임워크, DB, 호스팅, 문자 발송 업체) → ADR 0002–0004. 그다음 `web/`, `server/` 초기화.
- **막힌 것**: 없음
- **다음 시작점**: `docs/architecture/overview.md`의 "DB: 미정"부터. 스택 ADR 초안을 쓰고 대표 승인을 받는다.
