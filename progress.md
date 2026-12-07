# 진행 로그

> 최신이 위. 세션을 끝낼 때 맨 위에 핸드오프 노트를 추가한다. (`/handoff`)

---

## 2026-12-07 — #163 Actions 사용량 줄이기 (PM) — 검수 대기

브랜치 `ci/163-actions-usage`. 12월 첫 주 과금 약 4,140분으로 포함 분량 초과 → 대표가 예산을 올림.

- **한 일**: `ci.yml` — 초안 PR에서는 모든 job 건너뜀(`ready_for_review`에 돈다), "server 검사" job을 없애고 정적 검사는 집계 job `server`로, 명령줄 마이그레이션 왕복은 "server 테스트 (직렬)"로. 규칙: `AGENTS.md` 한 줄, `workflow.md` "Actions 사용량 아끼기"·리뷰 순서, `/feature` 스킬 마무리 단계.
- **결정과 이유**: 비용의 대부분은 횟수(작업 중 push마다 약 35분)라 초안 건너뛰기와 push 규칙이 핵심. job 합치기는 한 번에 약 1분. 대가: lint 실패를 샤드가 끝난 뒤(약 5분 뒤)에 본다 — 로컬 pre-commit으로 먼저 잡는다.
- **다음 시작점**: 검수 뒤 ready → CI 한 번으로 전 job이 도는지 확인 → 대표 머지.

---

## 2026-12-07 — #153 테스트 세계를 파일마다 한 번 만들고 되돌리기 (PM, test-designer) — 검수 통과, 대표 머지 대기

