# 2026-12-10 — 픽셀 아이콘·계정 삭제 인증번호 화면·묶음 카드 (#233)

- **한 일**:
  - 인수 테스트(test-designer): `web/tests/acceptance/flow-04/pixel-icons.e2e.ts`, `flow-04/pixel-icon.ts`, `account-delete/look.e2e.ts`.
  - 구현(frontend-dev): `web/src/lib/ui/PixelIcon.svelte`(←·공유·×, 5절 원본). `OwnerHead`·`ManageSeason`·`CreateSeason`·`DeleteAccount`의 선 아이콘을 바꿈. `DeleteAccount` 인증번호 단계는 테마 바탕이고 아래 "그만두기"가 없음. 미리 보기는 묶음 카드. 확인 `503` 문장은 먹 글 꼬리표.
  - CI 목록에 새 파일 두 개(`ci.yml`, `tests/rules/ci-steps.test.ts`). 문서 `docs/engineering/frontend.md` 한 줄.
- **QA 1차 (반려)**:
  - F1 높음: 인증번호 단계를 테마로 바꿨지만 `Field` 오류(`--err`)와 꺼진 버튼(`--sub`, 먹 테두리)이 종이용 색 그대로. 남색·전나무 위 대비 1.2–2.1:1. 시안은 오류 = 종이 `.errtag`, 테마 위 `.btn.line` = `--on-bg` 테두리 52, 꺼짐 = `--on-bg-sub` 점선(`flow-12-account-delete.html` 154·178행).
  - F2: 이 노트가 없었음.
  - F3 낮음: 503 꼬리표 세부 값(모서리 10, 위 14, "다시 확인" 위 10·높이 52)이 시안과 다름.
  - F4 낮음: `OwnerHead.svelte` `.tbtn` 규칙이 두 덩어리.
- **결정** (PM, 명세 빈칸):
  - 인증번호 단계 머리 ←: `--on-bg` 색, 그림자 없음. 로그인은 시트라 비교할 머리 ←가 없다.
  - 봉투 그림 색: 시안 `#FFF6E0` 대신 `--paper`. 새 토큰을 더하지 않는다.
  - 503 문장은 `role=alert` 그대로.
  - `Yard`·`Sheet` 닫기·`TabBar`는 범위 밖(이슈 "다섯 곳").
- **남은 일**: F1·F3·F4 고치기와 F1 인수 테스트 → QA 2차 → PR ready.
- **막힌 것**: 없음.
- **보고만 (시안 주인 designer)**: `flow-12-account-delete.md` "웹과 다른 곳" 표의 "확인 `503` 문장" 줄이 아직 "O-7은 ❓Q12-184b 비교안"이다. 결정 표(12-10 B)와 부딪친다.
- **다음 시작점**: `web/src/lib/features/account/DeleteAccount.svelte` 인증번호 단계 스타일.
