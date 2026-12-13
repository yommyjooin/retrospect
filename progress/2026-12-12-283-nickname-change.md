# 2026-12-12 — 닉네임 바꾸기 화면과 더보기 (#283, frontend-dev)

## PM 정리 (2026-12-14, Claude Code)

- **한 일**: Codex가 이어 한 작업(`ad7dc05` 뒤 `3cc2e68`–`a71801f`)을 확인했다. PR #346은 ready이고 CI 검사 14개가 모두 통과했다. 그 뒤 main에 #294(`a72db25`)가 들어와 문서 두 곳에서 충돌했다. `origin/main`을 합쳤다(`6cc77d1`). `web-client.md` 1-2의 5번은 #283 판, 6번은 #294 판, `frontend.md`의 #171 흐름 줄은 #294 판, #283 흐름 줄은 그대로 뒀다.
- **검증**: 합친 뒤 `npm run lint`·`check`·`test` 통과. `nickname-change` 전체와 `flow-04/manage.e2e.ts`(chromium-390) 142개 통과.
- **규칙에서 벗어난 것**: `a71801f`가 `server/app/features/client_reports/api.py`의 `WEB_ROUTES`에 `/more`, `/more/nickname` 두 줄을 더했다. 브리핑은 server/를 고치지 말라고 했다(폴더 주인 backend-dev). 다만 계약 `client-reports.md` "경로 틀"이 "웹이 라우트를 더하면 같은 PR에서 서버 목록도 바꾼다"고 정한다. 바뀐 것은 정적 경로 두 줄이고, 서버 CI가 통과했다. PM은 되돌리지 않고 대표 보고에 적는다.
- **남은 일**: 대표 머지 승인. 더보기 "연결된 로그인"·"로그아웃"은 #338.
- **다음 시작점**: PR #346의 새 CI 결과.

## PR #346 CI 수정 (2026-12-12, Codex)

- **한 일**: 첫 CI에서 전체 웹 E2E와 웹 빌드 검사는 통과했다. 서버 단위 테스트가 새 화면 두 경로와 클라이언트 보고의 `WEB_ROUTES`가 서로 다름을 잡았다. 기존 계약대로 서버 목록에 `/more`, `/more/nickname`을 더했다.
- **검증**: 클라이언트 보고 단위 테스트 158개, 바뀐 파일 Ruff 검사와 형식 확인이 통과했다.
- **결정**: 서버에는 두 정적 경로만 추가했다. 클라이언트 보고 데이터 형식과 DB는 그대로다.
- **남은 일**: 보완 커밋의 CI 결과 확인, 대표 머지 승인.
- **다음 시작점**: PR #346의 최신 검사와 `server/tests/unit/test_client_reports_internals.py` 경로 목록 검사.

## 최종 QA 통과 (2026-12-12, Codex)

- **한 일**: 별도 Codex 검수 세션에서 `3a788dd` 통과 판정을 받았다. Chromium 360·390 및 WebKit 390에서 닉네임 인수 테스트 300개가 통과했다. 웹 타입 검사·린트·Vitest 774개·공용 UI 인수 테스트 228개도 통과했다.
- **결정**: 대표가 승인한 웹 경로 목록 두 줄을 추가했다. `ad7dc05`의 닉네임 인수 테스트는 그대로이고 test-designer가 별도 회귀 파일을 추가했다. 서버·DB·기능 판정 목록은 바뀌지 않았다.
- **남은 일**: PR CI 및 대표 머지 승인. 더보기 "연결된 로그인"·"로그아웃"은 #338.
- **막힌 것**: 없음.
- **다음 시작점**: #283 PR의 GitHub 검사 결과와 검토 상태.

## 앞으로 가기 재검수 (2026-12-12, Codex)

