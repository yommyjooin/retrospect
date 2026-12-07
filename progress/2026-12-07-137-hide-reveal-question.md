# 2026-12-07 — 공개 전 공개일 질문 문장 숨기기 (#137)

- **한 일**: 계약(seasons·answers·events-and-logs: `InviteSeason`의 `after_reveal` 질문 `text`는 공개 전 `null`, 초대 열기는 시즌을 찾은 뒤 clock naive·예외면 `503`), 인수 테스트(a20e9a8, 95개), 서버(c577540: 질문 SELECT 목록에서 `CASE`로 글 자리를 `NULL`, `view_of(session, season, now)`), 웹(bcb5d12: API 타입 재생성, `toSeason`이 문장 없는 질문을 뺌, 모의 API).
- **결정**: 공개일 질문 = `answer_phase` `after_reveal` 질문(flows.md 7절 "용어"). 질문은 빼지 않고 `text`만 `null`(id·순서로 `has_mine`을 맞춘다). 시즌 주인은 `SeasonDetail`로 문장을 받는다. 숨김 판정은 `service.py` 안 `_` 함수(rules.py로 두면 계약에 없는 공개 이름이 생김).
- **QA 1차 반려 (12-07)**: ① events-and-logs "같은 `clock()` 값으로 가린다"에 테스트 없음(변형 M7: 이벤트용으로 clock을 한 번 더 읽어도 통과) → test-designer가 보탬. ② 이 노트 파일이 없었음 → 이 파일. 뮤테이션 M1–M6·M8 잡힘, mutmut(바뀐 함수 한정) 60개 중 58개, 살아남은 2개는 같은 동작 변이.
- **QA 2차 (12-07)**: 통과. 51cd1e9가 M7을 두 순서 모두 잡음(사본에서 재현), 관련 7개 파일 508 passed.
- **남은 일**: 대표 머지 승인(`acceptance-change` 라벨 필요). 권고: `_question_rows`의 `hide_reveal_text` 기본값 없애기(backend-dev, 다음에), clock naive가 ERROR 로그로 잡히는 운영 기준, flows.md 513줄·C-36 상태 갱신(planner).
- **막힌 것**: 없음.
- **다음 시작점**: 머지 뒤 planner에게 flows.md C-36 갱신, 권고 두 가지(hide_reveal_text 기본값, SteppingClock에 clock 호출 수 assert).
