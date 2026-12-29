---
name: feature
description: 새 기능이나 계약 변경을 계약 → 인수 테스트(test-designer) → 구현(backend-dev/frontend-dev) → 검수(qa-reviewer) 순서로 끝까지 진행한다. "기능 만들어줘", "/feature <이름>", 계약을 바꾸는 모든 작업에 사용.
---

# 기능 파이프라인

PM(메인 세션)이 이 순서를 지휘한다. 단계를 건너뛰지 않는다. 각 단계의 보고를 받은 뒤 다음 단계로 간다.

## 0. 준비

1. `/session-start`를 아직 안 했으면 먼저 한다.
2. 브랜치: 앞 PR이 머지됐으면 `main`에서 새로 딴다. 아니면 바로 앞 브랜치 하나 위에만 쌓는다(`docs/engineering/workflow.md` "브랜치 쌓기").
3. `features.json`에 이 기능 항목이 있는지 확인한다. 없으면 PM이 추가한다(`passes: false`).
4. GitHub 이슈를 찾는다. 없으면 PM이 `.github/ISSUE_TEMPLATE/task.md`로 만든다. 브랜치 이름에 이슈 번호를 넣고, PR에 `Closes #<번호>`를 쓴다(`docs/engineering/tasks.md`).

## 0.5 요구사항 (PM, 대표 확정)

- 사람이 정해야 할 것이 있으면 `docs/product/requirements/_template.md`로 `requirements/<기능>.md`를 쓴다. 이미 있으면 읽기만 한다.
- "열린 질문" 표를 대표에게 보낸다. 답을 받기 전에는 계약을 쓰지 않는다.
- 새 용어가 나오면 `docs/domain/glossary.md`에 먼저 추가한다.
- 기존 동작의 명확화나 내부 모듈뿐이면 이 단계를 건너뛰고 이유를 보고에 적는다.

## 1. 계약 (PM)

- 새 모듈이면 `docs/architecture/contracts/_template.md`를 복사해 `contracts/<모듈>.md`를 만든다. 기존 서버 기반 모듈은 `docs/architecture/server-foundation.md`.
- 계약 문장은 **테스트로 확인할 수 있게** 쓴다: 입력, 출력, 오류 종류, 경계값, 무엇이 절대 일어나면 안 되는지.
- 변경 등급(`workflow.md` "계약 변경 등급")을 판단한다. **동작 변경**이면 대표 승인을 받은 뒤 진행한다. 명확화면 PM이 커밋하고 보고에 적는다.
- 커밋: `docs(<scope>): ...`

## 2. 인수 테스트 (test-designer)

브리핑에 반드시 넣는다:
- 바뀐 계약 문장 확인법: `git show <계약 커밋> -- <계약 파일>`
- 범위: `server/tests/acceptance/`(또는 `web/tests/acceptance/`)만, 구현 코드는 읽지 않는다
- 계약 문장마다 테스트, 경계와 반례, 성질은 hypothesis, 진짜 DB
- 흐름 문서 분기표가 있으면 줄마다 테스트와 "줄 → 테스트" 표(`test-designer.md`)
- 테스트 자체 검증: `/tmp`의 폐기용 사본에서 **일부러 틀린 구현 2–3개**가 잡히는지 확인 (이때만 사본의 구현 파일을 열어도 된다고 명시)
- 보고: 테스트 이름 목록 / 실행 결과 / 변형 확인 / 계약 모호점 / 커밋 해시

**모호점이 오면** PM이 계약에 반영하고(1단계 규칙), 반영한 문장의 테스트를 같은 test-designer에게 이어서 맡긴다. 계약 문장만 늘리고 테스트를 빼먹지 않는다.

## 3. 구현 (backend-dev / frontend-dev)

### 3a. 설계 메모 먼저 (backend-dev)

- 코딩 전에 반 페이지 설계 메모를 받는다: 바뀌는 테이블·열·제약·인덱스, 트랜잭션과 잠금 범위, 주요 쿼리와 쿼리 수, 새 공개 이름(있으면), 마이그레이션 단계.
- PM이 계약과 `docs/engineering/backend.md`에 대조해 확인한다. 계약에 없는 공개 이름이 있으면 계약에 올리고 test-designer에게 테스트를 맡긴 뒤 구현을 시작한다.
- 메모는 PR 본문 "설계" 칸에 붙인다.
- **DB가 바뀌면 db-reviewer가 메모를 먼저 본다**: `migrations/`, `app/db/models.py`, 서비스의 SQL(새 쿼리, WHERE·JOIN·ORDER BY·잠금 변경)이 바뀌는 메모는 db-reviewer에게 보낸다(브리핑: 메모 경로, 계약, 쓸 로컬 DB 이름). "승인"을 받은 뒤 구현을 시작한다. "고칠 것"이면 backend-dev가 메모를 고친다. 인덱스·제약·마이그레이션 방식은 db-reviewer 권고를 따르고, 따르지 않으면 이유를 PR "설계" 칸에 적는다.

### 3b. 구현

