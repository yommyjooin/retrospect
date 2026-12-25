# 문서 지도와 관리 규칙

> 독자: 사람과 에이전트. 상태: 확정.

## 문서 목록

| 경로 | 내용 | 독자 | 주인 |
|---|---|---|---|
| `product/vision.md` | 컨셉, 원칙, 왜 만드는가 | 사람 | 대표 |
| `product/concept-notes.md` | 비전의 근거: 개념, 책, 연구 | 사람 | PM |
| `product/roadmap.md` | **지금 유효한 계획**과 순서 | 둘 다 | PM (대표 승인) |
| `product/mvp.md` | MVP 범위, 이번엔 안 하는 것 | 둘 다 | PM |
| `product/requirements/` | 기능별 요구사항(사람의 말, 열린 질문) | 둘 다 | PM 작성, 대표 확정 |
| `domain/glossary.md` | 용어집: 용어, 코드 이름, 정의, 쓰지 않을 말 | 둘 다 | PM |
| `architecture/overview.md` | 시스템 구조, 인증, 데이터 모델, 플랫폼 로드맵 | 둘 다 | backend-dev |
| `architecture/web-client.md` (+ `-auth`, `-ui`, `-scene`, `-parts`, `-rules`) | 웹 클라이언트 구조: 빌드(SPA + Capacitor), 폴더·의존 방향, 상태, 토큰, 플랫폼 어댑터, 장면 엔진, 부품, 원칙 검사, 대표 결정 목록 (초안, #35) | 에이전트 | frontend-dev (대표 승인) |
| `architecture/server-foundation.md` | 서버 기반 모듈 계약 (인수 테스트의 기준) | 에이전트 | 대표 승인 |
| `architecture/contracts/` | 새 모듈·API 계약 (`_template.md`로 시작) | 에이전트 | 대표 승인(동작 변경) / PM(명확화) |
| `design/` | 브랜드, 디자인 토큰, 화면 명세 | 둘 다 | designer |
| `ops/deploy.md` | 배포 절차서: GCP 준비, Cloud SQL, 키셋, Cloud Run, 연결 풀 계산, 되돌리기, 비용 | 둘 다 | PM (대표가 실행) |
| `ops/domain.md` | 도메인과 Cloudflare: dogu.im 네임서버, Pages `retrospect.dogu.im`, Worker `api.retrospect.dogu.im` → Cloud Run | 둘 다 | PM (대표가 실행) |
| `ops/loadtest.md` | 공개일 부하 테스트 방법과 결과 | 둘 다 | backend-dev |
| `ops/logging.md` | 운영 로그: 서울 로그 버킷·싱크·제외 필터·경보, 배포 뒤 확인 (#80) | 둘 다 | backend-dev (대표가 실행) |
| `ops/funnel.md` | 단계별 숫자 보기: 이벤트 날짜별·시즌 하나 건수 (gcloud + jq, 로그 탐색기, 승인 뒤 SQL) (#671) | 둘 다 | backend-dev (대표가 실행) |
| `marketing/` | 채널, 모집 흐름, 게시 초안(`drafts/`) | 사람 | marketer |
| `content/` | 질문 세트(`questions/`), 앱 안의 문구 초안 | 사람 | content-writer (대표 확정) |
| `engineering/workflow.md` | 브랜치, 커밋, PR, 릴리즈, 린팅, 계약 변경 등급, 동시 작업, Context7 | 에이전트 | PM |
| `engineering/tasks.md` | 태스크 관리: 이슈, 라벨, 보드, 계획 변경 | 둘 다 | PM |
| `engineering/frontend.md` | 프론트 규칙: 구조, API 타입 생성, 화면 원칙, 테스트 | 에이전트 | PM |
| `engineering/backend.md` | 백엔드 규칙: DB, 쿼리, 동시성, 마이그레이션, 안티패턴, 출시 전 점검 | 에이전트 | PM |
| `engineering/testing.md` | 테스트 전략 | 에이전트 | PM |
| `engineering/writing.md` | 에이전트용 문서 작성 규칙 | 에이전트 | PM |
| `decisions/` | 결정 기록(ADR), 번호순 | 둘 다 | 결정한 사람 |
| `archive/` | 대체된 문서, 지난 진행 로그 | — | — |
| `../progress/` | 진행 로그, 핸드오프 (PR마다 새 파일) | 에이전트 | 그 작업의 에이전트 |
| `../progress.md` | 2026-12-07 이전 진행 로그 (보관) | 에이전트 | — |
| `../features.json` | 기능 목록과 통과 여부 | 에이전트 | PM(목록), qa-reviewer(통과) |

- 레포 안의 문서가 단일 출처다. Notion에는 사람용 요약과 레포 링크만 둔다.
- "다음에 할 일"은 문서가 아니라 GitHub Issues에 둔다(`engineering/tasks.md`).

## 관리 규칙

1. **코드와 문서는 같은 커밋에서 바뀐다.** API, 데이터 모델, 화면 흐름, 환경 변수가 바뀌면 관련 문서도 고친다. 문서가 안 바뀐 변경은 `qa-reviewer`가 반려한다.
2. **결정은 ADR로 남긴다.** 되돌리기 어렵거나 여러 곳에 영향을 주는 결정은 `decisions/NNNN-제목.md`로 `_template.md`를 따라 쓴다. 결정을 바꿀 때는 원래 ADR을 지우지 않고 새 ADR에서 "대체함"으로 연결한다.
3. **문서는 짧게, 링크로 연결한다.** 같은 내용을 반복하지 않는다. 한 문서가 300줄을 넘으면 나눈다.
4. **사실만 쓴다.** 계획은 "예정", 결정은 "결정", 확인되지 않은 것은 "가정"이라고 표시한다.
5. **새 문서 첫 줄에 독자와 상태를 쓴다.** `> 독자: ... 상태: 초안 / 확정 / 대체됨(→ 경로).`
6. **대체된 문서는 `archive/`로 옮긴다.** 원래 자리에 두지 않는다. 에이전트가 옛 계획을 읽지 않게 하기 위해서다.
7. **용어는 `domain/glossary.md`만 쓴다.** 새 개념은 쓰기 전에 용어집에 먼저 추가한다.
8. **에이전트용 문서는 `engineering/writing.md` 규칙으로 쓴다.**
9. **진행 로그는 `progress/`에 PR마다 새 파일.** 남의 노트 파일은 고치지 않는다. 30일이 지난 파일은 `archive/progress-YYYY-MM.md`로 모은다.
10. **여러 PR이 보태는 목록은 한 줄에 항목 하나.** 한 문단에 이어 붙이면 병렬 PR이 같은 줄을 고쳐 충돌한다.

## 작업 브리핑 양식 (전문가에게 일을 맡길 때)

GitHub 이슈가 있으면 이슈 본문(`.github/ISSUE_TEMPLATE/task.md`)이 브리핑이다. 이슈 없이 맡길 때는 아래를 쓴다.

```
현황: 지금 상태, 관련 문서·커밋 경로
할 일: 무엇을, 왜
입력: 읽을 파일/문서 경로
범위: 건드릴 파일 / 건드리지 않을 것
완료 조건: 직접 실행할 명령과 기대 결과
금지: 이 작업에서 하면 안 되는 것
멈추고 물어볼 조건: 계약이 모호함 / 금지를 건드려야 함 / 비용·개인정보·원칙 영향
중단 대비: 단계가 끝날 때마다 커밋한다. 몇 분 넘게 걸리는 명령은 결과를 파일(/tmp/...)로 남긴다. 다시 시작하면 git status와 그 파일부터 확인한다
보고 형식: 한 일 / 결정한 것 / 완료 조건별 결과(명령과 출력) / 남은 것 / 막힌 것
```
