---
name: pm-board
description: PM 세션의 상태를 GitHub 이슈 #207 본문(PM 보드)에 남긴다. 머지, 대표 결정, 에이전트 맡김·보고, 대표에게 질문, 압축 전, 세션 끝에 사용. 압축이나 계정 교체 뒤에도 PM이 놓치는 것 없이 이어가게 한다.
---

# PM 보드

PM은 상태를 대화에만 두지 않는다. 대화는 압축되면 줄고, 다른 계정·다른 도구는 대화를 볼 수 없다. PM 상태의 원본은 **GitHub 이슈 #207 본문**(PM 보드)이다.

- 압축 직후와 세션을 다시 열 때 `.claude/hooks/pm-context.sh`가 보드, 열린 PR, 최근 노트, git 상태를 컨텍스트에 넣는다(`.claude/settings.json`의 SessionStart `compact|resume`).
- 압축 직전에는 같은 스크립트가 "요약에 남길 것" 지침을 낸다(PreCompact).
- 근거: Anthropic "Effective harnesses for long-running agents"(진행 파일 + git, 세션마다 읽고 고침), "Effective context engineering for AI agents"(창 밖의 구조화된 메모), Claude Code 훅 문서(PreCompact stdout = 압축 지침, SessionStart `compact` = 압축 뒤 다시 넣기, 한도 10,000자).

## 언제 고치나

아래 일이 생기면 **그 차례가 끝나기 전에** 보드를 고친다. 여러 개가 한꺼번에 생기면 한 번에 고친다.

1. PR 머지, ready로 바꿈, 반려, 새 PR.
2. 대표 결정(원문 인용) 또는 대표에게 새 질문.
3. 전문가에게 일을 맡김, 또는 전문가 보고를 받음.
4. 후속 이슈를 만들거나 분류함.
5. 임시 작업 폴더·백그라운드 명령·서버를 만들거나 지움.
6. 압축 전(`/compact`), 세션 끝(`/handoff`).

## 양식 (6,000자 안)

```
> PM 보드. 원본은 이 본문이다. 갱신: YYYY-MM-DD HH:MM(서울), <세션 또는 계정>. 양식: .claude/skills/pm-board/SKILL.md. 마지막 기록: MM-DD ~ MM-DD

## 0. 상시 규칙 (대표 지시, 바뀔 때까지, 5개 안)
- 규칙 한 줄 ("원문", MM-DD)

## 1. 지금 하는 일
| 이슈/PR | 단계 | 맡은 쪽 | 다음 행동 |
(단계: 계약 / 인수 테스트 / 구현 / QA / CI / QA+CI / 머지 승인 대기 / 막힘)

## 2. 대표 결정 대기
- [질문] … / 추천: … / 물은 날

## 3. 최근 대표 결정 (레포 문서에 아직 없는 것만, 10개 안)
- MM-DD "원문" → 무엇을 정했나 (반영할 곳: 파일 또는 PR)

## 4. PM 판단 (대표 결정 아님, 뒤집을 수 있음)
- MM-DD … (이유)

## 5. 대기열 (우선순위 순)
- P0 … / P1 … (needs-triage 분류 결과 포함)

## 6. 정리할 것
- 작업 폴더, 백그라운드 명령, dev 서버·터널

## 7. 다음 행동 (1–3개)
```

## 쓰는 법

```
gh issue view 207 --json body --jq .body > .claude/pm-board.local.md   # 받기
# .claude/pm-board.local.md 고치기
gh issue edit 207 --body-file .claude/pm-board.local.md               # 올리기
```

- `.claude/pm-board.local.md`는 커밋하지 않는다(`.gitignore`). 훅이 GitHub에 닿지 못할 때 사본으로 쓴다.
- 본문은 "지금"만 담는다. 머지 승인("응 진행해" → #N 머지)은 3절에 쓰지 않는다. PR 기록과 progress 노트에 이미 있다.
- 3절의 결정이 flows·계약·ADR에 들어가면 3절에서 뺀다. 같은 지시가 계속 쓰이면 0절 상시 규칙으로 옮긴다.
- 5,000자를 넘으면(훅이 알린다) 줄인다: 빼는 줄은 지우지 않고 #207 댓글 "기록 (MM-DD ~ MM-DD)"에 원문 그대로 옮긴 뒤 본문에서 뺀다. 머리줄의 "마지막 기록"을 고친다. 6,000자는 넘기지 않는다(훅이 자른다).
- 결정은 원문을 따옴표로 남긴다. 요약하면 뜻이 바뀐다(예: 12-11 "응 넣어"를 빠뜨려 #287을 두 번 고쳤다).
- 전문가 세션은 보드를 고치지 않는다. 제안은 보고에 적는다.
- 세션 끝에는 `/handoff`대로 progress 노트도 쓴다(`progress/README.md` 규칙, 이슈가 없으면 번호 자리에 `pm`). 보드는 "지금", 노트는 "그날 한 일과 이유"다.