브리핑에 반드시 넣는다:
- `docs/engineering/backend.md` (규칙과 안티패턴)
- 숫자 기준: 목록 API 쿼리 수 상한, 새 쿼리의 `EXPLAIN` 첨부
- 계약 경로와 바뀐 커밋, 인수 테스트 커밋 해시(`git diff <해시> -- server/tests/acceptance/ web/tests/acceptance/`가 비어야 함)
- 인수 테스트 수정 금지, 테스트 환경 감지·하드코딩 금지
- 완료 기준: ruff, format, mypy, 마이그레이션 왕복, `alembic check`, pytest 전체, acceptance diff 비어 있음. 새 모듈이 생겼거나 `[tool.mutmut]` 설정을 바꿨으면 레포 설정 그대로 mutmut 실행이 통과
- 문서 갱신(`overview.md` 등)과 `progress/` 노트 파일
- 문서 점검: 바꾼 이름(엔드포인트, 필드, 환경 변수, 명령, 로그 문구)을 `git grep -n '<이름>' -- docs server/README.md`로 찾는다. 보고에 "문서 점검" 줄을 둔다: 고친 문서 / 찾았지만 안 고친 곳과 이유.

### 3c. DB 검토 (db-reviewer, DB가 바뀐 경우만)

- 구현이 끝나면 QA 전에 db-reviewer가 현실적인 데이터(`server/loadtest/seed.py` 또는 브리핑이 정한 규모)에서 새·바뀐 쿼리의 `EXPLAIN (ANALYZE, BUFFERS)`, 마이그레이션 잠금 수준·되돌리기를 본다.
- "고칠 것"이면 backend-dev에게 고칠 것만 브리핑 → 다시 3c. 결과는 PR 본문 "설계" 칸에 붙인다.
- DB가 바뀌지 않은 작업은 건너뛰고 보고에 "DB 변경 없음"을 적는다.

## 4. 검수 (qa-reviewer)

- 5단계의 push와 ready(CI)는 이 단계와 동시에 할 수 있다(2026-12-29 대표).
- **QA를 부르기 전에 `progress/` 노트 파일을 커밋한다**(한 일, 결정과 이유, 남은 일, 다음 시작점). qa-reviewer는 노트가 없으면 반려한다(검수 5번). QA 결과는 5단계에서 같은 파일에 보탠다.
- **QA가 도는 동안 같은 작업 폴더에서 커밋·브랜치 전환을 하지 않는다.** 다른 일은 git worktree에서.
- 브리핑: 범위(커밋 구간), 지난 반려 사유(있으면), 수동 뮤테이션 대상 3–5개, mutmut, 보안 공격 관점
- 반려되면: 사유를 이 작업의 `progress/` 노트에 기록 → 담당(test-designer/backend-dev)에게 고칠 것만 브리핑 → 다시 4단계

## 5. 마무리 (PM)

1. 4단계에서 만든 `progress/` 노트 파일에 QA 결과를 보태고, 남은 일·다음 시작점을 최신으로 고친다
2. push(로컬 검증을 마친 뒤), PR은 초안(draft)으로 열고 본문은 `.github/pull_request_template.md`를 채운다. 인수 테스트가 바뀌었으면 "`acceptance-change` 라벨 필요"를 적는다(라벨은 대표가 붙인다). 초안에서는 CI가 돌지 않는다(`workflow.md` "CI 사용 규칙").
3. PR을 "Ready for review"로 바꿔 CI를 돌린다. 4단계 QA와 동시에 해도 된다: 로컬 검증을 마친 뒤, ready PR은 한 번에 1–2개, 반려가 2번 이상인 PR은 QA 먼저. 반려되면 초안으로 되돌린다. 머지는 QA와 CI가 모두 통과한 뒤에만 한다. QA 뒤에 커밋이 더 생겼을 때의 규칙도 같은 절에 있다(`workflow.md` "CI 사용 규칙") (`gh api -X POST repos/yommyjooin/retrospect/pulls/<번호>/ccr/ready_for_review`).
4. 대표가 머지를 승인할 때까지 머지하지 않는다. auto-merge는 쓰지 않는다(비공개 레포라 지금 플랜에서 쓸 수 없다). 대표가 이 세션에 "머지해"라고 하면 그것이 승인이다: `origin/main`을 합쳐 충돌이 없는지 보고, QA가 통과한 커밋 SHA와 그 뒤에 생긴 커밋을 확인하고, CI의 모든 검사가 끝나 성공인 것을 확인한 뒤(건너뜀은 바꾼 경로 때문에 건너뛴 것만 괜찮다. 초안이라 건너뛴 것은 통과가 아니다. `workflow.md` "머지 전 확인") squash 머지한다(`gh api -X PUT repos/yommyjooin/retrospect/pulls/<번호>/merge -f merge_method=squash`). 진행 중인 검사가 있으면 끝날 때까지 기다린다. 대표가 직접 머지해도 된다.
5. 대표에게 보고: 판정, 대표 결정이 필요한 것, PR 링크와 "머지 승인 대기".
