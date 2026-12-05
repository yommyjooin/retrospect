---
name: design-check
description: design/ 시안(HTML)을 만들거나 고친 뒤, 넘기기 전에 점검·스크린샷을 돌리고 결과를 보고한다. designer와 qa-reviewer가 쓴다.
---

# design-check

1. 글꼴이 없으면 `bash design/tools/fonts.sh`.
2. `python design/tools/check.py <고친 html들> --shots /tmp/shots` 를 돌린다. 테마는 기본 두 개(fir, night).
3. 종료 코드가 1이면 고치고 다시 돌린다. 공통 CSS(`design/current/a4-base.css`) 값이 원인이면 고치지 말고 PM에게 보고한다.
4. 스크린샷을 Read로 열어 본다: 원칙(점수·진행 표시·공개 전 본문 없음), `docs/design/references.md` 0절 "피할 것", 싸이월드 요소 없음(`docs/design/mobile-a4.md`).
5. 보고에 점검 결과 한 줄(파일·테마별 숫자)과 스크린샷 경로를 넣는다. PNG는 커밋하지 않는다.
