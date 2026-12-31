> 독자: frontend-dev(구현), content-writer(제목 문구), qa-reviewer, PM. 작성: test-designer(이슈 #219), 2026-12-10. 이 폴더는 구현이 고치지 않는다(`docs/engineering/testing.md`). 상태: 구현 전(테스트는 지금 실패한다).

# 인수 테스트: 문서 제목과 화면 이동 알림 (#219)

## 요약

화면마다 문서 `<title>`이 있다. SvelteKit은 화면 이동 뒤 `document.title`을 알림 자리(`#svelte-announcer`, `aria-live="assertive"`)에 적는다. 제목이 없으면 "untitled page"로 읽힌다.

## 실행

| 명령(`web/`) | 하는 일 |
|---|---|
| `npm run test:e2e -- tests/acceptance/page-titles --project=chromium-360 --project=chromium-390` | 이 폴더 e2e |

- `playwright.config.ts`의 `testMatch`(`acceptance/**/*.e2e.ts`)가 이 폴더를 줍는다.
- CI `web-e2e`의 `--list` 검사 목록에 `acceptance/page-titles/titles.e2e.ts`를 더하는 것을 제안한다(PM·frontend-dev, `tests/rules/ci-steps.test.ts`).
- 가짜 API는 흐름 01(`../flow-01/fake-api.ts`, 로그인 전 화면)과 흐름 04(`../flow-04/fake-api.ts`, 시즌 만들기·관리·계정 삭제)를 그대로 쓴다.

## 규칙(테스트가 보는 것)

| 번호 | 규칙 | 테스트 |
|---|---|---|
| 1 | 앱 껍데기 HTML(스크립트 전)에 비어 있지 않은 `<title>` | `app_shell_html_has_a_non_empty_title_before_any_script_runs` |
| 2 | 모든 화면의 제목이 비어 있지 않고 "untitled"가 없고 주소가 아니다 | `*_has_a_title`, `*_title_names_*` |
| 3 | 제목에 화면 이름이 든다(아래 표) | `*_title_names_*` |
| 4 | 제목에 시즌 이름이 없다(마당, 시즌 관리, 계정 삭제 미리 보기의 시즌 이름 모두) | `*_not_the_season_title`, `account_delete_*` |
| 5 | 서로 다른 화면은 제목이 다르다 | `each_screen_has_its_own_title` |
| 6 | 화면 이동 뒤 제목이 바뀌고, 알림 자리 글이 새 제목과 같다("untitled" 없음). 뒤로 가기도 같다 | `navigation announces the new screen title` 묶음 |

## 파일

| 파일 | 보는 것 |
|---|---|
| `titles.e2e.ts` | 위 규칙 1–6 (#219) |
| `root-title.e2e.ts` | #277: 로그인 표시가 있는 브라우저에서(#120, `../login-mark.ts`) 세션 확인 중 `/` 탭 제목 "Retrospect"(로그인함·처음 온 사람). 로그인한 사람의 `/`는 `/seasons` "시즌 · Retrospect"로 끝나고 탭 제목이 한 번도 "로그인 · Retrospect"·"코드로 들어가기 · Retrospect"가 아님(#261)(`TITLE_WATCH`가 `document.title` 설정자와 `<title>` 바뀜을 모두 적음) |

## 정한 약속 (명세에 없어 test-designer가 정함, content-writer 확인 전)

| 화면 | 경로 | 제목에 들어야 하는 글 | 근거 |
|---|---|---|---|
| 마당 | `/i/{code}` | "마당" | glossary "마당" |
| 링크 오류 화면 | 모르는 경로, 없는 초대 코드 | "이 링크로는 마당을 찾지 못했어요"(화면 h1과 같음, 대표 2026-12-10) | flows 1 "링크 오류 화면(1-4)" |
| 시즌 만들기 | `/seasons/new` | "시즌 만들기" | flows 10 |
| 시즌 관리 | `/i/{code}/manage` | "시즌 관리" | flows 10, 화면 제목 |
| 계정 삭제 | `/more/delete` | "계정 삭제" | glossary "계정 삭제" |
| 웹 첫 주소 화면(로그인 안 한 사람) | `/` | 정확히 "로그인 · Retrospect" | flows 1-C "웹 첫 주소 화면의 탭 제목", C-234c 12-10(12-10 #219 "코드로 들어가기"를 덮음) |
| 코드로 들어가기 화면(7-1) | `/`(웹 첫 주소·링크 오류 화면에서 열기) | 정확히 "코드로 들어가기 · Retrospect" | 같음 |
| 시즌 탭(로그인한 사람의 `/`가 바뀐 곳) | `/seasons` | 정확히 "시즌 · Retrospect". 로그인한 `/`는 "로그인"·"코드로 들어가기" 제목을 한 번도 거치지 않는다 | #260 PM 정리 10, #261 PM 정리 1 |
| 세션 확인 중 | `/` | 정확히 "Retrospect" | PM 브리핑 12-10(#211) |
| 처음 불러오기 실패 | `/i/{code}` | 보지 않음(규칙 2·4만) | — |

- 서비스 이름은 미정(roadmap 5, 시안은 "Retrospect(가칭)")이라 서비스 이름 부분과 순서는 보지 않는다. 예외: `/`의 세 줄(위 표)은 제목 전체를 정확히 본다. 제안 모양: "화면 이름 · 서비스 이름"(화면 읽기 프로그램이 바뀐 부분을 먼저 읽는다).
- 시즌 이름은 제목에 넣지 않는다(이슈 #219 "멈추고 물어볼 조건"의 기본값). 바꾸려면 대표 결정이 필요하다.
- 질문 시트·글쓰기·로그인 시트는 같은 경로의 시트라 제목을 따로 보지 않는다.
- `/auth/kakao`(카카오 돌아온 주소)는 머무는 화면이 아니라 보지 않는다. `/dev/*`, `/demo/*`는 뺀다.
