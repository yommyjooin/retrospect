# 2026-12-09 — 계정 삭제 화면 시안 (#195)

## 같은 날 셋째 절 — QA 반려 뒤 고침 (PM 12-09)

- **한 일**:
  - 반려 사유(인증번호 화면 바탕이 #187과 다른데 "같다"고 적음)를 고침: 화면 목록 O-3·O-6, "#187·#189와 맞춘 것" 표, 토큰 절을 "값·자리는 같고 바탕이 다름(#187·흐름 01은 테마, 이 시안·웹은 종이)"으로. "웹과 다른 곳"에 `system.md` 1-3(51행)과의 차이 줄.
  - 새 대표가 고를 것 ❓D-195h(인증번호 화면 바탕 A 종이 / B 테마, 추천 B)와 테마 비교안 O-6T. #187에 보낼 제안 줄(제안 표 7).
  - 권고 반영: 인증번호 화면 번호 C-n → O-n(부딪침 C-n과 구분), "다시 확인"을 `.errslot` 안으로, K-1B 높이 52(#189와 같음), ❓D-195g에 fir 노랑 버튼 아쉬운 점, ❓Q12-184b planner 추천 A·designer 추천 B 차이를 제안 표에, 오류 표에 `start` `400 invalid_body`·돌아온 주소 새로고침·다른 탭 줄, "비활성화" 말 바꿈, E-A의 Q4-8 정함 반영, 이 노트 첫 절 제목.
  - 점검: `python3 design/tools/check.py design/current/flow-12-account-delete.html --shots /tmp/shots-195c` → fir·night 0건, 종료 0. 정지 화면 36장.
- **결정**: ❓D-195h 추천 B(로그인과 같은 인증번호 화면, system.md·#187을 고치지 않음). 고칠 곳은 이 시안과 웹 인증번호 단계.
- **남은 일**: 대표 고를 것 ❓D-195c·d·e·g·h. 나머지는 둘째 절 그대로.
- **막힌 것**: 없음.
- **다음 시작점**: `design/current/flow-12-account-delete.md` "대표가 고를 것" 5.

## 같은 날 둘째 절 — #187·#189 대조 (PM 12-09)

- **한 일**:
  - #197 취소에 따라 확인 `503` 뒤 점선 자리를 #187의 정한 모양(`.btn.line.reverify` 52·꽉 참·오류 꼬리표 10px 아래, 12-09 Q4-184a C)으로 바꾸고 누르는 중(C-6P)을 더함. ❓D-195f는 닫고 #187의 ❓Q12-184b로 옮김(C-7은 그 비교안).
  - 카카오 계정의 다시 확인(#189 계약 `POST /me/delete/kakao`, flows 12) 화면 K-1·K-1B·K-2·K-3·K-4·K-5와 더보기 카카오 계정 E-K·E-KB를 더함. 오류 표를 #189 판 계약(`409 wrong_login_method`, `kakao_mismatch` 등)으로 넓힘.
  - 더보기 둘째 줄 이름 "휴대폰" → "연결된 로그인"(flows 12, #196 대조 요청). 카카오 값은 #196 8-2·8-2B와 같게 두 안.
  - "웹과 다른 곳" 표를 #189 웹(ref-189) 기준으로 다시 맞추고, ".md"에 "#187·#189와 맞춘 것 / 그쪽에 제안" 표(제안 6개).
  - `references.md` 계정 삭제 절에 Kakao 로그인 디자인 가이드 한 줄.
  - 점검: `python3 design/tools/check.py design/current/flow-12-account-delete.html --shots /tmp/shots-195b` → fir·night 0건, 종료 0. 정지 화면 35장.
- **결정**: 카카오 한 줄(#189 4-2-A)은 제목 아래 한 줄 자리에 "되돌릴 수 없다"와 한 문장으로(9-1). 카카오 실패·다른 카카오 문장은 주 버튼 바로 위. 새 고를 것 ❓D-195g(카카오 버튼: 추천 A 우리 주 버튼, 카카오 가이드는 레이블을 "카카오 로그인"으로만 허용).
- **남은 일**: 대표 고를 것 ❓D-195c·d·e·g, planner ❓Q12-184b·❓D-195a·b·C-195a·b, #189 합칠 때 `messages.ts`·`index.ts` 부딪침과 `DeleteAccount`에 `KakaoDeleteConfirm` 꽂기(제안 표 1).
- **막힌 것**: 없음.
- **다음 시작점**: `design/current/flow-12-account-delete.md` "#187·#189와 맞춘 것 / 그쪽에 제안".


## 첫 절 — 시안 첫 판

- **한 일**:
  - designer: `design/current/flow-12-account-delete.html`/`.md` 새로. 정지 화면 26장: 더보기 입구 두 안(E-A·E-B), 미리 보기(불러오는 중·실패 둘·답 없음·기본 두 안·주인 시즌 둘 다·받기 429 세 갈래·연결 끊김), 인증번호(받은 직후 두 안·확인 중·받기 503·틀림·0:00·확인 503 두 안·잠금·다시 받기), 끝(웹 첫 주소 + 토스트, 로그인 전). 계약 오류 코드 전부를 `.md` 오류 표에 대응.
  - 확인 503 뒤 "다시 확인" 버튼은 점선 자리(`.slot197`)만, #197 링크.
  - `docs/design/references.md` 맨 끝 "계정 삭제 화면 (2026-12-09, designer, #195)" 절(Google Play, Apple, Day One).
  - 점검: `python3 design/tools/check.py design/current/flow-12-account-delete.html --shots /tmp/shots-195` → fir·night 모두 0건, 종료 0. 스크린샷 직접 확인.
- **결정**: 공통 CSS `a4-base.css` 그대로 + 흐름 01 조각, 새 토큰 없음. "인증번호 받기"는 지우지 않으므로 `--cta`(빨강 아님). 받기 429 문장은 칸이 없어 주 버튼 바로 위. 웹과 다른 곳은 `.md` 표(14줄), web은 고치지 않음.
- **남은 일**:
  - 대표가 고를 것 4개(❓D-195c 입구, D-195d 목록 모양, D-195e 그만두기, D-195f 확인 503 문장 모양). D-195f는 #197과 같은 답으로 맞춘다.
  - planner: ❓D-195a(확인 중 표시), ❓D-195b(403·invalid_body 화면), C-195a(묶음 설명 vs system 9-1), C-195b(`answer_count` 0 판단).
  - content-writer: `.md` 문구 표의 "임시" 줄.
  - frontend-dev: 대표 결정 뒤 웹과 다른 곳 표 대조. 더보기 화면은 아직 없음.
- **막힌 것**: 없음.
- **다음 시작점**: `design/current/flow-12-account-delete.md` "대표가 고를 것"과 "웹과 다른 곳".
