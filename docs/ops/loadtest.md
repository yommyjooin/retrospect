# 공개일 부하 테스트

> 독자: 사람과 에이전트. 상태: 초안 (로컬 실행 2회 2026-11-20, 이슈 #53). 운영 사양 실행 계획 12-22(#65), 아직 실행하지 않음.

## 무엇을 재나

- 공개일 시각에 참여자 200명이 같은 시즌을 **동시에** 연다(`docs/engineering/backend.md` 9절).
- 한 사람의 동작: 초대 코드로 열기(`GET /invites/{code}`) → 시즌 요약(`GET /invites/{code}/summary`) → 답 목록(`GET /invites/{code}/answers?limit=100`, `next_cursor` 끝까지 이어 받기, #44). 지연 시간은 요청마다(`answers`는 페이지마다) 잰다.
- 그 뒤 30초 동안 2초(±50%) 간격으로 다시 연다(새로고침).
- 확인: 지연 시간, 상태 코드, 공개 뒤 응답에 모든 답(참여자 수 x 질문 수)의 본문이 있는지.

도구는 asyncio + httpx(이미 dev 의존성)다. locust는 사용자를 초당 몇 명씩 늘리므로 "같은 순간"을 만들기 어렵다. 그래서 쓰지 않았다.

## 실행

`server/`에서 실행한다. 로컬 PostgreSQL 16과 로컬 키셋이 필요하다(`server/README.md` "준비").

1. `uv run alembic upgrade head`를 실행한다(`DATABASE_URL`은 로컬 DB).
2. API를 띄운다: `uv run uvicorn app.main:app --host 127.0.0.1 --port 8080`. 운영처럼 `--reload` 없이 프로세스 하나로 띄운다.
3. 데이터를 넣는다: `uv run python -m loadtest.seed --participants 200 --reveal-in 20`.
4. 공개일 전에 바로 부하를 건다: `uv run python -m loadtest.reveal_burst --duration 30`.
5. 결과는 화면과 `loadtest/.run/report.json`에 나온다.

- `loadtest.seed`는 접속 주소의 호스트가 `localhost`, `127.0.0.1`, `::1`이 아니면 거부한다. 운영 DB에 넣지 않는다.
- `loadtest/.run/`에는 세션 토큰이 들어 있다. git이 무시한다. 커밋하지 않는다.
- 넣는 데이터: 시즌 1개, 질문 3개, 참여자 200명(주인 1명 따로), 답 600개(본문 300자), 번호 없는 계정. 계정마다 닉네임과 서로 다른 아이콘이 있다(`uq_users_icon_key`). DB에 이미 있는 아이콘은 건너뛰므로 같은 DB에 다시 넣어도 된다.

## 결과 (2026-11-20, 로컬)

환경: vCPU 2개, 메모리 7GB. API(uvicorn 프로세스 1개), PostgreSQL 16, 부하 도구가 같은 기계에서 돈다. 아래 숫자는 운영보다 나쁘게 나온 값으로 본다.

### 2차: main 18d2fce(#45 풀·시간 제한, #47 발송기) 위, DB 설정 기본값

기본값: `DB_POOL_SIZE` 5, `DB_MAX_OVERFLOW` 10, `DB_POOL_TIMEOUT_MS` 5000.

| 구간 | 요청 | 상태 | p50 | p95 | p99 | 최대 |
|---|---|---|---|---|---|---|
| 첫 동시 열기: 초대 코드로 열기 | 200 | 200 x 200 | 1,098ms | 2,233ms | 2,361ms | 2,362ms |
| 첫 동시 열기: 시즌의 답 보기 | 200 | 200 x 200 | 4,453ms | 7,701ms | 8,538ms | 8,699ms |
| 그 뒤: 초대 코드로 열기 | 1,168 | 200 x 1,166, 503 x 1, 연결 끊김 1 | 1,022ms | 3,882ms | 5,887ms | 6,921ms |
| 그 뒤: 시즌의 답 보기 | 1,168 | 200 x 1,168 | 1,090ms | 2,986ms | 4,810ms | 8,251ms |

- 처리량: 공개 뒤 실제 걸린 시간 34.2초(설정 30초 + 마지막 요청들) 동안 68 요청/초.
- 정확성: 공개 뒤 시즌의 답 보기 응답 1,368개 모두 답 600개와 본문 600개가 있었다.
- 503 1건(초대 코드로 열기): 서버 로그 `season request failed (TimeoutError)`. 풀에서 연결을 5초 안에 받지 못했다(`DB_POOL_TIMEOUT_MS`). CPU가 꽉 차 이벤트 루프가 늦어지면 연결을 쥔 요청이 늦게 끝나 연결이 제때 반납되지 않는 것으로 가정한다.

### 1차: main 5c54e72 위 (풀 대기 시간 SQLAlchemy 기본 30초)

| 구간 | 요청 | 상태 | p50 | p95 | p99 | 최대 |
|---|---|---|---|---|---|---|
| 첫 동시 열기: 초대 코드로 열기 | 200 | 200 x 200 | 898ms | 1,587ms | 1,679ms | 1,686ms |
| 첫 동시 열기: 시즌의 답 보기 | 200 | 200 x 198, 연결 끊김 2 | 5,584ms | 8,106ms | 9,946ms | 10,383ms |
| 그 뒤: 초대 코드로 열기 | 1,051 | 200 x 1,051 | 967ms | 4,704ms | 6,689ms | 8,464ms |
| 그 뒤: 시즌의 답 보기 | 1,051 | 200 x 1,050, 연결 끊김 1 | 1,063ms | 3,730ms | 5,287ms | 7,022ms |

- 처리량 61 요청/초(34.4초). 503은 0개다. 공개 뒤 응답 1,248개 모두 답 600개가 있었다.

### 두 번에 공통

- 혼자 한 번 부를 때(부하 없음): 초대 코드로 열기 5ms(603바이트), 시즌의 답 보기 23ms(554KB).
- 연결 끊김(`httpx.ReadError`): 클라이언트가 keep-alive 연결을 다시 쓰는 순간 uvicorn이 그 연결을 닫은 것으로 가정한다(uvicorn 기본 keep-alive 5초). 서버 로그에 오류가 없다. 운영에서는 Cloud Run 앞단이 연결을 관리하므로 같은 원인으로 나오지 않는 것으로 가정한다.

## 해석

- 병목은 DB가 아니라 응답 크기다. 시즌의 답 보기 응답 하나가 554KB다(답 600개 x 300자). 200명이 동시에 열면 약 111MB를 JSON으로 만든다. 프로세스 하나에서 CPU를 다 쓴다.
- 운영 인스턴스 하나(vCPU 1)는 이 로컬 결과와 비슷하거나 더 느린 것으로 가정한다. 공개일에는 인스턴스 여러 대가 필요하다. 인스턴스 수는 DB 연결 수에 묶인다(`deploy.md` "연결 풀 계산").
- 풀을 키워도 CPU 병목은 그대로다. `DB_POOL_TIMEOUT_MS`는 5초로 두고(빨리 503), 인스턴스를 늘린다.
- 첫 모임 규모(참여자 수십 명, 답 수백 개)에서는 응답이 이보다 작다. 이 테스트는 200명 x 3답을 상한으로 본 것이다.

## 후속 (`server/app/` 변경이라 이 작업 범위 밖)

1. 시즌의 답 보기 응답 크기: 페이지 나누기 또는 본문을 따로 받기(`backend.md` 8절 "상한 없는 목록"). #44에서 한다(결과를 코멘트로 남김). 계약 변경이라 페이지 크기는 대표 결정이 필요하다.
2. 응답 압축(gzip): 전송량을 줄인다. CPU는 더 쓴다. 같은 부하로 다시 잰다.
3. 운영 풀 값: `deploy.md` "연결 풀 계산"의 권장값(g1-small: `DB_POOL_SIZE` 4, `DB_MAX_OVERFLOW` 4, 최대 인스턴스 3)으로 운영 사양에서 다시 잰다. 풀 값을 바꾸는 설정은 #45로 들어왔다.
4. 운영과 같은 사양(Cloud Run vCPU 1, Cloud SQL 서울)에서 같은 테스트를 한 번 돌린다(#65). 계획과 비용은 아래 "운영 사양 실행 계획 (12-22)"다.

## 운영 사양 실행 계획 (12-22)

이슈 #65. 이 절은 계획이다. 아직 아무 자원도 만들지 않았다. 아래 명령은 대표가 직접 돌리거나, PM이 대표에게 다시 승인을 받은 뒤에 돌린다. 이 계획의 가격은 추정이다(근거 표시).

### 1. 운영 DB를 건드리지 않는 방법

| 안 | 비용 (추정) | 위험 | 판단 |
|---|---|---|---|
| A. 별도 `db-g1-small` 인스턴스를 만들었다 지운다 | 시간당 약 65원, 1시간이면 약 65원. 여유로 2시간 잡으면 약 130원 | 가장 적다. 운영 사양과 같고 운영과 완전히 분리된다. 인스턴스를 지우지 않으면 월 약 4.8만 원이 계속 나간다 | **추천** |
| B. 운영 인스턴스 안에 별도 데이터베이스 | 0원 | 운영 DB와 CPU·메모리·연결 한도(`max_connections` 50)를 나눠 쓴다. 테스트가 운영 연결을 먹는다. 공유 코어라 결과도 운영 부하에 흔들린다. 운영 사용자 `retrospect`로 붙으면 실수로 운영 DB를 건드릴 길이 열린다 | 쓰지 않는다 |
| C. 운영 인스턴스 복제(`clone`) | A와 같은 값 + 복제 | 운영 데이터(번호 암호문 포함)가 테스트 인스턴스에 복사된다. 개인정보 처리 방식 변경이다 | 쓰지 않는다 |
| D. 내 Mac의 PostgreSQL로 테스트 | 0원 | 이미 한 것이다(위 결과). 공유 코어·네트워크·Cloud Run을 재현하지 못한다 | 이슈 목적에 맞지 않는다 |

비용 근거: `deploy.md` "예상 월 비용"의 `db-g1-small` 서울 약 $33/월(인스턴스 시간 요금, 가격 비교 사이트 값). 730시간으로 나누면 시간당 약 $0.045다. 환율은 1달러 1,450원으로 가정했다(추정). 저장소 10GB는 1시간에 1원 미만이다(가정). Cloud SQL은 초 단위 과금이고 최소 1분이라고 알고 있다(가정, 가격표 확인 전). 시작·삭제 시간이 있으므로 인스턴스가 살아 있는 시간은 30–45분으로 본다.

### 2. 테스트 서비스

- 서비스 `retrospect-api-loadtest`: 운영과 같은 이미지(지금 운영 리비전의 이미지), 같은 사양(CPU 1, 512Mi, 동시성 40, 최대 3, `DB_POOL_SIZE` 4, `DB_MAX_OVERFLOW` 4, `--cpu-boost`).
- 분리:
  - 비밀은 Secret Manager에서 하나도 걸지 않는다. 일회용 값(DB 비밀번호, 새로 만든 평문 키셋)을 환경 변수 파일로 넣는다. 운영 `database-url`, 번호 키셋, `origin-secret`을 쓰지 않는다. 테스트 DB에는 번호가 없는 가짜 계정만 있으므로 키셋은 쓰이지 않는다.
  - `SMS_SENDER=console`. `SOLAPI_*`, `KAKAO_*`는 걸지 않는다. 문자가 나가지 않는다.
  - `ORIGIN_SECRET`은 걸지 않는다(검사 꺼짐). 이유: `reveal_burst`가 `x-origin-secret` 헤더를 보내지 않는다. 대신 주소는 무작위 `run.app`이고, 데이터는 가짜이며, 서비스는 몇 분 뒤 지운다. 운영 `origin-secret`을 쓰지 않는다.
  - Worker·Cloudflare를 거치지 않는다. Cloud Run 기본 주소로 직접 부른다. 그래서 실제 경로(Worker 한 번 더)보다 조금 빠르게 나온다. 이 차이는 재지 않는다.
- 공개일과 같게 `--min-instances=1`로 시작한다(12/24–25에 운영도 1로 올린다). 처음 인스턴스가 하나인 상태에서 200명이 몰리면 나머지 인스턴스가 뜰 때까지 기다린다. 이것이 공개일의 실제 모양이다.
- 끝나면 서비스와 인스턴스를 모두 지운다.

### 3. 대표가 돌릴 명령

필요한 것: `gcloud` 로그인, `cloud-sql-proxy`(`brew install cloud-sql-proxy`), `psql`·`pg_dump`, `jq`, 로컬 PostgreSQL(`server/README.md` "준비"), 이 레포의 `server/` 폴더. 명령은 `server/`에서 한 셸에 이어서 돌린다(변수가 이어진다).

왜 로컬에서 시드해서 옮기나: `loadtest.seed`는 Cloud SQL을 거부한다(localhost로 연 Auth Proxy도 거부, `cloudsqlsuperuser` 검사). 이 가드를 열지 않는다. 그래서 로컬 DB에 시드하고, 데이터만 덤프해 테스트 인스턴스에 넣는다.

```bash
# 0. 변수
export PROJECT=retrospect-518412 REGION=asia-northeast3
export LT_DB=retrospect-db-loadtest LT_SVC=retrospect-api-loadtest
export LT_CONN="${PROJECT}:${REGION}:${LT_DB}"
export IMAGE="$(gcloud run services describe retrospect-api --region=$REGION --project=$PROJECT \
  --format='value(spec.template.spec.containers[0].image)')"
echo "$IMAGE"    # 비어 있으면 멈춘다

# 1. 테스트 인스턴스 (비용이 시작된다: 시간당 약 65원). 백업·시점 복구는 끈다.
gcloud sql instances create "$LT_DB" --project="$PROJECT" --region="$REGION" \
  --database-version=POSTGRES_16 --edition=enterprise --tier=db-g1-small \
  --availability-type=zonal --storage-type=SSD --storage-size=10 --no-backup \
  --database-flags=log_error_verbosity=terse,log_parameter_max_length=0,log_parameter_max_length_on_error=0,log_min_error_statement=panic
gcloud sql databases create retrospect --instance="$LT_DB" --project="$PROJECT"
LT_PW="$(openssl rand -hex 24)"
gcloud sql users create retrospect --instance="$LT_DB" --project="$PROJECT" --password="$LT_PW"

# 2. 프록시로 마이그레이션 (다른 터미널 없이 백그라운드)
cloud-sql-proxy --port 5433 "$LT_CONN" > /tmp/lt-proxy.log 2>&1 &
sleep 5
DATABASE_URL="postgresql+asyncpg://retrospect:${LT_PW}@localhost:5433/retrospect" uv run alembic upgrade head

# 3. 로컬 DB에 시드하고 데이터만 테스트 인스턴스로 옮긴다
#    공개일은 지금부터 420초 뒤. 4번 이후를 7분 안에 끝낸다. 늦으면 3번부터 다시 한다.
createdb -h localhost retro_lt
DATABASE_URL="postgresql+asyncpg://$USER@localhost:5432/retro_lt" uv run alembic upgrade head
DATABASE_URL="postgresql+asyncpg://$USER@localhost:5432/retro_lt" \
  uv run python -m loadtest.seed --participants 200 --reveal-in 420
pg_dump -h localhost --data-only --exclude-table=alembic_version retro_lt \
  | sed '/^SET transaction_timeout/d' > loadtest/.run/lt-data.sql
PGPASSWORD="$LT_PW" psql -h localhost -p 5433 -U retrospect -d retrospect \
  -v ON_ERROR_STOP=1 --single-transaction -q -f loadtest/.run/lt-data.sql
PGPASSWORD="$LT_PW" psql -h localhost -p 5433 -U retrospect -d retrospect -Atc \
  "select (select count(*) from users), (select count(*) from answers)"   # 201, 600

# 4. 테스트 서비스 (일회용 값은 파일로. 파일은 끝에 지운다)
KS="$(uv run python -m app.security.keys generate)"
jq -n --arg db "postgresql+asyncpg://retrospect:${LT_PW}@/retrospect?host=/cloudsql/${LT_CONN}" \
  --arg aead "$(jq -r .phone_aead_keyset <<<"$KS")" --arg mac "$(jq -r .phone_mac_keyset <<<"$KS")" \
  '{DATABASE_URL:$db, PHONE_AEAD_KEYSET:$aead, PHONE_MAC_KEYSET:$mac, SMS_SENDER:"console", DB_POOL_SIZE:"4", DB_MAX_OVERFLOW:"4"}' \
  > loadtest/.run/lt-env.json
chmod 600 loadtest/.run/lt-env.json
gcloud run deploy "$LT_SVC" --project="$PROJECT" --region="$REGION" --image="$IMAGE" \
  --service-account="retrospect-run@${PROJECT}.iam.gserviceaccount.com" \
  --add-cloudsql-instances="$LT_CONN" --env-vars-file=loadtest/.run/lt-env.json \
  --cpu=1 --memory=512Mi --concurrency=40 --min-instances=1 --max-instances=3 \
  --cpu-boost --allow-unauthenticated
LT_URL="$(gcloud run services describe "$LT_SVC" --project="$PROJECT" --region="$REGION" --format='value(status.url)')"
curl -s "$LT_URL/health"

# 5. 부하 (3번의 7분 안에 시작한다. 공개 시각까지 기다렸다가 건다)
uv run python -m loadtest.reveal_burst --base-url "$LT_URL" --duration 30 | tee loadtest/.run/result.txt
# 결과 저장: loadtest/.run/report.json 과 result.txt 를 에이전트에게 준다(토큰이 들어 있어 커밋하지 않는다)

# 6. 지우기 (비용이 멈춘다)
gcloud run services delete "$LT_SVC" --project="$PROJECT" --region="$REGION" --quiet
kill %1                      # 프록시. 안 되면 pkill cloud-sql-proxy
gcloud sql instances delete "$LT_DB" --project="$PROJECT" --quiet
rm -f loadtest/.run/lt-env.json loadtest/.run/lt-data.sql
dropdb -h localhost retro_lt
unset LT_PW KS
gcloud sql instances list --project="$PROJECT"        # retrospect-db만 남아야 한다
gcloud run services list --project="$PROJECT" --region="$REGION"   # retrospect-api만 남아야 한다
```

- 이 명령은 `gcloud sql instances create`, `--no-backup`, `--env-vars-file`, `cloud-sql-proxy --port` 형식을 믿고 쓴 것이다. 아직 돌려 보지 않았다. 실패하면 `--help`로 확인하고 에이전트에게 알린다. 이 계획을 쓴 에이전트는 gcloud를 실행하지 않았다.
- 시드 → 덤프 → 다른 DB에 넣는 길은 Mac의 로컬 PostgreSQL 두 개로 따라 해 봤다(사용자 201, 답 600이 들어갔다). 덤프에서 `SET transaction_timeout`을 빼는 것은 `pg_dump` 17 이상이 이 줄을 넣는데 PostgreSQL 16 서버가 모르기 때문이다. Cloud SQL 쪽에서의 넣기는 아직 해 보지 않았다.
- `retrospect-run` 서비스 계정에 Cloud SQL 클라이언트 권한이 이미 있어야 한다(`deploy.md` 6단계). 없으면 서비스가 DB에 붙지 못한다.
- 걸리는 시간(추정): 인스턴스 만들기 5–10분, 마이그레이션·시드·옮기기 3분, 서비스 배포 2분, 부하 1분, 지우기 3–5분. 합계 20–30분, 기다림을 넣어 45분.
- 총비용(추정): Cloud SQL 1시간 이하 약 65원(여유를 두어 2시간이면 약 130원). Cloud Run은 서비스가 몇 분 살아 있고 월 무료 한도 안이라 0원(가정). `min-instances=1`은 1시간 미만 약 20원 미만(가정). Secret Manager·KMS·로깅은 쓰지 않는다. **합계 200원 안쪽.** 가장 큰 위험은 6번을 잊는 것이다(인스턴스를 남겨 두면 월 약 4.8만 원, 예산 알림 월 6만 원 가까이 된다). 6번의 마지막 두 `list`로 확인한다.
- 판정에 쓰는 로그: 테스트 서비스 로그는 `gcloud run services logs read "$LT_SVC" --region="$REGION" --project="$PROJECT" --limit=200`로 읽는다. 본문·번호는 로그에 없다.

### 4. 결과로 정할 값과 판정 기준

판정 기준(제안, 대표가 정한다). 이 값은 로컬 2차 결과(공개 첫 열기 p95 2.2초·답 보기 7.7초)와 "공개일 화면이 몇 초 안에 떠야 하나"에서 정한 추정이다.

| 항목 | 통과 기준 |
|---|---|
| 상태 코드 | 503 0건. 5xx 0건 |
| 정확성 | 보고서 `wrong`이 비어 있다(모든 공개 뒤 응답에 답 600개와 본문이 있다) |
| 연결 끊김 | 0건 (Cloud Run 앞단은 keep-alive를 관리한다. 1건이라도 있으면 원인을 적는다) |
| 첫 동시 열기, 초대 코드로 열기 | p95 2초 이하 |
| 첫 동시 열기, 시즌의 답 보기 | p95 5초 이하, 최대 15초 이하 |
| 그 뒤 30초, 두 요청 | p95 3초 이하 |

결과로 정하는 값과 규칙:

- 통과하면 `DB_POOL_SIZE` 4, `DB_MAX_OVERFLOW` 4, `--max-instances` 3, `--concurrency` 40을 그대로 쓴다. `deploy.md` "연결 풀 계산"에 "운영 사양에서 확인했다(날짜, 수치)"를 적는다.
- 503이 나오고 서버 로그에 풀 대기(`TimeoutError`)가 있으면: 인스턴스당 동시 요청이 풀보다 많은 것이다. `--concurrency`를 40에서 20으로 낮추거나 P + O를 키운다. P + O를 키울 때는 `max_connections` 50 안에서 계산한다(N x (P+O) + N x P + 7 < 50).
- 503이 없고 p95만 넘으면: CPU 병목이다(응답 크기). 인스턴스를 늘린다. N = 4면 P 3 / O 3(4 x 6 + 4 x 3 + 7 = 43 < 50). 바꾸는 값은 `--max-instances`, `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` 셋이고 `deploy.md` 8단계 명령·계산표를 함께 고친다.
- 인스턴스가 늦게 떠서(콜드 스타트) 첫 열기가 나쁘면: 공개일 `--min-instances` 값을 2로 올릴지 대표에게 묻는다(`deploy.md` 공개일 절).
- 결과 표는 이 문서의 "결과" 형식(구간별 요청 수·상태·p50·p95·p99·최대)으로 새 소절 "운영 사양 (날짜)"에 적는다. 이슈 #65 완료 조건 4개가 모두 채워지면 이슈를 닫는다.
