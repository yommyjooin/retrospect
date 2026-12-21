# 운영 로그 절차서: 로그 버킷·싱크·제외 필터·경보 (#80 7·8번)

> 독자: 대표(실행)와 에이전트. 상태: 초안 (2026-12-06, 계약 대표 승인 뒤). **아직 아무 명령도 실행하지 않았다.** 비용 설정이라 대표가 Cloud Shell에서 실행한다.

근거: 계약 `docs/architecture/contracts/events-and-logs.md`, `contracts/client-reports.md`, ADR 0010, 결정 문서 `docs/product/requirements/measurement-and-errors.md`(3절, 5-3, 5-4. 별도 PR 예정).
배포 절차서 `docs/ops/deploy.md`의 12단계가 이 문서다.

## 무엇을 만드나

| 버킷 | 위치 | 보관 | 받는 줄(`jsonPayload.log_kind`) |
|---|---|---|---|
| `retro-events` | `asia-northeast3` | 90일 | `event`, `page_view`, `web_vital` |
| `retro-errors` | `asia-northeast3` | 30일 | `server_error`, `client_error` |
| `retro-requests` | `asia-northeast3` | 14일 | 그 밖의 `retrospect-api` 줄(`request`, `report_drop`, `app`, `log_kind` 없는 줄, Cloud Run 시스템 줄) |

- Cloud Run 기본 요청 로그(`run.googleapis.com/requests`)는 어디에도 저장하지 않는다(결정 5-3 a). 주소 전체(초대 코드)·IP·User-Agent가 들어 있기 때문이다.
- 경보는 서버 쪽만 건다. **웹 오류(`client_error`)에는 경보도 Error Reporting도 없다**(대표 선택 12-06 ①). 웹 오류는 오류 버킷에서 Logs Explorer로 본다(아래 "평소 보기").
- 붙이지 않는 것: Log Analytics(`--enable-analytics`, 켜면 못 끈다, 비용), CMEK, 보관 기간 잠금(`--locked`), 추가 색인(`--index`). 결정 문서 3절 "가장 싼 기본 설정".

## 0. 언제, 어떤 순서로

- **첫 배포 전에** 1–3단계를 끝낸다. 이유: 버킷 위치는 만든 뒤 못 바꾸고, 3단계 전의 요청 로그(초대 코드 포함)는 `_Default`에 남는다.
- 4–6단계(경보)는 12/25 공개일 전까지.
- 앱이 새 로그 형식으로 배포되기 전에 1–3단계를 해도 된다. 그때 앱 줄은 `log_kind`가 없어 `retro-requests`(14일)로 간다.
- `create` 명령은 다시 실행하면 실패한다(이미 있음). 실패하면 그 단계의 `describe`로 상태를 보고 넘어간다.

```sh
PROJECT=<프로젝트 id>          # GitHub Variables GCP_PROJECT_ID와 같은 값
REGION=asia-northeast3
gcloud config set project "$PROJECT"
BASE='resource.type="cloud_run_revision" AND resource.labels.service_name="retrospect-api"'
```

## 이미 `_Default`에 있는 로그 (대표 선택 12-06 ⑤)

- 이미 운영 배포가 있었다면 `_Default`(global)에 uvicorn 접근 로그와 Cloud Run 요청 로그가 있다. 초대 코드가 경로째 들어 있다(시험 시즌).
- **지우지 않는다.** `_Default`의 보관 기간(1단계 `describe`로 본다. 기본 30일)이 지나면 사라진다. 이 문서에는 지우는 절차를 두지 않는다.
- 그 기간 동안 로그를 볼 권한(Logs Viewer)을 가진 사람을 최소로 둔다.

## 1. 확인과 버킷 셋

```sh
# 지금 _Default 위치·보관 기간
gcloud logging buckets describe _Default --location=global
gcloud logging sinks describe _Default

# 먼저 하나만 만들어 서울을 받는지 본다
gcloud logging buckets create retro-requests --location="$REGION" --retention-days=14 \
  --description="retrospect-api 요청·일반 로그 14일 (#80)"

# 위가 성공하면 나머지 둘
gcloud logging buckets create retro-errors --location="$REGION" --retention-days=30 \
  --description="서버·웹 오류 30일 (#80)"
gcloud logging buckets create retro-events --location="$REGION" --retention-days=90 \
  --description="행동 이벤트·화면 보기·Web Vitals 90일 (#80, 대표 비용 승인 12-06)"
```

