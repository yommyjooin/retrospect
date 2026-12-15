# 2026-12-15 main 브랜치 보호 문서 (#422)

## 한 일
- `docs/engineering/workflow.md`에 `main` 브랜치 보호의 실제 설정을 적었다: 필수 검사 다섯 개("server (lint, type, test)", "web (lint, type, test, build, API 타입)", "web e2e (Playwright Chromium)", "web e2e (WebKit 390)", "PR 제목 (Conventional Commits)"), 리뷰 강제·관리자 강제·엄격 모드 끔.
- QA 권고: `ci.yml` job 목록에 WebKit job, WebKit이 "web e2e"와 같은 경로 필터를 따른다는 줄, 엄격 모드를 끈 위험 한 문장.

## 결정과 이유
- 2026-12-15 대표 결정으로 보호를 켰다. 그전에는 보호가 꺼져 필수 검사가 없었는데 문서는 있다고 가정했다.
- 확인 명령: `gh api repos/yommyjooin/retrospect/branches/main/protection`.
- QA 1차 반려 사유는 이 노트가 없던 것이다. 문서 내용은 실제 설정·job 이름과 글자까지 같았다.

## 남은 일
- 없음.

## 막힌 것
- 없음.

## 다음 시작점
- PM 보드 #207.
