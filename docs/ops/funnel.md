# 단계별 숫자 보기: 공개 전후 이벤트 세기 (#671)

> 독자: 대표(실행)와 에이전트. 상태: 초안 (2026-12-22). 운영에서 아직 한 번도 실행하지 않았다. 쿼리 문법은 공식 문서(Context7)로 확인했고, 필드 이름은 서버가 찍는 줄과 맞춰 봤다.

근거: 계약 `docs/architecture/contracts/events-and-logs.md`("행동 이벤트", "금지"), 운영 절차 `docs/ops/logging.md`(버킷 `retro-events`, 90일).

## 먼저 알 것

- 이 숫자는 **이벤트 수**다. 사람 수가 아니다. 같은 사람이 두 번 하면 두 번 센다(계약: 사람을 묶는 값이 줄에 없다).
- 이벤트는 `retro-events` 버킷(`asia-northeast3`)에 90일 있다. 이 버킷에는 Log Analytics(SQL)가 **꺼져 있다**(`logging.md` "붙이지 않는 것"). 그래서 이 문서의 기본 방법은 SQL이 아니다. 방법은 둘이다.
  - A. Cloud Shell에서 `gcloud logging read` + `jq`. 날짜별 표가 한 번에 나온다. 추가 설정이 없다. **기본.**
  - B. 로그 탐색기(Logs Explorer)에서 단계 하나씩 건수 보기. 눈으로 빠르게 본다.
  - C. Log Analytics(SQL). 켜려면 대표 승인이 필요하다. 아래 "C" 절.
- 만들지 않는 숫자(계약 "금지"): 사람마다 답 수, 시즌 순위(답·사람이 많은 시즌), **공개 전 시즌별 답 수**. 아래 쿼리는 이 셋을 만들지 않게 짰다. 바꿔서 만들지 않는다.

## 단계와 실제 이벤트 이름

이슈의 이름과 실제 이름이 같다. 모두 `jsonPayload.log_kind="event"` 줄이다.

| 순서 | `jsonPayload.event` | 남는 때 | 나누는 필드 |
|---|---|---|---|
| 1 | `invite_opened` | `GET /invites/{code}` 200 | `signed_in`, `season_phase`, `season_id` |
| 2 | `otp_requested` | `POST /auth/otp/request` 202 | 없음 |
| 3 | `login_succeeded` | 번호 인증 또는 카카오 로그인 200 | `is_new_user`(신규 true), `method`(`phone`/`kakao`) |
| 4 | `nickname_set` | 처음 짓기 201, 닉네임 바꾸기 200 | `first_time`(처음 true) |
| 5 | `answer_written` | 답 남기기 201 | `season_id`, `question_phase` |
| 6 | `reveal_seen` | 공개 연출을 처음 본 201 | `season_id` |
| 별도 | `season_created` | `POST /seasons` 201 | `season_id` |

- 줄 예(서버가 실제로 찍은 줄, 번호·코드 없음): `{"severity": "INFO", "message": "login_succeeded", "log_kind": "event", "logger": "app.events", "time": "…Z", "event": "login_succeeded", "platform": "web", "is_new_user": true, "method": "phone", "server_build": "…"}`
- 개인정보 점검: 이벤트 줄 필드는 위 표의 것과 `platform`, `server_build`뿐이다. 번호·인증번호·초대 코드·닉네임·답 본문·계정 id가 없다. `season_id`는 시즌 UUID다.
- 읽는 법: 1→2→3은 가입 흐름이다. 그러나 `otp_requested`는 번호 로그인만 센다(카카오는 2를 거치지 않는다). 3에서 `is_new_user=true`만 보면 새로 온 사람의 로그인이다. 4의 `first_time=true`는 닉네임을 처음 지은 사람이다.
- 빠진 이벤트는 없다. 요청한 단계를 모두 센다.

## A. 날짜별 단계 표 (Cloud Shell, 기본)

대표가 한 일: 1) GCP 콘솔 오른쪽 위 Cloud Shell을 연다. 2) 아래를 붙여 넣는다. 읽기만 한다. 아무것도 쓰지 않는다.