- 서울에서 실패하면: 멈추고 backend-dev에게 알린다. 다른 위치로 만들지 않는다(위치는 못 바꾸고, 개인정보 국외 이전과 닿는다).

## 2. 싱크 셋 (`log_kind`로 나누기)

```sh
DEST="logging.googleapis.com/projects/$PROJECT/locations/$REGION/buckets"
EVENT_KINDS='jsonPayload.log_kind=("event" OR "page_view" OR "web_vital")'
ERROR_KINDS='jsonPayload.log_kind=("client_error" OR "server_error")'
RUN_REQUESTS="logName=\"projects/$PROJECT/logs/run.googleapis.com%2Frequests\""

gcloud logging sinks create retro-events "$DEST/retro-events" \
  --log-filter="$BASE AND $EVENT_KINDS" \
  --description="이벤트 줄 → 서울 90일"

gcloud logging sinks create retro-errors "$DEST/retro-errors" \
  --log-filter="$BASE AND $ERROR_KINDS" \
  --description="오류 줄 → 서울 30일"

gcloud logging sinks create retro-requests "$DEST/retro-requests" \
  --log-filter="$BASE AND NOT $RUN_REQUESTS AND NOT $EVENT_KINDS AND NOT $ERROR_KINDS" \
  --description="그 밖의 앱·시스템 줄 → 서울 14일 (Cloud Run 기본 요청 로그는 받지 않음)"

# 쓰기 주체 (배포 뒤 확인 3)
gcloud logging sinks describe retro-events --format='value(writerIdentity)'
```

- 가정: `NOT jsonPayload.log_kind=(...)`는 그 키가 없는 줄에도 참이다(배포 뒤 확인 2).
- 마이그레이션 Job(`cloud_run_job`) 로그는 이 싱크들 밖이라 `_Default`에 남는다. 개인정보가 없는 alembic 출력이다.

## 3. `_Default`에서 빼기 (기본 요청 로그 받지 않기, 이중 저장 막기)

```sh
gcloud logging sinks update _Default \
  --add-exclusion=name=retro-api-all,description="retrospect-api 줄은 서울 버킷으로만 (#80)",filter="$BASE"
```

- 결과: `retrospect-api`의 모든 줄이 `_Default`에 새로 쌓이지 않는다. 기본 요청 로그는 2단계의 어느 싱크도 받지 않으므로 어디에도 저장되지 않는다.
- 순서: 2단계 뒤에 한다. 먼저 하면 그 사이 줄을 잃는다.

## 4. 알림 채널 (대표 메일)

```sh
# GA gcloud에는 channels가 없다. beta를 깔거나 콘솔(Monitoring → 알림 → 알림 채널 수정)에서 만든다.
gcloud components install beta
gcloud beta monitoring channels create --display-name="대표 메일" --type=email \
  --channel-labels=email_address=<대표 메일>
gcloud beta monitoring channels list --format='value(name,displayName)'
CHANNEL=projects/$PROJECT/notificationChannels/<id>
```

## 5. 로그 기반 측정항목 (경보 1·3·5의 재료)

```sh
gcloud logging metrics create retro_server_errors \
  --description="서버 ERROR 줄 수 (경보 1). 웹 오류(client_error)와 uvicorn WebSocket 줄(앱이 DEBUG로 낮춤)은 들지 않는다" \
  --log-filter="$BASE AND jsonPayload.log_kind=\"server_error\" AND severity>=ERROR"

gcloud logging metrics create retro_otp_unavailable \
  --description="인증번호 요청 503 수 (경보 3)" \
  --log-filter="$BASE AND jsonPayload.log_kind=\"request\" AND jsonPayload.route=\"/auth/otp/request\" AND jsonPayload.status=503"

cat > /tmp/retro_report_drops.yaml <<'EOF'
description: 클라이언트 보고 버린 수 합 (경보 5)
filter: >-
  resource.type="cloud_run_revision" AND resource.labels.service_name="retrospect-api"
  AND jsonPayload.log_kind="report_drop"
valueExtractor: EXTRACT(jsonPayload.dropped)
metricDescriptor:
  metricKind: DELTA
  valueType: DISTRIBUTION
bucketOptions:
  exponentialBuckets: {numFiniteBuckets: 20, growthFactor: 2, scale: 1}
EOF
gcloud logging metrics create retro_report_drops --config-from-file=/tmp/retro_report_drops.yaml
```

