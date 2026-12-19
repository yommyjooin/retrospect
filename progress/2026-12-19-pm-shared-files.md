# 2026-12-19 PM 공용 파일 (AGENTS.md, 용어집)

## 한 일

- `AGENTS.md` web/ 줄: 남의 아지트 시즌 안 화면 문장을 #568 문장으로 바꿈(`SeasonHead`, `AnswerList`, 목록 카드·한 장 화면). 문장은 qa-568 제안.
- `AGENTS.md` server/ 줄: 아지트 조회와 아지트 말풍선(`PUT /me/azit/bubbles`, #501 #552) 한 줄 더함.
- `docs/domain/glossary.md`: "아지트 말풍선", "목록 카드", "한 장 화면" 세 줄 더함. 정의는 flows 11 "시즌 안 화면 공통"·"아지트 말풍선"과 계약 `azits.md`에서 가져옴.

## 결정과 이유

- "미리보기 실패 줄"은 용어집에 넣지 않는다(PM 판단). 시즌 안 화면 한 곳에서만 쓰는 화면 줄이라 flows 11 이름 표로 충분하다.
- "목록 카드"의 쓰지 않을 말에 "답 카드(이 화면에서)"를 적었다. planner가 이 화면에서 "답 카드"를 쓰지 말라고 했다(#568). 넘겨보기의 "답 카드"는 그대로다.

## 남은 일

- features.json: `season-view-unified`(#591)·`azit-bubble`(#594) 목록 항목은 각 PR에 이미 있다. 이 PR에서 바꾸지 않는다.
- #544(PR #559) 머지 뒤 AGENTS.md web/ 줄에 "다이어리 시즌 안 → 마당 보기"를 더한다.

## 다음 시작점

- `AGENTS.md` 41·42행, `docs/domain/glossary.md` "둘러보기 말풍선" 아래.