```sh
PROJECT=<프로젝트 id>
REGION=asia-northeast3
DAYS=14d   # 며칠 전부터 볼지. 90일까지

gcloud logging read \
  'jsonPayload.log_kind="event" AND jsonPayload.event=("invite_opened" OR "otp_requested" OR "login_succeeded" OR "nickname_set" OR "answer_written" OR "reveal_seen" OR "season_created")' \
  --project="$PROJECT" --bucket=retro-events --location="$REGION" --view=_AllLogs \
  --freshness="$DAYS" --order=asc --format=json > events.json

# 날짜(서울) 단계 건수. login_succeeded는 신규·기존으로 나눈다.
jq -r 'map({day: (.timestamp | sub("\\.[0-9]+Z$";"Z") | fromdateiso8601 + 32400 | strftime("%Y-%m-%d")),
  step: (.jsonPayload.event + (if .jsonPayload.event=="login_succeeded" then (if .jsonPayload.is_new_user then " 신규" else " 기존" end) else "" end))})
  | group_by([.day,.step])[] | [.[0].day, .[0].step, length] | @tsv' events.json
```

기대 모양(탭으로 나뉜 줄, 값은 예):

```
2026-12-24	invite_opened	41
2026-12-24	login_succeeded 신규	12
2026-12-24	login_succeeded 기존	5
2026-12-25	reveal_seen	30
```

- 시각은 서울(UTC+9) 날짜다. 줄이 없는 단계는 표에 안 나온다. 0건이라는 뜻이다.
- `--freshness`는 지금부터 거꾸로다. 특정 날짜 범위는 필터에 `timestamp>="2026-12-24T15:00:00Z"`를 붙이고 `--freshness`를 뺀다(둘을 같이 쓰지 않는다).
- 한 번에 읽는 양이 크면 `--limit=50000`을 붙인다. 12/25 규모(수백 명)에서는 필요 없다.
- 시험·개발 줄을 빼려면: 운영 프로젝트의 버킷만 읽으므로 따로 뺄 것이 없다. 시험 시즌의 줄이 섞이면 필터에 `AND jsonPayload.server_build!="unknown"`을 붙이지 말고(빌드 id가 없는 배포가 있을 수 있다) 날짜로 자른다.
- 단계 하나의 신규만 보려면: 위 결과에서 `login_succeeded 신규` 줄만 본다. `nickname_set`을 처음/바꾸기로 나누려면 `.step`에 `.jsonPayload.first_time`을 같은 방식으로 붙인다.

### 시즌 하나의 숫자 (시즌 id를 아는 경우만)

시즌별 표는 만들지 않는다(시즌 순위가 된다, 계약 "금지" 2). 시즌 id 하나를 정해서 본다. **그 시즌의 공개일(`reveal_at`) 뒤에만 `answer_written` 수를 본다.** 공개 전에는 답 수를 보지 않는다(계약 "금지" 3).

```sh
SEASON=<시즌 UUID>   # 대표 화면의 시즌 관리나 DB에서 확인
jq -r --arg s "$SEASON" 'map(select(.jsonPayload.season_id==$s))
  | group_by(.jsonPayload.event)[] | [.[0].jsonPayload.event, length] | @tsv' events.json
```

기대 모양: `invite_opened	N`, `answer_written	N`, `reveal_seen	N`, `season_created	1`. `reveal_seen`은 공개 뒤에만 생긴다.

## B. 로그 탐색기에서 단계 하나씩

1. 콘솔 → Logging → Logs Explorer. 범위(Refine scope) → "Scope by storage" → `retro-events` 버킷(`asia-northeast3`)을 고른다. 보기(View)는 `_AllLogs`.
2. 시간 범위를 고른다. 아래를 쿼리 칸에 붙이고 Run query. 위 히스토그램 막대가 시간대별 건수다. 결과 줄 수가 건수다.

```
jsonPayload.log_kind="event"
jsonPayload.event="invite_opened"
```

단계마다 `jsonPayload.event` 값만 바꾼다. 신규 로그인은 다음이다.

```
jsonPayload.log_kind="event"
jsonPayload.event="login_succeeded"
jsonPayload.is_new_user=true
```

