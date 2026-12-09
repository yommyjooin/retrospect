# 2026-12-09 — 계정 삭제 화면 시안 (#195)

- **한 일**:
  - designer: `design/current/flow-12-account-delete.html`/`.md` 새로. 정지 화면 26장: 더보기 입구 두 안(E-A·E-B), 미리 보기(불러오는 중·실패 둘·답 없음·기본 두 안·주인 시즌 둘 다·받기 429 세 갈래·연결 끊김), 인증번호(받은 직후 두 안·확인 중·받기 503·틀림·0:00·확인 503 두 안·잠금·다시 받기), 끝(웹 첫 주소 + 토스트, 로그인 전). 계약 오류 코드 전부를 `.md` 오류 표에 대응.
  - 확인 503 뒤 "다시 확인" 버튼은 점선 자리(`.slot197`)만, #197 링크.
  - `docs/design/references.md` 맨 끝 "계정 삭제 화면 (2026-12-09, designer, #195)" 절(Google Play, Apple, Day One).
  - 점검: `python3 design/tools/check.py design/current/flow-12-account-delete.html --shots /tmp/shots-195` → fir·night 모두 0건, 종료 0. 스크린샷 직접 확인.
- **결정**: 공통 CSS `a4-base.css` 그대로 + 흐름 01 조각, 새 토큰 없음. "인증번호 받기"는 지우지 않으므로 `--cta`(빨강 아님). 받기 429 문장은 칸이 없어 주 버튼 바로 위. 웹과 다른 곳은 `.md` 표(14줄), web은 고치지 않음.
- **남은 일**:
  - 대표가 고를 것 4개(❓D-195c 입구, D-195d 목록 모양, D-195e 그만두기, D-195f 확인 503 문장 모양). D-195f는 #197과 같은 답으로 맞춘다.
  - planner: ❓D-195a(확인 중 표시), ❓D-195b(403·invalid_body 화면), C-195a(묶음 설명 vs system 9-1), C-195b(`answer_count` 0 판단).
  - content-writer: `.md` 문구 표의 "임시" 줄.
  - frontend-dev: 대표 결정 뒤 웹과 다른 곳 표 대조. 더보기 화면은 아직 없음.
- **막힌 것**: 없음.
- **다음 시작점**: `design/current/flow-12-account-delete.md` "대표가 고를 것"과 "웹과 다른 곳".
