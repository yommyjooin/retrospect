# 2026-12-10 — 혼자 시즌 안내·로그아웃 토스트 문장 확정 (#232)

- **한 일**:
  - content-writer가 문장 4개를 정했다: `docs/content/solo-season-logout-copy.md`.
  - designer가 시안에 옮겼다: `design/current/flow-02-before.{html,md}`, `design/current/diary-more.{html,md}`.
  - planner가 flows에 옮겼다: `docs/design/flows/00-common-states.md` 0-15, `02-yard-before.md`, `12-more.md`. 결정 기록(16, 부록)에는 덧붙임만 했다.
  - `design/tools/check.py` 점검: 두 시안, 두 테마 모두 0건(종료 코드 0).
- **결정**:
  - 링크 줄 글자: "관리에서 바꿀 수 있어요 ›" → "시즌 관리 열기 ›". 이유: 위 안내 문장과 말이 겹치지 않고, 누르면 가는 곳이 드러난다.
  - 스크린리더 이름: "시즌 관리 열기, 링크 시즌으로 바꾸는 곳". 이유: 보이는 글자로 시작하고 뜻이 드러난다.
  - 안내 문장 두 개와 토스트 "로그아웃했어요"는 임시 문장 그대로 확정했다.
- **남은 일**:
  - ~~대표가 12-10에 본 링크 글자가 바뀌었다. 대표 확인이 필요하면 PR에서 본다.~~ 대표 확인(12-10): "시즌 관리 열기 ›"로 확정.
  - 용어집에 "혼자 시즌", "링크 시즌", "시즌 관리" 풀이가 없다(PM 제안). → #239(대표 결정 12-10: 따로 PR).
  - 계정 삭제 뒤 토스트(flows 12절 41줄)는 아직 "문구 content-writer"다. 코드에는 "계정을 지웠어요"가 있다. → #240.
  - 로그아웃 확인 시트 문장 셋은 아직 임시다(`design/current/diary-more.md` 151줄). → #240.
  - `design/tools/README.md`는 `python`을 전제한다. 이 기기는 `uv run --no-project --with playwright python design/tools/check.py ...`로 돌렸다.
- **막힌 것**: 없음.
- **다음 시작점**: frontend-dev가 `web/`의 혼자 시즌 안내와 로그아웃 토스트에 `docs/content/solo-season-logout-copy.md` 문장을 넣는다.
