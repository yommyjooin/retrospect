# 2026-12-10 — flows.md를 절마다 나누기 (PM)

- **한 일**: `docs/design/flows.md`(3691줄, 560KB)를 절 22개 파일 `docs/design/flows/NN-*.md`로 나눴다. `flows.md`는 머리(상태 줄)와 지도 표만 남았다.
  - 내용은 한 글자도 바꾸지 않았다. 다시 이어 붙이면 원본과 같다(`split_flows.py --check`).
  - AGENTS.md, planner.md, designer.md에 "필요한 절 파일만 읽는다"를 넣었다.
- **결정**: 작업마다 명세 전체를 읽어 토큰이 많이 들었다(대표 12-10 요청). 절 번호는 그대로 둬서 "flows.md N절" 참조가 계속 맞는다.
- **남은 일**: 옛 한 파일을 고친 열린 브랜치는 `feat/30-kakao-login`(PR #189) 하나다. 합치는 법은 `docs/design/flows/split_flows.py` 머리에 적었고 #30·#207에 댓글로 남겼다.
- **다음 시작점**: `docs/design/flows.md`.
