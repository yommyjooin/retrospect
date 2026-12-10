# 2026-12-10 — QA 2·3차와 마무리 (#233)

- **한 일**:
  - F1 고침: 종이 꼬리표 `web/src/lib/features/account/ErrTag.svelte`. 테마 위 `.btn.line` = `--on-bg` 52(다시 받기 48), 꺼짐 = `--on-bg-sub` 점선. 측정 대비: 오류 7.2:1, 꺼진 버튼 10.3:1(남색)·7.2:1(전나무).
  - 루프 버그 고침(main에도 있었음): `confirm()` 500·응답 없음 갈래의 `lastTried = ''`가 `POST /me/delete`를 끝없이 다시 보냈다(3초에 816번). 이제 칸을 고칠 때만 다시 보낸다.
  - `Field`에 선택 prop `invalid`·`describedby`(문서 `docs/architecture/web-client-parts.md`). 다른 호출자 출력은 같다.
  - origin/main 머지: `Field.svelte` 충돌을 main #226 `soft`와 합쳐 풂(`invalid = (error && !soft) || invalidOutside`).
- **QA 2차 (반려)**: G1 500·응답 없음 뒤 "다시 확인"이 뜸(명세는 503 뒤에만). G2 b264388이 인수 테스트 README 두 절을 지움.
- **결정**: G1은 명세대로(a). 500·응답 없음 뒤 "다시 확인" 없음, 칸을 고칠 때만 다시 보냄. 칸을 고치면 오류 꼬리표도 사라짐. 꼬리표는 칸의 `aria-describedby`로 잇는다.
- **QA 3차 (통과)**: check 0/0, lint 0, vitest 699, acceptance 228, e2e 816 통과. 뮤테이션 S1–S3 모두 잡힘. `features.json` `account-delete`는 이미 `passes: true`이고 그대로 둔다.
- **남은 일**:
  - planner·designer: 503 꼬리표 role, 500 줄, 응답 없음 모양, 시안 낡은 줄 → #255.
  - frontend: `YardTop`·`AnswerFlip` 9칸 아이콘, `Sheet` 닫기 × → #254. `TabBar`·`ReadSheet` 꺾쇠는 시안부터.
  - 로그인 오류 꼬리표 모양 → #243(`ErrTag` 공용화 제안 댓글).
  - (권고) 바쁜 기계에서 e2e webServer 60초 시간 초과가 난다(`npm run build` 63초). `playwright.config.ts` timeout 검토.
- **QA 4차 (통과)**: 확인 503 뒤 다시 받기가 500·응답 없음이면 꼬리표 둘이 같은 id로 뜨던 것을 고침(abb8702 테스트, e805857 `resend()` 시작 때 확인 상태 비움). 되돌린 사본에서 새 테스트 2개 실패 확인. e2e 818 통과.
- **다음 시작점**: PR #252 머지 승인 대기.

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
