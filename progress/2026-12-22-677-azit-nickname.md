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
