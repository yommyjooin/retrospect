#!/usr/bin/env bash
# PM 보드 훅. 압축 전후와 세션을 다시 열 때 PM 상태를 컨텍스트에 넣는다.
# 원본: GitHub 이슈 #207 본문(PM 보드). 양식과 갱신 규칙은 .claude/skills/pm-board/SKILL.md.
# 쓰는 곳: .claude/settings.json의 PreCompact, SessionStart(compact|resume).
# stdout 한도는 10,000자다(Claude Code 훅 문서). 보드는 6,000자 안으로 둔다.
# 실패해도 세션을 막지 않는다: 항상 exit 0.

set -u
BOARD_ISSUE="${PM_BOARD_ISSUE:-207}"
REPO="${PM_BOARD_REPO:-yommyjooin/retrospect}"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
CACHE="$ROOT/.claude/pm-board.local.md"
INPUT="$(cat 2>/dev/null || true)"
EVENT="$(printf '%s' "$INPUT" | jq -r '.hook_event_name // empty' 2>/dev/null)"
if [ -z "$EVENT" ]; then
  # jq가 없을 때: 문자열로 이벤트를 찾는다.
  case "$INPUT" in *'"PreCompact"'*) EVENT=PreCompact ;; *'"SessionStart"'*) EVENT=SessionStart ;; esac
fi

fetch_board() {
  local body
  body="$(GH_PROMPT_DISABLED=1 gh issue view "$BOARD_ISSUE" -R "$REPO" --json body --jq .body 2>/dev/null)"
  if [ -n "$body" ]; then
    printf '%s\n' "$body" > "$CACHE" 2>/dev/null
    printf '%s\n' "$body"
  elif [ -f "$CACHE" ]; then
    echo "(GitHub에서 받지 못해 마지막 사본을 보인다: $CACHE)"
    cat "$CACHE"
  else
    echo "(보드를 받지 못했다. gh issue view $BOARD_ISSUE 로 직접 읽는다.)"
  fi
}

if [ "$EVENT" = "PreCompact" ]; then
  # stdout은 압축 요약 지침이 된다.
  cat <<'EOF'
[PM 세션 압축 지침 — 이 세션이 PM(오케스트레이터)일 때 지킨다. 전문가 세션이면 AGENTS.md "압축 시 반드시 유지할 것"만 따른다.]
요약에 반드시 남긴다:
1. 열린 PR마다 번호, 브랜치, 단계(계약/인수 테스트/구현/QA/CI/머지 승인 대기), 다음 행동.
2. 돌고 있는 전문가 에이전트마다 맡긴 일과 PR·이슈 번호, 그리고 결과를 기다리는 중인지.
3. 대표에게 물었는데 아직 답이 없는 질문. 질문 문장과 PM 추천을 그대로 남긴다.
4. 이번 세션에서 대표가 내린 결정. 원문을 따옴표로 인용하고 날짜를 붙인다. PM 판단은 "PM 판단"으로 따로 적는다.
5. 대표가 새로 준 작업 규칙(어떻게 일하라는 말). 원문 그대로.
6. 만든 임시 작업 폴더(worktree), 백그라운드 명령, dev 서버·터널. 정리할 대상이다.
7. 후속 이슈 가운데 아직 분류하지 않은 것.
버려도 되는 것: 도구 출력 원문, 에이전트 보고의 세부 줄, 이미 머지된 PR의 과정.
압축 뒤 첫 행동: PM 보드(GitHub 이슈 #207)를 읽고 요약과 다른 점이 있으면 보드를 먼저 고친다.
EOF
  exit 0
fi

# SessionStart(compact|resume) 또는 직접 실행.
echo "[PM 보드 — 이 세션이 PM이면 여기서 이어받는다. 전문가 세션이면 무시한다.]"
echo
fetch_board | python3 -c 'import sys; t=sys.stdin.read(); n=len(t); print(t[:6000] + ("\n(6,000자에서 자름. 보드를 줄인다: /pm-board \"쓰는 법\")" if n > 6000 else ("\n(보드 %d자. 5,000자를 넘었다. 빼는 줄은 #207 댓글로 옮기고 줄인다: /pm-board \"쓰는 법\")" % n if n > 5000 else "")))'
echo
echo "---"
echo "[열린 PR]"
GH_PROMPT_DISABLED=1 gh pr list -R "$REPO" --state open --limit 15 \
  --json number,title,isDraft,headRefName \
  --jq '.[] | "#\(.number) \(if .isDraft then "초안" else "ready" end) \(.headRefName) — \(.title)"' 2>/dev/null \
  || echo "(gh pr list 실패)"
echo
echo "[최근 progress 노트]"
ls "$ROOT/progress" 2>/dev/null | grep -v README | sort -r | head -5
echo
echo "[git]"
git -C "$ROOT" status -sb 2>/dev/null | head -8
exit 0
