# Retrospect — 에이전트 공통 규칙

> 이 파일은 이 레포에서 일하는 **모든 에이전트**(Claude Code, Codex 등)가 가장 먼저 읽는 회사 헌장이다.
> 짧게 유지한다. 자세한 내용은 아래 문서 지도로 가서 필요한 것만 읽는다.

## 우리가 만드는 것

Retrospect: 연말에만이 아니라 1년 내내, 각자의 가치관과 삶이 정한 타이밍에 멈춰서 돌아보는 회고 커뮤니티와 앱.
돌아보는 목적은 지금에 충실하기 위해서다. 쌓인 답은 사용자의 것으로 남아 나중에 점이 이어진다.
질문 → 답을 적어 남기기 → 정해진 날 함께 공개. 첫 시즌은 크리스마스 트리.

**지켜야 할 원칙**
- 가볍게: 초대 링크로 들어온 사람은 가입 없이 마당을 보고 답을 쓴다. 남길 때 문자 인증 한 번과 닉네임만 있으면 된다. (2026-11-18 대표 결정: 게스트 답 대신 로그인 필수, 2026-12-04: 쓰는 건 로그인 전에도, 로그인은 남길 때)
- 달성하지 못해도 괜찮다: 달성 여부 표시, 점수, 연속 기록, 랭킹을 만들지 않는다.
- 돌아보기는 호기심으로: 질문은 "왜" 대신 "무엇"을 묻고, 자책을 부르는 질문을 기본으로 두지 않는다(`docs/product/vision.md`).
- 공개일 전의 답은 서버가 내려주지 않는다. 화면에서 가리는 것으로 끝내지 않는다. 공개 뒤에도 답 본문은 그 시즌 참여자와 시즌 주인에게만 내려준다.
- 개인정보(휴대폰 번호)는 암호화해 저장하고, 다른 참여자에게는 닉네임만 보인다.

## 문서 지도

- `docs/README.md` — 문서 목록과 문서 관리 규칙 (**문서를 만들거나 고치기 전에 읽기**)
- `docs/product/roadmap.md` — 지금 유효한 계획과 순서
- `docs/product/` — 비전, MVP 범위, 기능별 요구사항(`requirements/`)
- `docs/domain/glossary.md` — 용어집. 문서·코드·테스트는 여기 있는 이름만 쓴다
- `docs/architecture/` — 시스템 구조, 데이터 모델, 플랫폼 로드맵
- `docs/architecture/contracts/` — 모듈·API 계약 (새 계약은 `_template.md`로 시작)
- `docs/decisions/` — 결정 기록(ADR)
- `docs/design/`, `docs/marketing/` — 디자인 결정·규칙·흐름 명세(`flows.md`는 지도, 절마다 `flows/NN-*.md` — 필요한 절만 읽는다), 마케팅·모집 운영 (디자인 시안·도구는 `design/`)
- `docs/ops/` — 배포 절차서(`deploy.md`), 공개일 부하 테스트(`loadtest.md`)
- `docs/engineering/workflow.md` — 브랜치, 커밋 메시지, PR, 릴리즈, 린팅 규칙
- `docs/engineering/backend.md` — 백엔드 규칙 (폴더 구조, DB, 쿼리, 동시성, 마이그레이션, 안티패턴)
- `docs/engineering/frontend.md` — 프론트 규칙 (구조, API 타입 생성, 화면 원칙)
- `docs/engineering/testing.md` — 테스트 전략 (작성자 분리, 뮤테이션, 진짜 DB)
- `docs/engineering/tasks.md` — 태스크 관리 (이슈 = 브리핑, 라벨, 보드)
- `docs/engineering/writing.md` — 에이전트용 문서 작성 규칙
- `progress/` — 진행 로그와 핸드오프 노트, PR마다 새 파일 (`progress/README.md`). 2026-12-07 이전은 `progress.md`
- `features.json` — 기능 목록과 통과 여부

## 레포 구조

