# 2026-12-22 #677 나의 아지트 머리 닉네임 (frontend-dev)

## 한 일
- `web/src/lib/ui/TabHead.svelte`: 선택 prop `nickname`. 있으면 h1 오른쪽에 가운뎃점 `<span aria-hidden>·</span>`(색 `--tx-sub`, 그림자 없음) + 닉네임 `<span>`(h1과 같은 글꼴·색·그림자). 사이 간격 8, baseline 맞춤.
- `web/src/lib/features/azit/MyAzit.svelte`: `view`가 ready일 때만 `azit.nickname`을 넘긴다.
- `docs/architecture/web-client.md`, `docs/engineering/frontend.md` 갱신.

## 결정과 이유
- 닉네임 값은 `view`(GET /me/azit 결과)에서만 온다. `load()`가 view를 loading으로 되돌리므로 다시 열 때 옛 닉네임이 안 보이고, 옛 응답은 기존 `token`이 버린다(세션 세대는 기존 처리 그대로).
- h1은 `flex: none; nowrap`, 닉네임만 `min-width:0; overflow:hidden; text-overflow:ellipsis`. 닉네임이 늦게 붙어도 h1은 왼쪽 고정이라 자리가 안 바뀐다.
- 가운뎃점은 ::before가 아니라 실제 글자 요소(시험 요구).
- 남의 아지트 머리는 건드리지 않았다.

## 남은 일
- 없음(전체 e2e는 CI).

## 막힌 것
- 없음.

## 다음 시작점
- `web/src/lib/ui/TabHead.svelte`

## QA 결과 (qa-reviewer, 2026-12-22)
- 판정: 통과.
- lint·check 통과, vitest 1205 통과. e2e azit-layout·azit-tab·azit-bubble·face-change·nickname-change(chromium-390·webkit-390) 1282 통과, 1 실패: webkit-390 `face-change/nickname.e2e.ts:162`는 origin/main(6ec238c3)에서도 3/3 실패라 이 작업과 관계없음. tab-title(시즌·다이어리·더보기 머리)·diary late-response 41 통과.
- 인수 테스트 변경 없음(`git diff 4be11db9 -- web/tests/acceptance/` 빈 것). 명세 여섯 줄 + 남의 머리 줄 모두 시험 있음.
- 수동 뮤테이션 6개 중 5개 잡힘(ready 아닐 때 닉네임, aria-hidden 제거, 말줄임 깨짐, 점 색, h1 줄어듦). 살아남음 1: MyAzit `load()`의 token 검사 제거. 기존 코드이고 명세의 늦은 응답은 세션 세대가 지킨다. 권고: "다시 시도" 중 늦은 앞 응답 시험은 다음 아지트 작업에서. TabHead는 빈 문자열 닉네임이면 점만 남는다(계약상 없음).
