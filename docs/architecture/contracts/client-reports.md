# 클라이언트 보고 계약 (`POST /client-reports`: 화면 보기, Web Vitals, 클라이언트 오류)

> 이 문서는 인수 테스트와 구현이 함께 따르는 계약이다. 테스트는 이 문서만 보고 쓰고, 구현은 이 문서를 만족시킨다.
> 바꿀 때는 `docs/engineering/workflow.md`의 "계약 변경 등급"을 따른다.

- 상태: 확정 (대표 승인 2026-12-06, #80 8번). `build`·`/_app/` 경로 좁히기: 대표 결정 2026-12-10(#207 23번, #209). 좁히는 모양은 PM 기본값이다(아래 "build 모양", "남기는 `/_app/` 경로").
- 관련 기능(features.json id): 없음(PM이 더한다. 제안: `client-reports`)
- 관련 요구사항: `docs/product/requirements/measurement-and-errors.md` 4절(확정 12-06, 이 문서에서 "결정 문서". 별도 PR 예정), `docs/architecture/web-client-auth.md` 6절, 7-1, 8절 12
- 관련 계약: `events-and-logs.md`(줄 형식, `log_kind`, 넣지 않는 값, `X-Request-Id`, 대표 선택 ①–⑤), `auth.md`(CORS, `ORIGIN_SECRET`, 캐시 금지)
- 관련 ADR: 0010(로그 버킷)
- 운영 절차: `docs/ops/logging.md`

## 범위

- 다루는 것: 웹·앱이 화면 보기, Web Vitals, 클라이언트 오류를 보내는 엔드포인트 하나. 입력 형식, 상한, 언제나 `204`, 서버에서 다시 거르기, 경로 틀 허용 목록, User-Agent 거친 값, IP별 횟수 제한, 버린 수 기록.
- 다루지 않는 것: 웹이 무엇을 언제 보내는지(`web-client-auth.md` 6·7절, frontend-dev), 행동 이벤트(`events-and-logs.md`, 웹은 이벤트용 요청을 보내지 않는다), GCP 쪽(운영 절차), 소스맵.

## 실행 환경

- 환경 변수: 새것 없음. `WEB_ORIGINS`(auth.md)를 "우리 출처"로도 쓴다(아래 "거르기" 3).
- 시계: `create_app(clock=...)`의 `clock`으로 횟수 창과 분을 판단한다. `clock()`이 naive 값이거나 예외를 올리면 그 요청의 보고는 모두 버린다(응답은 그대로 `204`, 버린 이유 `malformed`가 아니라 세지 않음). 이때 `events-and-logs.md`의 `server_error` 줄을 하나 남긴다(C-80i (12-07 대표 승인)).
- DB·키셋·문자 발송기를 쓰지 않는다. 그래서 준비 안 됨(DB 엔진·키셋 없음)이어도 이 엔드포인트는 그대로 동작한다.
- 상태: 횟수 창과 버린 수는 **인스턴스 메모리**에 둔다(결정 4-3). auth 계약의 "앱마다 상태를 메모리에 두지 않는다"는 이 엔드포인트에 적용하지 않는다. 인스턴스가 N개면 실제 상한은 최대 N배다. 같은 `create_app()` 앱 안에서는 하나의 창을 쓴다. 앱마다 따로다.

## 인터페이스

### `POST /client-reports`

- 인증: 필요 없음. `Authorization` 헤더와 쿠키를 보지 않는다(있어도 무시, 틀려도 `401`이 아니다). CSRF 검사를 받지 않는다(쿠키를 쓰지 않고 상태를 바꾸지 않는다). 웹은 `credentials: 'omit'`로 보낸다.
- 순서: `ORIGIN_SECRET` 검사(auth.md, 틀리면 `404`) → 사전 요청이면 auth.md CORS 규칙 → 그 밖은 이 엔드포인트. 준비 안 됨 `503`, CSRF `403`, `401`, `400`이 없다.
- 응답: **언제나 `204`, 본문 없음.** 받은 경우, 일부를 버린 경우, 모두 버린 경우(크기·형식·횟수) 모두 같다. 응답 헤더는 auth.md 공통(CORS, `Cache-Control: no-store`)과 `X-Request-Id`다. 응답으로 무엇을 버렸는지 알 수 없다.
- 메서드: `POST`만. 다른 메서드는 `405`(FastAPI 기본, 본문은 정하지 않는다).
- `Content-Type`: 보지 않는다. 본문 바이트를 UTF-8 JSON으로 읽는다. 웹은 `text/plain;charset=UTF-8`로 보내 사전 요청을 피해도 된다(이유: `keepalive` 요청의 사전 요청 지원이 브라우저마다 확실하지 않다. 가정). `application/json`이면 사전 요청이 auth.md CORS 규칙대로 통과한다(`Content-Type`은 허용 헤더).
- 부수 효과: 받은 항목마다 로그 줄 하나(`events-and-logs.md` 형식). DB에 쓰지 않는다. 줄은 `204` 응답을 마치기 전에 다 쓴다(응답 뒤 별도 작업으로 미루지 않는다. C-80e (12-07 대표 승인)).
- 처리 중 예상 못 한 예외: 잡아서 `204`(본문 없음)로 답하고 `events-and-logs.md`의 `server_error` 줄을 하나 남긴다. 그 요청에서 아직 쓰지 않은 보고 줄은 쓰지 않는다(C-80j (12-07 대표 승인)).
- 절대 일어나면 안 되는 것: 받은 값 중 아래 "남기는 값" 밖의 것이 로그에 나오는 것. IP·User-Agent 원문이 로그에 나오는 것. `204`가 아닌 응답(`ORIGIN_SECRET` `404`, `405` 빼고).

### 요청 본문

```json
{
  "platform": "web",
  "build": "2026.12.20-a1b2c3",
  "signed_in": false,
  "items": [
    {"type": "page_view", "route": "/i/[code]"},
    {"type": "web_vital", "route": "/i/[code]", "name": "LCP", "value": 1830.5},
    {"type": "error", "route": "/i/[code]", "source": "onerror", "message": "...", "stack": "..."},
    {"type": "error", "route": "/i/[code]", "source": "api", "message": "...", "api_route": "/invites/{code}/answers", "status": 503, "request_id": "0123456789abcdef0123456789abcdef"}
  ]
}
```

| 키 | 규칙 | 맞지 않으면 |
|---|---|---|
| (본문) | JSON 객체 | 전부 버림(`malformed`) |
| `items` | 배열, 길이 1–20 | 배열이 아니거나 비었으면 전부 버림(`malformed`). 21개 이상이면 전부 버림(`too_many_items`) |
| `platform` | `"web"`, `"ios"`, `"android"` | 그 밖·없음 → `"other"` |
| `build` | 문자열, 아래 "build 모양" 둘 중 하나 | 그 밖·없음 → `"unknown"` |
| `signed_in` | bool | 그 밖·없음 → `null` |
| 그 밖의 키 | 무시한다. 로그에 나오지 않는다 | — |

항목(`items`의 원소). 원소가 객체가 아니거나, `type`이 아래 셋이 아니거나, 그 종류의 필수 키 규칙에 맞지 않으면 **그 항목만** 버린다(`invalid_item`). 다른 항목은 남긴다. 항목의 모르는 키는 무시하고 로그에 나오지 않는다.

| `type` | 키 | 규칙 |
|---|---|---|
| `page_view` | `route` | 필수, 문자열. 아래 "경로 틀" |
| `web_vital` | `route` | 필수, 문자열 |
| | `name` | 필수, 정확히 `"LCP"`, `"INP"`, `"CLS"`, `"FCP"`, `"TTFB"` 중 하나 |
| | `value` | 필수, JSON 수(bool 아님), 유한, `0 <= value <= 3600000` |
| `error` | `route` | 필수, 문자열 |
| | `source` | 필수, 정확히 `"onerror"`, `"unhandledrejection"`, `"handle_error"`, `"api"` 중 하나 |
| | `message` | 선택, 문자열(없으면 `""`). 문자열이 아니면(`null` 포함) 항목을 버림(C-80d) |
| | `stack` | 선택, 문자열(없으면 `""`). 문자열이 아니면(`null` 포함) 항목을 버림(C-80d) |
| | `api_route` | `source`가 `"api"`일 때만 본다. 문자열. 서버 경로 틀 목록(아래)에 없으면 `"unknown"`. 없으면 `"unknown"` |
| | `status` | `source`가 `"api"`일 때만 본다. 정수 `0`–`599`(`0` = 네트워크 실패). 아니면 `null` |
| | `request_id` | `source`가 `"api"`일 때만 본다. `^[0-9a-f]{32}$`이면 그 값, 아니면 키가 없다 |

### build 모양 (#209)

`build`는 아래 둘 중 하나와 **전체가 같을 때만** 남긴다. 해시 길이를 고정해 숫자가 7자리를 넘을 수 없게 한다(휴대폰 번호 10–11자리가 통째로 들어가지 못한다). 이유: 누가 일부러 휴대폰 번호·초대 코드·토큰을 넣어도 로그에 남지 않게(OWASP Logging Cheat Sheet).

| 모양 | 정규식 | 예 |
|---|---|---|
| 날짜와 커밋 | `^[0-9]{4}\.[0-9]{2}\.[0-9]{2}-[0-9a-f]{6,7}$` | `2026.12.20-a1b2c3` |
| 커밋 해시 | `^(?=[0-9]*[a-f])[0-9a-f]{7}$`(a–f가 하나 이상) | `a1b2c3d` |

- 정규식의 `$`는 문자열 끝이다. 줄바꿈을 허용하지 않는다. 숫자는 ASCII `0-9`다.
- 맞지 않으면 `"unknown"`이다(항목을 버리지 않는다).
- 웹은 SvelteKit `kit.version.name`을 커밋 해시 앞 7글자로 정한다(`git rev-parse --short=7 HEAD`). git을 못 읽는 빌드는 모양에 맞지 않아 `"unknown"`이 된다(감수).
- 한계: 모양으로만 거른다. 7글자 안에 숫자 7개까지는 실을 수 있다.

### 상한 (결정 4-3)

| 항목 | 값 | 넘으면 |
|---|---|---|
| 본문 | 16384바이트 | 전부 버림(`too_large`). 16385바이트째를 읽으면 더 읽지 않는다. `Content-Length`가 16384보다 크면 읽지 않아도 된다 |
| 항목 수 | 20 | 전부 버림(`too_many_items`) |
| 메시지 | 거른 뒤 500글자(코드 포인트) | 500글자에서 자른다 |
| 스택 | 거른 뒤 4096글자 | 4096글자에서 자른다 |
| 횟수 | 같은 IP 키에서 `clock()` 기준 `(now - 60초, now]` 안에 이미 30번 받은 요청이 있으면 | 이 요청을 전부 버림(`rate_limited`). 본문을 읽지 않는다 |

- 횟수는 **모든 요청**을 센다(버린 요청, 형식이 틀린 요청 포함). `rate_limited`로 버린 요청은 세지 않는다. 이유: 계속 두드리는 동안 창이 늘어나지 않게.
- 거르기 → 자르기 순서다. 자르기가 거른 표시를 반으로 잘라도 된다.

### IP 키 (어떤 값을 믿는가)

1. 요청 헤더 `X-Forwarded-For`의 **첫 번째(가장 왼쪽) 값**을 쓴다(대표 선택 ③). 헤더 줄이 여럿이면 첫 줄이다. 쉼표로 나눈 첫 조각의 앞뒤 ASCII 공백을 지우고 IP 주소로 읽는다(포트·괄호가 붙어 있으면 읽지 못한 것으로 본다).
2. 헤더가 없거나 첫 값을 IP로 읽지 못하면 ASGI 연결 주소(`scope["client"]`의 호스트)를 쓴다. 호스트가 IP 모양이 아니면(예: `"testclient"`) 그 호스트 문자열을 그대로 키로 쓴다(C-80h (12-07 대표 승인)). 그것도 없으면 키는 `"unknown"` 하나다.
3. 키: IPv4는 주소 그대로. IPv6는 앞 64비트(`/64`)다. IPv4가 들어 있는 IPv6(`::ffff:a.b.c.d`)는 그 IPv4다.
- 근거(경로 기준):
  - 운영의 모든 요청은 Cloudflare → Worker → Google 프런트엔드 → Cloud Run으로 온다. `ORIGIN_SECRET`(auth.md)이 켜져 있으면 Worker를 거치지 않은 요청은 이 엔드포인트에 닿지 않는다(`404`).
  - Worker는 클라이언트가 보낸 `X-Forwarded-For`를 버리고 Cloudflare가 본 연결 주소 `CF-Connecting-IP` 하나로 덮어쓴다(`infra/worker/README.md`). 그래서 첫 값은 클라이언트가 지어낼 수 없다.
  - Google 프런트엔드는 받은 `X-Forwarded-For` **뒤에** 자기가 본 연결 주소(Cloudflare 쪽 주소)를 덧붙인다(가정, `docs/ops/logging.md` "배포 뒤 확인"). 마지막 값을 쓰면 모든 사용자가 Cloudflare 주소 몇 개로 묶이므로 쓰지 않는다.
  - `CF-Connecting-IP` 헤더는 쓰지 않는다. Worker 하위 요청에서 Cloudflare가 이 값을 바꿀 수 있는지 확인하지 못했다(가정). `X-Forwarded-For`는 Worker가 직접 쓴 값이다.
  - uvicorn은 Cloud Run에서 연결 주소가 `FORWARDED_ALLOW_IPS`(기본 `127.0.0.1,::1`) 밖이라 `X-Forwarded-For`로 `scope["client"]`를 바꾸지 않는다. 그래서 2는 Cloud Run 내부 주소이고, 운영에서는 쓰이지 않아야 한다.
  - `ORIGIN_SECRET`이 꺼진 환경(로컬·테스트)에서는 첫 값을 아무나 지어낼 수 있다. 그 환경에서는 제한이 뜻이 없다(테스트는 이것으로 IP를 바꾼다).
- 배포 뒤 확인(`docs/ops/logging.md`): 한 곳에서 1분에 31번 보내 `report_drop` `rate_limited`가 1이 되는지, 그 1분 안에 다른 망에서 보낸 보고는 받는지 본다. 둘 다 버려지면 모든 사용자가 한 키로 묶인 것이다 → backend-dev가 다른 안(Worker가 전용 헤더에 `CF-Connecting-IP`를 쓰고 서버가 그 헤더를 읽는다)을 계약 변경으로 올린다(동작 변경, 대표 승인). 그때까지 보고는 일부 버려질 수 있지만 서비스 동작은 그대로다.
- IP 키와 IP 원문은 메모리 창에만 있고 로그·응답에 나오지 않는다. 창에서 60초가 지난 기록은 지운다. 키 개수 상한: 10000개. 넘으면 가장 오래 쓰지 않은 키를 지운다(테스트하지 않음).

### 경로 틀

- 웹 경로 틀(`route`): 문자열이 `app.features.client_reports.WEB_ROUTES`에 정확히 있으면 그 값, 아니면 `"unknown"`. 대소문자·끝 `/`를 고치지 않는다.
  - `WEB_ROUTES`는 SvelteKit 라우트 id(`web/src/routes`의 `+page.svelte`가 있는 폴더, 그룹 `(…)` 폴더 이름을 뺀 것)의 집합이다. 적어도 `"/"`와 `"/i/[code]"`가 들어 있다. 실제 주소 모양(`/i/K7MQ-XP2R`)은 들어 있지 않다(모든 원소에 `[`가 없거나, `[`가 있으면 `[이름]` 모양이다).
  - 레포 단위 테스트가 `web/src/routes`와 `WEB_ROUTES`가 같은지 본다(웹이 라우트를 더하면 같은 PR에서 서버 목록도 바꾼다). 이유: 웹과 서버를 따로 배포해도 서버가 모르는 값은 `"unknown"`이 되어 새지 않는다.
- 서버 경로 틀(`api_route`): 이 앱의 OpenAPI `paths` 키(`app.openapi()["paths"]`, `/invites/{code}/answers` 등, `/health` 포함) 중 하나와 정확히 같으면 그 값, 아니면 `"unknown"`(C-80f (12-07 대표 승인)).

### 거르기 (서버에서 다시, 결정 4-4)

`error` 항목의 `message`와 `stack`에 아래를 이 순서로 한다. 그 뒤 자른다.

1. **확장 프로그램 버리기**: `stack` 또는 `message`에 `chrome-extension://`, `moz-extension://`, `safari-extension://`, `safari-web-extension://`가 있으면(대소문자 구분 없이) 그 항목을 버린다(`extension`).
2. **주소**: `[A-Za-z][A-Za-z0-9+.-]*://` 로 시작해 공백·`)`·`(`·`"`·`'`·`<`·`>` 앞까지를 주소 하나로 본다. 주소 끝의 `:<숫자>` 또는 `:<숫자>:<숫자>`(줄·열)는 **위치**로 떼어 둔다.
   - 출처(스킴 + 호스트 + 포트)가 `WEB_ORIGINS`에 있고 경로(쿼리·해시를 뗀 것)가 아래 "남기는 `/_app/` 경로"에 맞으면: 쿼리(`?` 뒤)와 해시(`#` 뒤)를 지우고 남긴다. 그 주소와 위치에는 3–6을 하지 않는다. 3–6은 남긴 주소·위치 사이의 조각마다 따로 한다(C-80g (12-07 대표 승인)). 이유: 빌드 파일 이름과 줄·열이 있어야 스택을 읽는다.
   - 출처가 `WEB_ORIGINS`에 있지만 경로가 "남기는 `/_app/` 경로"에 맞지 않으면(`/_app/`으로 시작하지만 맞지 않는 경우 포함): `<self>`로 바꾼다. 위치는 남긴다. 이유: 페이지 주소에 초대 코드가 있다.
   - 그 밖의 주소: `<other>`로 바꾼다. 위치는 남긴다.
   - 남긴 위치(`:<숫자>:<숫자>`)에는 6을 하지 않는다.
3. **초대 코드 경로**: `/i/` 또는 `/invites/` 바로 뒤의 경로 조각(다음 `/`·`?`·`#`·공백 앞까지)을 `<code>`로 바꾼다.
4. **토큰**: `Bearer`(대소문자 구분 없이) 뒤 공백 다음의 공백 아닌 글자들을 `<t>`로 바꾼다. 그리고 `[A-Za-z0-9_-]`가 21글자 이상 이어지고 그 안에 ASCII 숫자와 ASCII 영문자가 하나 이상씩 있으면 그 전체를 `<t>`로 바꾼다.
5. **초대 코드 모양**: 앞뒤가 영문·숫자가 아닌 자리에서 `[0-9A-Za-z]{4}-[0-9A-Za-z]{4}`(대소문자 구분 없이)를 `<code>`로 바꾼다. 그리고 앞뒤가 영문·숫자가 아닌 정확히 8글자 `[0-9A-Za-z]{8}` 중 ASCII 숫자와 ASCII 영문자가 하나 이상씩 있는 것을 `<code>`로 바꾼다.
6. **숫자**: 유니코드 십진 숫자(`Nd`)가 4개 이상 이어지면 그 전체를 `<n>`으로 바꾼다.

#### 남기는 `/_app/` 경로 (#209)

쿼리·해시를 뗀 경로가 아래 둘 중 하나와 전체가 같을 때만 남긴다. 이유: 빌드 파일 이름만 남기고, 경로에 누가 넣은 글은 남기지 않는다.

| 모양 | 정규식 |
|---|---|
| 빌드 파일 | `^/_app/immutable/(?:entry\|chunks\|nodes\|assets)/[A-Za-z0-9_-]{1,20}(?:\.[A-Za-z0-9_-]{1,20}){0,2}\.(?:js\|mjs\|css)$` |
| 고정 파일 | `^/_app/(?:version\.json\|env\.js)$` |

- 빌드 파일은 위 정규식에 더해, 경로 안에 ASCII 숫자가 4개 이상 이어진 곳이 없어야 한다(있으면 `<self>`). 이유: 파일 이름에 든 전화번호 모양을 막는다. 진짜 해시에 숫자 4개가 이어지면 그 주소는 `<self>`가 된다(감수).
- 정규식의 `$`는 문자열 끝이다. 줄바꿈을 허용하지 않는다. 글자는 ASCII다.
- 위치(`:줄:열`)는 그대로 남긴다.
- 이름 조각을 20글자까지로 좁힌 이유: 21글자 이상 토큰 모양(거르기 4)이 남지 않게. 8글자 초대 코드 모양과 진짜 해시는 구별할 수 없어 남을 수 있다(위 "한계"와 같은 수준, 감수).
- 쿼리·해시는 판단 전에 뗀다. 빈 쿼리(`?`만)도 `?`를 지운다. 숫자 4개 검사도 뗀 경로에만 한다.

- `route`, `api_route`는 허용 목록으로 이미 걸렀으므로 거르기를 하지 않는다.
- 한계(`/_app/` 경로): 하이픈이 든 초대 코드 모양(`K7MQ-XP2R.js`)과, 4개 미만으로 나눈 숫자(`010-123-567.js`), 20글자 이하 조각으로 나눈 토큰은 진짜 해시와 구별할 수 없어 남을 수 있다(감수).
- 한계: 거르기는 모양으로만 한다. 답 본문·닉네임은 모양이 없어 거르지 못한다. 웹은 오류 메시지에 사용자가 쓴 글을 넣지 않는다(`web-client-auth.md` 7-1 4). 8글자 영문만으로 된 초대 코드(약 5%)는 5에서 걸러지지 않는다(3이 경로 안의 코드를 거른다).

### User-Agent 거친 값 (결정 4-1)

요청 헤더 `User-Agent`에서 아래 셋만 뽑고 원문은 버린다. 헤더가 없거나 512바이트를 넘으면 `"other"`, `null`, `"other"`.

- `browser`(처음 맞는 규칙):
  1. `KAKAOTALK`(대소문자 구분 없이)가 있으면 `"kakaotalk"`, 큰 버전은 그 바로 뒤(공백 또는 `/` 하나 다음)의 첫 정수.
  2. `SamsungBrowser/<정수>` → `"samsung"`.
  3. `Edg/`, `OPR/`, `Whale/`, `NAVER(`가 있으면 `"other"`.
  4. `CriOS/<정수>` 또는 `Chrome/<정수>` → `"chrome"`.
  5. `Safari/`가 있고 `Version/<정수>`가 있으면 `"safari"`, 큰 버전은 `Version/` 뒤 정수.
  6. 그 밖 `"other"`.
- `browser_major`: 위에서 얻은 정수(0–9999). 못 얻었거나, 얻은 정수가 9999보다 크거나, `browser`가 `"other"`면 `null`. 9999보다 커도 `browser`는 그 규칙의 값 그대로다(예: `Chrome/99999` → `"chrome"`, `null`. C-80b (12-07 대표 승인)).
- 대소문자: "대소문자 구분 없이"라고 적은 것(`KAKAOTALK`)만 구분하지 않는다. 그 밖의 조각(`SamsungBrowser/`, `Edg/`, `Chrome/`, `Safari/`, `Version/`, `iPhone`, `Android` 등)은 대소문자를 구분한다(C-80c (12-07 대표 승인)).
- `os`: `iPhone`, `iPad`, `iPod` 중 하나가 있으면 `"ios"`, 아니면 `Android`가 있으면 `"android"`, 아니면 `"other"`.

### 남기는 값 (로그 줄)

`events-and-logs.md` "줄 형식"을 따른다. 항목 하나에 줄 하나. 공통 키는 `severity`, `message`, `log_kind`, `logger`, `time`이고 `request_id`는 없다.

| `log_kind` | `severity` | `message` | 더하는 키 |
|---|---|---|---|
| `page_view` | `INFO` | `"page_view"` | `route`, `platform`, `build`, `signed_in`, `browser`, `browser_major`, `os` |
| `web_vital` | `INFO` | `"web_vital"` | 위 키 + `name`, `value`(받은 수) |
| `client_error` | `ERROR` | 정확히 `"client_error"` | 위 공통 키(`route` … `os`) + `source`, `error_message`(거른 `message`), `stack`(거른 `stack`), `source`가 `"api"`면 `api_route`, `status`, 있으면 `api_request_id`(받은 `request_id`) |

- `client_error` 줄은 로그로만 남는다(오류 버킷 30일, 대표 선택 ①). Error Reporting 키(`@type`, `serviceContext`)가 없고, `message`는 스택이 아닌 고정 글 `"client_error"`다. 이유: Error Reporting이 `message`의 스택 모양을 보고 스스로 묶지 않게. 웹 오류에는 경보를 걸지 않는다(운영 절차).
- `build` 열은 위 "build 모양" 셋 중 하나 또는 `"unknown"`뿐이다.
- 어느 줄에도 IP, IP 키, `User-Agent` 원문, 받은 본문의 다른 키, `X-Request-Id`(이 보고 요청의 것)가 없다.
- 이 요청의 요청 로그(`log_kind: "request"`, `route: "/client-reports"`, `status: 204`)는 `events-and-logs.md` 규칙대로 하나 남는다.

### 버린 수 (`log_kind: "report_drop"`)

- 앱은 버린 수를 이유별로 센다. 이유: `rate_limited`, `too_large`, `too_many_items`, `malformed`, `invalid_item`, `extension`. 요청 단위 이유(앞 넷)는 요청 하나를 1로, 항목 단위 이유(뒤 둘)는 항목 하나를 1로 센다.
- **분**: `clock()`의 UTC 시각에서 초 이하를 버린 값.
- 보고 요청이 올 때, 그 요청의 분이 지금 세고 있는 분과 다르고 센 수의 합이 1 이상이면, 먼저 지난 분의 줄 하나를 남기고 수를 0으로 되돌린다. 합이 0이면 줄을 남기지 않는다. 앱이 끝날 때(lifespan 종료)도 남은 수가 있으면 한 줄 남긴다.
- 줄: `severity` `INFO`, `message` `"report_drop"`, `minute`(그 분, RFC 3339 UTC), `dropped`(합, 정수), `reasons`(위 여섯 이유를 모두 키로 가진 객체, 값은 정수 0 이상).
- 한 분에 앱마다 줄은 많아야 하나다.

## 공개 이름

새 모듈 `app.features.client_reports`(기능 폴더, ADR 0008. C-80a (12-07 대표 승인)):

- `router: fastapi.APIRouter` — `POST /client-reports`. `create_app()`이 넣는다.
- `WEB_ROUTES: frozenset[str]` — 웹 경로 틀 허용 목록.
- 그 밖(거르기, UA 읽기, 창, 버린 수)은 `_`로 시작한다. 단위 테스트는 `server/tests/unit/`에서 HTTP로 또는 내부 이름으로 본다.

## 성능과 동시성

- DB 쿼리 0개. 문자 발송 없음.
- 요청 하나의 일: 본문 16KB 이하 읽기, JSON 읽기, 항목 20개 이하 거르기(정규식), 로그 줄 20개 이하. 공개일 몰림에서도 API 일을 늦추지 않게, 거르기 정규식은 입력 길이에 선형이어야 한다(되돌아가기 폭발 없음, 단위 테스트로 16KB 최악 입력 시간을 본다).
- 횟수 창: 같은 앱 안에서 동시에 같은 IP 키로 요청이 여러 개 와도 받는 수는 창마다 30을 넘지 않는다(이벤트 루프 하나, 창 갱신 사이에 `await` 없음).

## 경계와 오류

- 본문 16384바이트 → 받음. 16385바이트 → 전부 버림(`too_large`).
- 항목 20개 → 받음. 21개 → 전부 버림. 0개 → 전부 버림(`malformed`).
- 같은 IP 키로 30번째 요청(창 안) → 받음. 31번째 → 버림(`rate_limited`). 첫 요청에서 정확히 60초 뒤 → 첫 요청은 창 밖이라 받음.
- `X-Forwarded-For: 203.0.113.7, 198.51.100.1`과 `X-Forwarded-For: 203.0.113.7` → 같은 키. `X-Forwarded-For: 198.51.100.1, 203.0.113.7` → 다른 키.
- IPv6 `2001:db8:1:2::1`과 `2001:db8:1:2::ffff` → 같은 키. `2001:db8:1:3::1` → 다른 키.
- `value`가 `-1`, `3600000.001`, `true`, `"12"`, `NaN`(JSON 밖) → 그 항목만 버림.
- `route`가 `"/i/K7MQ-XP2R"`(실제 주소) → 줄의 `route`는 `"unknown"`. `"/i/[code]"` → 그대로.
- `message`가 `"01012345678 123456 K7MQ-XP2R k7mqxp2r Bearer abc.def"` → 표식이 줄에 없다(`<n> <n> <code> <code> Bearer <t>`).
- `stack`에 `https://retro.dogu.im/_app/immutable/chunks/A1b2C3d4.js:1:23456` (허용 출처) → 그대로 남는다(줄·열 포함). `https://evil.example/x.js:3:4` → `<other>:3:4`. `https://retro.dogu.im/i/K7MQ-XP2R:12:3` → `<self>:12:3`.
- `stack`에 `chrome-extension://abc/x.js` → 그 항목을 버림. 같은 요청의 다른 항목은 남김.
- `build`가 `"01012345678"`, `"01012345678a"`, `"2026.12.20-01012345678"`, `"0101234567800"`, `"1765324800000"`, `"K7MQ-XP2R"`, `"1234567"`, `"a1b2c3d4"`(8글자), `"2026.12.20-a1b2c3\n"`, 41글자 → 줄의 `build`는 `"unknown"`. `"2026.12.20-a1b2c3"`, `"2026.12.20-a1b2c3d"`, `"a1b2c3d"` → 그대로.
- `stack`에 `https://retro.dogu.im/_app/immutable/chunks/01012345678.js:1:2` → `<self>:1:2`. `https://retro.dogu.im/_app/foo/bar.js:1:2`, `https://retro.dogu.im/_app/immutable/chunks/../x.js:1:2` → `<self>:1:2`. `https://retro.dogu.im/_app/version.json` → 그대로.
- `User-Agent`에 표식 글자를 넣은 경우 → 줄에 표식이 없다. `browser`, `os`는 위 값 집합 안이다.
- `Authorization: Bearer 틀린값`, 만료된 `__Host-session` 쿠키가 있는 요청 → `204`, 쿠키 지우기 `Set-Cookie`가 없다.
- 허용 출처가 아닌 `Origin` → `204`(CORS 허용 헤더 없음). 브라우저는 응답을 못 읽지만 상관없다.
- 준비 안 됨(`DATABASE_URL` 없음) 앱 → `204`, 받은 항목은 줄로 남는다.

## 테스트하지 않는 것

- 여러 인스턴스 사이의 합계 상한(최대 N배): 설계상 감수한다(결정 4-3).
- 키 개수 상한 10000과 지우는 순서: 단위 테스트.
- 실제 운영 경로에서 IP 첫 값이 사용자 주소인지: 배포 뒤 확인(위 "IP 키", 운영 절차). 인수 테스트는 `X-Forwarded-For`를 직접 넣는다.
- Error Reporting이 `client_error` 줄을 묶지 **않는지**: 배포 뒤 확인(`docs/ops/logging.md`). 묶이면 backend-dev에게 알린다.
- 브라우저가 `keepalive` 요청을 실제로 보내는지: 웹 쪽 Playwright.