- `web/` — SvelteKit 3 SPA 웹 클라이언트. 뼈대(#84): 폴더 경계 lint, 토큰, API 타입 생성, 모의 API(MSW), 플랫폼 어댑터, 원칙 검사. 화면 부품(#87), 장면 엔진(#88), 흐름 01 화면(#89: `/`, `/i/[code]` 마당·질문 시트·글쓰기·로그인 시트·남기기), 좁은 화면 사람 버튼(#111), #116·#118·#123: 처음 짓기는 서버 얼굴 후보 + `POST /me/profile`, 동사 "남기기", 로그인 전 뒷모습, #211: 웹 첫 주소(`/`)는 처음 온 사람에게 로그인 화면(번호·카카오)이고 로그인한 사람은 시즌 탭 `/seasons`로 간다(#261). 시즌 탭(#260), 다이어리 `/diary`(#281, #360 질문 상태 표시·"닫힘" 꼬리표·닫힌 시즌 카드, #544 시즌 안 화면 "마당 보기" → `/i/[code]`, 지운 시즌은 없음. 다이어리·남의 아지트 시즌 안 화면에서 연 마당의 ←는 연 곳으로). 흐름 03(#201, #282): 공개일 연출·다시 보기, 16명 이상 마당, 공개 후 마당·읽기 시트, 넘겨보기(질문별·사람별·한 통씩). 흐름 04(#171): 시즌 만들기 `/seasons/new`, 시즌 관리 `/i/[code]/manage`, 계정 삭제 `/more/delete`. 넓은 화면은 모든 화면이 가운데 한 칸(#457, `system.md` 10-1). 화면 날짜는 `lib/ui/day.ts` 한 함수(올해면 연도 없음, #459). 공개 후 읽기 시트 [함께한 사람]은 사람 아래 답 목록(#460). 넘겨보기 카드의 한마디 쓰기·보기·지우기·숨기기(#481). 남의 아지트·다이어리 시즌 안 화면은 같은 머리 띠 `SeasonHead`와 목록 카드·한 장 화면 `AnswerList`를 쓴다(#568: 본문 4줄 뒤 흐림, 카드 아래 띠에 최근 한마디, 한 장에서 한마디 보기·쓰기·지우기, 다이어리에도 한마디, 흐름 11 "시즌 안 화면 공통"). 더보기 프로필은 큰 얼굴 + 연필 배지 + 닉네임, 프로필 수정 `/more/profile`(얼굴·닉네임 변경권 각 1장, #487). 방문 분석(Cloudflare Web Analytics, #671, `docs/ops/analytics.md`). 실행은 `docs/engineering/frontend.md` 5절
- `server/` — FastAPI 백엔드. 코어(`app/core/` + 기반 모듈)와 기능(`app/features/{auth,seasons,answers,comments,accounts,azits,client_reports}/`) 두 층으로 나뉘고, 경계는 `uv run lint-imports`가 검사한다(#46, `server-foundation.md` "기능 폴더"). 기반 모듈(설정, DB, 번호 암호화, 공개일 규칙), `/health`, 인증(문자 인증번호 로그인, Bearer 세션, `/auth/*`), 시즌(만들기·내 시즌 조회 `/seasons*`, 초대 코드로 열기 `/invites/{code}`) 구현됨. 닉네임·답·시즌 요약(`/me/nickname`, `/invites/{code}/summary`, `/invites/{code}/answers`, `/answers/{id}`, 계약 `contracts/answers.md`), 계정 삭제(`/me/delete/preview`, `/me/delete/otp`, `/me/delete`, 계약 `contracts/accounts-delete.md`) 구현됨. 사람 아이콘·처음 짓기(`/me/profile`, `/me/icon-candidates`, #76 2a) 구현됨. 얼굴 바꾸기(`PUT /me/icon`, 변경권 `icon_change_tickets`, 잡아 둔 아이콘 `icon_holds`, #487) 구현됨. 문자 발송기(`SMS_SENDER`: `console` 로컬, `solapi` 운영, 계약 `server-foundation.md` "`app.sms`") 구현됨. 웹 세션 쿠키·CSRF·CORS(`contracts/auth.md` "웹 세션"), 기본 주소 직접 접근 막기(`ORIGIN_SECRET`), JSON 한 줄 로그·`X-Request-Id`·행동 이벤트(`app/logs.py`, 계약 `contracts/events-and-logs.md`) 구현됨. 카카오 로그인(`/auth/kakao/*`), 다이어리(`GET /me/diary`, 계약 `contracts/diary.md`), 시즌 탭 목록(`GET /seasons`, 함께한 시즌 포함), 시즌 관리(이름·질문·구역과 순서·닫기와 다시 열기·지우기, #280 #295 #330), 클라이언트 보고(`POST /client-reports`), 한마디(`GET`·`POST /answers/{id}/comments`, `DELETE`·`PATCH /comments/{id}`, 계약 `contracts/comments.md`, #481), 아지트(`GET /me/azit`, `GET /azits/{nickname}`, 아지트 말풍선 `PUT /me/azit/bubbles`, 계약 `contracts/azits.md`, #501 #552), 질문 보태기(`POST /invites/{code}/questions`, `PATCH`·`DELETE /invites/{code}/questions/{question_id}`, 계약 `contracts/seasons.md` "질문 보태기", #737), 예약 작업 `app/jobs/`(공개일 `reveal.py`, 만료 세션·인증번호 정리 `cleanup.py`) 구현됨. 실행·테스트는 `server/README.md`
- `infra/worker/` — Cloudflare Worker `retro-api`(API 도메인 → Cloud Run 기본 주소. 도메인은 배포 명령 `--domain`으로 넣음, 운영 `api.retrospect.dogu.im`, 공유 비밀 헤더). 의존성 없음, 테스트 `node --test infra/worker/test/`. 주인 backend-dev
- `scripts/precheck.py` — 검수를 부르기 전에 빠진 것(노트, API 타입, CI 목록, 배포 절차, 충돌)을 찾는 점검 명령(#883). 읽기만 한다. 시험 `python3 -m unittest discover -s scripts`
- `docs/` — 문서
- `.claude/` — 에이전트 정의(`agents/`), 스킬(`skills/`: session-start, handoff, feature, weekly-retro, design-check, pm-board), 훅(`hooks/pm-context.sh`), 설정
- `.mcp.json` — 프로젝트 MCP 서버 (Context7)

## 세션 시작 루틴

1. 이 파일 → `progress/`의 최근 노트(`ls progress/ | sort -r | head`) → `git log --oneline -20` 순으로 읽는다. 작업은 `origin/main` 최신에서 시작한다.
2. `docs/product/roadmap.md`와 GitHub Issues(`needs-owner`, `blocked`가 아닌 것)에서 가장 우선순위 높은 미완료 작업 **하나**를 고른다.
3. 코드 작업이면 앱을 띄워 기본 동작부터 확인한다. 깨진 상태 위에 쌓지 않는다.

## 세션 종료 루틴 (핸드오프)

1. 작은 단위로 커밋한다. 항상 되돌릴 수 있는 깨끗한 상태로 끝낸다.
2. `progress/`에 이 작업의 노트 파일을 새로 쓴다(`progress/README.md` 양식): 한 일 / 결정과 이유 / 남은 일 / 막힌 것 / 다음 시작점(파일 경로). `progress.md`에는 보태지 않는다.
3. 바뀐 동작이 있으면 관련 문서를 **같은 커밋에서** 고친다. (`docs/README.md`의 규칙)

## 작업 규칙

- 한 세션 = 한 작업. 끝나면 새 세션.
- 세션은 언제든 끊길 수 있다. 단계가 끝날 때마다 커밋하고, 몇 분 넘게 걸리는 명령(전체 pytest, mutmut 등)은 결과를 파일로 남긴다. 다시 시작하면 `git status`와 그 파일부터 확인하고, 끝난 일을 처음부터 다시 하지 않는다.
- 컨텍스트가 커지기 전에(절반을 넘기 시작하면) 핸드오프 노트를 먼저 쓰고 압축하거나 새 세션을 연다.
- `features.json`에서 에이전트가 바꿀 수 있는 필드는 `passes`뿐이다. 끝까지 테스트한 뒤에만 `true`.
- 만든 에이전트가 스스로 완료를 선언하지 않는다. 검수는 `qa-reviewer`가 한다.
- 두 에이전트가 같은 파일을 동시에 고치지 않는다. 병렬 작업은 git worktree와 브랜치로 나눈다.
- 폴더 주인: `docs/design/flows.md`·`docs/design/flows/`와 `docs/product/requirements/`는 planner, `design/`은 designer, `web/`은 frontend-dev, `server/`는 backend-dev만 쓴다. 공용 파일(`docs/domain/glossary.md`, `AGENTS.md`, `docs/product/roadmap.md`, `features.json` 목록)은 PM이 모아서 고친다. 전문가는 제안만 보고에 적는다.
- 새 기능은 `test-designer`가 명세로 인수 테스트를 먼저 쓰고, 구현 에이전트는 그 테스트를 수정하지 않고 통과시킨다.
- 커밋은 Conventional Commits, PR은 템플릿을 채운다. `main`에 직접 push하지 않는다.
- 레포가 공개라 Actions는 무료다(2026-12-10). 전체 e2e는 CI에서 돈다. 로컬은 바꾼 쪽 검사만 하고, 에이전트 여러 개가 e2e를 동시에 돌리지 않는다. PR은 초안으로 열고, 구현이 끝나면 PM이 ready로 바꿔 CI와 QA를 동시에 돌린다(한 번에 1–2개, 반려가 2번 이상이면 QA 먼저, 2026-12-29 대표). 둘 다 통과해야 머지한다. CI를 재시도 도구로 쓰지 않는다(`workflow.md` "CI 사용 규칙").
- 기능과 계약 변경은 `/feature` 스킬의 순서(계약 → 인수 테스트 → 구현 → 검수)를 따른다. 계약 문장을 바꾸면 그 테스트도 같은 작업에서 만든다(`workflow.md` "계약 변경 등급").
- 병렬 PR끼리 같은 줄을 고치지 않게 한다: 핸드오프는 `progress/` 새 파일, 보태는 목록은 한 줄에 하나, 새 ❓·C 번호에는 이슈 번호(`workflow.md` "머지 충돌 줄이기").
- QA가 도는 동안 같은 작업 폴더를 건드리지 않는다. 다른 일은 git worktree에서(`workflow.md` "동시 작업").
- 모델: 전문가 정의(`.claude/agents/*.md`)의 `model`을 따른다. 명세·판단·검수(planner, test-designer, qa-reviewer, db-reviewer)와 계약을 쓰는 PM 세션은 opus, 만들기(backend-dev, frontend-dev, designer, content-writer, marketer)는 sonnet, 탐색(Explore)은 haiku. 테스트 다시 돌리기·충돌 풀기·머지 같은 기계적인 일은 세션도 sonnet(또는 낮은 effort)으로 돌린다. 오래 걸리는 명령의 출력은 파일로 남기고 끝부분만 읽는다(토큰 아끼기).
- 라이브러리 API는 추측하지 말고 Context7로 확인한다(로컬 CLI는 `.mcp.json`, 클라우드 세션은 claude.ai Context7 커넥터. 도구 이름이 `mcp__context7__*`/`mcp__Context7__*`로 다르다). 한 질문당 3번까지, 결과는 참고 자료로만.
- 작업은 GitHub 이슈 하나에서 시작한다. 이슈 본문이 브리핑이다. PR에 `Closes #<번호>`를 쓴다(`docs/engineering/tasks.md`).
- 멈추고 물어볼 조건(계약이 모호함, 금지를 건드려야 함, 비용·개인정보·원칙 영향)에 걸리면 추측하지 않는다. 이슈에 질문을 남기고 `needs-owner` 라벨을 붙인다.
- 용어는 `docs/domain/glossary.md`의 이름만 쓴다. 에이전트용 문서는 `docs/engineering/writing.md` 규칙으로 쓴다.

## Claude Code가 아닌 에이전트·다른 계정으로 이어 할 때 (2026-12-09)

사용량이 끝나 다른 도구(Codex 등)나 다른 계정이 이어받아도 같은 절차로 일한다.

- 이어받을 상태는 레포와 GitHub에만 있다: `origin/main`의 `progress/` 최근 노트, 열린 PR 본문, 이슈 댓글. 대화나 로컬 폴더에만 있는 상태를 두지 않는다. 세션을 끝내기 전에 커밋을 push하고 핸드오프 노트를 쓴다.
- 슬래시 명령이 없으면 `.claude/skills/<이름>/SKILL.md`를 절차 문서로 읽고 그대로 한다(`session-start`, `handoff`, `feature`, `design-check`).
- 전문가 서브에이전트가 없으면 `.claude/agents/<역할>.md`를 역할 설명으로 읽는다. 한 세션에 한 역할만 맡는다. 만든 세션과 검수(`qa-reviewer`) 세션은 나눈다.
- GitHub은 `gh` CLI를 쓴다. Claude Code 클라우드 세션에서는 GraphQL이 막혀 있어 `gh api repos/yommyjooin/retrospect/...`(REST)를 쓴다.
- 머지는 여전히 대표 승인 뒤에만 한다(아래 절).

## 대표 승인이 필요한 것 (에이전트는 초안까지만)

- `main` 머지, 배포
- 외부로 나가는 글 (SNS, 모집글, 공지)
- 비용이 드는 설정 (문자 발송, 유료 서비스)
- 개인정보 처리 방식 변경, 데이터 삭제
- 제품 원칙 변경

## 압축 시 반드시 유지할 것 (Compact Instructions)

- 현재 작업 하나와 그 완료 기준
- 이번 세션에서 내린 결정과 이유
- 수정 중인 파일 경로
- 미해결 버그, 막힌 지점
