# 2026-12-12 — 닉네임 바꾸기 화면과 더보기 (#283, frontend-dev)

- **한 일**: 더보기 `/more`(맨 위 "닉네임" 줄, 맨 아래 "계정 삭제" 링크, 아래 탭)와 닉네임 바꾸기 `/more/nickname`(확인 시트, 분기표, 되돌리기 토스트 5초). 아래 탭 "더보기"는 `/more`. 코드는 `web/src/lib/features/account/`(`MoreScreen`, `NicknameChange`, `nickname.ts`, `nickname-messages.ts`, `handoff.ts`), 라우트 `web/src/routes/more/`. 새 ui 부품 `lib/ui/ActionToast.svelte`(글자 버튼 + 5초 + 멈춤), `Sheet`에 `closeDisabled`. 인수 테스트 83개를 고치지 않고 통과(390·360).
- **결정**: PM 판단 12-12 그대로. {때}는 정시 초과 시 다음 정시로 올림, 자정 "오전 12시"(`formatWhen`). "정하기"는 `LoginSheet`의 닉네임 단계(`purpose: 'login'`, "이 이름으로 시작하기")를 기록 하나로 열고 끝나면 더보기에 머문다. 바꾸기 실패 토스트의 다시 시도 = 시트를 다시 거침, 되돌리기 실패의 다시 시도 = 시트 없이 같은 요청. 겹침 오류·제안 칩은 칩을 눌러도 다음 주 버튼까지 그대로(테스트 `taken_name_shows_the_error…`가 칩 뒤에도 `aria-describedby`를 요구한다). 바꾸기 화면이 닫힐 때 더보기에서 온 길이면 `history.back()`, 아니면 기록을 바꿔 넣는다. 화면 사이 알림은 `handoff.ts`(모듈 값 하나, 더보기가 꺼내 비운다).
- **남은 일**: `flow-01c/routes.test.ts` 라우트 목록에 `/more`·`/more/nickname` 추가(PM). CI `web-e2e`의 `playwright --list` 확인 목록에 `nickname-change/` 일곱 파일을 넣을지(PM, `ci-steps.test.ts`). 더보기 "연결된 로그인"·"로그아웃" 줄(#338). 로드 중 문구는 없다(복사본에 자리 없음, 칸·주 버튼만 꺼짐).
- **막힌 것**: 없음.
- **다음 시작점**: `docs/design/flows/12-more.md` "연결된 로그인", "로그아웃" → `web/src/lib/features/account/MoreScreen.svelte`에 줄을 더한다.