- 시즌 하나: 맨 아래에 `jsonPayload.season_id="<시즌 UUID>"`를 더한다. `answer_written`은 그 시즌의 공개일 뒤에만 본다(계약 "금지" 3, A절과 같다).
- 로그인 안 한 채 초대 링크를 연 수: `jsonPayload.event="invite_opened"`와 `jsonPayload.signed_in=false`.
- **쿼리 저장**: 쿼리 칸 위 "Save"(저장) → "Save query"로 이름을 붙인다(예: `funnel-invite_opened`). 단계마다 하나씩 저장하면 "Saved" 탭에서 한 번에 불러온다. 저장 쿼리는 대표 프로젝트 안에만 남고 줄 내용을 담지 않는다. (메뉴 이름은 콘솔 버전에 따라 조금 다를 수 있다. 가정.)
- 로그 탐색기는 날짜별 표를 주지 않는다. 날짜별은 A를 쓴다.

## C. Log Analytics(SQL) 켜기 — 대표 승인 뒤에만

SQL이면 위 표가 쿼리 한 번이다. 그러나 다음 때문에 지금은 켜지 않는다.

- 켜면 **되돌릴 수 없다**(`--enable-analytics`는 끌 수 없다). `logging.md`가 "붙이지 않는 것"으로 정한 설정이다.
- 켜기 전에 쌓인 줄은 바로 SQL에 안 나온다. 채우기(backfill)에 며칠 걸릴 수 있다(공식 문서). 12/25 전에 켜지 않으면 공개일 숫자를 SQL로 못 볼 수 있다. 켠 뒤 새로 오는 줄은 바로 나온다.
- 비용: 이 버킷에 대한 Log Analytics 요금은 확인하지 않았다(가정: 쿼리 요금이 따로 있다. 결제 문서로 확인한다).

승인 뒤 실행(Cloud Shell, 한 번):

```sh
gcloud logging buckets update retro-events --location=asia-northeast3 --enable-analytics --async
```

켠 뒤 콘솔 → Logging → Log Analytics에서 쿼리 칸에 붙인다. 표 이름은 `프로젝트id.asia-northeast3.retro-events._AllLogs`다. JSON 필드는 `json_payload` 열에서 `JSON_VALUE`로 읽는다(공식 문서 형식). **아래 쿼리는 운영에서 돌려 보지 않았다.**

```sql
SELECT
  DATE(timestamp, "Asia/Seoul") AS day,
  JSON_VALUE(json_payload.event) AS event,
  JSON_VALUE(json_payload.is_new_user) AS is_new_user,   -- login_succeeded만 'true'/'false', 나머지는 NULL
  COUNT(*) AS n
FROM `<프로젝트 id>.asia-northeast3.retro-events._AllLogs`
WHERE JSON_VALUE(json_payload.log_kind) = "event"
  AND JSON_VALUE(json_payload.event) IN
      ("invite_opened", "otp_requested", "login_succeeded", "nickname_set",
       "answer_written", "reveal_seen", "season_created")
GROUP BY day, event, is_new_user
ORDER BY day, event
```

기대 모양: 열 `day`, `event`, `is_new_user`, `n`. 날짜·단계별로 한 줄. 같은 줄이 겹쳐 올 수 있어 숫자가 조금 클 수 있다(공식 문서: 분석 쿼리는 중복 줄을 지우지 않는다. 로그 탐색기와 A는 지운다). 시즌별 `GROUP BY`는 위 "시즌 하나" 규칙을 지킨다.
- 쿼리 저장: Log Analytics 쿼리 칸 위 "Save"(저장).

## 대표가 12/25 전에 할 일

1. (한 번) Cloud Shell에서 A를 한 번 돌려 줄이 오는지 본다. 비어 있으면 `logging.md` "배포 뒤 확인" 2·3을 본다.
2. 12/25 공개일: 아침과 저녁에 A를 돌려 날짜 표를 본다. `reveal_seen`은 공개 뒤부터 생긴다.
3. SQL이 필요하면 C의 승인을 PM에게 말한다. 12/25 전에는 A로 충분하다.