- 만들지 않는 측정항목(계약 `events-and-logs.md` "금지"): 사람 단위 수, 시즌 순위, 공개 전 시즌별 답 수. `season_id`로 묶는 측정항목은 만들지 않는다. 시즌별 깔때기는 필요할 때 Logs Explorer에서 쿼리로 보고 저장하지 않는다(공개 전 시즌은 보지 않는다).
- 웹 오류(`client_error`) 측정항목도 만들지 않는다(대표 선택 ①).

## 6. 경보 정책 (결정 5-4, 서버 쪽만)

정책 파일을 만들고 `gcloud monitoring policies create --policy-from-file=<파일>`로 넣는다. 아래 JSON은 초안이다. **조건 문법은 확인하지 못했다(가정).** 넣은 뒤 콘솔 "미리 보기"로 지난 데이터에 걸리는지 본다.

### 경보 1. 서버 ERROR 5분에 5건 이상

```json
{
  "displayName": "retro 1. 서버 ERROR 5분 5건",
  "combiner": "OR",
  "conditions": [{
    "displayName": "server_error ERROR >= 5 / 5분",
    "conditionThreshold": {
      "filter": "resource.type=\"cloud_run_revision\" AND metric.type=\"logging.googleapis.com/user/retro_server_errors\"",
      "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_SUM", "crossSeriesReducer": "REDUCE_SUM"}],
      "comparison": "COMPARISON_GT",
      "thresholdValue": 4,
      "duration": "0s",
      "trigger": {"count": 1}
    }
  }],
  "notificationChannels": ["<CHANNEL>"],
  "alertStrategy": {"autoClose": "1800s"}
}
```

### 경보 2. 5xx가 5분에 20건 이상이고 전체의 5% 이상 (Cloud Run 기본 지표)

```json
{
  "displayName": "retro 2. 5xx 5분 20건·5%",
  "combiner": "AND",
  "conditions": [
    {
      "displayName": "5xx >= 20 / 5분",
      "conditionThreshold": {
        "filter": "resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"retrospect-api\" AND metric.type=\"run.googleapis.com/request_count\" AND metric.label.response_code_class=\"5xx\"",
        "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_DELTA", "crossSeriesReducer": "REDUCE_SUM"}],
        "comparison": "COMPARISON_GT", "thresholdValue": 19, "duration": "0s", "trigger": {"count": 1}
      }
    },
    {
      "displayName": "5xx 비율 >= 5% / 5분",
      "conditionThreshold": {
        "filter": "resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"retrospect-api\" AND metric.type=\"run.googleapis.com/request_count\" AND metric.label.response_code_class=\"5xx\"",
        "aggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_DELTA", "crossSeriesReducer": "REDUCE_SUM"}],
        "denominatorFilter": "resource.type=\"cloud_run_revision\" AND resource.label.service_name=\"retrospect-api\" AND metric.type=\"run.googleapis.com/request_count\"",
        "denominatorAggregations": [{"alignmentPeriod": "300s", "perSeriesAligner": "ALIGN_DELTA", "crossSeriesReducer": "REDUCE_SUM"}],
        "comparison": "COMPARISON_GT", "thresholdValue": 0.0499, "duration": "0s", "trigger": {"count": 1}
      }
    }
  ],
  "notificationChannels": ["<CHANNEL>"],
  "alertStrategy": {"autoClose": "1800s"}
}
```

- 이 지표는 Worker가 스스로 만든 503을 세지 않는다. Worker가 Cloud Run에 닿지 못하는 경우는 Cloudflare 대시보드로 본다.
- `ORIGIN_SECRET` 값이 Worker와 서버에서 다르면 모든 요청이 `404`라 이 경보에 걸리지 않는다. `infra/worker/README.md` "배포 뒤 확인"으로 잡는다.

### 경보 3. 인증번호 요청 503 5분에 3건 이상

경보 1과 같은 모양. `metric.type="logging.googleapis.com/user/retro_otp_unavailable"`, `thresholdValue: 2`, 이름 "retro 3. 인증번호 요청 503".

### 경보 4. Error Reporting 새 오류 묶음 (서버 오류만)

- 콘솔: Error Reporting → 알림 설정 → 4단계 채널을 고른다. `gcloud` 명령은 확인하지 못했다.
- 대상은 서버 오류뿐이다: Error Reporting 키(`@type`, `serviceContext`)는 `ERROR` 등급 `server_error` 줄에만 있고, `client_error` 줄은 키가 없고 `message`가 고정 글이다(계약). 그래서 알림 설정이 프로젝트 전체여도 웹 오류로 울리지 않아야 한다(배포 뒤 확인 5).