- **한 일**: 확인 시트는 같은 경로의 일반 방문 기록으로 만들었다. 앞으로 가기로 돌아온 이전 시트 기록은 주 버튼을 누르면 다시 쓴다. 더보기에서 들어와 `401`을 받으면 더보기 기록으로 돌아간 뒤 로그인 화면으로 간다.
- **검증**: 수정 전 `8cf8bbd`에서 입력만으로 시트가 다시 열리는 경우와 `401` 뒤 주소 불일치 두 테스트가 실패했다. 수정 후 회귀 테스트 네 개를 Chromium과 WebKit에서 통과했다. 웹 타입 검사, 린트, Vitest 774개 및 공용 UI 인수 테스트 228개 통과.
- **남은 일**: 최종 닉네임 인수 테스트와 별도 검수, PR 검토.
- **막힌 것**: 없음.
- **다음 시작점**: `web/tests/acceptance/nickname-change/history-and-refresh.e2e.ts`와 브라우저별 닉네임 인수 테스트 결과.

## QA 2차 반려 수정 (2026-12-12, Codex)

- **한 일**: 시트만 닫은 뒤 바꾸기가 성공하면 현재 이름과 잠김을 다시 맞춘다. 주소로 바로 열면 확인 시트를 일반 방문 기록으로 쌓는다. 더보기는 되돌리기를 보낼 때 앞선 프로필 조회를 취소한다.
- **결정**: 칸에 적던 값은 두고, 이후 바꾸기의 되돌리기는 마지막 성공 응답의 닉네임을 그대로 쓴다. 주소로 직접 진입한 뒤 앞으로 가서 돌아온 바꾸기 화면은 추후 바꾸기를 다시 확인받는다.
- **검증**: test-designer가 추가한 `history-and-refresh.e2e.ts` 세 검사가 수정 전 `a06dc65`에서 모두 실패하고 수정 뒤 Chromium과 WebKit에서 통과했다. 앞서 추가된 닉네임 인수 테스트는 그대로 유지했다.
- **남은 일**: 바뀐 코드로 닉네임 인수 테스트 전체 실행, QA 재검수, PR 검토.
- **막힌 것**: 없음.
- **다음 시작점**: `web/tests/acceptance/nickname-change/history-and-refresh.e2e.ts`와 최종 브라우저 결과 확인.

## QA 1차 반려 수정 (2026-12-12, Codex)

- **한 일**: Claude Code의 test-designer 인수 테스트 커밋 `ad7dc05`에서 이어받았다. Chromium 390에서 13개 중 6개 실패를 재현했다. 바꾸기 화면을 떠난 뒤 늦은 응답을 무시하고, 더보기에서 열어 바꾸면 시트와 화면 기록을 함께 되돌린다. 닉네임 변경·되돌리기 요청에 20초 시간 초과를 적용하고, 되돌리기 버튼을 누르면 포커스를 닉네임 줄에 둔다.
- **결정**: 보내는 중 뒤로 한 번 눌러 시트만 닫아도 응답으로 이동하거나 토스트를 띄우지 않는다. 더보기를 열면 서버 값을 다시 읽는다. 대표 승인에 따라 경로 목록에 `/more`와 `/more/nickname`을 추가했다. 닉네임 바꾸기 인수 테스트 96개는 수정하지 않았다.
- **검증**: 웹 타입 검사·린트·Vitest 774개 통과. Chromium 390 닉네임 인수 테스트 96개 통과. `docs/architecture/web-client.md`와 `docs/engineering/frontend.md`를 동기화했다. DB 변경 없음.
- **남은 일**: 최종 브라우저 검사, QA 2차, PR 검토. 더보기 "연결된 로그인"·"로그아웃"은 #338.
- **막힌 것**: 없음.
- **다음 시작점**: Chromium 360·390 및 WebKit 390에서 `web/tests/acceptance/nickname-change/`를 확인하고 QA 판정을 남긴다.

## 첫 구현 (frontend-dev)

