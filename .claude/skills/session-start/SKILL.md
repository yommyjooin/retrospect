---
name: session-start
description: 새 세션을 시작할 때 레포의 현재 상태를 파악하고 오늘 할 작업 하나를 고른다. 세션 첫 단계로 사용.
---

# 세션 시작

1. `git fetch`하고 `origin/main` 최신에서 시작한다. 이어서 하는 브랜치면 먼저 `origin/main`을 합친다.
1.5. PM 세션이면 PM 보드(`gh issue view 207`)를 먼저 읽는다. 보드의 "지금 하는 일"과 "대표 결정 대기"가 오늘 일의 출발점이다(`/pm-board`).
2. `ls progress/ | sort -r | head -10`으로 최근 노트를 읽는다(이 작업의 이슈 번호 파일이 있으면 그것부터). `git log --oneline -20`과 `git status`로 최근 변경과 남은 변경을 확인한다.
3. `features.json`에서 `passes: false`인 기능과 핸드오프의 "다음 시작점"을 비교해 작업 **하나**를 고른다.
4. 코드가 있다면 앱을 띄워 기본 동작을 확인한다. 깨져 있으면 그것부터 고친다.
4.5. 고른 작업이 서버 작업이면 `docs/engineering/backend.md`를, 화면 작업이면 `docs/engineering/frontend.md`를 읽는다. `/feature`로 진행하고, 구현 전 설계 메모 단계(3a)를 건너뛰지 않는다.
5. 대표에게 세 줄로 알린다:
   - 지금 상태
   - 이번 세션에서 할 일 하나와 완료 기준
   - 대표 결정이 필요한 것 (없으면 "없음")