### 경보 5. 클라이언트 보고 버림 분당 100건 이상

경보 1과 같은 모양에서 조건만:

```json
"conditionThreshold": {
  "filter": "resource.type=\"cloud_run_revision\" AND metric.type=\"logging.googleapis.com/user/retro_report_drops\"",
  "aggregations": [{"alignmentPeriod": "60s", "perSeriesAligner": "ALIGN_DELTA", "crossSeriesReducer": "REDUCE_SUM"}],
  "comparison": "COMPARISON_GT", "thresholdValue": 99, "duration": "0s", "trigger": {"count": 1}
}
```

- 가정: 분포 측정항목에서 이 집계가 "값의 합"을 준다. 줄 수만 주면 PromQL(`sum(increase(...retro_report_drops_sum[1m]))`)로 바꾼다(배포 뒤 확인 9).
- 이 경보는 보고를 두드리는 요청 수를 본다. 웹 오류 자체의 경보가 아니다.

## 평소 보기 (경보 없는 것)

- 웹 오류: 오류 버킷에서 `jsonPayload.log_kind="client_error"`로 검색한다. 묶음은 `jsonPayload.route`, `jsonPayload.source`, `jsonPayload.browser`, `jsonPayload.os`로 본다. 보는 주기(대표 결정 12-06): 서비스 출시 전에는 주 1회, 출시 뒤에는 날마다 한 번.
- API 실패를 보고한 웹 오류는 `jsonPayload.api_request_id`로 같은 요청의 서버 줄(`jsonPayload.request_id`)을 찾는다.

## 배포 뒤 확인 (한 번)

1. 서울 버킷: 1단계에서 `retro-requests`가 `asia-northeast3`로 만들어졌는지(`gcloud logging buckets list --location="$REGION"`).
2. 줄 나눔: Logs Explorer에서 범위를 각 버킷으로 바꿔 `jsonPayload.log_kind`별로 본다. `log_kind`가 없는 줄(Cloud Run 시스템 줄)이 `retro-requests`에 있는지 본다. `_Default`에 새 `retrospect-api` 줄이 없는지, `run.googleapis.com/requests` 로그가 어디에도 새로 쌓이지 않는지 본다.
3. 싱크 권한: 각 버킷에 줄이 들어오는지. 안 들어오면 2단계 `writerIdentity`에 버킷 쓰기 권한(`roles/logging.bucketWriter`)을 준다(가정: 같은 프로젝트 버킷이면 필요 없다).
4. 넣지 않는 값: 시험 번호로 로그인·닉네임·답 작성 흐름을 한 번 돌리고, 세 버킷에서 그 번호 끝 4자리, 초대 코드(두 형), 시험 답 본문 글자, 시험 닉네임을 검색한다. 나오면 안 된다.
5. Error Reporting:
   - 서버: 시험 리비전에서 일부러 `ERROR` 하나를 낸다. Error Reporting에 `retrospect-api` 묶음이 생기는지(지역 버킷의 줄도 Error Reporting이 읽는지, 가정), 스택 마지막 줄이 예외 종류 이름뿐인데도 묶이는지(가정) 본다. 안 묶이면 backend-dev에게 알린다(결정 문서 5-1의 대안: 메시지 자리에 고정 글).
   - 웹: Chrome과 iOS Safari에서 웹 오류를 하나씩 낸다. 오류 버킷에 `client_error` 줄이 있고, **Error Reporting에는 묶음이 생기지 않는지** 본다. 생기면 backend-dev에게 알린다(대표 선택 ①과 어긋남).
