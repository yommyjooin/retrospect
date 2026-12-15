# 2026-12-15 — 닫힌 시즌 시트에서 쓰기·다시 남기기 숨기기, 나만 보는 답만 있는 사람의 "내 답" 칩 (#410, #401)

- **한 일**:
  - 인수 테스트(test-designer, 572ec84): `web/tests/acceptance/closed-season/`(before-reveal, after-reveal, helpers). 프로젝트마다 32개. CI 목록(`ci.yml`, `web/tests/rules/ci-steps.test.ts`)에 넣었다.
  - 재현: main 코드에서 프로젝트마다 13개 실패(chromium-390·360 같음). #410: 닫힌 시즌의 답 없는 질문 줄에 "쓰기"(공개 전 모든 사람, 공개 후 읽는 사람), 글쓰기에 "남기기"·"다시 남기기". #401: 공개 후 닫힌 시즌의 나만 보는 답만 있는 사람에게 "내 답" 칩이 없음. 열린 시즌 반례 11개는 main에서도 통과.
  - 변형 확인(test-designer): 틀린 구현 넷(closed를 모든 시즌에 적용, 함께하지 않은 사람 줄 모두 칩, 고치기 "남기기" 남김, "저장"까지 숨김) 모두 잡힘.
  - 구현(frontend-dev, ebe174e): `ReadSheet.svelte`(닫힌 시즌은 내 답이 있는 줄에만 칩), `QuestionSheet.svelte`·`PaperWriter.svelte`에 `closed` 속성, `i/[code]/+page.svelte`가 `season.closed`를 넘김. `docs/engineering/frontend.md` 한 문장.
  - 검사(frontend-dev 보고): lint·check·test 통과(808개). closed-season 64개 통과. flow-02·flow-03·read-sheet-login·diary 1016개 통과. `git diff 572ec84 -- web/tests/acceptance/` 비어 있음.
- **결정**:
  - 나만 보는 답만 있는 사람은 지금 모의 API에서 summary null + 답 목록 "mine"으로 만든다(#420 뒤 기준: 공개 답 1개 이상이 함께한 사람).
  - 닫힌 시즌에 보이는 내 답의 글쓰기: "남기기" 없음, "나만 보기로 바꾸기" 있음(00 68줄 "고쳐 남기기 안 됨", 03 "닫힌 시즌: 나만 보기 됨"). 입력칸은 읽기 전용(frontend-dev 판단, 테스트가 보지 않음).
  - 칩 접근 이름은 지금 이름(", 내 답 고치기")을 그대로 쓴다.
  - 계약 변경 없음. server/ 변경 없음. DB 변경 없음.
- **남은 일**:
  - flows 07 95줄 "지금 구현은 글자만이다"와 17 C-401a 상태 갱신(planner).
  - 데모 모의 장면(`web/src/mocks`)에 닫힌 시즌 × 나만 보는 답만 있는 사람이 없다(닫힌 모의 시즌 `J01N-BBBB`는 질문마다 내 답이 있음). 필요하면 후속.
  - QA(qa-reviewer), 초안 PR, `acceptance-change` 라벨.
- **막힌 것**: 없음.
- **다음 시작점**: `web/src/lib/features/answer/ReadSheet.svelte`, `web/tests/acceptance/closed-season/README.md`.
