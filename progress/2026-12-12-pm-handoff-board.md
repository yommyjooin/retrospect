# 2026-12-12 — PM 인계 구조: PM 보드와 압축 훅 (PM)

- **한 일**: PM 상태의 원본을 GitHub 이슈 #207 본문(PM 보드)으로 정했다. 양식과 갱신 때는 `.claude/skills/pm-board/SKILL.md`에 있다. `.claude/hooks/pm-context.sh`를 더했다. PreCompact 때는 요약에 남길 것을 지침으로 내고, SessionStart(compact|resume) 때는 보드·열린 PR·최근 노트·git 상태를 다시 넣는다. 훅은 `.claude/settings.json`에 등록했다. CLAUDE.md에 보드 규칙과 PM용 Compact Instructions를 넣었다. session-start·handoff 스킬에 보드 단계를 더했다. #207의 옛 본문은 댓글로 옮기고 새 양식으로 다시 썼다.
- **결정**: 근거는 Anthropic "Effective harnesses for long-running agents"(진행 파일과 git을 세션마다 읽고 고친다)와 "Effective context engineering for AI agents"(창 밖에 구조화된 메모를 둔다)다. Claude Code 훅 문서에 따르면 PreCompact stdout은 압축 지침이 되고, SessionStart `compact`는 압축 뒤에 다시 넣으며, 한도는 10,000자다. 보드는 6,000자 안으로 둔다. 대표 결정은 원문으로 인용한다. 12-11 "응 넣어"를 빠뜨려 #287을 두 번 고친 일이 있어서다. 보드를 레포 파일이 아니라 이슈 본문에 둔 이유: 머지 없이 바로 고칠 수 있고, 다른 계정에서도 읽을 수 있다.
- **남은 일**: 다음 압축 때 훅 출력이 실제로 들어오는지 확인한다. CLAUDE.md의 `@AGENTS.md` 안 Compact Instructions가 자동 압축에 쓰이는지는 문서가 보장하지 않는다. 그래서 CLAUDE.md에 직접 넣었다.
- **막힌 것**: 없음.
- **다음 시작점**: `gh issue view 207`.
