# 2026-12-22 — 시즌 만들기 다듬기 구현 (#675)

- **한 일** (frontend-dev, 브랜치 `feat/675-season-create-polish`):
  - 1절 3단계: 공개일 질문 줄 그림자 없음, 칩을 머리글 옆(`.rqh`)에, 작은 보조 버튼 "+ 질문 더하기"(`btn line sm`, 3단계·2단계·관리 같은 모양).
  - 2절 고른 카드: 세트 카드·누가 카드(`WhoCards`, 만들기 4단계·관리 시트)가 바탕 `--cta-soft` + 눌림 + 체크 원, 바깥 줄 없음, 포커스 고리는 4px 띄움. `tokens.css`의 두 테마에 `--cta-soft`(남색 #FFE9D2, 초록 #FFF4CF)를 넣고 코드의 대체값을 걷었다. 토큰 맞춤 시험 때문에 `design/current/a4-base.css`에도 같은 두 줄을 더했다(designer 몫 파일).
  - 3절 요약: 종이 카드 `dl`, 이름이 위·값이 아래, "공개일"·"누가"·"외 N개", 시즌 이름 `--t-title`.
  - 4절 시즌 이름: `NameField`(미리 채우기 `defaultTitle`, 서울 연도, 손댄 이름 `titleTouched`, 칸 안 ×, 31자부터 `n/40`, 코드 포인트 40자 멈춤은 `beforeinput`에서 막고 붙여넣기는 남은 자리만 넣음, 포인터로 누를 때만 커서를 끝으로). 관리 이름 시트도 같은 칸(Q10-675c 기본값).
  - 5절 편집 모드: `ReorderList`가 `editing`일 때 [−][글][≡]. 만들기는 `removeQuestion`(확인 없이 + 되돌리기 토스트, `insertAtZoneIndex`로 제자리), 관리는 `pressMinus`(마지막 질문이면 안내 시트, 답이 달렸으면 `archiveByMinus` + 되돌리기, 아니면 지우기 확인 시트). 포커스는 `rowAfterRemoval` 규칙.
  - `owner.ts` `manage()`가 404를 `refused`로 돌려준다(다른 기기에서 지운 질문 → "지금은 바꿀 수 없어요" 한 줄, 인수 시험).
  - CI WebKit 목록과 `ci-steps.test.ts` 기대에 `create-polish/edit-create.e2e.ts`를 더했다(PM 지시, test 규칙 파일).
- **결정**: 되돌리기 토스트는 `ActionToast` 5초(flows 12 "되돌리기 토스트"). 토스트가 떠 있는 동안 화면 아래 여백을 더해 맨 아래 단추가 토스트 뒤에 갇히지 않게 했다. 평소 모드 고치기 시트의 "이 질문 빼기"도 같은 토스트(PM 판단 2). 키보드 Tab으로 칸에 들어올 때 글이 선택되는 브라우저 기본은 건드리지 않았다.
- **남은 일**: 문구(편집·완료·"{글} 빼기"·"외 N개"·"시즌 이름 지우기")는 content-writer 확정 전 가안. `docs/design/references.md` O-3과 시안 2차 5절의 "≡ 늘 보임", `17-conflicts.md` C-675a 상태는 designer·planner가 고친다.
- **막힌 것**: 없음.
- **다음 시작점**: QA(`qa-reviewer`) 검수. 인수 시험은 `web/tests/acceptance/create-polish/`(고치지 않음).
