# 2026-12-15 — 공개 후 읽기 시트의 로그인 링크 (#262)

- **한 일**:
  - 인수 테스트(test-designer): `web/tests/acceptance/read-sheet-login/`(`link`, `sheet`, `after-login` 세 파일, 31개). 흐름 `01-entry.md` 1-C 두 표, `07-after-reveal.md` 88·94줄, `04-login.md`만 보고 썼다. CI 목록(`.github/workflows/ci.yml`, `web/tests/rules/ci-steps.test.ts`)에 더했다.
  - 구현(frontend-dev): `ReadSheet.svelte`에 `onlogin`·`closed` 인자. 함께하지 않은 사람·로그인 안 함·공개 후의 [질문] 칸에서 맨 위 한 줄 바로 아래에 밑줄 글자 링크 "이미 답을 남겼다면 로그인"(aria-label 8-A). 닫힌 시즌은 맨 위 한 줄과 "쓰기"를 없애 링크가 맨 위에 온다(07 94줄). `LoginSheet`는 이미 있는 `purpose` 인자에 `'login'` 갈래(제목 "로그인", 한 줄 7-a)만 더했다. 단계·0:00 동작은 그대로다. `/i/[code]/+page.svelte`에 `openReadLogin`·`afterReadLogin`·`resumeKakaoLogin`. 카카오는 `action: 'login'`, 돌아올 곳은 그 마당(`takeKakaoLoginHandoff`).
  - `features.json` 항목 `web-read-sheet-login`(passes false).
- **결정**:
  - 문구는 `docs/content/season-tab-copy.md` 6·7·8절(확정 12-12)을 그대로 썼다.
  - 닫힌 시즌 맨 위 한 줄은 "없음"으로 했다(07 18행 "문장 또는 없음"). 문장을 새로 만들지 않았다.
  - `tests/rules/build-output.test.ts`의 데모 표지 `/시트 열기/`가 새 aria-label에 걸려서, 표지를 데모에만 있는 모양으로 좁혔다(운영 문구는 그대로).
- **남은 일**: 검수(qa-reviewer). 모호점 4개는 `web/tests/acceptance/read-sheet-login/README.md`(로그인 뒤 읽기 시트를 닫을지, 닫힌 시즌 맨 위 문장, 링크와 시트 탭의 위아래, "바로 아래" 허용 오차).
- **막힌 것**: 없음. 로컬 4173 포트를 다른 작업 폴더가 잡고 있어 `PW_PORT=4262`로 돌렸다.
- **다음 시작점**: `web/src/routes/i/[code]/+page.svelte`의 `openReadLogin`, `web/src/lib/features/answer/ReadSheet.svelte`.
