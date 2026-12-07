---
name: weekly-retro
description: 매주 팀(에이전트 하네스)을 회고한다. 한 주의 진행·반려·PR을 돌아보고 규칙·에이전트·스킬 개선안을 PR로 올리고 대표용 주간 보고를 남긴다. 예약 작업이나 "/weekly-retro"로 실행.
---

# 주간 하네스 회고

우리 제품의 방식 그대로 팀을 회고한다: **무엇이 있었나 → 무엇을 알게 됐나 → 다음 주에 무엇을 바꿀까.** 점수를 매기지 않는다.

## 1. 기준 브랜치

- `main`에 `AGENTS.md`가 있으면 `main`에서 시작한다.
- 없으면(하네스 PR이 아직 머지 전) 열린 PR 중 가장 최근 head 브랜치에서 시작하고, 보고에 그 사실을 적는다.
- 새 브랜치: `chore/weekly-retro-YYYY-MM-DD`.

## 2. 지난 7일 모으기 (읽기만)

- `progress/`의 지난 7일 노트 파일, `git log --since="7 days ago" --oneline --all`
- 지난 7일간 PR: 제목, 상태, CI 결과(ready 뒤 결과만 센다. 초안 PR은 CI가 건너뜀=통과로 보인다, #163), qa-reviewer 판정과 **반려 사유**
- `features.json`의 `passes` 변화
- 주간 뮤테이션 워크플로 결과(살아남은 뮤턴트 중 명세상 중요한 것)
- Dependabot PR 목록
- Claude Code 변경 사항: `https://code.claude.com/docs/en/changelog`(또는 공식 릴리즈 노트)에서 지난 주 항목 — 서브에이전트, 스킬, 훅, MCP 관련만

## 3. 알게 된 것 찾기

- 같은 이유의 반려·재작업이 2번 이상 → 규칙이나 브리핑 양식이 빠뜨린 것
- 에이전트가 자주 묻거나 추측한 것 → 문서·계약 템플릿에 넣을 것
- 도구 변화 중 우리 하네스에 바로 쓸 수 있는 것
- 오래된 문서: 실제 레포 구조와 다른 서술(`AGENTS.md` 레포 구조, `docs/README.md` 문서 지도 등)
- 계획 어긋남: `docs/product/roadmap.md`의 순서·상태가 열린 이슈, `progress/`, `features.json`과 다른 곳
- 용어 어긋남: 지난 7일 변경에서 `docs/domain/glossary.md`의 "쓰지 않을 말"이 쓰인 곳, 용어집에 없는 새 이름
- 오래 멈춘 이슈: `needs-owner`나 `blocked`가 7일 넘게 붙은 이슈 → "대표 결정 필요"에 올린다
- 대체됐는데 `archive/`로 옮기지 않은 문서

## 4. 바꾸기 (PR로만)

- 고칠 것이 있으면 `AGENTS.md`, `.claude/agents/*`, `.claude/skills/*`, `docs/engineering/*` 수정안을 커밋한다. 각 변경에 "왜(어떤 사건 때문에)"를 커밋 본문에 쓴다.
- `progress/` 정리: 30일이 지난 노트 파일은 `docs/archive/progress-YYYY-MM.md`에 모으고 파일은 지운다. `progress.md`(12-07 이전 보관)는 30일이 지난 절을 같은 방식으로 옮긴다.
- **하지 않는 것**: 머지, 인수 테스트 수정, 원칙(`docs/product/vision.md`) 변경, 비용이 드는 설정. 필요하면 보고의 "대표 결정 필요"에 적는다.
- 바꿀 것이 없으면 PR을 만들지 않는다.
- PR 제목: `chore: weekly harness retro YYYY-MM-DD`

## 5. 주간 보고 (Notion)

Notion의 "에이전트 운영 체계 (Retrospect 팀)" 페이지 아래에 `주간 보고 YYYY-MM-DD` 하위 페이지를 만든다:

```
## 이번 주
- 머지/열린 PR, 통과한 기능
## 알게 된 것
- (반려·재작업의 공통 원인 등)
## 하네스 변경 제안
- (PR 링크, 무엇을 왜)
## 다음 주
- `progress/` 노트의 다음 시작점 기준 3개 이내
## 대표 결정 필요
- (없으면 "없음")
```

Notion에 접근할 수 없으면 같은 내용을 PR 본문(또는 PR이 없으면 `docs/reports/weekly-YYYY-MM-DD.md` 커밋)에 남긴다.