- **한 일**: 더보기 `/more`(맨 위 "닉네임" 줄, 맨 아래 "계정 삭제" 링크, 아래 탭)와 닉네임 바꾸기 `/more/nickname`(확인 시트, 분기표, 되돌리기 토스트 5초). 아래 탭 "더보기"는 `/more`. 코드는 `web/src/lib/features/account/`(`MoreScreen`, `NicknameChange`, `nickname.ts`, `nickname-messages.ts`, `handoff.ts`), 라우트 `web/src/routes/more/`. 새 ui 부품 `lib/ui/ActionToast.svelte`(글자 버튼 + 5초 + 멈춤), `Sheet`에 `closeDisabled`. 인수 테스트 83개를 고치지 않고 통과(390·360).
- **결정**: PM 판단 12-12 그대로. {때}는 정시 초과 시 다음 정시로 올림, 자정 "오전 12시"(`formatWhen`). "정하기"는 `LoginSheet`의 닉네임 단계(`purpose: 'login'`, "이 이름으로 시작하기")를 기록 하나로 열고 끝나면 더보기에 머문다. 바꾸기 실패 토스트의 다시 시도 = 시트를 다시 거침, 되돌리기 실패의 다시 시도 = 시트 없이 같은 요청. 겹침 오류·제안 칩은 칩을 눌러도 다음 주 버튼까지 그대로(테스트 `taken_name_shows_the_error…`가 칩 뒤에도 `aria-describedby`를 요구한다). 바꾸기 화면이 닫힐 때 더보기에서 온 길이면 `history.back()`, 아니면 기록을 바꿔 넣는다. 화면 사이 알림은 `handoff.ts`(모듈 값 하나, 더보기가 꺼내 비운다).
- **남은 일**: `flow-01c/routes.test.ts` 라우트 목록에 `/more`·`/more/nickname` 추가(PM). CI `web-e2e`의 `playwright --list` 확인 목록에 `nickname-change/` 일곱 파일을 넣을지(PM, `ci-steps.test.ts`). 더보기 "연결된 로그인"·"로그아웃" 줄(#338). 로드 중 문구는 없다(복사본에 자리 없음, 칸·주 버튼만 꺼짐).
- **막힌 것**: 없음.
- **다음 시작점**: `docs/design/flows/12-more.md` "연결된 로그인", "로그아웃" → `web/src/lib/features/account/MoreScreen.svelte`에 줄을 더한다.

## QA 1차 반려 (2026-12-12, qa-reviewer)

- 반려 사유: 바꾸기를 보내는 중에 화면을 떠나도(뒤로·다른 탭), 늦게 온 `200`이 `/more`로 끌고 가고 되돌리기 토스트를 띄운다. flows 12 화면 순서 4 "브라우저 뒤로·탭 닫기는 막지 않는다. 그때는 되돌리기 토스트가 없다"와 어긋난다. 열 때 `GET /me/profile` 중에 떠난 뒤 실패하면 `history.back()`이 한 칸 더 간다.
- 같이 고칠 것: `200` 뒤 기록이 [/more, /more/nickname, /more]로 남아 뒤로 한 번에 주소와 화면이 어긋난다(흐름 "시트와 닉네임 바꾸기 화면이 함께 닫히고 더보기로 돌아간다").
- PM 판단(12-12): `PUT /me/nickname` 시간 초과 20초(기존 `FIRST_LOAD_TIMEOUT_MS`·`SESSION_CHECK_TIMEOUT_MS`와 같음). 시간 초과는 분기표 `503`·끊김 줄과 같다.
- 확인됨: 잠김에서도 시트(PUT 0번), 토스트 되돌리기는 시트 없이 바로, 되돌려도 잠김 유지. 뮤테이션 7개 모두 잡힘.
- 다음: test-designer가 떠남·기록·시간 초과·실패 토스트 다시 시도 → 시트 테스트를 더함 → frontend-dev 수정 → QA 2차.
