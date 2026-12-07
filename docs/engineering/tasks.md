# 태스크 관리

> 독자: 에이전트와 사람. 상태: 확정.

## 무엇이 어디에 있나

| 질문 | 출처 | 누가 고치나 |
|---|---|---|
| 지금 유효한 계획과 순서는? | `docs/product/roadmap.md` | PM (대표 승인) |
| 다음에 무엇을 하나? | GitHub Issues + Projects 보드 | PM이 만들고, 에이전트는 상태만 바꾼다 |
| 무엇이 동작해야 하나? | `features.json` | PM(목록), qa-reviewer(통과 권고) |
| 어디까지 했나? | `progress/` (PR마다 새 파일) | 작업을 끝낸 에이전트 |
| 왜 그렇게 정했나? | `docs/decisions/` (ADR) | 결정한 사람 |

같은 내용을 두 곳에 쓰지 않는다. 다른 곳은 링크로 가리킨다.

## 이슈 하나 = 태스크 하나

- 이슈 1개 = 브랜치 1개 = PR 1개. PR 본문에 `Closes #<번호>`를 쓴다. 머지되면 이슈가 닫힌다.
- 이슈 본문은 `.github/ISSUE_TEMPLATE/task.md` 양식을 채운다. **이 본문이 에이전트 브리핑이다.** 현황, 할 일, 완료 조건(실행할 명령), 금지, 멈추고 물어볼 조건, 보고 형식.
- 크기: 하나의 PR로 리뷰할 수 있는 만큼(테스트 제외 300줄 이내). 크면 나눈다.
- 에이전트는 이슈를 시작할 때 이슈에 "시작" 코멘트를, 끝낼 때 보고 형식대로 코멘트를 남긴다.

## 라벨

| 라벨 | 뜻 |
|---|---|
| `type:feat`, `type:fix`, `type:docs`, `type:chore` | 작업 종류 |
| `agent:backend`, `agent:frontend`, `agent:test`, `agent:qa`, `agent:db`, `agent:design`, `agent:content`, `agent:marketing`, `agent:pm` | 담당 |
| `needs-owner` | 대표 결정 대기. 에이전트가 멈추고 질문을 남겼다 |
| `blocked` | 다른 이슈나 외부 일(발신번호 등록 등) 때문에 못 한다. 본문에 무엇 때문인지 쓴다 |
| `acceptance-change` | 인수 테스트를 바꾼 PR. 대표만 붙인다 |

## 보드 (GitHub Projects)

칸(Status): `Todo` → `In Progress` → `In Review` → `Owner Review` → `Done`.

- `Todo`: 시작 전. 새 이슈의 기본값.
- `In Progress`: 브랜치를 만들고 작업 중.
- `In Review`: qa-reviewer 판정 대기.
- `Owner Review`: QA 통과, 대표 머지 대기. 또는 `needs-owner`.
- `Done`: 이슈가 닫힘 / PR이 머지됨.
- 대표는 `Owner Review` 칸과 `needs-owner` 라벨만 보면 된다.

## 계획이 바뀔 때

1. `roadmap.md`를 고친다. 결정이 바뀌었으면 ADR을 쓴다.
2. 더 이상 하지 않을 이슈는 이유를 코멘트로 남기고 닫는다(`not planned`).
3. 새 순서대로 이슈를 만든다.
4. 대체된 문서는 지우지 않고 `docs/archive/`로 옮기고, 원래 자리에서 링크를 지운다.