브랜치 `test/153-world-snapshot`(#156 브랜치 위). `acceptance-change` 라벨 필요(대표). 대표 결정: 설계 메모 10절 추천대로(이슈 #153 코멘트).

- **한 일**: `tests/acceptance/support_snapshot.py`(사진 찍기·되돌리기·지문 검사·남은 `snap_` 스키마 정리, `save_world`/`SavedWorld.load`). 대상 6개 파일(test_summary, test_answers_list, test_list_pagination, test_nickname_select_leaks, test_account_delete_effects, test_answers_edit)의 세계 픽스처를 모듈 픽스처 + 함수 픽스처로 나눔. 스위치 `RETROSPECT_WORLD_FRESH=1`. 단정 변화 0. `.test_durations` 갱신. `testing.md` 4절.
- **결과**: 대상 6개 파일 182초 → 95초(로컬 -n 2). 정순·역순·새로 만들기 모드 모두 통과. 전체 4868 passed 513초(이전 582초).
- **남은 것(선택)**: alembic 도우미를 `tests/support_alembic.py`로 옮기기, 되돌리기 도우미 자체 검사 테스트, 후보 `test_icon_candidates.py` `dense`·`test_answers_create.py` `w`. `server/README.md`에 스위치 한 줄(backend-dev).
- **다음 시작점**: 머지만(main 반영 완료). 남은 선택 작업은 위 목록. #158(아이콘 후보 픽스처 한 번만 만들기)은 `support_snapshot.py`를 쓴다.

---
## 2026-12-07 — #141(이벤트·구조화 로그)을 main(#112·#115 squash) 새 구조로 옮김 (PM, backend-dev, test-designer)

브랜치 `feat/80-events-logs`(PR #141). #115는 main에 squash로 머지됨(e98d188, 트리 = cd87b4f).

- **한 일**: merge 두 번 — 0b3fa49(cd87b4f, 이벤트·로그를 `app/features/*`·`app/core/http.py`로 옮김), 6fa7b51(origin/main, 트리 같아 HEAD로). `app/logs.py`는 제자리, import-linter 코어 계약 `source_modules`에 더함. 미들웨어 바깥부터 `_RequestIds` → `_OriginGuard` → `_RequestLog` → `_WebHeaders` → `_CatchAll`(막힌 404에도 `X-Request-Id`, 요청 로그 줄은 없음).
- **결정(12-07 대표)**: main #142(#76 2a)부터 처음 짓기는 `POST /me/profile`이라 `nickname_set.first_time: true`가 나올 곳이 없었다 → 계약 12d9e00: `POST /me/profile` `201`이면 `first_time: true`, `PUT /me/nickname` `200`이면 `false`. 같은 프로필을 다시 보낸 `200`은 이벤트 없음(표에 201만 있음). 테스트 0fd6cc1, 구현 4212aa6.
- **결과**: pytest 5077 passed, lint-imports 7/7, ruff·mypy, alembic 왕복, OpenAPI·웹 타입 diff 없음, 실제 uvicorn 스모크(JSON 한 줄, 초대 코드·번호·WS 줄 0건, 막힌 404에 `X-Request-Id`).
- **남은 일**: QA → 대표 머지. 그다음 `feat/80-client-reports`(PR ② 테스트 133357a·1db956a·577e367)를 #141 위로 옮겨 이어감.
- **다음 시작점**: `server/app/main.py`, `server/app/features/accounts/api.py`, `docs/architecture/contracts/events-and-logs.md`.

## 2026-12-07 — #150 아이콘 후보 쿼리 느림 판단 (PM, db-reviewer) — 고칠 것 없음

브랜치 `chore/150-icon-candidates-perf`.

- **한 일**: PR #149 CI 로그와 로컬 PG16에서 `_CANDIDATE_SQL`을 `EXPLAIN (ANALYZE, BUFFERS)`로 봄(채움 25%·98%·99%·1개·0개, 통계 없음/ANALYZE 뒤, 기본/`enable_seqscan = off`). 판정과 원본 수치는 이슈 #150 댓글.
- **결과**: 첫째 가지(512개 표본, `uq_users_icon_key`)는 98%에서도 2–5ms. 둘째 가지(키 공간 전체)는 채움과 상관없이 0.4–0.7초이고, 키가 약 97% 넘게(계정 약 369,000개) 차야 돈다. CI 10초는 테스트 환경 탓: 같은 실행 샤드 3에서는 픽스처 `COPY users`가 시간 제한에 걸렸다(로컬 2.5초). 테스트 하나 약 9.5초도 대부분 픽스처다.
- **결정과 이유**: 쿼리·인덱스·인수 테스트 그대로. 계약(8개 이하면 정확히 전부)상 둘째 가지는 키 공간 전체를 봐야 하고, 정수 `generate_series` 변형도 빠르지 않았다. `SERIAL_TESTS` 직렬 러너는 유지(병렬에서는 픽스처도 시간 제한을 넘는다). ci.yml 주석을 고치고, 대표 결정(12-07)으로 CI 테스트 DB에 느린 쿼리 기록(`log_min_duration_statement`·`auto_explain` 1초, 계획만)을 켬.
- **남은 일**: 픽스처 속도 #158(test-designer, `acceptance-change`, 12/25 뒤). 키 사용률 지표·기준선 50% #159(측정 #122에 넣기).
- **다음 시작점**: 없음(이 PR 머지로 #150 닫힘).
## 2026-12-07 — #152 마이그레이션 테스트가 alembic을 같은 프로세스에서 (PM, test-designer) — 머지됨(#156)

브랜치 `test/152-alembic-inprocess`. `acceptance-change` 라벨 필요(대표).

- **한 일**: `tests/acceptance/support.py`에 `alembic_command`(같은 프로세스, `CompletedProcess` 꼴 결과). `run_alembic`, 테스트 파일 5개의 `alembic_result`, `tests/unit/conftest.py` `_alembic`이 이것을 쓴다. 단정(assert) 변화 0. `.test_durations` 다시 만듦.
- **결정과 이유**: `migrations/env.py`가 `asyncio.run`을 부르므로 새 스레드에서 실행. ini 파일 없이 Config를 만들어 env.py의 `fileConfig`가 pytest 로그 수집을 갈아 끼우지 않게. `DATABASE_URL`은 실행 동안만 바꾸고 잠금으로 하나씩.
- **결과**: 마이그레이션 테스트 8개 파일 181개 260초 → 44초(로컬 -n 2). 전체 4868 passed, `-n 2` 9분 42초(로컬 2코어, fsync off).
- **남은 것**: 단위 테스트가 `tests.acceptance.support`를 import한다. 공용 모듈로 뺄지는 #153 2단계 때 함께 판단.
- **다음 시작점**: 머지 뒤 #153 2단계(대표가 설계 메모 10절 추천대로 승인, 구현은 이 브랜치 위 `test/153-world-snapshot`에서 진행 중).

---

## 2026-12-07 — #154 로컬 개발용 pytest-testmon (PM, backend-dev, qa-reviewer) — 검수 통과, 대표 머지 대기

브랜치 `build/154-testmon`(PR #155).

- **한 일**: dev 의존성 `pytest-testmon`, `.gitignore`에 `.testmondata*`, `server/README.md` 사용법, `testing.md` 한 줄. `--testmon`을 줄 때만 동작하고 CI·mutmut은 그대로 전체를 돈다.
- **결정과 이유**: testmon은 pytest-cov와 같이 쓰지 않는다. 우리 `[tool.coverage.run] branch = true`에서 고를 테스트가 있으면 INTERNALERROR(재현함). CI 커버리지가 분기 기준이라 branch는 유지.
- **결과**: 수집 4868 그대로, 기본 실행은 기록 파일도 안 건드림. `app/core/text.py` 한 줄 변경 시 unit 571개 중 44~50개만 선택.
- **다음 시작점**: 없음(머지만). 관련 작업 #152(마이그레이션 테스트), #153(테스트 데이터 재사용), #150(아이콘 후보 쿼리).

---

## 2026-12-07 — #148 CI 테스트 병렬화·샤딩 (PM, backend-dev, qa-reviewer) — 머지됨(#149)

브랜치 `ci/148-parallel-tests`(PR #149, 초안). 대표 승인: 1~4 전부 진행(샤딩 비용 포함).

- **한 일**: `ci.yml` server를 검사 job + 테스트 샤드 3개(`pytest -n 2 --splits 3 --group N --splitting-algorithm least_duration`) + 직렬 러너 + 집계 job으로, web e2e를 샤드 3개(`--fully-parallel --shard=N/3`) + 집계 job으로 나눔. 필수 검사 이름 유지, 집계 job은 `always()`. 테스트 DB fsync·synchronous_commit·full_page_writes 끔. `server/tests/conftest.py`(xdist 워커별 DB), `pytest-xdist`·`pytest-split`, `server/.test_durations`. 무거운 파일은 `SERIAL_TESTS`(지금 `test_icon_candidates.py`)로 병렬 샤드에서 빼고(`--ignore`) "server 테스트 (직렬)"에서 `-n` 없이 돈다(308ca35). 인수 테스트 conftest의 `engine` 픽스처가 `DatabaseSettings()`로 DB_* 환경 변수를 읽게 됨(f839aa8, 대표, `acceptance-change` 라벨). 문서: `workflow.md` "CI가 도는 때", `testing.md` 4절, `server/README.md`.
- **결과**: CI 약 7분(run 47748877001: server 샤드 304~378초, 직렬 104초, e2e 샤드 209~278초). main 기준 26분 42초. 커버리지 TOTAL 95%(4개 합침). 취소된 실행에서 집계 job이 실패로 보고되는 것 확인(run 47748697611).
- **결정과 이유**: statement timeout 늘리기 대신 직렬 러너. 인수 테스트를 바꾸지 않고, 쿼리 느림(#150)을 가리지 않는다.
- **막힌 것**: 없음. icon_candidates는 직렬에서도 한도 10초 근처(8~11초)라 근본 해결은 #150.
- **다음 시작점**: 대표가 PR #149를 리뷰·머지. #150이 해결되면 `SERIAL_TESTS`에서 빼고 `.test_durations`를 다시 만든다(`server/README.md`). 느린 테스트 줄이기·바뀐 부분만 테스트는 대표 결정 대기(측정: 마이그레이션 테스트 약 20%, alembic 별도 프로세스 0.77초 vs 같은 프로세스 0.06초).

---

## 2026-12-07 — #115를 main(#112 squash 포함) 새 구조로 옮김 (PM, backend-dev)

브랜치 `feat/80-worker-origin-secret`(PR #115). #112는 main에 squash로 머지됨(9564acd, 트리 = #112 브랜치 끝 820fdb5).

- **한 일**: merge 두 번 — f02f0a8(820fdb5, #112 새 구조판), cbd06e7(origin/main; squash add/add 충돌은 트리가 같아 HEAD로). `_OriginGuard`·`ORIGIN_SECRET` 읽기는 `main.py` 밑줄 이름 그대로(`_WebHeaders`와 같은 방식, 공개 이름 0). main과 다른 파일은 #115 자신의 21개뿐. #115 인수 테스트 단정 그대로.
- **결과**: pytest 4868 passed, lint-imports 7/7, ruff·mypy, alembic 왕복, Worker 15/15, OpenAPI·웹 타입 diff 없음, 실제 uvicorn 스모크(비밀 없음 `/health/db`·사전 요청·WebSocket 404, `/health` 200, 맞는 비밀 정상).
- **비용 메모**: Secret Manager 비밀이 7개가 되어 무료 6개를 넘음 → 월 약 $0.06(deploy.md 비용 표 고침).
- **남은 일**: QA → 대표 머지 → #141(이벤트·로그)을 main 위로 옮김 → PR ②.

---

## 2026-12-07 — #112를 main #131 새 구조로 옮김 + 웹 X-Client (PM, backend-dev, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/80-web-cookie-session`(PR #112). 대표 지시(12-07): 최신 main 합치고 새 구조로, 동작·인수 테스트 그대로, 웹 `X-Client: web`은 frontend-dev 몫으로 같이.

- **한 일**
  - 9c781b8 merge origin/main(#131): 웹 세션 → `app/features/auth/web_session.py`(import-linter protected), auth `api.py`(otp CSRF·쿠키 발급·logout·`logged_in` 인증 출처), accounts `api.py`(삭제 204 쿠키 지우기, `app.features.auth.clear_session_cookie`), `main.py` `_WebHeaders`·`WEB_ORIGINS` 그대로. 계약 `auth.md` 구현 경로 문장·server-foundation 공개 이름 갱신(동작 그대로). OpenAPI `WebLoginResult`·`403 forbidden` 문서.
  - 1d421a3·465880c(test-designer): 인수 테스트 준비 단계만 처음 짓기(`POST /me/profile`, main #76 규칙)로, `/me/profile`·`/me/icon-candidates` 웹 세션 규칙 테스트 추가. 웹 세션 단정 변경 없음(QA 확인).
  - 06051fd·ba471cf(frontend-dev): API 타입 재생성, 세션 API 요청마다 `X-Client: web`(platform `session.client`), 웹 verify는 `WebLoginResult`. 9089edc(test-designer): 흐름 01 가짜 API를 계약대로, X-Client 단정.
  - **QA 통과**: pytest 4491, lint-imports 7/7, 웹 단위 424·인수 228·e2e chromium 342, OpenAPI diff 없음, 실제 브라우저(진짜 로그인→쿠키→처음 짓기·답 걸기→공격 차단→로그아웃) 22/22, 뮤턴트 서버 10·웹 4 모두 잡힘.
- **남은 일**: 대표 머지 → #115를 같은 방식으로 → #141(이벤트·로그) → PR ②. webkit e2e는 CI에서 확인.
- **메모**: 이번엔 웹 인수 테스트(9089edc)가 구현(ba471cf) 뒤에 커밋됨 — 다음부터 계약 → 인수 테스트 → 구현 순서. `X-Client`로 GET에도 사전 요청이 생김(URL마다 10분 캐시) → 공개일 부하 테스트 시나리오에 넣기(`docs/ops/loadtest.md`). `POST /me/icon-candidates` 횟수 제한이 CSRF 403을 세지 않는다는 것은 계약에 아직 없음(구현은 세지 않음). 웹 인수·e2e는 이 환경에서 `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` 필요, `alembic check`는 head인 새 DB에서.

---

## 2026-12-06 — #80 PR ①: 행동 이벤트·구조화 로그·요청 id (PM, planner, test-designer, backend-dev, db-reviewer, qa-reviewer)

브랜치 `feat/80-events-logs`, #115(`feat/80-worker-origin-secret`) 위에 쌓음. PR은 `Refs #80`. 결정 문서는 PR #122로 main에 머지됨.

- **한 일**
  - 결정(대표 12-06): planner 결정 문서 `docs/product/requirements/measurement-and-errors.md` — 사람 묶는 값 없음, 시즌 단위 이벤트에 시즌 id, 보관 이벤트 90일·오류 30일·서버 로그 14일(서울 버킷, 가장 싼 기본), 웹 오류는 로그만(Error Reporting·경보는 서버 오류만), 웹 오류는 출시 전 주 1회·출시 뒤 매일. PM 법 조사(6-1): 이벤트 로그도 개인정보로 다룸, 처리방침 이슈 #120.
  - 계약 f3a1dc9(대표 승인): `contracts/events-and-logs.md`, `contracts/client-reports.md`(PR ②), 기존 계약 변경. 운영 `docs/ops/logging.md`, ADR 0010. 문서 f259a3c·6a5ee06.
  - 인수 테스트 51690ad·75f5f4a·3ec1017(test-designer). 구현 880dd44·8a1a174·23d73c7·470b492(backend-dev). DB 변경 없음, 쿼리 수 그대로(db-reviewer 승인, 닉네임 동시성 확인).
  - QA 1차 반려: uvicorn이 WebSocket 접속마다 `uvicorn.error`로 주소·실제 경로를 INFO로 남김 → 계약 9904313(대표 승인: 그 줄은 버림, route·로거 이름 명확화) → 테스트 보강·구현 → **QA 2차 통과**(pytest 4234, 실제 uvicorn에서 WebSocket·초대 코드·주소 0건).
  - 누출 테스트 우연 실패(약 2500번에 1번, 상태 코드·요청 id가 인증번호와 겹침) 해결.
  - Dockerfile `--no-access-log`: 지금까지 uvicorn 접근 로그에 초대 코드가 남던 문제도 함께 사라짐(기존 `_Default` 로그는 기간이 지나 사라지게 둠, 대표 결정).
  - `features.json` `server-events`·`server-structured-logs` passes: true, `client-reports`는 false(PR ②).
- **남은 일**
  1. #112 → #115 → 이 PR 순서로 리뷰·머지(대표), 모두 `acceptance-change` 라벨.
  2. #80 PR ②: `POST /client-reports`(계약 `client-reports.md` 확정) — test-designer → backend-dev → QA.
  3. GCP 로그 버킷·싱크·경보 설정은 대표가 `docs/ops/logging.md`대로(버킷은 첫 배포 전).
  4. #120 처리방침 초안(content-writer).
  - 후속(낮음): `support_log_leaks._RFC3339`를 `time` 키 뒤 값으로 좁히기(test-designer), 전역 `_outside`(create_app 여러 번), 라이브러리 app 줄 `getMessage()`의 예외 repr 위험.
- **메모**: 임시 PG 5433은 세션이 쉬면 꺼진다. 서브에이전트가 5시간 사용량 한도로 멈추면 SendMessage로 이어서 재개한다.
- **다음 시작점**: #80 PR ② — `docs/architecture/contracts/client-reports.md`, `feat/80-events-logs` 위에 새 브랜치.

---

## 2026-12-06 — #80 Worker: Cloudflare Worker + 기본 주소 직접 접근 막기(ORIGIN_SECRET) (PM, test-designer, backend-dev, qa-reviewer)

브랜치 `feat/80-worker-origin-secret`, #112(`feat/80-web-cookie-session`) 위에 쌓음. PR은 `Refs #80`, base는 #112 브랜치(머지되면 main 위로 옮긴다, `workflow.md` "브랜치 쌓기").

- **한 일**
  - 계약 eb6a0c7(대표 승인): `ORIGIN_SECRET`이 있으면 `/health` 빼고 `X-Origin-Secret`이 맞지 않는 모든 요청은 가장 먼저 `404 not_found`, 없으면 검사 끔, 형식 틀리면 막는 쪽 + WARNING.
  - 인수 테스트 6a4c59d·4a4f27b(86개, 틀린 구현 12개 잡힘). 구현 2a2c75c(`app/main.py` `_OriginGuard`, 가장 바깥 우리 미들웨어, DB 변경 없음, 헤더 둘 이상이면 막음 — 계약 밖, 단위 테스트만).
  - Worker 20932e0·f13d77c·63ec356(`infra/worker/`, 의존성 없음, `node --test` 15개). PM이 Context7로 `redirect: "manual"`, `custom_domain`, `workers_dev = false` 확인.
  - PM 문서 11c06c5(domain·deploy·AGENTS), 1e1646c(QA 지적: `origin-secret` 권한, 처음 배포 순서 Cloud Run(검사 끔) → Worker → Cloud Run에 비밀).
  - **QA 통과**: pytest 4025, Worker 15/15, 수동 뮤턴트 서버 7·Worker 9(동등 2 빼고 잡힘), 보안 탐침(우회 없음).
  - `features.json` `web-session` 항목 추가(#112, 대표 결정).
- **결정 (대표 12-06)**: Worker 계약 승인. backend-dev가 넓힌 Worker 503(비밀 형식 틀림·`UPSTREAM_URL` 틀림·upstream 실패)은 대표에게 보고, 반대 없음.
- **남은 일**
  1. #112 → 이 PR 순서로 리뷰·머지(대표). 배포·비밀 생성은 대표(`deploy.md` 8절, `infra/worker/README.md`).
  2. (해결 12-06) 대표 결정: WebSocket도 404로 막음, 헤더 앞뒤 공백 문장 명확화. 계약 cf3edd9, 테스트 80b2c3d, 구현 c29b819, QA 2차 통과(pytest 4036, 실제 uvicorn 탐침 WS 404·HTTP `/health` 200). uvicorn 0.54 sansio 버그로 WS 거절마다 `ERROR: ASGI callable returned without completing handshake.` 한 줄 — 대표 결정: 그대로 둠(운영 명령 안 바꿈), 7·8번 오류 수집 때 경보에서 빼고 uvicorn 고친 판이 나오면 올림.
  - 후속(낮음): 로그 누출 테스트에 WS 요청 넣기(test-designer), `ws_connect` 멈춤 시 pytest 정리 — CI 시간 제한·`pytest-timeout` 확인, `server/README.md` "앞뒤 공백도 그대로" 문구를 계약에 맞추기(backend-dev).
  3. 권고(낮음): CI에 `node --test infra/worker/test/`, Worker가 `X-Real-IP`·`Forwarded`·`True-Client-IP`도 지우기(서버가 IP를 쓸 때).
  4. #80 다음 덩어리 7·8번(대표 결정 먼저).
- **막힌 것**: 실제 run.app 주소가 없어 `wrangler.toml` `UPSTREAM_URL`은 자리표시자.
- **다음 시작점**: #80 7·8번 — planner가 `docs/architecture/web-client-auth.md` 6-1·7절로 선택지·추천 문서를 만들고 대표가 결정(대표 12-06 합의). 그 뒤 backend-dev 계약 초안.
- 메모: 세션 서버가 재시작되면 임시 PG(5433)가 꺼진다. 긴 테스트 전에 `pg_isready -h /tmp/pg -p 5433`.

---

## 2026-12-06 — #80 첫 덩어리: 웹 세션 쿠키·CSRF·CORS·no-store (PM, test-designer, backend-dev, qa-reviewer)

브랜치 `feat/80-web-cookie-session`(main 8cd5d3e 위). PR은 `Refs #80`(7·8번과 Worker가 남아 이슈는 열어 둔다).

- **한 일**
  - 계약 f6836be(대표 승인), 명확화 09f8273(대표 확인), 순서 문장 명확화 ebfea0c. `contracts/auth.md` "웹 세션" 절.
  - 인수 테스트 c18c055·a0898fa·5c21140·4572b90·b00b5ab(6파일, 사본에서 틀린 구현 14개 잡힘).
  - 구현 caa6c83(CORS·no-store·`WEB_ORIGINS`, `app/main.py` `_WebHeaders`), 2017b9b(쿠키·CSRF, `app/api/web_session.py`), 34b69b0(mutmut 대상). DB 변경 없음(db-reviewer 건너뜀).
  - **QA 1차 통과**: pytest 3928, 수동 뮤턴트 11개 중 10개 잡힘(q2 `/healthz` 접두어는 권고), mutmut `web_session.py` 99개 중 85 잡힘·14 동등 뮤턴트, 보안 탐침 17개 통과.
  - 로컬 끝까지 테스트(Chrome headless, 웹 `http://localhost:5173`, API `localhost:8080`, 공격 페이지 같은 사이트·다른 사이트): 16/16 통과. 스크립트 `/tmp/e2e80/run_e2e.py`, 결과 `/tmp/e2e80/report.md`(PR 본문에 옮김).
  - PM 문서: 용어집(세션 쿠키·웹 요청·허용 출처·CSRF 검사), `deploy.md` 8절 `WEB_ORIGINS`, `web-client-auth.md` SameSite Strict·CORS 구현됨·8절 상태.
- **결정 (대표 12-06)**
  - 계약 전/후 승인. `X-Client: web` 로그인은 본문 `token` 대신 `__Host-session` 쿠키(HttpOnly·Secure·SameSite=Strict·Max-Age 30일). Bearer 우선. 로그아웃·삭제 204와 쿠키 401은 쿠키 지우기. 쿠키 쓰기·웹 otp는 `Origin` 허용 + `X-Client: web` 아니면 `403 forbidden`. `WEB_ORIGINS` 틀린 항목 하나면 전체 빈 목록. `/health*` 빼고 `Cache-Control: no-store`.
  - 7(행동 이벤트)·8(오류·측정 수집)은 다음 덩어리(사람 묶는 값·보관 기간 대표 결정 필요).
  - Worker PR에 기본 주소 직접 접근 막기(Worker 비밀 헤더 ↔ 서버 `ORIGIN_SECRET`, 다르면 404) 넣음.
- **남은 일 (순서)**
  1. 이 PR 리뷰·머지(대표).
  2. Worker PR: `ORIGIN_SECRET` 계약 문장 → 인수 테스트 → 구현, Worker 코드(Host를 run.app으로, Origin·Set-Cookie 그대로, 비밀 헤더 붙임). 이 브랜치 위에 쌓는다.
  3. #80 다음 덩어리: 7·8번(대표 결정 먼저).
- **막힌 것 / 메모**
  - QA 권고(낮음): 캐시 금지 테스트에 `/healthz` 같은 접두어 경로 추가(test-designer). 따옴표로 감싼 쿠키 값을 Starlette가 벗겨 인증됨 — 계약에 "정하지 않음"으로 적을지 PM 판단. 웹은 `X-Client` 값을 정확히 `web`으로(frontend 규칙).
  - `features.json`: `session`·`auth-otp`·`account-delete` 회귀 없음, true 유지. 웹 세션 항목 새로 만들지 대표 결정.
  - 로컬 웹 개발: `__Host-` 쿠키는 Secure라 `http://localhost`에서만 예외로 저장된다. 웹과 API 모두 `localhost`로(`127.0.0.1`과 섞으면 다른 사이트).
- **다음 시작점**: Worker PR — `docs/ops/domain.md` 4·5, `docs/architecture/contracts/auth.md` "웹 세션"(또는 server-foundation)에 `ORIGIN_SECRET` 문장 초안.

---

## 2026-12-07 (2) — 흐름 01 웹 #118 얼굴 안내 12-07 2차, #136과 합친 기준 (PM, designer, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/flow-01-web-116-118-123`(PR #140).

- **한 일**: 다른 세션이 #118을 #136으로 main에 먼저 넣고 이 브랜치에 main을 합쳤다(#118은 #136 구현 FacePicker·faces.ts·face-policy 기준, #116·#123은 이 브랜치). 그 뒤 대표가 빈 안내 문구를 정함(`mobile-a4.md` "12-07 대표 결정 (2차)": 46 icon_taken 토스트, 47·48 후보 429 — 남은 횟수 표시 없음, 49 첫 후보 실패 한 문장(12-06 12차 임시 "다시 시도하기"를 덮음), profile_exists 안내 없음, 27·28 재사용). designer 시안(0506adb) → test-designer(9b1a5eb) → frontend-dev(fde4197). 옛 기준 위에 먼저 만든 같은 작업은 태그 `pm/11th-on-old-base`(push 안 함). features.json `web-flow-01-entry` 설명·steps "남기기"(대표 승인).
  - 정할 것: 첫 후보 429 뒤 쉼이 끝나도 얼굴이 없으면 49(frontend-dev가 정함, flows.md 4절에 넣을지 planner). 얼굴이 보이는 중 "다른 얼굴" 요청 실패 안내. `.errtag` 모서리·그림, 시안 aria 이름(designer). 확인 503 문구·"다시 확인" 버튼(#143)은 이 브랜치에 없음 — 지금 확인 503은 28번.
- **검수**: qa-reviewer 통과(문서 한 줄 고친 뒤). vitest 449, acceptance 228, chromium-360·390 486, 새 테스트 10회 반복 250 통과. 실제 서버(main 서버 + 로컬 프록시)에서 46·47·48·49 화면 확인.
- **남은 일**: 확인 503 문구·"다시 확인"(12-07 1차)은 #143 쪽 frontend-dev 몫(지금 28번). `icon_taken` 뒤 새 얼굴 받기도 실패하면 토스트와 화면이 어긋남(planner·content-writer). 48 꼬리표 3600초 초과 시간 단위(닿지 않음, frontend-dev).
- **다음 시작점**: `web/src/lib/features/auth/LoginSheet.svelte`, `faces.ts`, `design/current/flow-01-entry.md` "얼굴 안내".
## 2026-12-07 — #140 흐름 01 웹을 main(#136) 위로 합치기 (PM, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/flow-01-web-116-118-123`(PR #140).

- **한 일**: #118을 두 세션이 겹쳐 만들어 #136(main d6f535e)이 먼저 머지됨. main(#136)의 #118 구현(12-06 12차 `face-policy.ts`·`faces.ts`·`PersonIcon.svelte`, `render.ts`·`parts.ts`·`describe.ts`)을 기준으로 두고 #140의 #116(남기기, 로그인 전 뒷모습 `people_count`·`back.ts`, 모의·가짜 API #93 모양)과 #123(8·9·10차 문구 `wait.ts`·`particle.ts`·`Offline.svelte`, 꾸밈말 155개 무작위)을 얹음. 겹친 부품을 하나로: PersonIcon ← PersonPicture, faces.ts ← iconDraft.ts·LoginSheet 안 후보 넘기기, refreshProfile ← rereadProfile, 모의 API main판 + #140 후보 요청 제한. 흐름 01 인수 테스트는 test-designer가 두 쪽 검사를 모두 남겨 합침(README "합치기에서 바꾼 기대" 표 11줄).
- **QA**: 1차 반려 — 큰 얼굴 이름 앞머리 "내 사람 아이콘: "을 테스트 helper 때문에 뺐음(명세 `flow-01-entry.md` 347행 위반). → test-designer가 `accessibleName`을 ": " 든 이름도 읽게(`aria-name.ts`, 단위 테스트 12개), frontend-dev가 앞머리 복원(39f4231). 공개 전 본문 null인 남의 행 검사 추가.
- **남은 일**: 코드 식별자 `hang`(`hang.ts`, `hangAnswer`, `onhang`) → 남기기 이름 바꾸기(별도 이슈). 번호 받기 503 → 인증번호 화면(12-06 12차, #117). `web-client-auth.md` 측정 절 `answer_hung`(#80).
- **다음 시작점**: #117 웹 503 처리, `web/src/lib/features/auth/LoginSheet.svelte`.

---

## 2026-12-07 (1) — #143 확인 단계 503 문구, ❓Q10-11 (PM, content-writer, planner, qa-reviewer)

브랜치 `docs/copy-503-q10-11`.

- **한 일**: content-writer 후보(확인 `503` 두 곳, Q10-11 말하는 이 줄) → 대표가 고름 → `mobile-a4.md` "12-07 대표 결정 (1차)" → planner가 flows.md 4절 "확인 `503` 규칙", 12절, 10-D, 15, 16, 부록에 반영. 남은 ❓ 51개.
- **결정**: 로그인 확인 `503` "인증번호를 확인하지 못해서, 잠시 뒤에 다시 시도해 주세요." 계정 삭제 확인 `503` "아직 아무것도 지워지지 않았어요." 둘 다 칸 값을 두고 "다시 확인" 버튼(누를 때만). Q10-11 "회고에 초대받았어요", 공개일 질문·보관한 질문 그대로.
- **남은 일**
  1. backend-dev(계약, `/feature`): `auth.md` verify 오류 절에 "DB 오류 `503`이면 인증번호 사용·틀린 시도 수·연속 실패 수가 바뀌지 않는다" 확인·보강. flows 4절은 그렇게 읽고 적음.
  2. designer: "다시 확인" 버튼 모양·자리를 흐름 01·계정 삭제 시안에.
  3. frontend-dev: 4절 "확인 `503` 규칙"을 로그인·계정 삭제 공용 부품으로.
  4. ❓Q4-15를 정하면 0:00에 다시 확인 버튼을 둘지도 함께 정해짐.
- **막힌 것**: 없음.
- **다음 시작점**: `docs/design/flows.md` 4절 "확인 `503` 규칙", 16-A.

---

## 2026-12-06 (4) — 흐름 01 웹 맞추기 #116·#118·#123 (PM, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/flow-01-web-116-118-123`(main 37b8406 위).

- **한 일**
  - test-designer: 흐름 01 인수 테스트·가짜 API를 #93·#119 계약과 12-06 8·9·10차 문구로(1a450f3, 631f5fa). 새 `nickname-face.e2e.ts`, `nickname-words.test.ts`. 흔들리던 429 테스트 고침(e631ce9).
  - frontend-dev: 사람 그림 모듈 `web/src/lib/scene/sprites/person/`(시안 픽셀, 큰 20×22칸×5px, 목록 14×14칸×3px=42px, 작은 그림 머리 실루엣만·안경 없음, 스크린리더 이름에 피부 없음, 뒷모습 무작위 색)(c9f8b82). 처음 짓기 = `POST /me/icon-candidates` + `POST /me/profile`, `GET /me/profile`, `iconDraft`는 `Icon` 객체, `icon_taken`·`profile_exists`·`invalid_icon`·후보 429(28746e9). 동사 "남기기", 로그인 전 `people_count`만큼 뒷모습, 1-3 까닭 둘 + 20초, 기다림 길이, 조사 `ro()`, 꾸밈말 155개 무작위. 모의 API 세 엔드포인트·닉네임 없는 `PUT` 409 `profile_required`, CI web-e2e에 `nickname-face`(2319384, 91efed3).
  - PM: web-client-rules 35·128·149–151·186(D-7)·200·202, web-client*.md·frontend.md "걸기" → "남기기"·`GET /me/profile`, AGENTS.md web 줄.
  - 실제 서버 확인: main 서버(#119) + 로컬 Postgres에 프로덕션 빌드를 붙여 새 계정이 초대 링크 → 뒷모습 3 → 쓰기 → 문자 인증 → 얼굴·다른 얼굴 → 닉네임 → 남기기(`POST /me/profile` 201, 답 201)까지 됨. DB에 둘째 후보 얼굴이 저장됨.
- **결정과 이유**
  - 후보 429·`icon_taken`·`profile_exists`·처음 후보 받기 실패의 안내 문구는 정해진 것이 없어 동작만 넣었다(문구를 지어내지 않음). → 대표·content-writer 질문.
  - #123 6번(닉네임 띄어쓰기 무시)은 #76 2b 계약 뒤. 초대 말풍선의 주인 닉네임은 #99 뒤.
  - 실제 서버 확인은 로컬 장치로만 했다: 웹은 API 쿠키 세션(D-1)이라 #112(#80)가 main에 없으면 로그인이 이어지지 않는다. 그래서 레포 밖 작은 프록시(인증 토큰 → HttpOnly 쿠키 → Bearer)와 로컬 빌드 CSP에 `http://localhost:8080`만 더했다. 레포는 고치지 않음.
- **남은 일**
  1. PR 열기(`Closes #116 #118 #123`), `acceptance-change` 라벨(대표).
  2. #112는 #119와 `server/app/main.py`·`pyproject.toml`·`tests/acceptance/conftest.py` 등에서 겹친다(로컬 병합 시험). E 세션이 다시 쌓을 때 처리.
  3. (12-07 대표 승인, 끝남) features.json `web-flow-01-entry` 설명·steps "걸기" → "남기기". `account-nickname`은 "걸기" 없음.
  4. `web-client-auth.md` 측정 절의 "답 걸기"·`answer_hung`은 #80/#122 몫이라 두었다.
  5. 시안 픽셀과 견주는 고정 그림 테스트(QA 권고, test-designer).
- **검수**: qa-reviewer 3차 통과(1·2차 반려는 문서 동기화·노트·흔들리는 429 테스트, 코드 결함 없음). lint·check·vitest 413·acceptance 228·chromium-360/390 424·429 테스트 15회 반복 통과. features.json `web-flow-01-entry`·`account-nickname` passes true.
- **막힌 것**: WebKit e2e는 이 환경에 설치할 수 없어 CI에서만 본다.
- **다음 시작점**: `web/src/lib/features/auth/LoginSheet.svelte`, `web/src/lib/scene/sprites/person/`, `web/tests/acceptance/flow-01/README.md`.

---

## 2026-12-06 (4) — #76 2b 닉네임 보강 (PM, content-writer, test-designer, backend-dev, db-reviewer, frontend-dev, qa-reviewer)

브랜치 `feat/76-chunk2b`(main 37b8406에서). 2a는 PR #119로 머지됨.

- **한 일**:
  - 계약(대표 승인 두 번, 전/후): 0f09585(비교 키 띄어쓰기 뺌, 0010 겹치면 실패, 막는 이름, `PUT /me/nickname` 센 바꾸기·되돌리기·잡아 둔 이름, `POST /me/nickname-suggestions`, `nickname_changeable_at`, 삭제 시 바로 풀림, features.json 문장), 53cb0e9(changed_at CHECK, 목록 파일 실패 시 앱 시작 안 함, 제안 순서, 잡아 둔 키 유일성 예외, 새 공개 이름 6개).
  - 목록: content-writer 첫 판 → 대표 확인 `docs/content/nickname-words-draft.md` → `server/app/nickname_words.toml`.
  - 인수 테스트: bf3c02b·7004e91·55100a6·c500c80, 픽스처 3645d66(`시즌주인`이 사칭 같음 목록에 걸림), QA 반려 수정 30022db. 변형 a–l, 뮤턴트 D·L 잡힘.
  - 구현: c665b5f(0010·모델), 681d3dc(서비스·API·목록), ce39678(문서), c22ab76. web API 타입 5f42f5e.
  - db-reviewer 3a 승인(고칠 것 1: changed_at CHECK), 3c 승인(users 20만 규모 EXPLAIN Seq Scan 0, 0010 잠금 약 2초). 권고 반영 4b7227d(backend.md 9절 정리 작업 문장).
  - QA 1차 반려(web API 타입, 누설 테스트 흔들림, 규칙 3 끝 위치 빈틈, 이 노트) → 2차 통과. `account-nickname` passes true(QA 제안).
- **결정(12-06 대표)**: `나`는 같음 맞춤, admin 같음, 처음 짓기는 30일에 세지 않음, 되돌리기는 30일 제한과 상관없고 세지 않음(떠나는 이름은 다시 30일), 제안 제한 10/분·100/시간 따로 셈, 목록 파일 실패 시 앱 시작 안 함, 보지/자지 맨 꼴 뺌, 짧은 욕설 뺌, 자해 낱말 막음, 명사 별빛 뺌. 유일성(지금 키↔잡아 둔 키)은 backend.md 3절 예외(advisory lock + 한 문장 확인, 불변식 테스트). 제안 후보: M+B 155개 전부 + M+N 64쌍 한 문장(메모의 16+16에서 바꿈, 순서를 확률이 아니라 확정으로).
- **남은 일**:
  - PR 올리기(`Refs #76`, `acceptance-change` 라벨). 설계 메모 `/tmp/2b-design-memo.keep.md`를 PR "설계" 칸에.
  - planner: 요구사항 `person-icon-nickname.md` F절(7일 유예·30일)을 12-06 6차로, 사칭 맞춤을 "같음/들어 있음"으로.
  - 다음 덩어리(화면): 제안·바꾸기 화면, MSW에 `/me/profile`·`/me/nickname-suggestions` 핸들러.
  - (12-07 대표 승인, 반영 끝) 계약 "반드시 있는 것"에 `rape`/`grape`(fd6bc9b, 테스트 81b8313, 구현 3c4badc, QA 3차 통과: skip 0, 뮤턴트 D·G 잡힘). 낱자 띄어 쓰기 우회는 로드맵 14번(2e60f1a). mutmut은 주간 mutation.yml에서 nicknames 모듈.
  - 정리 작업(풀린 잡아 둔 이름·제안 기록)은 backend.md 9절에 문장만 있고 구현 전.
- **막힌 것**: 없음. (이 세션에서 Playwright 브라우저 내려받기가 프록시로 막혀 설치된 Chromium으로 돌림. web-e2e는 돌리지 않음 → PR CI에서 확인.)
- **다음 시작점**: PR #142 CI 결과 확인 → 대표 리뷰·머지 → #76 셋째 덩어리(공개 후 쓰기·연출: 이슈 #76 본문 표 3번 = 항목 3 공개 후 걸기·고쳐 걸기, 9 나만 보기, 19 연출 본 기록·다시 보기). 근거 `docs/design/flows.md` 흐름 02·공개일 연출, `docs/design/mobile-a4.md`, 계약 `contracts/answers.md`. 2b의 제안·바꾸기 화면은 #76이 아니라 웹 이슈(#118 또는 새 이슈)에서.

---

## 2026-12-06 (5) — #99 초대 시즌에 시즌 주인 닉네임 owner_nickname (PM, test-designer, backend-dev, frontend-dev, db-reviewer, qa-reviewer)

브랜치 `feat/99-invite-owner-nickname`(main 6403943 위).

- **한 일**: 계약 0ac2d30(대표 승인, `InviteSeason.owner_nickname`, N1의 유일한 예외), 명확화 596d011·eb09201(주인 nickname_key = nickname일 때 결과 행 기준 판정), 공개 이름 017d762. 인수 테스트 0ea309a·aba3424. 구현 bf2dffe(`find_invite_with_owner_nickname`, LEFT JOIN users.nickname 한 열, 쿼리 수 그대로). web 타입 재생성 6c753e3. db-reviewer 3c 승인, QA 1차 통과(pytest 4318, 수동 뮤턴트 5/5, mutmut 18/20 — 살아남은 2개는 결과가 같은 뮤턴트).
- **결정**: 12-06 10차(C-56). 답 목록·답 작성은 주인 닉네임을 읽지 않는다(`find_by_invite_code` 그대로).
- **남은 일**: 이슈 #99 할 일 3(공개 전 공개일 질문 문장, C-36)은 새 이슈로 나눔. 화면에서 말하는 이 줄에 쓰기는 #123. `users` 마이그레이션은 공개일을 피함(deploy.md).
- **막힌 것**: 없음.
- **다음 시작점**: #123 + #116 남은 것.

---

## 2026-12-06 (4) — #21 흐름 03 확정안: 공개일 연출과 공개 후 읽기 (PM, designer, planner)

브랜치 둘: `design/flow-03-reveal`(PR #134: 시안·mobile-a4 11–13차·references), `docs/21-flows-03`(PR #135: flows.md, worktree `/home/claude/retro-flows`).

- **한 일**
  - designer: `design/current/flow-03-reveal.html·md`(proto-yard 복사 → 정해진 것만 바꿈, "기존 시안과 다른 점" 표, 결정 대조표). 정지 화면 57장. 연출(불 켜기·탭), 공개 후 마당, 읽기 시트(질문별·사람별, 전체 화면), 넘겨보기, 한마디, 공개일 질문, 공개 후 남기기, 나만 보는 답, 얼굴 장식(함께하지 않은 사람은 무작위 얼굴 + 말풍선), 연출 다시 보기, 인원 15/30명 세 칸.
  - PM: check.py 두 테마 0건(매 판 직접 실행), 스크린샷 확인. 아티팩트 "흐름 03 — 공개일 연출과 공개 후 읽기"(claude.ai/artifact/UiPgD9x21cqisTQrf9c1Qz, 4판).
  - planner: flows.md 10–13차, C-58(Q7-13 보류 → 무작위 얼굴). planner 에이전트에 Bash가 없어 PM이 커밋(9796e5c, PR #135).
- **결정**: `docs/design/mobile-a4.md` 12-06 11·12·13차. 핵심: 함께하지 않은 사람은 공개 후 처음 남긴 직후 연출, 트리를 누르면 질문만 시트(Q7-8 B), 한마디 지우기 확인·숨기기 되돌리기, 날짜 "12월 24일", 공개일 질문 말풍선 함께한 사람만, 연출 다시 보기(읽기 시트 맨 아래, 함께한 사람·주인만), 16–30명 28px(누르지 않음)·31명 이상 3안(C+D, 11-18 14px 덮음).
- **남은 일**
  1. PR #134·#135 대표 승인·머지.
  2. flows 새 ❓ 9개 대표에게(Q6-12 연출 중 네트워크, Q7-18 함께하지 않은 사람 안내 문장, Q7-19 실패 규칙, Q6-13 참여 0명 연출, Q7-20, Q7-16 낮은 화면, Q7-15 눈길 여덟, Q6-11, Q7-17). planner 추천은 PR #135 본문·flows 각 ❓.
  3. 계약(#76 3덩어리): C-60 장식 수·명단(`people_count`는 장식 수 아님), C-61 연출 본 기록, C-62 한마디, C-32, C-36.
  4. 흐름 03 md "문구" 표의 자리 문구 → content-writer.
  5. 그리지 않은 상태(닫힌 시즌·주인 없는 시즌 공개 후, 서버 실패) → designer 다음 판.
  6. 용어집 제안(PM): 무작위 얼굴, 공개일 연출·다시 보기·연출 봄, 한 통씩 넘겨 읽기, 한마디 숨기기·다시 보이기, 얼굴 장식 인원 기준.
- **막힌 것**: 없음.
- **다음 시작점**: PR #135의 새 ❓ 표를 대표에게 → 답을 mobile-a4 14차로. 그다음 `design/current/flow-03-reveal.md` "문구" 표로 content-writer.

---

## 2026-12-06 (4) — #118 흐름 01 처음 짓기를 /me/profile·아이콘 후보로 (PM, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/118-flow01-profile`(main 6403943 위).

- **한 일**: 인수 테스트(5635cb2·da1d280, 보강 0dabd14·0043a43: 얼굴 기기 유지, 처음 후보 실패), 구현(a0ed09d·4938b4a·6356bad: 사람 그림 모듈 `scene/sprites/person/`, `PersonIcon.svelte`, `FacePicker`, `face-policy.ts`, `saveProfile`·`fetchIconCandidates`, 모의 API 세 엔드포인트, 화면 동사 남기기 = #116 1번), CI 목록 11052f2. QA 1차 반려(문서 R1·R2) → a4ada40 → 2차 통과.
- **결정**: 12-06 12차(mobile-a4.md, PR #125): 나갔다 들어오면 얼굴 기기 유지, 처음엔 서버 후보 무작위. 처음 후보 실패 → 얼굴 자리 "다시 시도하기", 저장 꺼짐. 저장 버튼은 늘 보이고 닉네임 빈 칸이어도 켜짐. 아이콘 값의 모르는 키는 무시하고 그림(QA 판정).
- **남은 일**: webkit-390은 이 환경에서 못 돌림(내려받기 막힘) → CI. 실제 서버에 브라우저로 끝까지는 서버 쿠키 세션(#80/#112) 뒤. `web-flow-01-entry`는 false 유지. 권고: 아이콘 8개 격자 스냅샷·웹 아이콘 난수 원칙 검사(web-client-scene.md 3-5), 마당 사람 그림을 새 모듈로(`placeholder-person` 대체). 문구 맞추기 #123(#116 나머지와 함께).
- **막힌 것**: 없음.
- **다음 시작점**: #123 + #116(2·3·4번), `web/src/lib/**/messages.ts`.

---

## 2026-12-06 (4) — #132 CI 줄이기: 트리거 나누기, 경로 필터 (PM → 서브에이전트)

브랜치 `ci/132-trim-actions`, worktree `/home/claude/wt-132`.

- **한 일**: "PR 제목"·"인수 테스트 보호"를 `.github/workflows/pr-checks.yml`로 옮김(모든 PR 이벤트). `ci.yml`은 `opened, synchronize, reopened`와 `main` push만. "변경 경로 감지" job(`dorny/paths-filter@v4`) + job 수준 `if`로 image·server(← server)·web(← web, server, `design/current/a4-base.css`)·e2e(← web) 건너뜀, `.github/workflows/**`는 모두. `workflow.md`에 "CI가 도는 때".
- **결정과 이유**: job 수준 `if`만으로 한 파일에 두면 `edited` 실행이 같은 concurrency 그룹의 무거운 실행을 취소하고 "건너뜀"(=통과)으로 덮을 수 있어 파일을 나눔(그룹 `pr-checks-…`/`ci-…`). 감지 job이 실패하거나 push면 출력이 비어 무거운 job이 모두 돈다(`!= 'false'`, 실패 시 열림). job `name:`은 그대로.
- **남은 일**: 머지 뒤 실제 PR에서 건너뜀이 필수 검사를 통과시키는지 확인. 결제 한도(12-06 초과)가 풀려야 Actions가 돈다.
- **막힌 것**: Actions 결제 한도. 검증은 actionlint와 이벤트×경로 표로만 함.
- **다음 시작점**: `.github/workflows/ci.yml`, `.github/workflows/pr-checks.yml`.

---

## 2026-12-06 (4) — #101·#117 flows 동기화: 문자 발송 실패 503, 남은 ❓, 12차 (PM, content-writer, planner, qa-reviewer)

브랜치 `docs/101-117-flows-sync`.

- **한 일**
  - #101 1–4 상태 확인: 1·2는 v3에 이미 반영(해결됨), 3은 ❓마다 해결됨/바뀜/남음으로 나눔, 4(write 경로)는 남음 → 대표 결정.
  - content-writer: 503 문구 후보 A·B·C → 대표 B.
  - 대표 답을 `mobile-a4.md` "12-06 대표 결정 (12차)"에 적음(main의 11차 Q7-15 뒤, 끝 두 줄은 같은 날 뒤).
  - planner: flows.md에 503 로그인·계정 삭제(인증번호 입력 화면으로), Q0-8·Q2-6·Q4-6·Q3-8 문구·Q4-16, 새로고침 반영. 10차·C-58은 main #125가 먼저 반영해, main 위로 다시 쌓으며 우리 몫만 얹음(e9f4c7c, 앞 판은 브랜치 backup/101-117-v1). requirements auth·account-delete 수용 기준 한 줄씩.
  - PM: `web-client.md` 1-2 write 경로 줄을 "경로 아님, shallow 기록"으로. 이슈 #126(새로고침해도 시트·글쓰기·로그인 상태 보존, 인증번호 단계 제외).
- **결정**: mobile-a4 12차. 503이면 인증번호 입력 화면, 상황 문구 줄 B, 남은 시간 3:00, 자동 재시도 없음. Q0-8 차례로 모두 + 초대 진입엔 첫 진입 안내 미룸. Q2-6 고쳐 남긴 답도 셈, 다시 남기기 안 셈. 글쓰기 경로 안 만들고 상태 보존(#126), 인증번호 단계 제외.
- **남은 일**
  1. designer: `system.md` 9-5를 Q0-8 차례 규칙에 맞춤(C-60 일부 남음), 흐름 01 시안 4-2F(503)를 인증번호 화면 상황 문구 줄로, 삭제 인증번호 503 상태.
  2. content-writer: verify 503·삭제 확인 503 문장, 주인 없는 시즌 초대 말하는 이 줄(Q10-11).
  3. frontend-dev #126. web 문구(#123)에 503 문장 B 포함되는지 확인.
  4. ❓Q4-12 우선순위를 "막음 낮음"으로 올릴지(planner 권함, 새로고침 뒤 받은 문자를 쓰는 유일한 길).
  5. 계약 확인(#76): 새 답 반짝임이 고쳐 남김과 다시 남기기·"저장"을 구분할 수 있어야 함.
- **막힌 것**: 없음.
- **다음 시작점**: flows.md 16-A(남은 ❓ 52개), 17절 C-60.

---

## 2026-12-06 (4) — #21 확정안 흐름 04(시즌 만들기·관리) + flows.md 흐름 04 정리 (PM, designer, planner)

브랜치 `flow-04-season`(main 37b8406 위). planner 브랜치 `docs/21-flows-04`를 합침.

- **한 일**
  - designer: `design/current/flow-04-season.html·md`. 만들기 4단계(로그인 시트 → 무엇 → 질문 다듬기·더하기 → 공개일·이름·공개일 질문 → 누가), 만들기 실패·하루 20개·그만두기, 초대 시트(세 입구 같은 시트, 코드 있음/없음), 주인 머리(40자 두 줄), 시즌 관리(이름·공개일·공개일 질문·전환일·색·질문 정리·보관·지우기·마지막 질문·닫기·다시 열기·지우기·지우는 사이 거절). 정지 화면 49장. 원본: a4-season #13–#15, choices 1-B·5-2, final 8장, 공통 코드 flow-02·flow-01. references.md에 흐름 04 절.
  - planner: flows.md 0-7·0-9·0-11·0-14·0-15·5·6·9·10·15·16-A(16-A-1 흐름 04 ❓ 19개)·17(C-60·C-61)·부록. "색 테마 단계는 없다"를 12-04 Q0-2 원문으로, 새 ❓Q10-16(색 자리·12/25 노출).
  - PM: check.py 두 테마 0건 직접 실행, 정지 화면 전부 봄. 아티팩트 "흐름 04 — 시즌 만들기·관리"(https://claude.ai/artifact/V94QgptD86NCg8tNp7xvJ8, slug `e3dfeee1-eeca-44b6-bcfd-01bb6c3dfd6d`, 버전 `1796546258-6273`).
- **결정**: 이번 세션에 새 대표 결정 없음. 대표에게 고를 것 8개 + 추가 2개를 올림(아래).
- **남은 일**
  1. 대표 답: 흐름 04 md "대표가 고를 것" 1–8, 그리고 PM 추가 두 가지(질문 세트 "n일 챌린지" 타일 유지 여부 — ❓Q10-8, 연속 기록 위험 / 주인에게 "답이 달린 질문"이 드러나는 것 — C-13·C-14·C-2, 12-04 Q2-5와 함께 보기). "첫 시즌 남색"을 출시 첫 트리 시즌 전부로 읽을지(planner Q10-16 메모).
  2. 답이 오면 designer가 시안·md에 반영, planner가 flows ❓ 닫기, 로드맵 21 색 테마 줄(C-60)은 PM.
  3. 계약에 없는 것(md "PM 확인 항목"): 색 테마 저장 칸, 공개일 질문, 시즌 고치기·닫기·다시 열기·지우기, 전환일, 질문 구역·순서·보관 → #76 4·5덩어리.
  4. 용어집 제안: "테마"(주제 글 vs 색, C-10), 시즌 관리, 시즌 닫기·다시 열기, 전환일, 초대 시트.
  5. flows 10차 미반영분(C-56·57·59, Q1-10, Q3-13, 꾸밈말 무작위), C-61(flow-02-before.md 261·263행 "한 줄" → 두 줄).
- **막힌 것**: 이 세션에서 레포 에이전트가 처음엔 타입으로 등록되지 않아 일반 에이전트에 역할 파일을 읽혀 돌렸다(나중에 등록됨).
- **11차(같은 날)**: 대표가 1–8에 답함(`mobile-a4.md` 11차: 시각 칩 없음, 색은 운영이 정하고 안 보임, 누가 = 혼자·링크, 코드 보임, 긴 이름 둘 다, 예비 질문 없음, 0개 오류, 닫기 주 버튼, 주인은 답 있음·없음을 안다, 코드 칸 고침, 함께한 사람 5×n). designer 시안·system.md 8-3, planner flows.md 반영(❓Q1-11 코드 칸, Q10-17, C-62·C-63). 아티팩트 버전 `1796548322-56a8`.
  - 남은 고를 것: 코드 칸 A/B(추천 B), 혼자 시즌 세부 PM 추천 확인, n일 챌린지 타일(추천 12/25에 뺌). 고른 뒤 흐름 01 시안 코드 칸·로드맵 21 색 줄(PM) 고침.
  - 제안: `design/tools/check.py`가 pageerror를 세지 않아 스크립트 문법 오류를 놓친다(designer가 겪음) → 세기 추가.
- **12차(같은 날)**: 코드 칸 A(4칸 + "-" + 4칸, 흐름 01·04, system.md 8-1·8-2·9-3), n일 챌린지 카드는 12/25 "준비 중" 비활성(하루 한 질문 열림·문장은 12/25 뒤, 로드맵 22), 관계 회고 질문 초안 `docs/content/questions/relationship.md`(content-writer). 로드맵 21 색 테마 줄 고침.
  - 남은 것: 혼자 시즌 세부 PM 추천 확인, 관계 회고 대표 확인(공개일 기본 문장, 2번 질문, 카드 설명 "곁에 있는 사람"), flows.md 12차 반영(planner: ❓Q1-11·Q10-8 닫기), flow-04 md "n일 챌린지 질문 문장 작업 중" 줄 → 12/25 뒤로(designer), 흐름 01 웹 코드 칸을 F 세션(#116·#118·#123)에 알리기(대표 확인 뒤 이슈 댓글).
- **13·14차(같은 날)**: 관계 회고 카드 설명 "곁에 있는 사람", 공개일 질문 기본 문장은 세트마다(관계: "이 답들을 읽고 새로 알게 된 것은?"), 2번 "최근 누군가의 이야기에서 배운 것은?"(도움말 택시 문장), 3번 "누군가에게 고마웠던 작은 일은?", 혼자 시즌 세부 정함, "누가" 바꾸기는 공개 전에만, "준비 중" 카드는 흐린 버튼 규칙의 예외. 흐름 04 고를 것 모두 정함. flows ❓ 50개. 아티팩트는 이 노트 뒤 최신판.
  - 남은 것: flows 0-3 "닫힌 혼자 시즌이 있다" ↔ 10-C "혼자 시즌은 지우기만" 어긋남(낮음, planner). 10차 C-56·C-57·C-59·꾸밈말 무작위, C-58 미반영(planner). 흐름 01 웹 코드 칸 바뀜을 F 세션(#123)에 알리기 — 대표가 댓글을 요청하면 PM이 올림. #76 넷째 덩어리에 계약 일(visibility, 시즌 고치기·닫기·지우기, 공개일 질문, 세트별 기본 문장, 질문 구역·보관). `design/tools/check.py`에 pageerror 세기.
- **다음 시작점**: PR #127 대표 승인·머지. 그다음 흐름 05+06 또는 #76 넷째 덩어리 계약.

---

## 2026-12-06 — #46 서버 구조 정리: 코어와 기능 폴더 (PM, backend-dev, db-reviewer, qa-reviewer)

브랜치 `refactor/46-core-features`. 기준 8575902. 동작 변경 없음.

- **한 일**:
  - 코어 `app/core/{locks,clock,limits,text,http,openapi}.py`를 만들었다. 잠금 4벌, 429·오류 응답·본문 읽기·OpenAPI 도우미, 글자 검사(`_clean_text`와 `parse_body`)를 각각 하나로 합쳤다.
  - 기능 코드를 `app/features/{auth,seasons,answers,accounts}/{api,service,__init__}.py`로 옮겼다. 닉네임과 계정 삭제는 accounts다.
  - 공개 이름은 각 기능의 `__init__.py`가 내보낸다. 모듈 밖에서 쓰지 않는 이름에는 `_`를 붙였다.
  - 경계는 `uv run lint-imports`(계약 7개, CI 단계)가 검사한다.
  - 계약: `server-foundation.md` "`app.core` (#46)"와 "기능 폴더", `contracts/answers.md`의 공개 이름 경로.
- **결정과 이유**:
  - 기능 사이 방향은 accounts → answers → seasons → auth 한쪽이다. `GET /invites/{code}`의 `people_count`는 `app.main`이 주입한다. seasons와 answers가 서로 import하는 순환을 없애려고.
  - Bearer 정규식 둘(`/auth/*`는 token68만, 세션 확인은 넓게)은 합치지 않았다. 받는 범위가 달라서 합치면 동작이 바뀐다.
  - 계약 경로는 다시 내보내기로 남겼다: `app.api.common`(로거 이름 `app.api.common` 고정), `app.services.answers`.
  - 사가·도메인 이벤트는 들이지 않는다. 단일 DB에서 요청 하나가 트랜잭션 하나다. 외부 발송과 DB 변경을 반드시 함께 해야 하는 일이 생기면 아웃박스를 먼저 본다(대표 질문에 대한 PM 답).
  - mutmut 완료 조건은 부분 비교와 순수 이동 증거로 대신했다. 전체 비교는 #129로 넘겼다(CPU 2개에서 수 시간 걸림).
- **바뀐 것 중 알아 둘 것**:
  - WARNING 로거 이름: `app.api.auth`, `app.api.seasons`, `app.api.account_delete` → `app.features.{auth,seasons,accounts}.api`. 운영 로그 필터를 만들 때 이 이름을 쓴다.
  - `app.state.account_delete` → `app.state.accounts`(`AccountDeps`, 닉네임과 삭제가 함께 쓴다).
  - `loadtest/seed.py`의 import를 `app.features.accounts.nickname_key_of`로 바꿨다.
  - 죽은 코드 `services/seasons.newest_first`를 그 단위 테스트와 함께 지웠다.
- **검수**: db-reviewer 승인(잠금 키·순서·SQL이 같다). qa-reviewer는 코드 문제 없이 절차 두 가지(mutmut, 이 노트)로 반려했고, 둘 다 처리했다. pytest 3756 passed. OpenAPI 바이트 동일. 인수 테스트 diff 없음.
- **남은 일**:
  - #129: mutmut 전체 비교를 CI에서, 이름 필터 실행의 종료 코드 4(#82와 같은 증상).
  - #130: 번호 잠금 배선 테스트, `answering` 별칭, answers·accounts service 나누기.
  - 열린 서버 PR #112, #115를 이 PR 머지 뒤 새 구조 위로 다시 쌓는다(#113은 먼저 main에 머지돼 아래 합치기로 들어옴).
- **main 합치기(12-06 저녁, PM·backend-dev·db-reviewer·qa-reviewer)**: #119·#113이 먼저 머지돼 90c0539·922b858로 합침. #119 처음 짓기·후보(`services/profiles.py`, `/me/profile`, `/me/icon-candidates`)는 닉네임과 같은 accounts로(`features/accounts/{service,api}.py`, answers에 두면 answers→accounts 방향 위반), `Icon`과 문서 모델 `IconDoc`은 answers(답·참여자 응답에 실림). 새 공개 이름 넷(`app.features.answers.IconDoc`, `app.core.locks.advisory_xact_locks`, `RETI`, `request_body(**refs)`)은 `server-foundation.md`에 적음(PM 승인). #113 `app/sms.py`는 자리 그대로, mutmut `only_mutate`에 추가. OpenAPI 바이트 동일, pytest 4265 passed, db-reviewer 승인(잠금 문장 12개 동일), QA 1차 반려(overview `SMS_SENDER` 문장 빠짐) → 고침. 후속: `icon_candidates`의 `Retry-After`가 행 순서에 기대는 것을 잡는 테스트(QA 뮤턴트 `order_by(None)` 생존, main부터 있던 빈틈).
  - QA와 리뷰어가 같은 테스트 DB(`retrospect_test`)를 동시에 쓰면 테스트가 깨진다. 병렬 검수 때는 DB 이름을 나눠 브리핑한다.
- **다음 시작점**: #46 PR 머지(대표) → #112 rebase(`server/app/features/auth/api.py`, `server/app/core/http.py`).

---

## 2026-12-06 (3) — #21 흐름 01·02 문구 마무리: 9차 결정, 시안·flows 반영 (PM, designer, planner)

브랜치 `design/flow-01-02-copy-8th`.

- **한 일**
  - 8차 미답을 대표에게 표로 올림 → 9차 "모두 추천대로"(`docs/design/mobile-a4.md` 9차). ba9e16a.
  - designer: 흐름 01·02 시안 html·md "문구" 표를 8·9차로(87ce243, b7195f2, 236a328). 1-3/1-3S 까닭 둘, 4-2F(503), 4-7·4-7B·4-8·4-9·4-9B(길이 계산 `waitLen`·`limitText`), 5-2S(띄어쓰기만 다름), 5-2Z(제안 0개), 3-4·3-5·3-6(숫자 끝 조사 `ro()`), 2-1L(긴 주인 닉네임), 4-3P(공개 후 나만 보기 설명). `MODS` 155개(두 시안 같음, 모두 4자 이하, 중복 없음).
  - planner: flows.md 8·9차(abb98b9). Q5-10·Q4-13 정함, 새 ❓Q1-10(시간 초과 길이, 추천 20초)·Q3-13(한글·숫자 아닌 끝의 조사, 추천 "로"), 부딪침 C-56–C-59.
  - PM: check.py 두 시안 × 두 테마 모두 0건. 이슈 #123(web 문구, test-designer → frontend-dev, #116과 함께), #102에 댓글. `copy-a-1206.md` 지움.
- **결정**: mobile-a4 9차. 40번 추천 이유("다이어리 1/8")는 PM 착오 → 정정 문장을 9차에 적음(다이어리는 12/25 범위).
- **남은 일**
  1. 10차로 답함(mobile-a4 10차): C-56 보여 줌(#99 댓글), C-59 B 유지·다이어리 뒤 고침, C-57 그대로, Q3-13 "로", 꾸밈말 무작위(#123 댓글), 표준어 확인 생략. Q1-10 20초. flows.md에 10차 반영은 planner 다음 작업(C-56·C-57·C-59·Q3-13 닫기, 무작위).
  2. 꾸밈말 표준어 확인은 하지 않기로(10차).
  3. C-58: flows가 아직 Q7-13 "실제 얼굴"을 적음 → 보류 쪽으로(planner).
  4. 제안 꾸밈말 고르는 방식(시안은 목록 앞에서 차례로 → 늘 같은 셋). 무작위로 할지(#76 2b 꾸밈말 제안 API와 함께).
  5. 용어집 제안(PM): "닉네임" 정의에 띄어쓰기 무시, "보태기 마감".
  6. 아직 "지금" 그대로인 문구 번호(1·3·6·8·9·13·14·23–25·30–32·46)는 시안 md에서 정함으로 표시됨. 검증·로그인 503 문구는 없음(flows).
- **막힌 것**: 사전 조회(위).
- **다음 시작점**: flows.md 17절 C-56–C-59, 이슈 #123.

---

## 2026-12-06 (2) — #21 계정 삭제 정책, 흐름 01·02 문구 1차(세션 A 앞부분) (PM)

- **한 일**:
  - PR #106·#107·#108 머지. #108: 계정 바로 삭제(12-05 "7일 유예"·"닉네임 30일"을 되돌림), 한마디 함께 지움, 가린 사람 말풍선 "답을 하나 남기면 누구인지 보여요", flows.md·`requirements/account-delete.md` 맞춤(C-52 풀림).
  - 이슈 #109(내 답 내려받기, 12/25 뒤). #76에 계약 변경 요청 댓글(닉네임 띄어쓰기 무시, 보태기 마감 72시간).
  - 세션 A: content-writer 문구 후보 46자리·꾸밈말 152개 → `docs/design/copy-a-1206.md`(아티팩트 "흐름 01·02 문구 후보"). 대표가 고른 것은 `mobile-a4.md` "12-06 대표 결정 (8차)".
- **결정**: `docs/design/mobile-a4.md` 12-06 6·7·8차.
- **남은 일**:
  - 8차 미답: 19·20(긴 제한·잠금도 "{N}분쯤/시간쯤" 5분 단위 B로 갈지), 4·5·16·26·28(옛 한 줄)·33·35·36·40(추천대로 갈지). 화면 제목 넷의 상태(copy-a-1206.md 3절 9).
  - 8차 문구를 흐름 01·02 시안(html·md 문구 표)에 반영(designer), 꾸밈말 155개(152 + 졸린·엉뚱한·배고픈)를 시안 `MODS`에, 닉네임 비교 띄어쓰기 무시·숫자 끝 조사(`ro()`)를 시안 코드에.
  - flows.md에 8차 반영(planner): Q5-10 72시간, 닉네임 비교, 429 길이 5분 단위, 처음 불러오기 실패 문구 둘.
  - 꾸밈말 표준어 확인(사전).
- **막힌 것**: 없음.
- **다음 시작점**: `docs/design/copy-a-1206.md`와 `mobile-a4.md` 8차를 읽고 미답 항목을 대표에게 먼저 묻는다. 그다음 designer·planner에게 반영을 맡긴다.

---

## 2026-12-06 — #76 2a 사람 아이콘·처음 짓기 구현 (PM, test-designer, backend-dev, db-reviewer, frontend-dev, qa-reviewer)

브랜치 `feat/76-chunk2`(main 8575902 위로 다시 쌓음, push 전 상태에서 QA 2차 대기). 이 노트가 아래 "둘째 덩어리 준비" 노트를 잇는다.

- **한 일**
  - 계약 2a: 5d6ef2c(Icon·icon_key·후보·처음 짓기·PUT은 바꾸기만·participants/AnswerItem 아이콘), dcdea3b(보충 7가지), 292bfbe(공개 이름·후보 요청 기록 표), 5b9b024(503은 커밋 전 직접 쓰기만, 기록 정리 문장). 모두 대표 승인.
  - 인수 테스트: 71b1080, 6f4606e, 376614e, 650371e, 1a5dd4d, 851d405.
  - 구현: bb5c39c(0009·모델), 8613be1(profiles·API·아이콘 응답), ef7fdf2(문서), 3f2cb2d, ca2f7ee, 3a51bec(라우트 이름), 5f3147f(OpenAPI 문서).
  - 웹: d11b269(API 타입 재생성·아이콘 모델), 28d37f8·9075259(web 문서 새 계약).
  - 문서: backend.md(RETI, 정리 작업), deploy.md(0009 잠금 3초/40만).
  - db-reviewer 3a(F1 병렬 계획 제거, F2 샘플 512, 답 목록 페이지 먼저 자르기)·3c 승인. QA 1차 반려(CI web openapi, 후보<8 테스트, 503 경로 테스트, web 문서·기록 정리 문장·핸드오프) → 고침.
- **결정 (12-06 대표)**
  - `icon_key`는 DB 생성 열. 503은 API 밖 커밋 전 직접 쓰기와 겹칠 때만. 후보 요청 기록은 수락 때 그 계정 것만 정리 + 정리 작업.
  - 공개 후 함께하지 않은 사람의 얼굴 장식은 계약 그대로(무작위 얼굴). 다른 세션 Q7-13("실제 얼굴")은 보류(대표: 실제 얼굴이어도 답은 못 보니 나중에 다시 볼 수 있음).
  - 계정 삭제 뒤 닉네임·아이콘은 바로 풀림(6차). N7 30일은 덮임. → #76 14번 덩어리 계획 바뀜(7일 유예·30일 잡아 두기 없음, 12/25 웹에도 삭제 화면).
  - 흐름 01 웹의 처음 짓기 맞추기는 **#118로 따로, 배포 전 필수**. #76 2a 서버만 먼저 머지 가능, #118 끝나기 전 배포 금지.
- **남은 일**
  1. (끝남) QA 2차 통과.  `features.json` `account-nickname`·`person-icon` passes 판정, PR(`Refs #76`, `acceptance-change` 라벨, PR 본문에 "#118 전 배포 금지").
  2. #118(test-designer → frontend-dev → QA).
  3. #76 2b(닉네임 보강: 띄어쓰기 무시, 막는 이름, 꾸밈말 제안, 바꾸기 30일·되돌리기) 계약 전/후 → 승인. 막는 이름·꾸밈말 목록은 content-writer 첫 판.
  4. 3덩어리(공개 후 쓰기·나만 보기·연출 본 기록) 이후 순서는 이슈 #76 본문 표.
- **메모**
  - 테스트 DB: 5434 임시 클러스터(`su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pg76t -o '-p 5434' -l /tmp/pg76t.log start"`). 세션이 바뀌면 꺼져 있다.
  - mutmut은 answering의 큰 함수가 변형당 수 분이라 범위를 좁혀 돌린다(#82와 같이 다룰 것).
  - 제안(PM): `design/tools/check.py`에 `pageerror` 세기, 후보 요청 기록 정기 정리 작업 이슈.
- **다음 시작점**: QA 2차 결과 → PR. 그다음 `docs/architecture/contracts/answers.md` "닉네임 규칙"·`PUT /me/nickname` 2b 전/후 초안.

---

## 2026-12-06 — #76 둘째 덩어리 준비: 사람 아이콘·닉네임 요구사항 확정, 계약 직전 (PM, designer, planner, test-designer)

브랜치 `feat/76-chunk2`(PR #93 머지 전 머리 244f0b1 위에 쌓음 → **PR 전에 main 8cd5d3e 위로 다시 쌓기**: `git rebase --onto origin/main 244f0b1`). push 전.

- **한 일**
  - PR #93(문자 제한 + 첫 덩어리) 대표 승인으로 squash 머지(8cd5d3e). `acceptance-change` 라벨은 대표 지시로 PM이 붙임.
  - 계약: 볼 수 없는 계정의 SELECT 결과 행에도 닉네임 없음(aca8637, answers.md 2곳·seasons.md `GET /invites/{code}`), 인수 테스트 35a10f4(37개, 변형 8개 중 6개는 기존 테스트가 못 잡던 것). **구현은 이미 지킴 → QA 필요**(이 브랜치 PR에서).
  - `features.json` `reveal-hidden` 단계 2 "트리 API" → "답 목록 API"(대표 승인).
  - 사람 아이콘: 부위 표 `design/current/person-icon-parts.md`(키 9개), 그림판 `design/current/person-icon-board.html`, 요구사항 `docs/product/requirements/person-icon-nickname.md`(확정, N1–N16 답).
- **결정 (12-06 대표, 원문 `docs/design/mobile-a4.md` 12-06 절)**
  - 아이콘은 서비스 전체에서 하나(비교 키 8자리: 목도리 색 뺌, 380,160가지). 서버가 전체에서 안 쓰인 것 중 무작위로 뽑음(한 번에 후보 8개, 1분 10번·1시간 100번). 후보 잡아 두지 않음, 저장 때 겹치면 409 + 새 후보. 닉네임과 같은 요청으로 저장.
  - 계정에 하나 + 옷차림 층(목도리는 시즌 테마가 두름, 색은 계정). 바꾸기는 아지트(1/8), 닉네임과 같게(어디서나 지금 아이콘, 전 것 30일 잡아 둠).
  - 남의 닉네임·아이콘은 그 시즌 함께한 사람·주인에게만. 함께한 사람의 아지트에 갈 수 있음(1/8). 답에도 아이콘.
  - 계정 삭제 뒤 닉네임·아이콘 비교 키 30일 잡아 둠(처리방침 문장 필요).
  - 작은 그림은 머리 실루엣만 더함(안경·귀마개는 6px 이하에서 안 읽힘). 장식 42px, 목록 42px.
  - "마당에서 가장 달라 보이게" 뽑기는 뺌.
- **남은 일 (순서)**
  1. designer: 그림판 "안 D(머리 실루엣만)"과 숫자(진행 중이었음, 결과는 그림판 md). 끝나면 커밋.
  2. 브랜치를 main 위로 다시 쌓기.
  3. **둘째 덩어리 계약 전/후 초안 → 대표 승인**: 닉네임 규칙(띄어쓰기 무시 — `nickname_key`에서 U+0020 빼기, 막는 이름 목록, 바꾼 이름 30일, 30일에 한 번, 되돌리기), 처음 짓기 = 닉네임 + 아이콘 9개 키 필수(`PUT /me/nickname` 나누기), 후보 요청 API, 꾸밈말 제안 API(제한 1분 10번·1시간 100번 추천), `participants`·`AnswerItem`에 아이콘, 409 아이콘 겹침, 볼 수 없는 계정 SQL 행에 아이콘 없음. `features.json` `account-nickname` 문장 변경 + 새 기능(사람 아이콘) 전/후 승인. 크면 2a(아이콘·처음 짓기)·2b(닉네임 보강·바꾸기)로 나눈다.
  4. 막는 이름·꾸밈말 목록(content-writer 첫 판, 대표 확인).
  5. 그다음 /feature: test-designer → backend-dev 설계 메모 → db-reviewer(유일 제약, 잡아 두기 표, 후보 8개를 쿼리 하나로) → 구현 → db-reviewer 3c → QA(안티패턴 표, N+1, 쿼리 수, EXPLAIN).
- **막힌 것 / 메모**
  - 다른 세션 몫: `docs/architecture/web-client-scene.md` 3절 "웹이 뽑는다" → 서버 후보(frontend-dev), `docs/design/flows.md` v3(Q1-6·Q1-8·Q0-7 덮임, C-2·3·33·34·35 풀림), `flow-01-entry.html` 아이콘 번호·머리색·목록 크기.
  - 용어집 추가 제안(PM): 사람 아이콘, 꾸밈말, 잡아 둔 이름, 옷차림 층, "다른 계정"(보는 계정 자신 제외).
  - 테스트 DB: 5434 임시 클러스터(`su postgres`, `/usr/lib/postgresql/16/bin`). 세션이 바뀌면 다시 띄운다(앞 노트 방법).
- **다음 시작점**: `docs/product/requirements/person-icon-nickname.md` → `docs/architecture/contracts/answers.md` 닉네임 절 전/후 초안.

---

## 2026-12-06 — #64 솔라피 문자 발송기 `SMS_SENDER=solapi` (PM, test-designer, backend-dev, qa-reviewer)

브랜치 `feat/64-solapi-sender`(main 8575902를 merge). PR `Closes #64`, `acceptance-change` 라벨 필요.

- **한 일**
  - 계약 0c7c854(server-foundation "실행 환경"·"`app.sms`", contracts/auth.md), 명확화 de14598(test-designer 모호점 8개).
  - 인수 테스트 e1d68ca·dfd981f·4a5cfa6(`test_sms_solapi*.py`, `support_solapi.py`, `test_sms_text_length.py`, conftest가 `SOLAPI_*`를 비움). 솔라피는 127.0.0.1 가짜 서버와 `httpx.MockTransport`로만, `block_real_solapi`가 실제 이름 풀이를 막음.
  - 구현 9a02c61(httpx 런타임 의존성), 7b23eb3(`SmsSendError`, `SolapiSender`, mutmut `only_mutate`에 `app/sms.py`), d68879f(main 선택), 문서 4ee9fc3·9468db0(deploy.md 5·6·8·10, README, .env.example, overview.md, ADR 0005), f61b4f4(단위 테스트).
  - **QA 1차 반려**(문서: 운영 기본 uvicorn에서는 `app` INFO가 안 보이는데 deploy.md·README가 INFO `SMS sender: solapi` 확인을 적음) → 9468db0. 권고였던 90바이트 단문 테스트 4a5cfa6 추가 → **2차 통과**. pytest 4081 통과(1차), 부분 720 통과(2차), 수동 뮤턴트 10개 모두 잡힘, mutmut sms 242개 중 230 죽음·12 동등 변형.
- **결정**
  - 대표(12-06): 문자 본문 지금 문구 그대로(로그인 53바이트, 삭제 74바이트, cp949). 재시도는 연결을 못 맺은 경우(`ConnectError`·`ConnectTimeout`)만 1번. 시도당 5초. 계약 승인.
  - PM: `type=SMS` 고정(90바이트 넘으면 장문 대신 `rejected`). main에 SOLAPI_* 검사를 private로 따로 두고 hypothesis로 생성자 규칙과 일치 확인(새 공개 이름 없음). connect 제한도 5초(새 상수 없음). 시도마다 새 `AsyncClient`(`trust_env=False`, 리다이렉트 안 따라감). DB 변경 없음 → db-reviewer 생략. 서명 date의 벽시계는 프로토콜 값이라 backend.md "벽시계 금지"의 예외(코드 주석).
- **남은 일 / 대표 확인**
  1. 대표: 솔라피 가입·발신번호 등록·충전·키 발급, Secret 세 개 등록, 재배포, 10단계 6번 첫 실제 발송 확인(비용·승인).
  2. 대표: 솔라피 API 키 **허용 IP를 켜면 Cloud Run에서 막힌다**(나가는 IP 고정 아님). 끄거나 고정 IP NAT(비용).
  3. 대표 판단(QA 권고): connect 제한과 시도 제한이 같은 5초라 SYN이 버려지는 경우는 `timeout`이 되고 재시도하지 않는다. 재시도는 연결 거부·DNS 실패에만 걸린다. 블랙홀도 재시도하려면 connect 제한 2–3초(최악 지연 약 7–8초, 계약 변경).
  4. 낮음: 응답 본문 크기 상한 없음, deploy.md에 버그 경로 ERROR `SMS sender SOLAPI rejected the settings` 한 줄 추가, README 긴 줄 정리.
  5. 운영 로그 수준(`app` INFO가 운영에서 안 보임)을 정할지 별도 이슈 검토.
- **막힌 것**: 없음. 실제 솔라피 요청·발송·계정 설정은 하지 않음.
- **다음 시작점**: PR 머지 뒤 대표의 솔라피 설정 → `docs/ops/deploy.md` 5·8·10단계. 코드 쪽 다음 작업은 #76 둘째 덩어리(위 노트).

---

## 2026-12-06 — #90 main 합치기 + #110 남은 시간 폭 테스트 (PM, frontend-dev, test-designer, qa-reviewer)

브랜치 `feat/87-ui-parts`(PR #90).

- **한 일**:
  - main(#92 장면 엔진)을 합침(ea70bfd). #90 `/demo/*`(부품)와 #92 `/dev/*`(장면)가 같은 플래그 `VITE_DEMO_ROUTES=1`을 씀 → 빌드 출력 `build-demo/`, `PW_PORT`, `reuseExistingServer: false`는 main 쪽으로, 두 데모 경로 모두 데모 빌드에만. node vitest는 `tests/acceptance/ui/**`를 exclude(브라우저 전용). CI "인수 테스트가 playwright 대상에 있는지"가 `sheet.e2e.ts`도 확인.
  - #110(dd9c530): 폭을 처음 잴 때 Gothic A1 700이 아직 안 올라와 대체 글꼴로 잼(35.328 → 34.047px). `tests/acceptance/ui/helpers.ts`의 `fontLoaded`로 재기 전에 글꼴 로딩을 기다림. 기준 0.5px 그대로, 20/20 통과.
  - `web-client-scene.md` 4-6: 빌드는 셸 변수로만, 개발 서버는 `.env.development`(QA 반려 사유, PM이 고침).
- **결정과 이유**:
  - tabular-nums는 폭 테스트가 아니라 같은 파일의 style 검사가 지킨다. Gothic A1 700은 숫자 폭이 원래 같아서 폭으로는 잡을 수 없다(PM, (a)안).
- **남은 일**:
  - CI `acceptance-guard`는 `server/tests/acceptance/`만 본다. 웹 인수 테스트 변경도 보게 넓힐 것(후속 이슈).
  - `fontLoaded`를 다른 실제 렌더 크기 검사에도 쓸지 test-designer가 볼 것.
  - #87 노트의 "#89에서 인수 테스트 실행 방식 통일"은 아직.
- **다음 시작점**: PR #94(`feat/89-flow-01`)에 main 합치기.

---

## 2026-12-06 — #21 확정안 흐름 02(공개 전 마당과 답 쓰기) + flows.md 명세 v3 (PM, designer, planner, content-writer)

브랜치 둘: `design/21-flow-02`(시안·결정 기록·system.md), `docs/21-flows-v3`(flows.md·용어집·로드맵·AGENTS·vision·이 노트).

- **한 일**:
  - 흐름 02 확정안 `design/current/flow-02-before.html·md`. 원본(proto-yard, final 2장, choices-1204 판 5) 복사 → 정해진 것만 바꿈, "기존 시안과 다른 점" 표(결정 날짜). 정지 화면 32장. PM이 `check.py` 직접 실행: 흐름 01·02 두 테마 문제 0. 아티팩트 "흐름 02 — 공개 전 마당과 답 쓰기"(claude.ai/artifact/1fUQeiuE4jQJfmZV3HDBof).
  - 흐름 01 시안·`system.md`: 동사 "남기기" 통일, 마당 머리 시즌 이름 두 줄, 보조 버튼 기준을 12-04 2-A로, 다시 시도 버튼 세기 규칙(5-1).
  - `docs/design/flows.md` 명세 v3: 12-05·12-06 결정 반영, 부록 결정 대조표(mobile-a4 대표 결정 전부 + 로드맵 18–21 + #76 댓글). 읽기 아티팩트 v3(claude.ai/artifact/A6DbbZmMMvCjShM6W8g5R9)는 12-06 반영 전 판이다.
  - 용어집: 걸다 → 남기다, 한마디 동작 쓰기, 새 말 넷(함께하지 않은 사람, 뒷모습, 다른 얼굴, 웹 첫 주소 화면), 닉네임 "이름" 예외. AGENTS·vision "답을 적어 남기기". 로드맵: 계정 삭제 화면을 12/25 "반드시"로.
- **결정**: `docs/design/mobile-a4.md` "12-06 대표 결정" 1–5차(흐름 02 고를 것, 초대 입구 C, 동사 남기기, 계정 삭제 화면 12/25, 다시 시도 자리·세기, 시즌 이름 두 줄, flows v3 ❓ 다수).
- **남은 일**:
  - flows.md ❓ 61개(막음 20). 급한 것: Q7-14(함께하지 않은 사람이 공개 후 얼굴 장식을 누르면), Q12-4(삭제 유예 7일 동안 보이는 것, 개인정보 → 대표 승인), Q5-12(보관 질문을 30개에 세나, 추천 B로 바뀜).
  - C-52: `docs/product/requirements/account-delete.md`(11-18 "바로 삭제, 웹 화면 범위 밖")가 12-05 E·12-06 결정과 다름 → planner가 요구사항을 고친다. `features.json`에 계정 삭제 화면 작업 추가(PM 제안, 대표 확인).
  - 자리 문구 전부(흐름 02 md "문구" 표: 마감 한 줄, 저장했어요, 다시 남겼어요, 나만 보기 설명, "로그인하면 바로 남아요" 등) → 세션 A(content-writer).
  - `a4-base.css`에 `.btn.line` 옮기기(system.md 12절 순서). flows.md는 2400줄을 넘어 절별로 나누기 제안.
  - 흐름 02 md "PM 확인"의 계약에 없는 것(질문 30개·100자, 구역·보탠 사람, 나만 보는 채로 본문 고치기, 보태기 마감 시각) → #76 다음 덩어리.
- **막힌 것**: 없음.
- **다음 시작점**: 두 PR 머지(대표 승인) 뒤 claude.ai 프로젝트 문서 `session-prompts.md`의 "흐름 02가 확정된 뒤 연다" 줄: A(문구), 흐름 03, 흐름 04. 흐름 03은 `design/current/proto-yard.html`과 `docs/design/flows.md` 6·7절부터.

---

## 2026-12-06 — #95 좁은 화면 사람 버튼 겹침 없애기 (PM, designer, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/95-narrow-seats`(#88 위에 쌓음).

- **결정(대표, 12-06)**: 앞줄 자리 수 = floor(W/48)(최대 8), 남는 자리는 뒷줄로. 겹치는 곳이 남으면 누른 점에서 가장 가까운 버튼. 48px 하한 유지. 근거: WCAG 2.2 SC 2.5.8, 겹침 띠 자체를 없애는 것이 오탭을 줄인다.
- **PM 확정**: 288px 미만도 6+4(뒷줄 칸이 넷 — 5+5는 밑동·선물을 가림). 남는 겹침 (288−W)/5 px는 가장 가까운 버튼으로.
- **한 일**: designer가 proto-yard.md·html에 "좁은 화면 자리 배치"(줄별 자리 수, B0–B3 칸, 자리→칸 고정, 버튼 밀기, 트리 아래끝 먼저 깎기, 화면별 표)를 정했다(14a8406). test-designer가 인수 테스트를 더했다(3a4eeb4, acceptance-change). frontend-dev가 seats.ts(폭으로 계산), hit.ts(뒷줄 버튼별 밀기, treeBox 순서, pickPersonAt), Scene.svelte(클릭 좌표로 가장 가까운 사람), watch.ts(첫 구도 즉시)를 고쳤다(824cc6a).
- **검수**: qa-reviewer 통과. vitest 354(장면 인수 254), e2e 82, 반복 222/222. 변형 18개 중 17개 잡힘. 288px 이상 실제 브라우저에서 버튼 겹침 0, 키보드 11개 모두 자기 버튼.
- **남은 일**(#98에 더함): watch.ts 첫 구도 즉시 계산을 지키는 테스트 없음(되돌려도 통과), 240px 띠 가장자리 0.5px 안 마우스 클릭 오판(좌표를 버튼 안으로 당겨 pickPersonAt). 7+3 뒷줄 한쪽 치우침, 뒷줄 안쪽이 트리 맨 아래 층 양쪽을 가림(designer #96).
- **다음 시작점**: #98, #96.

---

## 2026-12-05 — #89 흐름 01: 초대 링크로 들어와 답 쓰고 로그인해서 걸기 (PM, frontend-dev, test-designer, qa-reviewer)

브랜치 `feat/89-flow-01` = `feat/87-ui-parts` + 머지(`feat/88-scene-engine`, `chore/86-openapi-schemas`). 브랜치 쌓기 한 단계 규칙을 넘는다(두 PR을 합쳐야 해서). main 병합 순서: #85 → #91·#90·#92 → 이 PR.

- **한 일**
  - 통합(frontend-dev): #87·#88 인수 테스트 실행 방식을 하나로(`npm run test` = node, 장면 인수 포함 / `npm run test:acceptance` = 브라우저, 부품 인수 / `npm run test:e2e` = Playwright, `build-demo/`). 데모 플래그는 개발 서버 `.env.development`, 빌드는 셸 변수. API 타입을 #86 스키마로 다시 만들고 `AnswerItemWire`를 생성 타입 별칭으로.
  - 인수 테스트(test-designer, 58bd20c): `web/tests/acceptance/flow-01/` Playwright 88개. API는 `page.route`로 흉내(운영 같은 빌드).
  - 구현(frontend-dev): `/`(코드 입구), `/i/[code]`(마당·불러오는 중·링크 오류·끊김·말풍선·첫 진입 안내), 질문 시트, 종이 글쓰기(쓰던 글 저장), 로그인 시트(번호 → 인증번호 → 닉네임), 걸기(POST/PATCH, 실패 띠, 두 번 눌러도 한 번), 쿠키 세션(`/auth/me`), 상태별 모의 API(개발 전용, 로그 끔).
- **main 합치기(12-06, PM·frontend-dev·qa-reviewer)**: #90·#91·#92가 squash로 들어가 add/add 충돌 39개 → #94가 세 브랜치를 합친 52b091d 기준으로 파일별 3방향 합치기. QA 1차 반려(1ebf06f `AnswerItemWire` 생성 타입 별칭이 빠짐) → bc0c6fb로 되돌림. 모의 API를 #76 계약 모양으로(1a529d4: `people_count`, `answer_count` 없음, 공개 전 answers는 내 답만). 12-06 결정과 어긋나는 곳(남기기, 뒷모습, `fake-api.ts` 응답 모양)은 #116.
- **결정과 이유**: 말풍선 위 트리 누름은 지나가 시트가 열림(flow-01 12-05 기준). 초대 말풍선은 주인 닉네임 없는 임시 문구(API에 없음). 공개일 질문은 공개 전 처음 온 사람에게도 숨김. ❓ 13개는 구현하지 않거나 정보를 덜 보이는 쪽(목록은 PR #89 본문). 글쓰기는 경로 대신 shallow 기록.
- **검수**: qa-reviewer 1차 반려(smoke 저장소 검사 불안정 12/20 실패, 개발 콘솔에 MSW가 번호·인증번호·본문을 찍음) → 수정 → 2차 통과. lint 0, check 0/0, test 273, 인수(부품) 228, e2e 264/264, smoke 반복 80/80. 수동 변형 6개 모두 잡힘. 3탭 확인. `web-flow-01-entry` passes true.
- **남은 일**
  - designer: 시트가 올라오는 220ms 동안 줄 목록 숨김을 남길지, 질문 시트 제목 고정 vs 칸 따라 바꾸기(proto-yard 222행), 실패 띠 색·토스트 자리·꺼진 "새 시즌 만들기".
  - test-designer(acceptance-change): `write.e2e.ts` 줄 순서 측정을 시트가 멈춘 뒤로, 시트 셀렉터(b 결정에 따라).
  - frontend-dev: `network.test.ts` 첫 테스트가 실제 설정으로 걷게, MSW 미처리 경고 소음, `maxlength`(UTF-16) vs 계약(코드 포인트).
  - backend-dev: `InviteSeason`에 주인 닉네임, 공개일 질문 문장 안 주기, 쿠키 세션·CORS `Expose-Headers: Retry-After`(#80). (공개 전 `answer_count` 빼기는 #76 첫 덩어리 #93으로 끝남)
  - planner: flows 2절 말풍선 분기, 1-A 끊김 줄, 4절 429 줄을 12-05 결정에 맞추기, Q0-5·Q3-8 결정.
  - content-writer: `features/*/messages.ts` 임시 문구 전부.
- **막힌 것**: 없음. 쿠키 속성 확인은 실제 서버 쿠키(#80) 뒤.
- **다음 시작점**: 로그인 뒤 `/`(내 시즌 목록), 시즌 만들기 화면, 사람 아이콘. 파일: `web/src/routes/i/[code]/+page.svelte`, `web/src/lib/features/season/Yard.svelte`, `web/src/lib/features/auth/LoginSheet.svelte`.

---

## 2026-12-05 — #76 계약 정리: 문자 요청 제한 + 첫 덩어리(공개 전 숨기기) (PM, test-designer, backend-dev, db-reviewer, qa-reviewer, planner, designer)

브랜치 `feat/76-otp-request-limits`. main bb67938(#83) 위로 다시 쌓았다(서버·계약 변경 없는 docs 커밋들이라 테스트 영향 없음). PR은 `Refs #76`(이슈는 마지막 덩어리에서 닫는다).

- **한 일**
  - 문자 요청 제한: 계약 f75e36d, 문서 숫자 faec1e6, 인수 테스트 08f1227, 구현 66402ae. **QA 통과**(수동 뮤턴트 6개, pytest 3691).
  - 첫 덩어리(1·2·4·5·6): 계약 653d6f0·1c0abf9·99dab9c, 요구사항 4f6131d·f69a336, 인수 테스트 daf6f11·5385dfc·06bd643, 구현 04ff386·a4e4e23·093c993, 문서 ab80aa7, 단위 테스트 정리 19996f4. db-reviewer 3a·3c 거침. **QA 1차 반려(문서 동기화 4곳: overview.md 쿼리 설명, server/README, list-pagination.md, 중복 단위 테스트) → 2차 통과.** 보안 탐침 9개·수동 뮤턴트 15개 통과, pytest 3707, unit 392. `features.json` guest-answer·tree-view·reveal-hidden → `passes: true`.
  - 이슈 #76 본문 "순서"를 7덩어리 표로 바꿈(범위 1–20). 이슈 #82(mutmut이 비ASCII 테스트 id로 멈춤) 만듦.
- **결정 (모두 12-05 대표 승인)**
  - 문자 요청 제한: 60초 간격 유지, 번호당 1시간 10번, 24시간 20번.
  - 첫 덩어리 계약·`features.json` 전/후 승인. `features.json`의 `guest-answer`·`tree-view`·`reveal-hidden` 문장은 대표 승인 표대로 **PM이** 바꿨고, QA 전이라 `passes: false`로 돌림.
  - Q0-6: 답을 모두 지운 사람은 함께한 사람에서 빠진다.
  - 실루엣: `people_count`만. 로그인 전 뒷모습은 색 무작위·얼굴 없음이라 아이콘 불필요. 아이콘은 함께한 사람 목록에 둘째 덩어리에서 붙인다.
  - 공개 후 읽기 문장은 "요청마다 DB 상태로 판단"으로 좁힘. 공개 뒤 처음 거는 길은 셋째 덩어리(C-32).
  - 공개 이름 `app.services.answering.people_count` 추가.
  - 대표 요청: 의미 없는 테스트를 늘리지 않는다. 브리핑마다 "테스트 → 잡는 변형" 표를 요구한다.
- **설계 판단 (PM, db-reviewer 근거)**
  - `REPEATABLE READ`는 쓰지 않는다: READ ONLY는 `logged_in`의 `FOR KEY SHARE`와 충돌, 읽기·쓰기는 직렬화 오류로 503(실측). 대신 시즌 요약의 보는 계정 사실과 함께한 사람을 SQL 한 문장(`_viewer_facts`)으로 읽는다.
  - 정렬은 파이썬 `nickname_key` 순서(DB 콜레이션 무관).
  - 함께한 사람은 `users.id = ANY(array(...))`로 찾는다(질문 많은 시즌에서 users Seq Scan이 나와 23ms → 0.3ms).
- **남은 일 (순서)**
  1. (끝남) 첫 덩어리 QA 통과.
  2. main(#78) 위로 다시 쌓고 PR(`Closes #76`은 마지막 덩어리 PR에만, 이번은 `Refs #76`). PR "설계" 칸: 설계 메모 `/tmp/bd-76c1-design.md` 요지, db-reviewer 판정, 바뀐 기존 공개 이름(`SeasonView.answer_count` 삭제, `invite_season(view, people_count)`, `season_detail` 출력, `SummaryResult.people_count`, `seasons.open_by_invite_code` 삭제). `acceptance-change` 라벨 필요.
  3. 둘째 덩어리(15·20·13 닉네임 짓기 화면): 계약 전/후 승인 먼저. **막힘: 사람 아이콘 부위 목록과 범위(designer)**가 필요.
  4. 그다음 3(공개 후 쓰기·나만 보기·연출 본 기록) → 4 → 5 → 6 → 7.
- **막힌 것 / 메모**
  - 테스트 DB: 5432 시스템 PostgreSQL은 비밀번호 인증이라 에이전트가 못 쓴다. 임시 클러스터를 `su postgres`로 띄운다(`/usr/lib/postgresql/16/bin`, `initdb -A trust -E UTF8 --locale=C.UTF-8`, DB는 `-T template0`). `UV_NATIVE_TLS`는 unset.
  - mutmut은 바뀐 함수만으로도 변형당 약 5분이라 세션 안에서 완주 못 함. 수동 뮤턴트로 보완 중. #82도 막고 있음.
  - 운영 DB: `docs/ops/deploy.md`에 UTF8(가능하면 콜레이션 C)을 적자는 db-reviewer 권고. Cloud SQL 옵션 확인 뒤. `random_page_cost` 1.1 검토는 부하 테스트와 함께(대표 판단).
  - `docs/design/flows.md`는 다른 세션(v3)이 고치는 중이라 이번에 건드리지 않음. planner 메모: 공개 전 화면에 개수·"OO님이 걸었어요" 없음, 함께한 사람 분기 셋(닉네임 목록 / 사람 수 / 닉네임 없는 주인).
  - QA 권고(낮음): `list-pagination.md` 18·20·40줄 "트리 조회/트리"(#69 이전 이름) → "시즌 요약"·"답 목록"(planner). `features.json` `reveal-hidden` 단계 2 "트리 API"는 문장 변경이라 대표 승인 필요. 볼 수 없는 계정의 SQL 결과 행에 닉네임 없음을 계약·인수 테스트로 올릴지 대표 판단(지금은 단위 테스트만). mutmut 빠른 설정(바뀐 함수 + 단위 테스트, 약 15분)은 #82와 함께.
- **다음 시작점**: 첫 덩어리 QA 결과 → `features.json`, PR. 그다음 둘째 덩어리 계약 초안(`docs/architecture/contracts/answers.md` 닉네임 절, 새 아이콘 필드).

---

## 2026-12-05 — #88 장면 엔진 첫 단계 (PM, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/88-scene-engine`(#84 위에 쌓음).

- **한 일**: test-designer가 인수 테스트(`web/tests/acceptance/scene/`, 단위 168개, e2e 36개)를 먼저 썼다(4bf8dfb). frontend-dev가 `lib/scene`(SceneInput·ScenePerson, pickScale·sceneGeom, 사람 자리 10칸, 누르는 곳, 그리기, 팔레트, 움직임 줄이기, 크기 바뀜 감시, bake, Scene.svelte)과 데모 `/dev/scene`을 만들었다.
- **결정과 이유**(web-client-scene.md 2절·4절): sceneGeom height는 마당 전체 높이. 소수 DPR의 T는 CSS 칸(D/dpr). left·top은 기기 픽셀로 반올림. 사람 자리는 시안 값. state는 'waiting'만. 트리 위 투명 겹침은 생략(덮개 검사가 실제 픽셀 색으로 확인). 사람 버튼은 반올림 전 그림 가운데 기준, 48px 하한 우선. "나" 표는 누르기를 받지 않는다. 데모는 `VITE_DEMO_ROUTES=1` 빌드에서만.
- **검수**: qa-reviewer 1차 통과(권고) → 버튼 겹침·CI grep 수정 → 2차 반려("나" 표가 뒷줄 버튼 누르기를 가로챔, 처음부터 있던 문제) → 수정 → 3차 통과. vitest 261, e2e 48, check 0/0.
- **남은 일**: (대표·designer) 장면 폭 384px 미만에서 앞줄 이웃 버튼이 (384−W)/7 px 겹친다(360: 3.43px, 320: 9.14px). 앞줄 인원 줄이기·두 줄·사람 버튼 48px 예외 중 결정 필요. 시안과 다른 점(트리 위 별빛·불빛 번짐 생략, 임시 사람 그림) 확인. (test-designer) 인수 테스트 README의 틀린 문장, 기기 픽셀 반올림·그림 밀림·"나" 표 피하기 테스트 보강. 사람 아이콘·연출은 다음 이슈.
- **막힌 것**: 없음.
- **다음 시작점**: #89(흐름 01). #87과 인수 테스트 실행 방식을 #89 통합에서 맞춘다.

---

## 2026-12-05 — #86 OpenAPI에 요청·응답 모델, 상태 코드, 오류 스키마 (PM, backend-dev, qa-reviewer)

브랜치 `chore/86-openapi-schemas`(main 위).

- **한 일**: 엔드포인트 20개에 `response_model`·`status_code`(201·202·204)·`responses`(실제 오류 코드)·`openapi_extra`(요청 본문·쿼리)를 달았다. `Error`(`{"error": str}`) 컴포넌트, 401 `WWW-Authenticate`·429 `Retry-After` 헤더, 자동 422 제거. `tests/unit/test_openapi.py` 15개(상태 코드 스냅샷, 계약 키, 실제 응답을 문서 모델로 strict 검증).
- **결정과 이유**: 모든 분기가 `Response`를 직접 반환하므로 FastAPI가 `response_model` 직렬화를 건너뛴다. 응답은 바이트 단위로 같다(85개 요청 비교, QA가 별도 worktree로 재현). 본문·쿼리는 지금처럼 직접 읽고 문서에만 적었다(선언하면 422와 검사 순서가 바뀜). 문서 모델은 모듈 안 `_` 이름, 컴포넌트 이름은 `create_model` 첫 인자. 요청 단계 3a는 DB 변경 없음이라 db-reviewer 생략.
- **검수**: qa-reviewer 통과. ruff·format·mypy 통과, pytest 3705 passed, acceptance diff 0, 수동 변형 9/9 잡힘. mutmut·마이그레이션 왕복은 services·security·migrations 변경 없음이라 해당 없음.
- **남은 일**: 계약에 없는 컴포넌트 이름 20개(`LoginResult` 등)가 웹 생성 타입에 드러난다. 계약 쪽에 "OpenAPI 스키마 이름" 목록을 올리고 용어집과 대조할지 대표 판단. 503 경로 실제 응답 검사 한 줄, `/health/db` 503 Literal 분리(권고). 엔드포인트별 오류 코드 enum은 후속.
- **다음 시작점**: #89가 `web/src/lib/api/openapi.json`을 이 스키마로 다시 만들고 `AnswerItemWire`를 `components['schemas']['AnswerItem']`로 바꾼다.

---

## 2026-12-05 — #87 화면 부품 (PM, test-designer, frontend-dev, qa-reviewer)

브랜치 `feat/87-ui-parts`(#84 위에 쌓음).

- **한 일**: test-designer가 인수 테스트(`web/tests/acceptance/ui/`, Vitest 브라우저 모드 228개, e2e 40개)를 먼저 썼다(2d652e7). frontend-dev가 시트(settle·끌기·inert·뒤로 가기), Field·MaskedInput·caret, ScreenHead·BottomAction·TabBar, viewport(`--kb`), 남은 시간(deadline·Countdown), 번호·코드·인증번호 마스크, waitKind, 쓰던 글(draft), messages 자리, 데모 경로 `/demo/sheet`를 만들었다. #85 권고 3건 반영.
- **결정과 이유**: 마스크·waitKind는 설계 문서 경로(features/auth, features/season). 문구는 임시, 확정은 content-writer. test-designer 모호점 해석 채택(web-client-parts.md 적용 절). 데모 경로는 `VITE_DEMO_ROUTES=1`에서만, 운영 404. 인수 테스트는 브라우저가 필요해 `npm run test:acceptance`로 분리, CI가 따로 돌고 `ci-steps.test.ts`가 누락을 잡는다. TabBar href는 `resolve(href as ...)` 단언으로 둠(인수 테스트 props가 string).
- **검수**: qa-reviewer 통과. lint 0, check 788/0/0, vitest 68, 인수 228, e2e 48.
- **남은 일**: (test-designer, acceptance-change) 90ms 멈춤 규칙 테스트 강화, draft 30일 0ms 경계. (frontend-dev) TabBar href 타입 좁히기, playwright 포트 환경변수(#88이 `PW_PORT` 도입 — 합칠 때 맞춤), 화면 이슈에서 watchKeyboard·draft 연결. 웹 배포 절차에 "플래그 없는 깨끗한 빌드".
- **막힌 것**: 없음.
- **다음 시작점**: #89(흐름 01). #87과 #88은 인수 테스트 실행 방식이 다르다(#88은 `test.include`에 acceptance). #89에서 합칠 때 하나로 맞춘다.

---

## 2026-12-05 — #84 웹 뼈대 (PM, frontend-dev, qa-reviewer)

브랜치 `feat/84-web-skeleton`.

- **한 일**: frontend-dev가 `web/`에 SvelteKit 3 SPA 뼈대를 세웠다(단계별 커밋 7개). 화면·장면 엔진·부품은 없다.
  - adapter-static, `ssr=false`, fallback `index.html`. 폴더 경계 ESLint(import-x `no-restricted-paths`, `fetch`·`localStorage`·`@capacitor/*` 자리 제한, `{@html}`·placeholder 금지)와 금지 18건·허용 6건 테스트.
  - `lib/ui/tokens.css`와 a4-base.css 일치 테스트, 자체 호스팅 글꼴, `.theme-night`·`.theme-fir`.
  - `lib/api`: OpenAPI 스냅샷 + `openapi-typescript` 생성 타입(커밋, CI가 `git diff`로 최신 확인), `credentials:'include'`·`cache:'no-store'`, MSW 3 모의 API(개발 + `VITE_MOCK_API=1`만, 운영 빌드에 없음).
  - `lib/platform` 인터페이스와 웹 구현(앱은 빈 자리). 원칙 검사(13px, 48px 틀, 공개 전 본문 타입, 저장소 금지 키). Playwright 설정·스모크.
  - `static/_headers` + 빌드 뒤 CSP 해시 채우기, CI 작업 `web`·`web-e2e`.
- **결정과 이유**
  - TypeScript 6.0.3: svelte-check·typescript-eslint가 7을 아직 받지 않는다.
  - SvelteKit 3: 설정은 `vite.config.ts`, `$lib` 대신 `#lib`.
  - `+layout.ts` → `platform.session` 어긋남: 의존 표는 두고 넘기는 자리를 `features/auth`의 `startSession()`으로 옮겼다(web-client.md 2-2·2-3, -auth 4절 고침).
  - CSP에 `style-src 'unsafe-inline'`, `img-src data: blob:`을 더했다(근거 web-client-auth.md 2-5).
  - Context7은 이 세션에서 닿지 않아(MCP 없음, 프록시 차단) node_modules 타입 정의·공식 문서로 확인했다.
- **남은 일**
  1. backend-dev 이슈: OpenAPI에 요청·응답 모델, 실제 상태 코드, `{"error"}` 스키마. 지금은 모든 응답이 빈 200이라 생성 타입이 경로 이름만 쓸모 있다. 답 응답 모양은 계약 문서를 손으로 옮겼다.
  2. 웹: `lib/api/errors.ts`, `report.ts`, axe 대비 검사, stylelint 13px, WebKit 실행, 파비콘(designer).
  3. CI에서 `web-e2e`(Playwright 브라우저 설치)를 실제로 확인.
  4. 정책 제안: `acceptance-guard`가 `web/tests/acceptance/`도 보게.
  5. 용어집 후보: 모의 API, 보안 헤더, 기기 저장.
- **막힌 것**: 이 환경에서 Playwright 브라우저 다운로드 실패(시스템 Chrome으로 대신 통과), brotli 없음(Galmuri는 woff).
- **다음 시작점**: 다음 이슈 후보 — 부품(`lib/ui`), 장면 엔진(`lib/scene`), 흐름 01 화면(`/i/[code]`). 파일: `web/src/lib/api/answers.ts`, `web/src/lib/platform/types.ts`, `web/eslint.config.js`.

---

## 2026-12-05 — 도메인 retro.dogu.im과 Cloudflare 연결 (PM)

- **결정(대표)**: 웹 `retro.dogu.im`(Pages), API `api.retro.dogu.im`(Cloudflare Worker → Cloud Run). `dogu.im` DNS를 후이즈에서 Cloudflare로 옮긴다. 공개일 전 Workers 유료 월 5달러 승인.
- **이유**: Cloud Run 도메인 매핑은 서울 리전에 없다. Cloudflare Free는 `Host` 헤더 바꾸기가 없다.
- **남은 일**: 대표가 네임서버 변경(`docs/ops/domain.md` 1·2). 그 뒤 Pages 도메인 연결, Worker 코드(#80).
- **다음 시작점**: #80.

---

## 2026-12-05 — #35 뒤: 측정 도구를 우리 API → GCP로 (PM)

브랜치 `docs/35-measure-own-api`.

- **한 일**: PM이 Cloudflare Web Analytics 문서를 확인했다. 쿼리는 남기지 않지만 경로는 보내고, 경로를 가리는 설정이 없다. 시즌 화면이 모두 `/i/{code}` 아래라 초대 코드가 밖으로 나간다. 대표가 A안을 골랐다. `web-client-auth.md` 6절·2-5·2-6, `web-client-rules.md` 1-2·D-6, `web-client.md` 4절, ADR 0009를 고쳤다.
- **결정(대표, 12-05)**: D-6 도구를 바꾼다. 화면 보기·Web Vitals는 웹 → 우리 API → GCP Cloud Logging(오류 보고와 같은 길). 웹에 제3자 스크립트 없음. 경로 틀만 보냄, `Referrer-Policy: same-origin`. 근거: W3C "Good Practices for Capability URLs".
- **남은 일**: #80 8절 12에 측정 받기를 더함(댓글). 지표 화면은 첫 배포 때 GCP 로그 기반 지표로.
- **막힌 것**: 웹 도메인 이름(#80 선행).
- **다음 시작점**: #80(`/feature`, auth 계약 변경 전/후 대표 승인).

---

## 2026-12-05 — #35 웹 클라이언트 구조 설계 초안 (PM, frontend-dev, qa-reviewer)

브랜치 `docs/35-web-client-structure`. `blocked` 라벨은 대표 지시로 뗐다.

- **한 일**
  - frontend-dev가 구조 문서 다섯 개와 ADR 초안을 썼다(모두 300줄 이하, 상태: 초안/제안).
    - `docs/architecture/web-client.md`: 빌드·라우팅, 폴더·의존 방향, 상태·쓰던 글, 토큰·CORS·캐시·민감한 값, 플랫폼 어댑터, 앱 심사
    - `web-client-ui.md`: 토큰·글꼴·색 테마, 키보드·뷰포트, 문구·429
    - `web-client-scene.md`: 장면 엔진, 정수 배율, 사람 아이콘 부위 조합
    - `web-client-parts.md`: 시트 두 높이와 끌기, 쓰던 글 기기 저장, 입력 마스크, 남은 시간
    - `web-client-rules.md`: 원칙 검사, 기준 문서 부딪침, 승인되면 바꿀 문장, 대표 결정 D-1–D-9, 용어집 제안
    - `docs/decisions/0009-web-client-spa-capacitor.md`(제안)
  - qa-reviewer 두 번 검토했다. 1차 반려 6건과 2차 경미 반려 2건을 반영했다(2차는 PM이 직접 고침).
  - `docs/README.md` 문서 표에 web-client 문서를 더했다.
- **결정(대표, 12-05)**: `web-client-rules.md` 5절. D-1 웹 세션은 API가 주는 HttpOnly 쿠키(W5, 근거 RFC 10017), 앱은 Bearer + Keychain/Keystore(D-2). D-3 초대 링크 `/i/XXXX-XXXX`. D-4 frontend.md 고침(적용). D-5 "연출 봄"은 서버 기록 + 연출 다시 보기 넣음. D-6 Cloudflare Web Analytics + 서버 이벤트 행동 지표 + 보호 규칙. D-7 아이콘은 클라이언트가 뽑고 닉네임과 함께 저장, 닉네임 짓기 중 기기 임시 저장. D-8 쓰던 글 기기 저장(로그아웃·삭제·30일에 지움). D-9 오류 수집은 웹·앱·서버 모두, 도구는 우리 API → GCP Cloud Logging·Error Reporting. 도메인 구조: API는 `api.<웹 도메인>`. ADR 0009 결정. requirements/auth.md 37행 W5로(planner 초안, PM 커밋).
- **남은 일**
  1. (끝남) 대표 결정 D-1–D-9 반영, frontend.md·requirements/auth.md 고침, ADR 0009 결정.
  2. planner: flows v3에 Q6-9(B), 연출 다시 보기, D-8 반영. designer·content-writer: "연출 다시 보기" 자리·문구.
  3. backend-dev 이슈: CORS(허용 출처, `Retry-After` 노출) + 인증 응답 `Cache-Control: no-store`. 웹 주소가 정해진 뒤.
  4. designer: system.md 8-2·8-4·6절을 flow-01·proto-yard에 맞추기(`web-client-rules.md` 3-4). 장면 480px 기둥·앱 세로 고정 확인.
  5. 용어집 제안(`web-client-rules.md` 6절): 장면 엔진, 플랫폼 어댑터, 쓰던 글, 색 테마, 사람 아이콘.
  6. 첫 PR에서 확인할 가정 목록은 각 문서의 "가정" 표시.
- **막힌 것**: 없음(남은 결정은 아래). 로드맵 18–21 줄은 main이 아니라 `docs/21-sms-limit-note` 브랜치에만 있다.
- **남은 결정**: 웹 도메인 이름(#80 선행). (측정 비컨 문제는 위 노트에서 결정됨.)
- **덤으로 본 것**: requirements/auth.md 11행 "답을 건 게스트"가 게스트 없음 결정과 어긋남(planner). web-client.md 2-2 의존 표가 `routes/`→`platform` import를 막는데 `+layout.ts`가 `platform.session`을 넘긴다고 적힘(frontend-dev, 첫 코드 PR 전).
- **다음 시작점**: 서버 몫 이슈(W5 쿠키 세션·CSRF·CORS·Cache-Control·이벤트·오류 수집, `web-client-auth.md` 8절)를 `/feature`로. 연출 봄·아이콘 저장은 #76 댓글(19·20항목).

---

## 2026-12-05 — #21 디자인: 결정 정리, 흐름·로직 명세, 기준 문서, 확정안 흐름 01 (PM, designer, planner)

브랜치 `docs/21-design-direction`(PR #25, 열림, main 병합 필요 = 대표). 이 세션은 11-21부터 12-05까지 이어졌다. **결정 원본은 `docs/design/mobile-a4.md` "대표 결정" 절들**이다(11-18, 11-21, 12-02, 12-03, 12-04 여러 묶음, 12-05 여러 묶음). 나중 결정이 앞을 덮는다. 이 노트는 요약일 뿐이고, 새 세션은 그 절들을 끝까지 읽는다.

- **한 일**
  - 마당 클릭 프로토타입 `design/current/proto-yard.html`·`.md`(기준 화면). 반영된 것:
    - 트리를 누르면 질문 시트가 열린다. 공개 전은 질문에 답하기, 공개 후는 질문별로 읽기다.
    - 구역 머리글은 3번(픽셀 아이콘 + 글자)이다.
    - 지난 시즌은 C안이고, 단체 사진 캡션은 날짜 + 이름 줄이다.
    - 강조색은 테마별(남색 = 주황, 초록 = 노랑)이다.
    - 얼굴 장식은 공개 전에 건 사람만 단다.
    - 시트는 끌어올리면 전체 화면이 되고, 손잡이를 눌러도 된다. 질문 줄은 두 줄 + "…"이다.
    - 첫 진입 말풍선은 가운데다.
    - 글자 규칙을 적용했다.
  - 기준 문서 `docs/design/system.md`:
    - 1절 글자 규칙(확정)
    - 9절 입력·안내 문구 정책(확정)
    - 그 밖 절(헤더 3종, 여백, 시트, 입력·키보드 등)은 초안이고 일부 확정이다.
    - 공통 CSS `design/current/a4-base.css`에 글자 토큰(`--t-*`, `--tx*`, `--err`)을 넣었다.
  - 비교 시안:
    - `choices-1204.html`: 1-B, 2-A, 3-C, 4-A, 5-2 확정
    - `type-1205.html`: 역할별 글자 견본
    - `type-ac-1205.html`: 제목 글꼴 A/C, A 확정
  - 흐름·로직 명세 `docs/design/flows.md` v2(planner, 1731줄)
    - 0절 상태표, 흐름 14개, 16절 ❓ 표, 17절 부딪침 목록이 있다.
    - **v2 뒤 12-05 결정은 아직 반영하지 않았다.** 반영할 것: 공개 후 읽기 범위, 계약 부딪침 A–F, 닉네임 버튼 2종, 429 짐작, 문구 정책, 초대 코드 8자리, 뒷모습, 글자 규칙 등.
  - 확정안 흐름 01 `design/current/flow-01-entry.html`·`.md`: 처음 들어오기 → 첫 답 걸기(걸 때 로그인)
    - 화면: 불러오기, 연결 끊김과 링크 오류 2종, 마당(뒷모습·말풍선 가운데·바닥 채움), 질문 시트, 글쓰기, 로그인 시트, 번호(자동 "-"), 인증번호(3:00 카운트다운, 다시 받기 0:42), 긴 제한 3종, 닉네임(무작위 얼굴, 다른 얼굴, 이름 제안 A안), 걸었어요, 코드 입구(8자리 자동 대문자·"-")
    - md에 "기존 시안과 다른 점" 표가 있고, 줄마다 결정 날짜가 붙어 있다.
  - 새 에이전트 `.claude/agents/planner.md`(기획·로직). 폴더 주인은 flows.md와 requirements/다. designer 원칙을 12-04에 맞췄다(공개 전 개수 없음, 48px, 13px).
  - origin/main을 브랜치에 병합했다(b959008). 11-18 "로그인 필수", 닉네임 전역 유일, 시즌·초대 코드·답·계정 삭제 API는 이미 main에 있었다.
  - 로드맵을 갱신했다: 12/25 범위, 늦어질 때 넘기는 순서, 15–17번 줄 추가.
  - 이슈 #76 본문을 다시 썼다: "계약 정리: 디자인 결정과 답·시즌 계약 맞추기", 14항목.
  - AGENTS.md 원칙 "가볍게"를 고쳤다: 쓰는 건 로그인 전에도 되고, 로그인은 걸 때 한다(12-04).
- **결정 (핵심만, 원문은 mobile-a4.md)**
  - 게스트는 없다. 마당 보기와 글쓰기는 로그인 없이 되고, 걸 때 문자 인증과 닉네임을 받는다(처음 한 번).
  - 닉네임 짓기 버튼은 "이 이름으로 걸기" / "이 이름으로 시작하기" 두 가지다.
  - 닉네임은 계정에 하나이고 전역 유일이다.
    - 띄어쓰기와 대소문자를 무시하고, 욕설과 사칭은 막는다.
    - 바꾼 이름은 30일 잡아 둔다.
    - 겹치면 꾸밈말 제안을 준다.
  - 공개 후 답 본문은 함께한 사람과 시즌 주인만 읽는다. 공개 전 개수와 남의 답 행은 서버가 숨긴다.
  - 나만 보기("내리기"·"보관" 대신):
    - 다이어리에는 남고, 얼굴 장식도 남는다.
    - 공개 후에 바꾸면 한마디도 숨는다. 다시 걸기가 된다.
  - 공개 후에도 걸기, 고쳐 걸기, 나만 보기가 된다. 공개일 질문은 시즌마다 하나이고, 공개일에 처음 보인다.
  - 한마디는 지우기와 숨기기만 있고, 200자다. 고치기는 없다.
  - 질문은 1–30개, 100자다. 답은 2000자다. 질문 보태기는 공개 3일 전에 닫힌다.
  - 시즌 지우기는 다른 사람이 건 답이 없을 때만 된다. 있으면 닫기만 된다. 주인이 탈퇴해도 시즌은 남는다.
  - 지난 시즌 전환은 공개일 + 2주이고 주인이 바꿀 수 있다. 다이어리에서 쓴 답은 나만 본다(공개 옵션은 1/8 전에 개발).
  - 12/25 범위는 전부 넣는다. 늦으면 이 순서로 넘긴다: 질문 보태기 → 공유 이미지 → 하늘 → 아지트·기념품 → 한마디. 공개 알림 문자는 미룬다.
  - 공개 시각은 19:00 Asia/Seoul이다. 초대 코드는 8자리다. 아이콘은 부위 조합이다.
  - 글자:
    - 제목은 간판체다(화면 26, 장면 22). 없는 글자는 Gothic A1 800이다.
    - 픽셀(Galmuri14 15)은 짧은 도장 글자에만 쓴다.
    - 본문은 16이고, 굵기는 400/700 둘이다.
  - 입력:
    - 자리표시자와 형식 도움말이 없다.
    - 제목 아래는 한 줄(믿음·가치·상황 중 하나)이다.
    - 오류는 칸 아래 한 문장이다.
  - 429는 `Retry-After` 길이로 짐작해 문구를 고른다. 계약은 바꾸지 않는다.
- **남은 일 (순서)**
  1. **흐름 02 재조립** (designer). 범위는 공개 전 마당과 답 쓰기다: 질문 시트, 글쓰기, 고쳐 걸기, 나만 보기와 다시 걸기, 걸었어요, 질문 보태기(구역 시트, 30개, 3일 전 마감), [함께한 사람], 로그인했지만 닉네임 전.
     - 방식은 흐름 01과 같다: 원본 복사, 정해진 것만 바꾼다, "기존 시안과 다른 점" 표, 결정 날짜를 근거로 단다.
     - 원본: proto-yard, final.html 2장, choices-1204 판 5(질문 다듬기)
  2. **planner: flows.md를 12-05 결정에 맞게 v3로**(위 "v2 뒤 결정" 목록). designer가 보고한 "명세 빈 곳"(flow-01-entry.md)도 채운다.
  3. content-writer: 흐름 01의 자리 문구를 정한다. 목록은 flow-01-entry.md "문구" 표에 있다. 꾸밈말 목록 100–200개도 쓴다.
  4. 다른 세션:
     - #76 계약 정리(`/feature`, 5덩어리, 대표 승인 필요)
     - #35 웹 구조 설계
  5. PM 잡일:
     - `docs/design/references.md`에 흐름 01·글자 레퍼런스를 더한다.
     - `design/tools/fonts.sh`에 GothicA1-ExtraBold를 넣는다.
     - 용어집 제안(18절): 지난 시즌, 함께한 사람, 구역, 공개일 질문, 닫힌 시즌, 색 테마 이름. "닉네임"의 화면 문구 예외("이름").
     - mvp.md·features.json 문장(개수, 문자, 다시 공유)을 고친다. features.json은 대표 승인이 필요하다.
     - PR #25 본문을 갱신한다.
  6. 나머지 흐름: 공개일·공개 후 읽기 → 시즌 만들기·관리(질문 다듬기는 #13 기준, 5-2 아래 버튼) → 아지트·기념품·다이어리·하늘 → 더보기. 흐름마다 위 방식으로 한다.
- **막힌 것**
  - 셸에서 외부 사이트로 나가는 연결이 막혀 있다(허용 도메인 설정). 웹 조사는 WebFetch로 한다.
  - `design/current/final.html` 작업 폴더 사본은 쓰지 않는다. 확정안은 흐름별 파일(flow-NN)로 대신한다.
- **다음 시작점**
  - 새 세션은 `/session-start`로 시작한다. 그다음 이 노트, `docs/design/mobile-a4.md` 대표 결정 절 끝까지, `design/current/flow-01-entry.md`(형식 견본), `design/current/proto-yard.md`, `docs/design/system.md` 1·9절 순서로 읽는다.
  - 첫 행동: designer에게 흐름 02 브리핑(`design/current/flow-02-before.html` 새로). 동시에 planner에게 flows.md v3 브리핑. 두 에이전트는 다른 파일만 고친다.
  - 대표에게 보여 주는 링크(claude.ai 아티팩트, 비공개):
    - 마당 프로토타입: https://claude.ai/artifact/9bPQZhmDguTvZwJZAm41xH (slug `459634b0-613a-4186-94a5-1cc138cf90de`, 버전 `1796460597-548a`)
    - 흐름 01: https://claude.ai/artifact/RTA2DtMpAV6BcQL2YjLyTJ (slug `c60239ac-c93d-48c4-8ae5-3f4850c29c8d`, 버전 `1796460596-0046`)
    - 흐름 명세 v2 읽기 페이지: https://claude.ai/artifact/A6DbbZmMMvCjShM6W8g5R9 (slug `499cbaca-3050-4463-b704-a338a6bcb7f0`, 버전 `1796398127-e030`). v3가 나오면 다시 올린다.
    - 시안 아틀라스(옛 시안 모음, 마당은 옛것): https://claude.ai/artifact/BLpTJbxWXXpLYWaBhTcjy5
  - 아티팩트 올리는 법: 시안 html의 `</title>` 뒤에 두 가지를 넣은 index.html을 `publish_files`로 같은 slug에 올린다. 그때 `base_version`은 위 버전이다.
    - Google Fonts 링크(Black Han Sans, Gothic A1)
    - Galmuri14·Galmuri11 woff2 하위 집합(`pyftsubset ~/.fonts/Galmuri14.ttf --text-file=<시안 글자> --flavor=woff2`, base64 `@font-face`)
  - 글꼴은 `design/tools/fonts.sh`로 `~/.fonts`에 받는다.
  - 점검은 `python design/tools/check.py <파일> --shots /tmp/shots`로 하고, 커밋 전에 PM이 직접 본다(designer 보고만 믿지 않는다).
  - 대표 피드백 습관:
    - 원본에서 정하지 않은 세부를 바꾸면 싫어한다.
    - 추천은 근거와 반대안을 같은 기준으로 비교해서 낸다(확증편향 주의).
    - 화면은 이미지로 보여 준다.

## 2026-12-02 — #70 QA 통과, PR (PM)

- **한 일**: `/feature` 전 과정 + db-reviewer 두 번(첫 실사용). 계약 eaa1738·4e0f1c2(대표 승인) → 인수 테스트(8e104e2·80bae7c·83799fc) → 설계 메모 → db-reviewer 3a(고칠 것: 안전 검사 두 조건) → 구현(7fa98c4·29e542d·701e379) → db-reviewer 3c 승인 → QA 통과(pytest 3682, 0008 손 확인, 뮤턴트 126개 중 비동등 생존 없음) → 권고 반영(82dfe88·8207700, pytest 3685).
- **결정과 이유**
  - 대표: 게스트 흔적을 열까지 지운다. `features.json` `guest-claim` 항목은 대표 허락으로 PM이 지움(만들 일이 없어짐).
  - PM: 0008 안전 검사는 `user_id IS NULL` 또는 `guest_token IS NOT NULL`이면 아무것도 바꾸지 않고 멈춘다(값을 몰래 지우지 않음).
  - db-reviewer: 인덱스 R1(seasons `(owner_user_id, created_at DESC, id)`)·R2(부분 UNIQUE → 제약, `ix_answers_question_id` 삭제)를 0008에 묶음. 잠금은 seasons → answers, `lock_timeout` 5초.
- **남은 일**: 대표 PR 머지(`acceptance-change` 라벨). 배포는 0008 Job → 새 코드 순서, 그 사이 몇 초 답 쓰기 실패(무중단 아님). #72(계정 삭제 잠금 수), #74(부하 테스트 출력), #67·#68(DB 기계 검사).
- **막힌 것**: 없음
- **다음 시작점**: 로드맵 다음 항목 또는 #67·#68.

## 2026-12-02 — #70 구현: 게스트 답 지우기, 마이그레이션 0008 (backend-dev)

- **한 일**: 계약 eaa1738·4e0f1c2 구현, 인수 테스트(8e104e2, 80bae7c, 83799fc) 수정 없이 통과(pytest 3682, `/tmp/70-impl-pytest.txt`). `server/migrations/versions/0008_drop_guest_answers.py`, 모델(`Answer.user_id` NOT NULL, `guest_token` 삭제, UNIQUE 제약, 시즌 인덱스 `(owner_user_id, created_at DESC, id)`), `app/services/accounts.py`(`claim_guest`) 삭제, `ON CONFLICT (question_id, user_id)` 술어 없이, NULL 분기 정리. 단위 테스트 게스트 행 → 계정 행, 0008 오류 문구·순서 테스트(`tests/unit/test_migration_0008_internals.py`). overview, `docs/ops/deploy.md` 되돌리기, AGENTS.md, backend-dev 정의, testing.md.
- **결정과 이유**: db-reviewer F1·L1·L2 반영. 0008은 `SET LOCAL lock_timeout = '5s'` → `LOCK TABLE seasons, answers`(앱과 같은 순서) → 한 번 훑어 `user_id` NULL·`guest_token` 있음을 세고, 하나라도 있으면 조건별 행 수만 담아 실패(잃는 값 없음). 배포는 0008 먼저 → 새 코드, 되돌릴 때 코드 먼저 → downgrade(새 `ON CONFLICT`는 0007에서 arbiter를 못 찾는다).
- **남은 일**: db-reviewer 3c, qa-reviewer 검수. PM: `features.json`의 `guest-claim` 설명·단계, `docs/product/roadmap.md` 4번 행, `requirements/auth.md:42`·`guest-answer.md:35`의 `claim_guest` 문장.
- **막힌 것**: 없음.
- **다음 시작점**: `server/migrations/versions/0008_drop_guest_answers.py`, `server/app/services/answering.py` `create_answer`.

---

## 2026-12-02 — #69 구현 (backend-dev)

- **한 일**: 계약 9a9511f·19bcb0a 구현, 인수 테스트(c7811e1, 5ede6ec, 8060461) 수정 없이 통과(pytest 3579). `GET /invites/{code}/tree` → `/summary`(옛 경로 404), `answering.read_tree` → `read_summary`. `answers.list_answers`·`count_answers`·`Viewer`, `answering.is_participant` 삭제, 쓰던 단위 테스트 정리. overview, server README 갱신.
- **결정과 이유**: `read_summary` 결과 클래스는 공개 이름 `SummaryResult`(PM이 계약에 올림, 1412859). 라우트의 `_summary_body(result: service.SummaryResult)`가 타입 검사를 받는다. 안쪽 클래스(`_SeasonSummary` 등)는 `_` 그대로. DB·SQL 변경 없음.
- **남은 일**: qa-reviewer 검수. 부하 테스트는 PM이 #44 merge(5720a02)로 `/summary` + 답 목록으로 바꿨고, 참여자 5명 로컬 실행으로 확인. glossary `Viewer` 행은 #70에서.
- **막힌 것**: 없음.
- **다음 시작점**: `server/app/services/answering.py` `read_summary`, `server/app/api/answers.py` `summary`.

---

## 2026-12-02 — #44 db-reviewer F1: 시즌 목록 답 수 쿼리 모양 (backend-dev)

- **한 일**: `server/app/services/seasons.py` `_tally_rows`를 `LEFT JOIN answers … GROUP BY`에서 질문마다 상관 스칼라 서브쿼리 `count(*)`로 바꿨다. 문장 수·결과 같음(답 48.7만 행 데이터에서 시즌 3000개 전체 결과 EXCEPT 양방향 0행). 단위 테스트 2개(`tests/unit/test_seasons_internals.py`: SQL 모양, 시즌별 합·질문 없는 시즌 0). overview "목록 페이지 나누기"에 한 줄.
- **결정과 이유**: 시즌 50개 IN에서 플래너가 answers 전체 Seq Scan + Hash Join을 골라 약 96ms(15.7k buf). 인덱스로는 VM이 비면 다시 Seq Scan이라 쿼리 모양으로 막는다. 바꾼 뒤 2.9ms(1.5k buf), VM이 비어도 질문마다 Bitmap으로 약 11ms. `answering._tally`(한 시즌)는 그대로.
- **남은 일**: 인덱스 권고 R1·R2는 #70 마이그레이션에서(`/tmp/dbr44-report.md`).
- **막힌 것**: 없음
- **다음 시작점**: QA 재확인 후 대표 머지.

## 2026-12-02 — #44 QA 통과, PR (PM)

- **한 일**: `/feature` 전 과정. 요구사항 `requirements/list-pagination.md`(대표 확정) → 계약 4c94ce2, 명확화 e8263c9, 공개 이름 88293d6 → 인수 테스트(test-designer, ef42d83, aae4190, eda5f2b) → 설계 메모 → 구현(backend-dev, 1732967, a06004b) → main(#47·#45) merge 1d50681 → 테스트 보강 104d96b(#47 테스트를 새 트리 모양으로, mutmut 비동등 생존 2개 막기) → QA 통과(pytest 3621, 경쟁 3회, 수동 뮤턴트 8/8, mutmut 생존은 모두 동등).
- **결정과 이유**
  - 대표: 내 시즌 목록 기본 20·최대 50. 트리는 본문 없는 요약, 답은 `GET /invites/{code}/answers`(기본 50·최대 100, 질문으로 거르기).
  - PM: 커서는 서명하지 않는다(위치만 담아 고쳐도 남의 항목이 안 나옴, 비밀 키를 늘리지 않음). 두 목록이 같은 커서 형식. 마이그레이션 0008(복합 인덱스) 없음 — 시즌·답 상한이 작아 기존 인덱스로 충분.
- **중단 기록**: 환경 재시작으로 구현 중(mutmut)·QA 중 두 번 에이전트가 끊겼다. 결과 파일(/tmp)로 이어서 마무리. 긴 명령은 Bash `run_in_background`로.
- **남은 일**: 대표 PR 머지(`acceptance-change` 라벨 필요). 운영 규모가 커지면 `seasons(owner_user_id, created_at DESC, id)` 인덱스. 선택: `limit+1` LIMIT 확인 테스트, 1000명 참여자 테스트. 정리 후보: `answers.list_answers`·`count_answers`, `answering.is_participant`, `seasons.view_of`·`newest_first`. `/tree` 이름 바꾸기는 따로.
- **막힌 것**: 없음
- **다음 시작점**: 로드맵 다음 항목.

## 2026-12-02 — #39 rebase와 대표 확인 반영: QA 3차 통과, PR #58 갱신 (PM)

- **한 일**: PR #58이 main과 충돌(#45·#47 머지)해 main 18d2fce 위로 rebase(충돌은 progress.md뿐, 노트 모두 보존). 전체 pytest 3103. 대표 결정 반영 → 범위 문장(6e19676, 791806d) → 인수 테스트(141f3d5, 2fdf631) → QA 2차·3차 통과. 후속 이슈 #63. PR에 `acceptance-change` 라벨(대표 승인으로 PM이 붙임).
- **결정과 이유**(대표, 2026-12-01·02)
  - 계약 등급은 명확화로 확정(삭제 뒤 틀린 확인의 실패 1번 기록은 새 시도의 기록).
  - #45 `lock_timeout`과의 관계: `server-foundation.md`에 범위 문장. 동시성의 "`503` 아님"은 교착에 대한 것이고, 교착은 어떤 오류로 끊기든 예외가 아니다. 순환 없이 시간 제한보다 오래 쥔 경우만 `503` 예외.
  - 그 문장의 인수 테스트는 계약 밖 내부 동작(계정 행 잠금)에 기대지 않게 `otps` 표 잠금으로 확인(QA 권고 채택). 잠금 순서는 단위·경합 테스트가 지킨다.
  - QA 낮음 권고(남의 번호로 틀린 확인 시 대기·시간 차이)는 #63으로.
- **확인 결과**: #45와 맞물림 이상 없음(교착 감지 1초 < lock_timeout 3초, 뮤턴트 3개 모두 잡힘). 7행 노트의 "#51 머지 뒤 영향 확인"은 끝남.
- **QA 3차 권고(낮음, 반영 안 함)**: 범위 문장을 "경쟁(교착·제약 충돌 포함) 때문에"로 넓히기 — 뜻이 넓어지므로 대표 확인 필요. `lock_timeout < deadlock_timeout` 설정으로 경합 테스트 한 판. verify가 중간 커밋하게 바뀌면 "503 뒤 세션 행 불변" 테스트.
- **남은 일**: 대표 리뷰·머지(CI 결과 확인).
- **막힌 것**: 없음
- **다음 시작점**: PR #58 머지 뒤 `/session-start`.

## 2026-12-01 — #53 배포 준비: 대표 확인 반영, PR #54 머지 대기 (PM)

- **대표 결정(2026-12-01, 채팅)**: Cloud SQL `db-g1-small`, `DB_POOL_SIZE` 4 / `DB_MAX_OVERFLOW` 4 / 최대 인스턴스 3. 예산 알림 월 6만 원(처음 3만 원으로 정했다가, g1-small 예상 월 $36–40을 보고 올림). 운영 키셋은 절차서 스니펫으로 하고, 두 안전장치(Secret이 있으면 멈춤, 파일 없이 바로 Secret Manager)를 넣음. 정식 CLI는 만들지 않고 이슈도 만들지 않음(키 교체가 필요해질 때 교체 도구를 이슈로). 후속: #44에 부하 결과 코멘트, 솔라피 발송기 #64, 운영 사양 부하 테스트 #65(`blocked`: GCP 준비 뒤).
- **CI**: 89ed602에서 전부 통과(`image` job 포함). 로컬 docker는 이 세션 환경에서 불가.
- **한 일**: 브랜치 `chore/53-deploy-prep`. 5c54e72에서 시작했다. PR 뒤 main에 #45(풀 설정)·#47(발송기)이 머지돼 18d2fce 위로 rebase했다(progress.md 충돌만, 두 노트 모두 남김). Dockerfile `HEALTHCHECK`, CI `image` job(hadolint → build → uid 10001 → `/health` 200 → healthy → gcpkms import), `tink[gcpkms]`, deploy.yml(빌드·푸시 → 마이그레이션 Job `--wait` → 배포 → `--to-latest`, 변수 확인 단계), `server/loadtest/`(seed, reveal_burst), `docs/ops/deploy.md`, `docs/ops/loadtest.md`. GCP 자원은 만들지 않음. ruff·mypy(loadtest 포함)·마이그레이션 왕복·pytest 2460 통과.
- **결정과 이유**
  - 대표(비행 중 지시): 이 세션은 Docker Hub·ghcr.io가 막혀 이미지를 못 받음 → 다시 시도하지 않고 hadolint + CI 이미지 빌드로 대신 확인. 못 한 확인은 PR 본문에.
  - PM: KMS 경로는 계약(`server-foundation.md`)과 `keys.py`에 이미 있음 → extra만 추가, 계약 변경 없음, 대표 질문 없음.
  - PM: 운영 키셋 생성 CLI는 계약 밖이라 만들지 않고, 절차서에 스니펫으로(로컬 KEK로 확인). 정식 CLI가 필요하면 계약 변경(대표).
  - PM: 부하 도구는 locust 대신 asyncio + httpx(같은 순간 동시 시작, 새 의존성 없음).
  - QA 1차 반려(절차서), 2차 반려(비공개 레포 clone → `gh repo clone`), 3차 통과: 첫 배포 순서 하나로, Cloud Shell·`--platform linux/amd64`·configure-docker, 되돌리기 뒤 `--to-latest`(워크플로에도), 풀 계산에 배포 중 겹침·예약 연결(rebase 뒤 `DB_*` 설정으로 다시 계산).
- **부하 테스트(로컬)**: 200명 동시. 1차(5c54e72): 시즌의 답 보기 p50 5.6s, 5xx 0. 2차(18d2fce, 풀 대기 5초): p50 4.5s / p95 7.7s, 풀 대기 시간 초과 503이 1건. 병목은 응답 554KB(CPU). 절차서 풀 권장값은 g1-small P4/O4/N3, f1-micro P3/O5/N1(계산값, 운영 사양에서 다시 잼).
- **남은 일**: 대표가 PR 머지, 그 뒤 deploy.md 1–10단계. 후속은 대표 결정대로 이슈·코멘트로 올림(위). actionlint는 이 세션에서 실행 권한이 거부돼 못 돌림.
- **막힌 것**: 없음
- **다음 시작점**: PR #54 머지 뒤 `docs/ops/deploy.md` 1단계(대표). 에이전트는 10단계 4번 확인.
## 2026-11-20 — #39 로그인 확인 ↔ 계정 삭제 교착: QA 통과, PR 대기 (PM)

- **한 일**: `/feature` 전 과정, 대표 부재(비행 중) 세션. main(5c54e72)에서 `fix/39-verify-delete-deadlock`. 계약 명확화(dff791a → 96dd6a3 → a8206f6) → 인수 테스트(test-designer, a220221, 153fa42, 5bbc90f) → 설계 메모(backend-dev, PM 승인, PR 본문) → 구현(a60dd49) → QA 1차 통과. pytest 2473, 경합 테스트 5회 503 0건.
- **결정과 이유**
  - PM(등급 판단): 명확화. 새 입력·출력·오류 없음, 기존 동시성 문장들의 "503이 아니다"와의 모순 해소. 대표 검토 때 이의가 있으면 PR에서.
  - PM(계약): 한 번호의 유효한 인증번호는 하나뿐이라 "확인 200 + 삭제 204"는 없다(96dd6a3). 삭제 뒤에 끝난 확인 실패는 새 시도처럼 실패 수로 센다 → `auth_phone_states`에 실패 1번이 남을 수 있음(a8206f6). 삭제 400도 실패를 센다(교착을 400으로 바꾸지 않음).
  - backend-dev(설계): verify가 RETR 전에 계정 행 `FOR KEY SHARE`. 전 경로 RETR 먼저 안은 기각.
- **QA 권고(낮음)**: 실패 확인 반복으로 남의 계정 행에 KEY SHARE가 짧게 걸려 본인 닉네임·삭제가 밀리초 밀림(시간 차이로만 드러남), 경합 인수 테스트의 실패 수 표본은 순서에 따라 공허 통과 가능(단위 (c)가 보완), mutmut는 시간상 생략(수동 뮤턴트 5개 중 등가 1·기존 테스트가 잡는 1 외 모두 잡음).
- **남은 일**: 대표가 PR 리뷰·머지(`acceptance-change` 라벨 필요: CI가 `server/tests/acceptance/` 변경을 막는다. 새 파일 추가만, 기존 테스트 수정 없음). 앱 `lock_timeout` 부재는 PR #51(#45)과 맞물림 — #51 머지 뒤 이 경로에 영향 없는지 확인.
- **막힌 것**: 없음
- **다음 시작점**: PR 머지 뒤 `/session-start`. 후보: #30 카카오 로그인, #53 배포 준비.

## 2026-11-20 — #39 로그인 확인 ↔ 계정 삭제 교착: 구현 (backend-dev)

- **한 일**: 브랜치 `fix/39-verify-delete-deadlock`. 설계 메모 PM 승인 뒤 구현(a60dd49). `verify_otp`가 번호 잠금(RETR) 전에 `phone_hash`로 계정 행을 `FOR KEY SHARE`로 잡고, 그 id를 세션 INSERT에 다시 쓴다(`server/app/services/auth.py` `_lock_account_for_phone`, `_user_for_phone(locked=...)`). 잠금 순서 문서에서 예외 문장을 지움(`server/README.md`, `app/api/common.py`, `app/services/account_delete.py` 머리말, `overview.md` 인증·계정 삭제 동시성). 단위 테스트 `server/tests/unit/test_auth_lock_order.py` 5개: 문장 순서·쿼리 수, 삭제가 계정 행을 쥔 동안 확인이 RETR 없이 기다림(A 경로), 기다리는 동안 삭제가 커밋되면 `Rejected`와 연속 실패 수 1(B 경로). 5개 모두 옛 구현에서는 실패(교착 감지)한다.
- **결정과 이유**
  - 해결안: verify가 계정 행을 먼저 잡는다(메모 2절). 대안 "전 경로를 RETR 먼저로"는 전역 잠금 순서를 뒤집고 `/me/delete/otp`까지 바꿔야 해서 기각. 세션 INSERT 직전에 잠그는 안과 FK 지연은 순서가 그대로라 기각.
  - 쿼리 수: 성공(기존 계정 6, 새 계정 7)은 그대로, `400`/`429`는 +1. 새 쿼리 EXPLAIN은 `uq_users_phone_hash` Index Scan + LockRows.
  - 새 공개 이름, 테이블, 마이그레이션은 없다. ADR 0008 구조 이동(#46)과 섞지 않고 지금 위치를 유지했다.
  - 남는 이론상 구간(사전 조회 때 계정이 없다가 RETR을 기다리는 사이 생긴 경우)은 `_user_for_phone` 주석에 적었다. 계약의 경합에서는 도달하지 않는다.
- **결과**: ruff check/format 통과. 마이그레이션 왕복과 `alembic check` 통과("No new upgrade operations detected."). 경합 인수 테스트 5회 반복 503 0건(`/tmp/be39-race.txt`). 전체 pytest 2473개 통과(`/tmp/be39-full.txt`). `git diff 153fa42 -- server/tests/acceptance/` 비어 있음. 새 모듈과 mutmut 설정 변경이 없어 mutmut은 생략.
- **막힌 것**: (5bbc90f에서 해결됨) `mypy`(그리고 `mypy . --exclude mutants`)가 인수 테스트 한 곳에서 실패했다. `server/tests/acceptance/test_account_delete_verify_race.py:149` `setup_account`에 반환 타입이 없다(`no-untyped-def`, a220221에서 들어옴). 인수 테스트라 손대지 않았고 test-designer 몫이다. 다른 파일은 통과.
- **남은 일**: test-designer가 위 mypy 한 줄을 고친다 → QA 검수 → PR(`Closes #39`). 기존부터 있던 차이: 앱 코드에 `lock_timeout` 설정이 없다(`backend.md` 5절). 별도 이슈를 권한다.
- **다음 시작점**: `server/app/services/auth.py` `verify_otp`, `server/tests/unit/test_auth_lock_order.py`
## 2026-11-20 — #55 로그 검사: 정수로 남긴 인증번호(앞자리 0 포함) 잡기: QA 통과, PR 대기 (PM)

- **한 일**: test-designer가 `server/tests/acceptance/support_log_leaks.py`(새)와 자기 검증 `test_log_leak_check.py`(새, 60개)를 씀(49ab2a9, QA 권고 반영 5f5403c). 기존 문자열 검사 뒤에 정수 검사 한 줄씩: `test_auth_leaks.py`, `test_account_delete_leaks.py`, `test_auth_sms_failure.py`, `test_global_errors.py`(`support_errors.assert_one_app_line`에 선택 인자 `codes=`). 기존 검사는 그대로.
- **결정과 이유**
  - 구조 검사: `args`, 표준이 아닌 `__dict__` 키(`extra=`), 문자열이 아닌 `msg`, `exc_info[1].args`를 재귀로 훑어 bool이 아닌 `int`가 `int(code)`와 같으면 누출. 정수 비교라 시각 필드 숫자와 우연히 겹치지 않는다. 표준 속성 목록은 빈 LogRecord에서 계산.
  - 메시지 검사: `int(code)`가 5자리(코드 010000–099999)일 때만 `getMessage()`에서 영숫자 경계 정확 일치. 4자리 이하는 상태 코드·`LIMIT 1` 등 오탐이 많아 검사하지 않음(한계, 테스트로 고정). 영숫자 경계는 sqlalchemy hex·주소 속 우연 일치를 없애려고(QA 권고). 한글이 붙은 `코드12345`는 잡힘.
  - httpx 테스트 클라이언트 로그의 상태 코드 정수(코드 `000200` 등, 코드당 약 6e-6)는 그대로 둠. 위치만 빼려면 httpx 내부 형식에 기대야 해서.
- **결과**: 앱에 앞자리 0 코드를 고정하고 정수로 남긴 변형(`extra`, `%d`, f-string, 중첩)을 새 검사가 모두 잡음(QA). 망가뜨린 검사 변형 18종 모두 자기 검증에 걸림. PM이 #48 수정(PR #56)을 얹은 사본에서 인증 누출 테스트 200회·삭제 누출 테스트 50회 실패 0. main만으로는 #48 오탐(시각 필드)이 그대로라 반복 실패가 났다(9/200, 3/50, 모두 옛 문자열 검사 줄). 전체 pytest 3132 통과(직렬). qa-reviewer 통과(1차 + 수정분 재검수).
- **남은 일**: 대표가 `acceptance-change` 라벨을 붙이고 머지. #56을 먼저 머지하길 권함(그 전엔 이 테스트들이 #48 오탐으로 가끔 실패). 사본에서 #56 커밋이 충돌 없이 얹힘(`progress.md` 맨 위만 겹침 → 나중 머지 쪽 rebase). 남는 한계: 코드 000000–009999를 메시지에 미리 포맷해 남기는 경우(args/extra 정수는 잡음), 연쇄 예외(`__cause__`)·예외 속성 안의 정수. QA 권고(낮음): `코드{}`/`{}번` 템플릿을 ASCII `ids=`로 자기 검증에 고정.
- **막힌 것**: 없음. 이 환경에 `pytest-xdist`가 없어 전체 테스트는 직렬.
- **다음 시작점**: 머지 뒤 `/session-start`.

## 2026-11-20 — #48 로그 검사 오탐 수정: QA 통과, PR 대기 (PM)

- **한 일**: test-designer가 `server/tests/acceptance/test_auth_leaks.py`의 `record_text()`를 고침(4508d91). `repr(record.__dict__)`에서 표준 숫자 메타 6개(`created`, `msecs`, `relativeCreated`, `thread`, `process`, `lineno`)만 빼고 나머지(메시지, `args`, `extra`, `exc_text`, `stack_info`, 문자열 메타)는 그대로 검사. `record_text` 자기 검증 테스트 6개(hypothesis) 추가. `test_auth_sms_failure.py`, `test_account_delete_leaks.py`도 같은 함수를 쓰므로 함께 고쳐짐.
- **결정과 이유**: 제외는 키 이름으로만. 표준 속성 이름은 `extra=`로 넘길 수 없어(`makeRecord` KeyError) 추가 필드가 제외 목록에 걸려 빠질 일이 없다. `levelno`는 두 자리라 제외하지 않음(목록 최소).
- **결과**: 200회 반복 FAIL 0(인증번호 600개 모두 다름), QA 50회 반복 FAIL 0, 전체 pytest 2466 통과(직렬), 앱에 인증번호 로그를 임시로 넣은 변형(메시지·`extra` 정수) 모두 잡힘. qa-reviewer 통과.
- **남은 일**: 대표가 PR에 `acceptance-change` 라벨을 붙이고 머지. 후속 #55(앞자리 0인 인증번호를 정수로 로그에 남기는 변형, 기존부터 있던 한계, 낮음).
- **막힌 것**: 없음. 참고: 이 환경에 `pytest-xdist`가 없어 전체 테스트는 직렬(약 8분 30초).
- **다음 시작점**: 머지 뒤 `/session-start`.
## 2026-11-20 — #52 닉네임 경쟁(같은 새 닉네임) 인수 테스트: QA 통과, PR 대기 (PM)

- **한 일**: test-designer가 `server/tests/acceptance/test_nickname_race_same_new_nickname.py`를 새로 씀(e140ae5, fa2f8ac, QA 권고 반영 3a8f8bc). 옛 닉네임이 다른 두 계정이 같은 새 닉네임 키를 요청하고, 먼저 간 쪽을 `users` AFTER UPDATE 임시 트리거 + 테스트 advisory lock(`0x527E5752, 52`)으로 커밋 전에 붙잡은 채 다른 쪽을 보낸다. 겹침은 `pg_locks`/`pg_blocking_pids`로 확인. 결과 200 하나 + `409 nickname_taken`, 503 없음, 키 행 하나. 같은 값/다른 표기(전각)·A/B 대칭 4가지 + 잔재 확인.
- **결정과 이유**: 앱 구현 대신 DB 수준(트리거)으로 붙잡아 계약 밖 내부 구조를 가정하지 않음. 먼저 UPDATE한 쪽을 200으로 단언(이미 UNIQUE 인덱스 항목을 잡고 있어 계약의 "정확히 하나 200"을 만족하는 유일한 현실적 결과, QA 동의). 잠금을 놓기 전 second가 Lock 대기 중이거나 이미 409면 겹침 성립으로 받음(QA R3).
- **결과**: main에서 통과(30회×2 FAIL 0). PM이 PR #51(#45, 닉네임 키별 잠금) 코드 사본에서 통과, 그 사본의 `set_nickname`을 옛 `nickname_key`로 잠그게 바꾼 변형에서 경쟁 테스트 4개 모두 실패(5회 연속, second 503 IntegrityError). QA가 main에서 잠금을 지운 변형도 실패 확인. 전체 pytest 2465 통과(직렬). qa-reviewer 통과(1차 + 수정분 재검수).
- **남은 일**: 대표가 `acceptance-change` 라벨을 붙이고 머지. #51과 순서 무관(이 테스트는 둘 다에서 통과). #48 PR(#56)과 `progress.md` 맨 위가 겹치므로 나중 머지 쪽을 rebase.
- **막힌 것**: 없음. 이 환경에 `pytest-xdist`가 없어 `-n auto`는 못 돌림.
- **다음 시작점**: 머지 뒤 `/session-start`.

## 2026-11-19 — #44 목록 페이지 나누기·트리 요약 구현 (backend-dev, 브랜치 `feat/44-list-pagination`)

- **한 일**: 계약(4c94ce2, e8263c9, 88293d6) 구현, 인수 테스트(ef42d83, aae4190, eda5f2b) 수정 없이 통과(pytest 2987). `GET /seasons` keyset 페이지, `GET /invites/{code}/tree` 요약, `GET /invites/{code}/answers` 새 답 목록, `POST /invites/{code}/answers` 검사 SELECT 하나로. `server/app/api/common.py` `read_page`·`encode_cursor`. 단위 테스트 `server/tests/unit/test_paging_internals.py`. overview "목록 페이지 나누기 (#44)".
- **결정과 이유**
  - PM 승인 설계 메모(`/feature` 3a): 인증 2문장은 그대로, 데이터 쿼리를 합쳐 상한을 맞춘다. 쿼리 수 seasons 4(빈 목록 3), tree 5(볼 수 없는 계정 4), answers 5(4), POST 7.
  - 커서: 서명 없음, 마이크로초 8바이트 + UUID 16바이트 base64url 32글자, 두 엔드포인트 공통.
  - 마이그레이션 0008 없음: 시즌당 답 1000·계정당 하루 시즌 20 상한으로 기존 인덱스로 충분. `test_account_delete_migration.py`가 head를 0007로 고정한 것도 이유.
  - 공개 전 답 목록은 본문 열을 `CASE WHEN user_id = 나`로 감싸 한 문장(기존 `list_answers`는 2문장).
  - POST 검사 문장은 advisory lock 뒤 시작하는 한 스냅샷. 잠금 순서(계정 행 → RETA → 계정 행 FOR SHARE → 데이터 행)는 그대로.
- **남은 일**: qa-reviewer 검수. 정리 후보(이제 API가 안 씀): `app.services.answers.list_answers`·`count_answers`(기반 계약), `answering.is_participant`, `seasons.view_of`·`newest_first`. 기존 한 열 인덱스와 복합 인덱스는 운영 규모가 커지면.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/answering.py`(`_tally`, `_participants`, `list_answer_page`, `create_answer`), `server/app/api/common.py`


## 2026-11-19 — #45 QA 통과, PR (PM)

- **한 일**: `/feature` 전 과정. 계약 fd9b421(대표 승인 — 동작 변경), 명확화 7bec7ff → 인수 테스트(test-designer, f8c8b08..2a00cf7) → 설계 메모 → 구현(backend-dev, ee70514..25bf438) → QA 1차 통과(pytest 2787, 동시성 3회 반복 흔들림 없음, 수동 뮤턴트 11/11, mutmut 생존은 모두 동등).
- **결정과 이유**
  - 대표: 기본값 임시(풀 5+10, 풀 대기 5초, 잠금 3초, 문장 10초), 잘못된 값은 기본값으로 덮지 않고 DB 준비 안 됨.
  - PM(명확화): 환경 변수는 앞뒤 ASCII 공백류 4개만 지우고 ASCII 숫자만, 인자는 파이썬 int만, 틀린 값이 몇 개든 경고 한 줄.
  - PM(설계): 닉네임 잠금은 새 `nickname_key` 해시 키, 잠금 키는 sha256 앞 4바이트, 해시 함수는 모듈별 private, `NICKNAME_LOCK_KEY` 삭제.
- **남은 일**: 대표 PR 머지(`acceptance-change` 라벨 필요 — 기존 인수 테스트는 그대로, 새 파일만 추가. CI 보호 규칙은 추가도 변경으로 본다). 운영 값은 로드맵 7 부하 테스트. 후속 이슈: 옛 키로 잠그는 회귀를 인수 수준에서 잡는 닉네임 경쟁 테스트(QA 권고).
- **막힌 것**: 없음
- **다음 시작점**: #44(`/home/claude/wt-44`, 구현 중).

## 2026-11-19 — #45 DB 풀·시간 제한, 잠금 키 해시 구현 (backend-dev, 브랜치 `chore/45-db-pool-timeouts`)

- **한 일**: 계약 `server-foundation.md`(fd9b421, 7bec7ff)을 구현했다. 인수 테스트(f8c8b08, e93bbaa, e7cba72, 2a00cf7)는 고치지 않고 통과했다.
  - `server/app/config.py`: `DatabaseSettings` 추가. `DB_` 접두어, StrictInt와 범위 검사, 따로 만든 env 소스(`_DbEnvSource`)가 공백류 4개를 지우고 ASCII 숫자만 받는다.
  - `server/app/db/session.py`: `create_engine(url, settings)`가 풀 설정을 쓰고, asyncpg `server_settings`로 `lock_timeout`·`statement_timeout`을 건다.
  - `server/app/main.py`: 설정이 틀리면 엔진이 없고, 변수 이름만 담은 WARNING 1줄을 남긴다.
  - 잠금 키: `answering.season_lock_key`와 `seasons.lock_key`를 SHA-256 앞 4바이트로 바꿨다. 닉네임은 전역 키 대신 `nickname_key` 해시 키를 쓴다(`NICKNAME_LOCK_KEY` 삭제).
  - 단위 테스트 추가: `server/tests/unit/test_db_settings_internals.py`, `server/tests/unit/test_lock_keys_internals.py`.
  - 문서: overview, README, `.env.example`, backend.md 9절.
- **결정과 이유**
  - 시간 제한은 `connect` 이벤트의 SET 대신 `server_settings`로 건다. 연결을 열 때 왕복이 하나 더 생기지 않는다. PgBouncer transaction 모드를 쓰게 되면 역할 설정이나 `SET LOCAL`로 바꿔야 한다.
  - 닉네임은 UNIQUE + savepoint 방식을 쓰지 않는다. 동시 맞바꾸기에서 교착이 나 503이 되기 때문이다.
  - 시간 초과 → 503은 기존 `in_transaction`의 `except Exception`으로 충분해서 새 코드를 넣지 않았다.
- **남은 일**:
  - qa-reviewer 검수.
  - 운영 값은 로드맵 7 부하 테스트와 함께 정한다.
  - 범위 밖: `idle_in_transaction_session_timeout`, 전역 예외 처리기, #47 로그 등급.
  - 배포 중 옛 인스턴스와 새 인스턴스가 같이 돌면 잠금 키가 달라 몇 초 동안 상호 배제가 깨질 수 있다. 출시 전이라 영향이 없다.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/config.py`, `server/app/db/session.py`, `server/app/services/nicknames.py`

## 2026-11-19 — #47 QA 통과, PR (PM)

- **한 일**: `/feature` 전 과정. 계약 15e70b4(대표 승인 — 동작 변경), 명확화 605eeba·4818b2e → 인수 테스트(test-designer, c2a577a..64cf2c1) → 설계 메모(`log_failure` 공개 이름을 계약에 올림) → 구현(backend-dev, 1fd8c8e..0b1e9ac) → QA 1차 통과(pytest 2763, 수동 뮤턴트 6개 중 5 잡음, 1 동등). `features.json`에는 이 항목 없음.
- **결정과 이유**
  - 대표: 발송기 없음 503은 문자를 보내는 두 엔드포인트만(`/auth/*` 전체 아님 — 로그인 확인·로그아웃·내 정보까지 막을 이유 없음).
  - PM(명확화): `SMS_SENDER`는 앞뒤 ASCII 공백류 4개만 지우고 ASCII 대소문자 무시. 503은 429보다도 먼저. 예외는 앱 밖으로 다시 올리지 않는다(uvicorn 트레이스백에 예외 메시지가 남지 않게). naive 시계 ERROR, `/health/db` 실패도 분류 규칙.
- **남은 일**: 대표 PR 머지(`acceptance-change` 라벨). 솔라피 연결 전까지 운영에서 문자 로그인 503(의도). 로드맵 9에서 `app` 로거 ERROR 집계. #48(flaky 로그 검사).
- **막힌 것**: 없음
- **다음 시작점**: #45(`/home/claude/wt-45`, 구현 중), #44(`/home/claude/wt-44`, 인수 테스트 중).

## 2026-11-19 — #47 문자 발송기 명시와 전역 예외 처리 구현 (backend-dev, 브랜치 `feat/47-sms-sender-errors`)

- **한 일**: 계약 15e70b4·605eeba·4818b2e를 구현했다. 인수 테스트(c2a577a..64cf2c1)는 수정하지 않고 통과한다. `git diff 64cf2c1 -- server/tests/acceptance/`가 비어 있다.
  - `server/app/main.py`: lifespan에서 `_sms_sender_from_env()`로 발송기를 고른다. 전역 예외는 순수 ASGI 미들웨어 `_CatchAll`이 처리한다. `/health/db` 실패도 `log_failure`로 기록한다.
  - `server/app/api/common.py`: 공개 이름 `log_failure` 추가.
  - `server/app/api/auth.py`, `server/app/api/account_delete.py`: `sms_sender: SmsSender | None`. 문자를 보내는 엔드포인트는 맨 앞에서 503.
  - 단위 테스트: `server/tests/unit/test_main_and_sms_internals.py`.
  - 문서: overview, `server/README.md`, `server/.env.example`.
  - pytest 2763 통과.
- **결정과 이유**
  - 발송기 없음은 deps의 `sms_sender=None` 하나로 표현한다. 상태를 한 곳에만 두고, mypy가 보내기 전에 걸러 내도록 강제하기 위해서다.
  - `SMS_SENDER` 비교는 `strip(" \t\n\r")`, `isascii()`, `lower()`다. `casefold()`와 기본 `strip()`은 계약과 어긋난다.
  - Starlette `exception_handler(Exception)`를 쓰지 않는다. `ServerErrorMiddleware`가 응답 뒤 예외를 다시 올린다. 그래서 `ServerErrorMiddleware` 안쪽, `ExceptionMiddleware` 바깥에 순수 ASGI 미들웨어를 둔다.
  - 응답이 시작된 뒤 생긴 예외는 기록만 하고 다시 올리지 않는다.
- **남은 일**: QA 검수, PR(`Closes #47`).
  - 대표 알림: `SMS_SENDER`가 없는 운영에서는 로그인 문자가 503이다. 솔라피 승인 전까지 운영 로그인이 막힌다.
  - 로컬 `.env`에 `SMS_SENDER=console`이 필요하다.
  - 로드맵 9 "오류 모아 보기"에서 `app` ERROR 기록을 집계한다. 예외가 uvicorn·OTel까지 올라가지 않으므로 이 기록이 유일한 신호다.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/main.py` `_CatchAll`, `server/app/api/common.py` `log_failure`

## 2026-11-18 — #31 계정 삭제: QA 2차 통과, PR 대기 (PM)

- **한 일**: `/feature` 전 과정. 브랜치 `docs/31-account-delete`를 main(#37·#38) 위로 rebase → force push가 막혀 새 브랜치 `feat/31-account-delete`로(대표 결정, 옛 브랜치는 그대로). 계약 `contracts/accounts-delete.md`(8304125, 대표 승인 — 동작 변경) + 명확화 6ffd912 → 인수 테스트(test-designer, 11aaf98..ba62afc, 60eed50) → 구현(backend-dev, 8c7e2e2..fdf5ead) → QA 1차 반려(mutmut id) → 2차 통과. pytest 2460. `features.json` `account-delete` `passes: true`.
- **결정과 이유**
  - 대표(계약 승인): 삭제용 인증번호를 로그인용과 분리(`Otp.purpose`), 문자에 "계정 삭제" 글자, 삭제할 때 그 번호의 `otps`·`auth_phone_states`도 지움(번호 해시 남기지 않음 → 요청 제한도 처음부터), 미리 보기 = 답 개수 + 지울/남길 시즌 목록, 주인 없는 시즌은 `/seasons`에서 안 보이고 초대 코드로만.
  - PM(명확화): 인증번호 사용과 삭제가 한 트랜잭션(503이면 code 재사용 가능), 로그 금지는 이 계약 엔드포인트 처리 중, 동시 삭제로 시즌이 사라지면 상대는 정확히 404, 리비전 0007.
  - backend-dev: 잠금 순서 계정 행 → advisory → 데이터 행. 번호 없는 계정은 `/me/delete/otp` 503, `/me/delete` 400(계약 밖, #30에서 계약으로).
- **남은 일**: 대표가 PR 리뷰·머지(`acceptance-change` 라벨 필요: `test_models.py` `test_season_requires_owner` → `test_season_may_have_no_owner`). 후속: #39(같은 번호의 로그인 확인 ↔ 삭제 교착, 503), #30 브리핑에 번호 없는 계정의 삭제 확인 넣기, 주인도 남의 답도 없는 시즌 정리 정책(이슈 없음, 낮음). overview.md "계정 삭제 → 동시성"에 #39 예외는 #39에서.
- **막힌 것**: 없음
- **다음 시작점**: PR 머지 뒤 `/session-start`. 후보: #30 카카오 로그인(`docs/product/requirements/login-methods.md`, PR #29 머지 필요) 또는 #39.

## 2026-11-18 — #31 QA 1차 반려 (PM 기록)

- **반려(중간)**: `server/tests/acceptance/test_account_delete_verify.py:194`의 parametrize id(`repr`)에 전각·아라비아-인도 숫자가 들어가 mutmut clean tests 단계가 `not found`로 실패(주간 뮤테이션 CI 전체가 멈춤). 고칠 것: ASCII 이름 id. 담당 test-designer.
- **QA 결과 요약**: pytest 2460, race 5회, 수동 뮤턴트 8/8 잡음, mutmut(사본) 273 killed / 10 동등 생존. 구현 변경 필요 없음.
- **후속 이슈로(PM 판단)**: ① 같은 번호로 로그인 확인과 계정 삭제가 동시에 오면 교착 → 한쪽 503(데이터 손상 없음, 계약 동시성 문장 밖). 문서의 잠금 순서 문장에 예외를 적고 후속 이슈 ② 번호 없는 계정(카카오) 삭제 확인과 응답은 #30에서 계약으로 ③ 주인도 남의 답도 없는 시즌 정리 정책.
- **다음**: test-designer id 수정 → QA 2차(레포 설정 그대로 mutmut clean tests 통과를 완료 조건에).

## 2026-11-18 — #31 계정 삭제 구현 (backend-dev, 브랜치 `feat/31-account-delete`)

- **한 일**: 계약 `contracts/accounts-delete.md`(8304125, 6ffd912) 구현, 인수 테스트(11aaf98..ba62afc) 수정 없이 통과. 마이그레이션 `server/migrations/versions/0007_account_delete.py`(owner NULL 허용 + `ON DELETE SET NULL`, `otps.purpose`, 주인 없는 시즌이 있으면 downgrade 실패). `server/app/services/auth.py` `check_code`(목적별 확인), `server/app/services/account_delete.py`, `server/app/api/account_delete.py`, `server/app/api/common.py`(세션 계정 행 잠금), `server/app/services/answering.py`(시즌 잠금을 검사 앞으로, 사라진 시즌은 not_found), `server/app/api/answers.py`(닉네임은 계정 행 FOR UPDATE). 단위 테스트 `server/tests/unit/test_account_delete_internals.py`. overview·README·AGENTS 갱신.
- **결정과 이유**
  - 잠금 순서: 계정 행 → advisory lock(번호 RETR, 시즌 생성 RETS, 닉네임 RETN, 시즌 답 RETA) → 데이터 행. 로그인 요청은 `logged_in`에서 계정 행을 `FOR KEY SHARE`, 닉네임 바꾸기·계정 삭제는 `FOR UPDATE`. 삭제가 먼저 커밋되면 기다리던 요청은 행이 없어 401.
  - 닉네임 바꾸기를 `FOR UPDATE`로 먼저 잠그는 이유: `nickname_key`는 UNIQUE 열이라 UPDATE가 `FOR UPDATE` 잠금을 잡는다. 공유 잠금 둘이 서로 올리려 하면 교착이 난다.
  - 삭제는 내 시즌들의 RETA 잠금을 키 오름차순으로 잡은 뒤 지울/남길 시즌을 판단한다. 답 작성은 검사 전에 RETA를 잡고 시즌이 없으면 404.
  - 번호 없는 계정(예정: 카카오)은 삭제용 인증번호 요청 503, 삭제 400(계약 밖, #30에서 다시).
- **남은 일**: qa-reviewer 검수. 남의 답 삭제(`DELETE /answers/{id}`)는 RETA를 잡지 않아 삭제 판단 직후 지워지면 남의 답 없는 주인 없는 시즌이 남을 수 있다(계약의 동시성 범위 밖, 판단 필요). 이 기능의 `features.json` passes는 QA 뒤.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/account_delete.py`, `server/app/api/common.py`

## 2026-11-18 — 세션 마무리: #28·#18 머지, #32 PR 대기, #31 요구사항 확정 (PM)

- **한 일**: #28(+#18) 답 작성·트리·공개 뒤 질문 → PR #33 머지됨. #32 닉네임 규칙(RFC 8266, QA 2차 통과) → PR #37, #33 머지 뒤 main 위로 rebase 완료. 로그인 수단·스토어 정책 요구사항 → PR #29. 이슈 #30(카카오 로그인), #31(계정 삭제), #36(닉네임 정리, 낮음) 생성. #31 요구사항 `docs/product/requirements/account-delete.md` 대표 답으로 확정(이 브랜치 `docs/31-account-delete`).
- **결정**(대표, 2026-11-18): 답 작성 로그인 필수. 로그인은 문자 인증 + 카카오(회원번호만, 첫 모임 전), iOS 앱은 Sign in with Apple, Google은 해외 참여자가 생기면. 계정 삭제는 첫 모임 전, 바로 삭제, 내 답 모두 삭제("탈퇴한 사용자"로 남기기는 하지 않음 — 개인정보보호법 21조, Google Play 삭제 규칙, 작은 모임이라 익명이 안 됨), 번호 해시·닉네임 남기지 않음, 삭제 전 인증 한 번 더, 남의 답이 있는 내 시즌은 주인 없이 남김. 닉네임 닮은 글자(UTS #39)는 로드맵 14로 나중.
- **남은 일**: 대표가 PR #37(`acceptance-change` 라벨)과 #29 머지. 솔라피 발신번호 등록(로그인 필수라 첫 모임에 필요).
- **막힌 것**: 없음. 참고: 세션 서버가 자주 재시작돼 긴 서브에이전트 작업이 끊겼다 → 브리핑에 "중간 커밋, 긴 명령은 결과를 파일로" 넣기. 로컬 PG는 root로 `pg_ctl`이 안 돼 `su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pg/data -l /tmp/pg/log start"`.
- **다음 시작점**: `/session-start` → `/feature`로 #31 계정 삭제. 브랜치 `docs/31-account-delete`(요구사항 확정본 있음)에서 이어서 `docs/architecture/contracts/accounts-delete.md`(새, `_template.md`)부터. 카카오 계정의 재로그인 확인은 #30 이후. #37이 아직 머지 전이면 그 위에 한 단계 쌓는다.

## 2026-11-18 — #32 닉네임 규칙(RFC 8266): QA 2차 통과 (PM)

- **한 일**: 대표 결정대로 닉네임을 RFC 8266 방식으로(NFKC, 공백 한 칸, 유니코드 소문자 키, 보이지 않는·제어 문자 금지). 1차 QA 반려(Default_Ignorable·noncharacter·미할당 글자 누락) 뒤 계약 f54ffe5·358ae7d로 RFC 8264 FreeformClass를 따르게 보완, 이모지 선택자 U+FE0E/U+FE0F는 허용하되 키에서 제거, 보이는 글자 1개 이상, NULL 짝 CHECK, 0006 규칙 고정(앱 import 금지), `.python-version` 3.12. 답 작성 ↔ 닉네임 변경 동시성 문장과 테스트(#28 QA 권고). pytest 2274.
- **결정**: 띄어쓰기는 비교에서 빼지 않음(표준대로, 대표). UTS #39 닮은 글자는 로드맵 14(대표: 나중).
- **QA 2차 권고(낮음)**: B1 0006 소스의 보이지 않는 글자를 이스케이프로, B2 `is_noncharacter`가 Cn 금지와 겹쳐 지켜 주는 테스트 없음, B3 `empty_key` 분기에 닿을 수 없음 → 후속 이슈.
- **남은 일**: 대표가 #33 머지 → 이 브랜치를 main 위로 rebase(workflow "브랜치 쌓기") → PR base를 main으로 → 대표 머지. `acceptance-change` 라벨 필요.
- **막힌 것**: 없음
- **다음 시작점**: #30 카카오 로그인 또는 #31 계정 삭제(요구사항 열린 질문부터).

## 2026-11-18 — #32 QA 1차 반려 반영 (backend-dev, 브랜치 `feat/32-nickname-precis`)

- **한 일**: 계약 f54ffe5·358ae7d 구현(인수 테스트 723667b·4879431). `server/app/services/nicknames.py`: 금지 글자에 Default_Ignorable 고정 목록(`DEFAULT_IGNORABLE_RANGES`)·noncharacter·`Cn`·U+2800 추가(`is_forbidden_nickname_char`), 보이는 글자 1개 이상(`has_visible_char`), 키에서 U+200D·U+FE0E·U+FE0F 제거(`KEY_REMOVED`). 이유 코드에 `no_visible_char` 추가. `server/migrations/versions/0006_nickname_rfc8266_keys.py`: 규칙 고정 사본(`_clean`, `_forbidden`, `_key`, `_problem`), 앱 import 없음, NULL 짝 CHECK `ck_users_nickname_key_pair` 추가(downgrade에서 제거). `app/db/models.py`에 같은 CHECK. 단위 테스트 `server/tests/unit/test_answering_internals.py`: 고정 사본 = 서비스(글자 판정은 모든 코드 포인트 0–0x10FFFF, 정리·키·판정은 표본), 0006을 새 프로세스에서 불러도 `app.*` 모듈 없음, 21자·20자+ZWJ 행의 `length` 실패(0005 CHECK 때문에 인수 테스트로 못 넣는 경우), `unicodedata.unidata_version == "15.0.0"`. `overview.md`, `server/README.md` 갱신.
- **결정과 이유**
  - 0006 규칙 사본은 서비스와 상수까지 따로 둔다(계약: 앱 코드 import 금지). 둘이 어긋나면 단위 테스트가 잡는다. 나중에 규칙이 바뀌면 그 테스트는 "0006 사본 = 그때의 규칙"이 아니게 되므로 테스트를 옛 규칙 고정 비교로 바꾸고 새 리비전을 만든다.
  - 이유 판정 순서: `not_cleaned` → `length` → `forbidden_char` → `no_visible_char` → `empty_key`. 키에서 지우는 글자만 있는 값은 `no_visible_char`로 먼저 걸린다(둘 다 400).
  - 겹침은 DB 쓰기 전에 파이썬에서 찾는다. UNIQUE 위반 메시지가 키 값을 담기 때문(실패 출력에 글자 없음).
  - 유니코드 버전 의존(`Cn`·NFKC·`lower()`)은 `.python-version` 3.12로 고정하고, 단위 테스트가 15.0.0을 확인해 파이썬을 올릴 때 알려준다.
- **결과**: 아래 완료 조건 보고 참고(ruff·format·`mypy`·`mypy . --exclude mutants`, 마이그레이션 왕복·`alembic check`, pytest 전체 2274개, 닉네임 인수 테스트 3회, `git diff 4879431 -- server/tests/acceptance/` 비어 있음, mutmut 생성·stats).
- **남은 일**: qa-reviewer 2차 검수. `nicknames.py` 뮤턴트 전체 실행.
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/nicknames.py`, `server/migrations/versions/0006_nickname_rfc8266_keys.py`

## 2026-11-18 — #32 QA 1차 반려 (PM 기록)

- **반려 R1(중간)**: 금지 목록이 일반 범주(Cc/Cf/Co/Zl/Zp)만이라 Default_Ignorable(Mn인 U+034F, U+FE00 등), noncharacter, 미할당 글자로 `Gini` 흉내가 됐다. U+2800·결합 부호만으로도 닉네임이 됐다.
- **PM 조치**: 계약 f54ffe5 — RFC 8264 FreeformClass대로 Default_Ignorable(고정 목록)·Noncharacter·Cn·U+2800 금지, 보이는 글자(L/N/P/S) 1개 이상, U+FE0E/U+FE0F는 이모지용으로 허용하되 키에서 지움, nickname/key NULL 짝 CHECK, 0006은 규칙을 리비전 안에 고정(앱 import 금지, QA A1), 실패 메시지에 글자 없음(A4), `.python-version` 3.12(A6). 대표 결정("보이지 않는·제어 문자 금지", RFC 8266 따름) 범위 안의 보완으로 판단.
- **다음**: test-designer 테스트 추가 → backend-dev 수정 → QA 2차. progress.md 16·18행의 mypy "막힌 것"은 79eb5bd로 해결됨(A3).

## 2026-11-18 — #32 닉네임 RFC 8266 규칙 구현 (backend-dev, 브랜치 `feat/32-nickname-precis`)

- **한 일**: 계약 `contracts/answers.md` "닉네임 규칙"(b294d39, 172ed5c) 구현. `server/app/services/nicknames.py`에 `clean_nickname`(NFKC → `Zs`를 U+0020 → 앞뒤 U+0020 제거 → 연속 공백 하나), `has_forbidden_nickname_chars`(`Cc`·`Cf`(U+200D 제외)·`Co`·`Cs`·`Zl`·`Zp`·한글 채움 4자), `nickname_key_of`(`str.lower()`에서 U+200D 제거), `nickname_problem`(길이·금지 글자·빈 키), `parse_nickname`이 이들을 씀. 마이그레이션 `server/migrations/versions/0006_nickname_rfc8266_keys.py`. 모델에서 키 CHECK 삭제. 단위 테스트 `server/tests/unit/test_answering_internals.py` 갱신. `overview.md`, `server/README.md` 갱신.
- **결정과 이유**
  - 0005의 계약 밖 CHECK `ck_users_nickname_key_matches`를 0006 upgrade에서 지우고 downgrade에서 되살림. 새 키는 파이썬 `str.lower()`라 PG `lower()`(정렬 규칙·버전 의존)로 CHECK를 두지 않음.
  - (QA 1차 뒤 바뀜, 위 노트) 0006은 처음엔 `app.services.nicknames` 함수를 import했다.
  - 0006 실패는 행을 모두 검사한 뒤 RuntimeError 하나(계정 id와 이유 `not_cleaned`/`length`/`forbidden_char`/`empty_key`/`key_collides_with`만, 닉네임 글자는 넣지 않음). 마이그레이션 전체가 한 트랜잭션이라 CHECK 삭제까지 되돌려짐. 오프라인(`--sql`) 모드는 거부.
  - 키를 다시 쓸 때 UNIQUE가 잠깐 겹치지 않게 대상 행 키를 먼저 NULL로 둔 뒤 채움(upgrade·downgrade 모두).
  - 금지 글자 검사는 정리한 값에만(계약대로). 답 작성의 계정 행 `FOR SHARE`는 그대로.
- **결과**: ruff check/format 통과. mypy는 그때 인수 테스트 한 곳 때문에 실패(79eb5bd로 해결). 마이그레이션 왕복·`alembic check` 통과. pytest 전체 2115개 통과. 닉네임 인수 테스트 4개 파일(331개) 3회 반복 통과. `git diff bcd1fea -- server/tests/acceptance/` 비어 있음. mutmut(레포 설정 그대로): 생성·stats·clean tests·forced fail 통과, 표본 `x_nickname_key_of__mutmut_1` 죽음. `nicknames.py` 뮤턴트 전체 실행은 환경 재시작으로 끊겨 못 함.
- **남은 일**: qa-reviewer 검수. `app/services/nicknames.py` 뮤턴트 전체 실행(주간 CI 또는 QA).
- **막힌 것**: (해결됨) 인수 테스트 `test_nickname_migration.py`의 mypy 오류 한 줄은 test-designer가 79eb5bd에서 고침.
- **다음 시작점**: `server/app/services/nicknames.py`, `server/migrations/versions/0006_nickname_rfc8266_keys.py`

## 2026-11-18 — #28 답 작성·트리 조회 + #18 공개 뒤 질문: QA 통과 (PM)

- **한 일**: `/feature` 전 과정. 이슈 #28 생성(#18 함께). 요구사항(`docs/product/requirements/guest-answer.md`, 대표 답 9개) → 계약(`contracts/answers.md` 새로, `seasons.md` 질문 종류, `server-foundation.md`) → 인수 테스트(test-designer, acc42b3·9222921) → 구현(backend-dev, 709cd89..d489d41) → QA 1번에 통과. pytest 1839개. `features.json` `account-nickname`, `guest-answer`, `reveal-hidden`, `tree-view`, `after-reveal-question` `passes: true`(API 기준, 화면은 로드맵 6).
- **결정과 이유(대표)**: 답 작성은 로그인 필수로 원칙 변경(AGENTS.md·vision·mvp 반영), 닉네임은 서비스 전체에서 하나(ASCII 대소문자 무시, NFC). 공개 뒤 본문은 참여자+시즌 주인만(코드가 퍼져도 모르는 사람이 못 읽게). 질문당 답 1개, 공개일 전까지 수정·삭제, 수정 기록 없음, 다시 답하기는 답장(로드맵 10–11). 공개 뒤 질문은 10개 안에서 자유·공개 전 질문 1개 이상·끝 없이·참여자와 시즌 주인만. 시즌당 답 1000개. 로드맵 4는 게스트 코드 정리로 바뀜.
- **계약 명확화(PM)**: 인증이 경로 검사보다 먼저(naive clock·세션 DB 오류는 503), 같은 계정 닉네임 동시 변경, `claim_guest`가 UNIQUE를 어기면 IntegrityError.
- **로그인 정책(PR #29, 대표 확정)**: 문자 인증 유지 + 카카오(회원번호만, 토큰 서버 저장 안 함) 첫 모임 전 #30, 계정 삭제 첫 모임 전 #31, iOS 앱은 Sign in with Apple 필수(Apple 4.8), Google은 해외 참여자가 생기면.
- **QA 권고**: ① (중간) 답 작성 ↔ 닉네임 변경 동시성 문장·테스트 없음(FOR SHARE 제거 뮤턴트 생존) → 후속 이슈 ② (낮음) 보이지 않는 문자·양방향 제어 문자·전각으로 닉네임 흉내 가능 → 대표 판단, 같은 후속 이슈 ③ `reveal-hidden` steps 문구 정리(PM 반영) ④ mutmut `create_answer`·`set_nickname` 102개 미실행(수동 뮤테이션으로 대신).
- **남은 일**: 대표 PR 리뷰·머지(`acceptance-change` 라벨 필요 — 기존 `support.py` 질문 키, `test_seasons_create.py` 한 케이스, `test_accounts.py` 준비 데이터 변경). 솔라피 실제 발송 준비(로그인 필수라 첫 모임에 필요).
- **막힌 것**: 없음
- **다음 시작점**: #30 카카오 로그인(`docs/product/requirements/login-methods.md`) 또는 #31 계정 삭제. 둘 다 요구사항 열린 질문부터.

## 2026-11-18 — #28(+#18) 닉네임·답·트리 구현 (backend-dev, 브랜치 `feat/28-guest-answer`)

- **한 일**: 계약 `contracts/answers.md` 구현. `GET`/`PUT /me/nickname`, `GET /invites/{code}/tree`, `POST /invites/{code}/answers`, `PATCH`/`DELETE /answers/{answer_id}`. `POST /seasons` 질문 객체·`answer_phase`, `SeasonDetail`/`InviteSeason` 질문 키 `answer_phase`. 모델·마이그레이션 `0005`(`users.nickname`/`nickname_key`, `questions.answer_phase`, `answers` 부분 UNIQUE `uq_answers_question_id_user_id`). 새 파일 `server/app/api/common.py`(seasons 라우터에서 옮긴 인증·트랜잭션 공통 처리), `server/app/api/answers.py`, `server/app/services/nicknames.py`, `server/app/services/answering.py`, 단위 테스트 `server/tests/unit/test_answering_internals.py`. `overview.md`, `server/README.md`, AGENTS.md 레포 구조 갱신.
- **결정과 이유**
  - 닉네임 바꾸기는 전부 advisory lock 하나(`"RETN"`, 0)로 줄 세움. 키별 잠금이나 UNIQUE 위반 처리로는 두 계정이 서로의 닉네임으로 맞바꿀 때 교착(503)이 날 수 있음. 닉네임 쓰기는 드물다.
  - 답 작성: 계정 행 `FOR SHARE`(닉네임 바꾸기와 겹치면 기다림 → `author_nickname` 일관), 4~8단계 검사 뒤 시즌 advisory lock(`"RETA"`, 시즌 id 앞 4바이트) → 이미 답함 → 1000개 → `INSERT ... ON CONFLICT (question_id, user_id) WHERE user_id IS NOT NULL DO NOTHING`(잠금 밖 쓰기와 겹쳐도 409).
  - 트리: 볼 수 있는 계정이 아니면 답 행을 아예 읽지 않음. 볼 수 있으면 기존 `list_answers`(공개 전 본문 미조회) 재사용. 동점 순서는 PostgreSQL UUID 순서 = 소문자 문자열 순서.
  - `users`에 CHECK `nickname_key IS NOT DISTINCT FROM translate(nickname, A-Z, a-z)` 추가(계약보다 엄격, 계약 위반 없음, 인수 테스트와 충돌 없음).
  - 계약 모듈(`app.db.models`)의 새 상수는 밑줄 이름(`_ANSWER_PHASES`, `_ASCII_UPPER`).
- **결과**: ruff check/format, mypy strict 통과. 마이그레이션 왕복 통과. pytest 전체 1839개 통과. 새·바뀐 인수 테스트 9개 파일(644개) 3회 반복 통과(동시성 포함). `git diff 9222921 -- server/tests/acceptance/` 비어 있음. mutmut(레포 설정 그대로, `only_mutate`의 `app/services/*`가 새 서비스 파일을 이미 포함): 뮤턴트 생성(12개 파일), stats, clean tests 통과. 새 파일 일부(닉네임·본문·UUID 정리, 기간·잠김 판단, 질문 파서) 표본 91개 모두 죽음. 전체 뮤테이션(새 파일 384개)은 돌리지 않음.
- **남은 일**: qa-reviewer 검수. 새 파일 전체 mutmut(주간 CI). 처음 몇 개만 돌려 본 결과 이번에 건드리지 않은 `app.security.keys`, `claim_guest`에 생존 뮤턴트가 있었음(이번 범위 밖).
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/answering.py`, `server/app/services/nicknames.py`, `server/app/api/answers.py`, `docs/architecture/contracts/answers.md`

## 2026-11-17 — #19 시즌 생성·초대 코드: QA 통과 (PM)

- **한 일**: `/feature` 전 과정. 요구사항(`docs/product/requirements/season-create.md`, 대표 답변으로 확정) → 계약(`docs/architecture/contracts/seasons.md`, `server-foundation.md`에 `Season.invite_code`) → 인수 테스트(test-designer) → 구현(backend-dev) → QA 2번 반려 뒤 통과. pytest 1428개. `features.json` `season-create` `passes: true`(API 기준, 초대 링크 웹 주소는 로드맵 6).
- **결정과 이유**: 초대 코드 8자 Crockford Base32(대표: 입력하기 쉬운 길이). 40비트라 대입 공격에 약함 → 로드맵 7에 초대 코드 조회 IP 제한 추가. 범위는 생성 + 내 시즌 목록·상세 + 초대 코드로 열기(대표). 공개일은 미래·365일 이내, 나머지 값은 추천대로(대표). 계약 명확화(PM): naive clock, 저장된 visibility 표시, 동시 요청 201/429만, 윤초·오프셋 범위, Bearer 형식, 짝 없는 서로게이트 400, `app.invite_codes` 공개 이름 여섯 개.
- **반려 사유 기록**: ① 공개 계약 모듈에 계약 없는 공개 이름(`ALPHABET`, `LENGTH`, `is_normal_form`) — auth 때와 같은 유형 ② 새 공개 이름 테스트가 mutmut 주입 이름을 세어 뮤테이션 CI 전체를 깨뜨림. 교훈: `only_mutate`나 모듈 구조를 바꾸면 재검수 완료 조건에 "레포 설정 그대로 mutmut stats 수집 통과"를 넣는다.
- **남은 일**: 시즌의 오브제 색·무늬 자리(main의 기획 노트, `vision.md` 그림 방향)는 이번 계약·구현에 없음 → 대표 확인 후 후속 작업. 대표 PR 리뷰·머지(`acceptance-change` 라벨 필요 — 새 인수 테스트 파일과 기존 `support.py`·`conftest.py` 헬퍼 추가, 기존 단언 변경 없음). QA 권고(낮음): 생성 제한의 READ COMMITTED 의존 고정·문서화, 접근 로그의 초대 코드 경로(로드맵 7 로그 정책), 라우팅 밖 오류 본문 형식, 요청 본문 크기 제한.
- **막힌 것**: 없음
- **다음 시작점**: 로드맵 3 게스트 답 작성·트리 조회 API(`guest-answer`, `reveal-hidden`, `tree-view`). `/invites/{code}` 응답의 질문 id를 그대로 쓴다. 닉네임 규칙은 `server-foundation.md` `Answer`.

## 2026-11-17 — #19 시즌 QA 1차 반려 (PM)

- **반려 사유**: (중간) 공개 계약 모듈 `app.invite_codes`에 계약에 없는 공개 이름 `ALPHABET`, `LENGTH`, `is_normal_form`. `models.py`가 실제로 쓰므로 내부용이 아님. auth 때와 같은 유형.
- **조치**: 계약에 올림(`contracts/seasons.md` "초대 코드" — 공개 이름 여섯 개, 나머지는 밑줄 내부용). QA 권고(낮음)도 반영: 질문 저장 중 DB 오류 시 원자성 문장 추가, `only_mutate`에 `app/invite_codes.py` 추가. → test-designer가 이 문장들의 테스트를 추가한 뒤 QA 재검수.
- **나머지 권고(다음 작업)**: 생성 제한이 READ COMMITTED에 기댐(격리 수준 고정 또는 문서화), 접근 로그에 초대 코드 경로가 남음(로드맵 7 로그 정책), 라우팅 밖 경로 오류 본문이 FastAPI 기본 형식(auth도 같음).

## 2026-11-17 — 시즌 구현: 만들기·조회·초대 코드 (backend-dev, 브랜치 `feat/19-season-create`, 이슈 #19)

- **한 일**: `app/invite_codes.py`(generate/normalize/format), `Season.invite_code`(NOT NULL, UNIQUE, 정규형 CHECK) + 마이그레이션 `0004`(기존 행 채움, downgrade), `create_app(invite_code_factory=)`, `POST /seasons`, `GET /seasons`, `GET /seasons/{season_id}`, `GET /invites/{code}`. 라우터 `app/api/seasons.py`, 서비스 `app/services/seasons.py`, 세션 계정 조회 `app/services/auth.py`의 `session_user_id`. 단위 테스트 `server/tests/unit/test_seasons_internals.py`. `overview.md`(구성·데이터 모델·시즌 절), `server/README.md`, AGENTS.md 레포 구조 갱신.
- **결정과 이유**
  - ORM 기본값은 `mapped_column(default=)` 대신 `Season`의 `init` 이벤트: `invite_code` 키가 없을 때만 채운다(`None` 명시는 NOT NULL 위반으로 남김, 계약).
  - CHECK는 `invite_code ~ '^[글자 32개 나열]{8}$'`. 범위 표기(`A-H`)는 정렬 규칙에 따라 달라질 수 있어 쓰지 않았다. 마이그레이션은 코드 생성을 파일 안에 복사해 둔다(앱 코드가 바뀌어도 리비전 동작 고정).
  - 생성 횟수 직렬화: `pg_advisory_xact_lock(0x52455453 "RETS", 계정 id 앞 4바이트)`. auth의 번호 잠금 네임스페이스와 분리. 잠근 뒤 READ COMMITTED 새 스냅샷으로 창 안 행을 센다.
  - 초대 코드 충돌: `INSERT ... ON CONFLICT (invite_code) DO NOTHING RETURNING id`. 미리 SELECT로 확인하는 방식은 동시 요청이 같은 코드를 고르면 UNIQUE 위반(503)이 나므로 피했다.
  - `/seasons*`의 Bearer 문법은 `Bearer` + 공백 1개 이상 + 공백 아닌 글자로 시작하는 나머지(계약 411b7fa). auth 라우터의 token68 파서는 그대로 둠.
  - 순서: 준비 안 됨 503 → 헤더 형식 401 → naive 시계 503 → 세션 조회 401 → 본문 400 → 429 → 저장. 세션 조회와 저장은 한 트랜잭션.
  - `reveal_at`은 정규식 + `datetime(...)` 생성으로 직접 파싱(`fromisoformat`은 계약보다 넓다). 응답 시각은 UTC `isoformat()`.
  - 짝 없는 서로게이트(계약 8bd85f1): `title`·`theme`·`questions` 항목에서 U+0000과 같은 금지 글자로 묶어 그 필드의 400(`has_forbidden_chars`, 정규식 `[\x00\ud800-\udfff]`). `json.loads`가 정상 쌍을 합치므로 남은 서로게이트는 모두 짝이 없다.
  - `Retry-After`는 계약 문장대로 창 안 "가장 이른" `created_at` + 86400초(직접 넣은 행으로 20개를 넘어도 같은 기준).
- **결과**: ruff check/format, mypy strict 통과. 마이그레이션 왕복 통과. pytest 전체 1394개 통과(서로게이트 테스트 포함), 시즌 인수 테스트 3회 반복 통과. `git diff 5d1946e -- server/tests/acceptance/` 비어 있음.
- **남은 일**: qa-reviewer 검수와 `app/services/seasons.py` 뮤테이션(`only_mutate`에 이미 포함). 요청 본문 크기 제한 없음(운영 인프라 몫). 초대 코드 조회 IP 제한(로드맵 7).
- **막힌 것**: 없음
- **다음 시작점**: `server/app/services/seasons.py`, `server/app/api/seasons.py`, `docs/architecture/contracts/seasons.md`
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
