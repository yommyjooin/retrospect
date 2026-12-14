# 2026-12-14 — 인증번호 화면: 다시 받기는 0:00 뒤, "번호 고치기" 대신 머리 ← (#290)

- **한 일**:
  - 시안 `design/current/otp-header-back-1214.html`·`.md` (designer, 6ba683c). 시트 안 단계 머리와 화면 머리의 ←가 같은 모양이다. design-check 결과: 콘솔 0, 48px 미만 0, 13px 미만 0, 대비 미달 0.
  - 흐름 `docs/design/flows/04-login.md` "다시 받기와 머리 ←", `12-more.md` 계정 삭제, 00·16·appendix (planner, 1f37041). 요구사항 auth·account-delete (1d313ed). system.md·mobile-a4.md (PM, ca7939f). 문구 `docs/content/otp-header-back-copy.md` (content-writer, 240a960).
  - 인수 테스트 flow-01 login-errors·login-503, account-delete delete·look, flow-04/pixel-icon.ts (test-designer, 87532ec·a9b7e7d). 구현 전에는 35개가 실패했다. 일부러 틀린 구현 셋을 넣은 사본에서 모두 잡혔다.
  - 구현 (frontend-dev, 731a5d5·40bd943):
    - `web/src/lib/ui/BackButton.svelte`·`BackHead.svelte`를 만들고 `Sheet`에 `lead` 자리를 더했다.
    - 로그인 시트·계정 삭제·닉네임 바꾸기·시즌 만들기·시즌 관리·코드 입력의 ←를 이 부품으로 옮겼다.
    - 받은 기록(Q4-12 C)은 `features/auth/sentRecord.ts`에 있다. 페이지 메모리에만 두고 번호 원문은 두지 않는다.
- **결정**:
  - 대표 12-11 원문: "(b) 남은 시간 3:00이 끝난 뒤다. 그 전에는 보이지 않는다. 서버 계약(60초 간격)은 그대로 둔다(화면이 더 늦게 보일 뿐)."
  - PM 판단 (뒤집을 수 있다):
    - 계정 삭제 ←의 이름("뒤로")과 동작(나감)은 그대로 둔다. 번호가 고정이라 번호 입력 단계가 없다.
    - 로그인 ←의 이름은 "번호 입력으로 돌아가기"다(content-writer).
  - ❓Q4-290a·b·c는 이슈 댓글로 대표에게 물었다. 답이 올 때까지 추천 A로 진행한다.
  - frontend-dev 판단 (흐름에 없음, QA·대표 확인 대상):
    - 받기가 503이었던 기록으로 돌아오면 503 상황 문구를 다시 보인다.
    - CreateSeason·ManageSeason 머리 줄의 좌우 여백을 8px에서 `--pad`로 바꿨다.
- **남은 일**:
  - QA(qa-reviewer)와 초안 PR.
  - test-designer 모호점 4–7 (0:00 뒤 다시 받기가 500·끊김일 때, 잠금 중 0:00이 될 때의 문장, 503 기록으로 돌아올 때의 상황 문구, 요청 중 ← 테스트)은 후속 이슈 후보다.
  - `nickname-change/branches.e2e.ts:244`는 원래 있던 flaky다. 변경 전 30번 중 6번, 변경 뒤 30번 중 5번 실패했다.
  - OwnerHead·AnswerFlip·InviteSheet(#291)는 옮기지 않았다.
- **막힌 것**: 없음.
- **다음 시작점**: PR 본문과 이 노트의 "남은 일". 대표 답이 A가 아니면 `docs/design/flows/04-login.md` ❓Q4-290a–c와 해당 인수 테스트부터 고친다.

## QA (2026-12-14, qa-reviewer 새 컨텍스트): 통과

- 명령: lint 0, check 0 오류 0 경고, vitest 778 통과, 인수 테스트(login-errors·login-503·account-delete, chromium-390) 146 통과.
- 직접 눌러 보기(390·360): 2:59·1:59·0:01에는 다시 받기가 DOM·접근성 트리·Tab 순서에 없다. 0:00에는 칸 오류와 켜진 "인증번호 다시 받기"가 같이 보인다. 두 ←는 x=8, 48×48로 같다. ←는 history를 늘리지 않는다. 같은 번호로 3분 안에 받으면 요청이 1번이다. 저장소에 번호가 없다.
- 수동 뮤테이션 7개(60초에 보임, 꺼진 채 그림, ←가 닫음, 202 뒤 칸 비움 빠짐, sentRecord 경계·시간·번호) 모두 잡혔다.
- 후속: 503 기록으로 돌아올 때 문구 21을 다시 보이는 것을 흐름과 테스트에 적기, ← 뒤 history·저장소·요청 중 ← 테스트, 계정 삭제 ← 이름 → 후속 이슈(아래 PR "후속").
- PM이 `docs/design/mobile-a4.md` 12-06 12차 절에 "12-11 #290이 덮음" 줄을 더했다(QA 후보 4).