6. IP 키(`client-reports.md` "IP 키", 대표 선택 ③): 한 곳에서 1분에 `POST /client-reports`를 31번 보내 다음 분의 `report_drop` 줄 `reasons.rate_limited`가 1인지 본다. 같은 1분 안에 다른 망(휴대폰 데이터)에서 보낸 보고가 받아져 줄로 남는지 본다. 둘 다 버려지면 Google 프런트엔드나 Cloudflare가 `X-Forwarded-For` 첫 값을 바꾼 것이다(가정 둘) → backend-dev에게 알린다.
7. WebSocket 줄: `run.app` 주소로 비밀 없이 WebSocket 연결을 한 번 시도한다. 오류 버킷과 경보 1 측정항목에 그 줄이 없는지 본다.
8. Cloud Run 기본 지표: Metrics Explorer에서 `run.googleapis.com/request_count`의 레이블에 주소가 없는지, `response_code_class`가 있는지 본다(경보 2의 가정).
9. 경보: 각 정책 "미리 보기". 경보 1은 시험 리비전에서 `ERROR` 5건으로 한 번 울려 메일이 오는지 본다. 경보 5는 미리 보기 값이 버린 수의 합인지 줄 수인지 본다.
10. 비용: 한 달 뒤 결제 보고서에서 Cloud Logging 받기(월 50GiB 무료 안인지)와 Monitoring 경보 요금을 본다(가격은 PM 12-06 조사, 이 문서에서 확인하지 않음).
11. WebSocket 접속 줄: 요청 버킷에서 `"WebSocket "`을 검색해 줄이 없는지 본다(접속 주소·경로가 남으면 안 된다, 계약 "등급 규칙").

## Worker 로그 (#647)

Cloudflare Worker `retro-api`는 Cloud Run 앞에 있다. Worker 로그는 Cloud Run 로그와 따로 Cloudflare에 쌓인다.

- 요청 기록(invocation logs)은 끈다. `infra/worker/wrangler.toml`의 `[observability.logs] invocation_logs = false`. 요청 기록에는 주소 전체(초대 코드), IP, User-Agent가 남기 때문이다(결정 5-3 a).
- Workers Logs는 켜 둔다(`[observability] enabled = true`). 추적(`[observability.traces]`)은 요청 주소를 담아 `enabled = false`로 명시한다. 남는 것은 Worker 실패 한 줄뿐이다. 성공 요청에는 남기지 않는다.
  - `{"event":"upstream_unavailable","reason":"config"}`: `ORIGIN_SECRET`이나 `UPSTREAM_URL`이 없거나 형식이 틀려 503. Cloud Run까지 가지 않는다.
  - `{"event":"upstream_unavailable","reason":"fetch"}`: Cloud Run 연결 실패로 503. 서버 로그에 줄이 없다.
- 줄에 주소·IP·헤더·오류 원문은 없다. 단위 테스트가 지킨다(`infra/worker/test/proxy.test.js`).
- 보는 곳: Cloudflare 대시보드 Workers & Pages → `retro-api` → Logs에서 `event = upstream_unavailable`로 검색한다. 지금 일어나는 것은 `cd infra/worker && npx wrangler tail`. tail 출력에는 요청 주소(초대 코드)·헤더가 보인다. 저장되지 않지만 복사해 남기지 않는다.
- 설정은 배포해야 바뀐다(`wrangler deploy --domain api.retrospective.dogu.im`, 대표). 배포 뒤 확인: 요청을 한 번 보낸 뒤 Logs에 `cf-worker-event` 줄이 새로 생기지 않는지 본다.
- 가정: 문서는 요청 정보를 덧붙이는 곳을 요청 기록으로만 적는다. `console.error` 줄에 요청 주소·헤더가 붙는지는 문서에 없다. Worker 시험 환경은 아직 없다. 확인은 운영에서 두 가지로 한다. (가) 배포 뒤 요청을 한 번 보내 Workers Logs에 `cf-worker-event` 줄이 없는지 본다. (나) 실패 줄의 필드는 `upstream_unavailable`이 실제로 생겼을 때 본다. 요청 주소·헤더가 붙어 있으면 이 절을 고치고 대표에게 알린다. 시험 환경이 필요하면 남은 일이다.

## 되돌리기

- 싱크 끄기: `gcloud logging sinks update <이름> --disabled`.
- 제외 필터 끄기: `gcloud logging sinks update _Default --update-exclusion=name=retro-api-all,disabled=true`. 끄면 기본 요청 로그(초대 코드 포함)가 다시 `_Default`에 쌓인다.
- 버킷 지우기, Error Reporting 지우기는 데이터 삭제라 대표 승인 뒤에만 한다. 이 문서에 명령을 두지 않는다.

## 비용 (가정, PM 조사 12-06)

- 로그 받기 GiB당 $0.50(프로젝트 월 50GiB 무료, 30일 보관 포함), 30일 넘는 보관 GiB·월 $0.01. 첫 시즌 양으로는 사실상 $0.
- 경보 정책은 정책 안 측정항목 참조 하나당 월 $0.35(2026-08-01부터). 경보 1·2·3·5면 대략 월 $2 안팎. 메일 알림은 무료로 본다.
