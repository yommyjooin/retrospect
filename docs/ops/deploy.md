# 배포 절차서: API 서버 → Cloud Run(서울)

> 독자: 대표와 에이전트. 상태: 초안 (이슈 #53, 2026-11-20; 빈 곳 채움 #339, 2026-12-12). 아직 아무 GCP 자원도 만들지 않았다.

근거: ADR 0004(호스팅), ADR 0006(번호 암호화 키셋), `docs/engineering/backend.md` 6·9절.
모든 자원은 `asia-northeast3`(서울)에 둔다. 아래 이름(`retrospect-…`)은 예시다. 바꾸면 GitHub Variables도 같이 바꾼다.

## 이 문서의 변수

명령은 아래 변수를 쓴다. Cloud Shell을 새로 열 때마다 다시 넣는다(변수는 셸을 닫으면 사라진다). 값은 비밀이 아니다.

```bash
export PROJECT=retrospect-prod               # 1단계에서 만든 프로젝트 ID
export REGION=asia-northeast3
export DB_INSTANCE=retrospect-db             # 대표 결정 12-12(#339): 추천값
export WEB_PROJECT=retrospect-web            # Cloudflare Pages 프로젝트 이름. 대표 결정 12-12(#339): 추천값
gcloud config set project "$PROJECT"
export PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
export RUN_SA="retrospect-run@${PROJECT}.iam.gserviceaccount.com"
export DEPLOY_SA="retrospect-deploy@${PROJECT}.iam.gserviceaccount.com"
export SCHED_SA="retrospect-scheduler@${PROJECT}.iam.gserviceaccount.com"
export CONN_NAME="${PROJECT}:${REGION}:${DB_INSTANCE}"          # Cloud SQL 연결 이름
export KMS_KEK_URI="gcp-kms://projects/${PROJECT}/locations/${REGION}/keyRings/retrospect/cryptoKeys/phone-keysets"
export IMAGE="${REGION}-docker.pkg.dev/${PROJECT}/retrospect/server:first"
```

근거: `gcloud projects describe`의 `projectNumber` 필드는 프로젝트 번호다(WIF 공급자 경로에 번호가 필요하다, 9단계). 나머지는 이 문서의 이름 규칙이다.

## 누가 무엇을

| 단계 | 대표 | 에이전트 |
|---|---|---|
| 1. 프로젝트·결제·예산 알림 | 한다 | — |
| 2. Artifact Registry | 한다 | — |
| 3. Cloud SQL | 한다 | 플래그 값 제공(아래) |
| 4. KMS 키와 운영 키셋 | 한다(키셋 원문을 에이전트에게 주지 않는다) | 스크립트 제공(아래) |
| 5. Secret Manager | 한다 | — |
| 6. 서비스 계정과 권한 | 한다 | — |
| 7. 마이그레이션 Job | 처음 한 번 만든다 | 뒤로는 배포 워크플로가 이미지만 바꾼다 |
| 7b. 공개일 작업(Job + Scheduler) | 처음 한 번 만든다(12/25 전에 꼭) | 확인 명령 실행. 뒤로는 배포 워크플로가 이미지만 바꾼다 |
| 8. Cloud Run 서비스 | 처음 한 번 만든다 | 뒤로는 배포 워크플로가 배포한다 |
| 9. GitHub Variables·환경 | 한다 | — |
| 10. 첫 배포와 확인 | 릴리즈 PR 머지 | 확인 명령 실행, 결과 보고 |
| 11. 도메인, 웹, Worker | 네임서버 변경, Cloudflare 계정·Workers 유료 전환, 웹·Worker 올리기(대표 Mac) | Worker 코드(#80), 절차 제공 |
| 12. 로그 버킷·싱크·경보 | 한다(버킷은 첫 배포 전) | 명령 제공(`docs/ops/logging.md`) |

에이전트는 GCP 자원을 만들지 않는다. 비용이 드는 설정은 대표가 한다(`AGENTS.md`).

대표는 아래 명령을 Cloud Shell에서 실행한다. Cloud Shell에는 gcloud, docker, GNU `date`가 있고 기계가 amd64다. macOS 터미널에서는 `date -d`와 `docker build`(arm64 이미지)가 다르게 동작한다.

## 이미 레포에 있는 것

- `server/Dockerfile`: uv로 잠금 파일대로 설치, 비루트(uid 10001), `PORT` 사용, 시작 때 마이그레이션 안 함, `HEALTHCHECK`(로컬·CI용).
- CI `image` job: hadolint → `docker build` → 비루트 확인 → `/health` 200 → `HEALTHCHECK` healthy → `tink.integration.gcpkms` import.
- `.github/workflows/deploy.yml`: 릴리즈 PR을 머지해 릴리즈가 생기면(`release.yml`이 부른다, #667) 이미지 빌드·푸시 → 마이그레이션 Job 실행 → 서비스 배포 → 트래픽을 새 리비전으로 → 공개일·정리 Job 이미지 갱신(Job이 있을 때만). `GCP_PROJECT_ID`가 비어 있으면 job을 건너뛴다.
- KMS 경로 코드(`app/security/keys.py`)와 `tink[gcpkms]` 의존성. Cloud Run에서는 서비스 계정의 기본 자격 증명으로 KMS에 접속한다.

## 1. 프로젝트 준비 (대표)

1. GCP 프로젝트를 만든다(예: `retrospect-prod`).
2. 결제 계정을 연결한다.
3. 예산 알림을 만든다: 월 6만 원, 50%·90%·100%(대표 결정 2026-12-01, "예상 월 비용").
4. API를 켠다:
   ```bash
   gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
     cloudkms.googleapis.com artifactregistry.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
     iam.googleapis.com cloudscheduler.googleapis.com
   ```
   - `iam.googleapis.com`은 6단계(서비스 계정·WIF)에 필요하다.
   - `cloudscheduler.googleapis.com`은 7b단계(공개일 작업)에 필요하다. 12/25 전에 빠지면 공개일 작업이 돌지 않는다.

## 2. Artifact Registry (대표)

```bash
gcloud artifacts repositories create retrospect --repository-format=docker --location=asia-northeast3
```

- 선택: 정리 정책으로 최근 이미지 10개만 남긴다.

## 3. Cloud SQL (대표)

1. 인스턴스를 만든다. PostgreSQL 16, 서울, 단일 영역, SSD 10GB, 자동 백업 켜기, 시점 복구(PITR) 켜기. 이름은 `$DB_INSTANCE`(위 변수, 추천 `retrospect-db`)다.
   - 사양은 `db-g1-small`이다(대표 결정 2026-12-01, "연결 풀 계산"). 공유 코어 `--tier`는 Enterprise 에디션에서만 쓴다. 그래서 `--edition=enterprise`를 꼭 넣는다.
   - 2번의 플래그를 만들 때 함께 넣는다(나중에 넣으면 인스턴스가 재시작될 수 있다, 가정).
2. 플래그(로그에 답 본문·파라미터가 남지 않게, `backend.md` 9절):
   - `log_error_verbosity=terse`
   - `log_parameter_max_length=0`
   - `log_parameter_max_length_on_error=0`
   - `log_min_error_statement=panic` (오류 로그에 SQL 문장을 남기지 않는다)
   - 가정: 네 플래그 모두 Cloud SQL 지원 플래그 목록에 있다. 없는 플래그가 있으면 넣지 말고 에이전트에게 알린다. 명령이 "unsupported flag"로 실패하면 그 플래그만 빼고 다시 실행한다.

   ```bash
   gcloud sql instances create "$DB_INSTANCE" --region="$REGION" \
     --database-version=POSTGRES_16 --edition=enterprise --tier=db-g1-small \
     --availability-type=zonal --storage-type=SSD --storage-size=10 \
     --backup --enable-point-in-time-recovery \
     --database-flags=log_error_verbosity=terse,log_parameter_max_length=0,log_parameter_max_length_on_error=0,log_min_error_statement=panic
   ```
   - 근거: Context7 gcloud 참조 `sql instances create`(`--edition`, `--tier`(Enterprise는 공유 코어에 쓴다), `--availability-type=zonal`, `--storage-type`, `--storage-size`, `--backup`, `--enable-point-in-time-recovery`(자동 백업이 켜져 있어야 한다), `--database-flags=FLAG=VALUE,…`). `--database-version=POSTGRES_16`은 gcloud 참조의 PostgreSQL 예시 형식(`POSTGRES_15`)과 같은 규칙이다.
   - 공개 IP는 기본으로 붙는다. 승인 네트워크(`--authorized-networks`)는 넣지 않는다. Cloud Run은 아래 7·8단계의 Cloud SQL 연결로 붙는다.
3. DB `retrospect`와 사용자 `retrospect`를 만들고, `database-url` 비밀을 바로 만든다. 비밀번호는 32자 이상 무작위 영숫자다. `@ / # : ? %`가 들어가면 `database-url`이 깨지므로 `openssl rand -hex 24`(영숫자뿐)를 쓴다. 비밀번호를 화면·파일에 남기지 않고 셸 변수로만 쓴다. 비밀을 만드는 5단계의 규칙(서울 위치)을 이미 따랐다.
   ```bash
   gcloud sql databases create retrospect --instance="$DB_INSTANCE"
   DB_PW="$(openssl rand -hex 24)"
   gcloud sql users create retrospect --instance="$DB_INSTANCE" --password="$DB_PW"
   printf '%s' "postgresql+asyncpg://retrospect:${DB_PW}@/retrospect?host=/cloudsql/${CONN_NAME}" |
     gcloud secrets create database-url --replication-policy=user-managed --locations="$REGION" --data-file=-
   unset DB_PW
   ```
   - 근거: Context7 gcloud 참조 `sql users create USERNAME --instance --password`. `gcloud sql databases create`는 같은 `sql` 명령 묶음이다(참조 페이지는 확인하지 못함, `gcloud sql databases create --help`로 확인한다).
   - 가정: gcloud로 만든 사용자는 `cloudsqlsuperuser` 역할이라 PostgreSQL 16의 `public` 스키마에 표를 만들 수 있다. 7단계 마이그레이션이 `permission denied for schema public`으로 실패하면 에이전트에게 알린다.
   - `database-url`은 여기서 만들어서 5단계에서 다시 만들지 않는다.
4. 연결 이름은 변수 `CONN_NAME`(`PROJECT:asia-northeast3:INSTANCE`)이다. 맞는지 확인한다: `gcloud sql instances describe "$DB_INSTANCE" --format='value(connectionName)'`(`connectionName` 필드는 Cloud SQL 인스턴스 자원의 필드다, 가정). 두 값이 다르면 `CONN_NAME`을 이 값으로 바꾼다.

## 4. KMS 키와 운영 키셋 (대표)

1. 키링과 키를 만든다(대칭 암호화, 소프트웨어 보호, 교체 주기 1년):
   ```bash
   gcloud kms keyrings create retrospect --location=asia-northeast3
   gcloud kms keys create phone-keysets --keyring=retrospect --location=asia-northeast3 \
     --purpose=encryption --rotation-period=365d --next-rotation-time=$(date -u -d '+365 days' +%Y-%m-%dT%H:%M:%SZ)
   ```
2. `KMS_KEK_URI`는 `gcp-kms://projects/<PROJECT>/locations/asia-northeast3/keyRings/retrospect/cryptoKeys/phone-keysets`다.
3. 운영 키셋을 만들어 바로 Secret Manager에 넣는다. Cloud Shell에서 아래를 차례로 실행한다. 실행하는 계정에는 KMS 키 `phone-keysets`의 `roles/cloudkms.cryptoKeyEncrypter`와 Secret 생성 권한이 있어야 한다.
   ```bash
   # 레포가 없으면 먼저 10단계 1번의 clone/pull 줄(`if [ -d ~/retrospect/.git ] ...`)을 실행한다
   cd ~/retrospect/server
   command -v uv || { curl -LsSf https://astral.sh/uv/install.sh | sh && source "$HOME/.local/bin/env"; }
   uv sync --locked --no-dev
   gcloud auth application-default login
   # KMS_KEK_URI는 "이 문서의 변수"에서 이미 넣었다. 새 셸이면 그 블록을 먼저 다시 실행한다.

   bash -euo pipefail <<'SH'
   # 안전장치 1: Secret이 이미 있으면 멈춘다. 덮어쓰면 이미 저장된 번호를 영영 읽을 수 없다.
   for s in phone-aead-keyset phone-mac-keyset; do
     if gcloud secrets describe "$s" >/dev/null 2>&1; then
       echo "멈춤: Secret $s 이(가) 이미 있다. 키셋을 다시 만들지 않는다." >&2
       exit 1
     fi
   done
   # 안전장치 2: 키셋을 파일에 쓰지 않는다. 셸 변수(메모리)로 받아 파이프로 바로 넣는다.
   keysets="$(uv run --no-dev python - <<'PY'
   import json, os
   import tink
   from tink import aead, mac
   from tink.integration import gcpkms
   from app.security.keys import AEAD_KEYSET_AAD, MAC_KEYSET_AAD
   aead.register(); mac.register()
   uri = os.environ["KMS_KEK_URI"]
   kek = gcpkms.GcpKmsClient(uri, None).get_aead(uri)
   a = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
   m = tink.new_keyset_handle(mac.mac_key_templates.HMAC_SHA256_256BITTAG)
   print(json.dumps({
       "phone_aead_keyset": tink.json_proto_keyset_format.serialize_encrypted(a, kek, AEAD_KEYSET_AAD),
       "phone_mac_keyset": tink.json_proto_keyset_format.serialize_encrypted(m, kek, MAC_KEYSET_AAD),
   }))
   PY
   )"
   for pair in "phone-aead-keyset phone_aead_keyset" "phone-mac-keyset phone_mac_keyset"; do
     set -- $pair
     printf '%s' "$keysets" | jq -er ".$2" | tr -d '\n' | gcloud secrets create "$1" \
       --replication-policy=user-managed --locations=asia-northeast3 --data-file=-
   done
   echo "키셋 두 개를 Secret Manager에 넣었다."
   SH
   ```
   - 넣는 값은 KMS로 암호화된 키셋이다. 평문 키셋은 Python 프로세스 메모리에만 있다.
   - 2026-11-20 에이전트가 Python 부분을 로컬 Tink KEK로 확인했다: `load_phone_crypto`가 읽고, 번호 암호화·복호화가 맞고, 두 키셋을 바꿔 넣으면 `ValueError`다.
   - 2026-12-01 에이전트가 `gcloud`·`uv`를 가짜로 바꿔 셸 흐름을 확인했다: Secret이 있으면 키셋을 만들기 전에 멈추고, 없으면 두 Secret을 한 줄 JSON으로 만든다. 줄바꿈을 뺀 실제 키셋도 `load_phone_crypto`가 읽는다(로컬 KEK). 실제 GCP에서는 돌려 보지 않았다.
   - 중간에 실패해 Secret이 하나만 생겼다면: 아직 번호가 하나도 저장되지 않은 첫 설정일 때만, 생긴 Secret을 지우고 다시 실행한다.
   - 키셋은 저장소·채팅·이슈에 붙이지 않는다.
4. 키셋을 한 번 만든 뒤 다시 만들지 않는다. 다시 만들면 이미 저장된 번호를 읽을 수 없다.
   - KMS 키의 1년 자동 교체는 키셋을 다시 만들 필요가 없다. 옛 KMS 키 버전으로 계속 풀린다.
   - 번호 키 자체를 바꿔야 할 때(예: 유출 의심)는 ADR 0006 "키 교체"를 따른다. 그때 키 추가와 전체 재암호화를 하는 교체 도구를 이슈로 만든다(대표 결정 2026-12-01: 지금은 만들지 않음).

## 5. Secret Manager (대표)

| 비밀 | 값 |
|---|---|
| `database-url` | 3단계 3번이 만든다. 형식 `postgresql+asyncpg://retrospect:<비밀번호>@/retrospect?host=/cloudsql/<연결 이름>` |
| `phone-aead-keyset` | 4단계 3번이 넣는다 |
| `phone-mac-keyset` | 4단계 3번이 넣는다 |
| `origin-secret` | 기본 주소 직접 접근 막기 비밀(#80). 11-2단계 2번에서 만든다(Worker에도 같은 값이 필요해서). 서울 위치 옵션이 필요하다(아래) |
| `solapi-api-key` | 솔라피 API 키(대표, 아래) |
| `solapi-api-secret` | 솔라피 API 시크릿(대표, 아래) |
| `solapi-sender-number` | 솔라피에 사전등록한 발신번호. 하이픈은 있어도 된다(대표, 아래) |
| `kakao-rest-api-key` | 카카오 앱의 REST API 키(#30, 대표, 아래) |
| `kakao-client-secret` | 같은 REST API 키의 클라이언트 시크릿(#30, 대표, 아래) |
| `kakao-redirect-uri` | 카카오가 돌려보낼 웹 주소 `https://retrospect.dogu.im/auth/kakao`(웹 코드 `KAKAO_RETURN_PATH`, `web/src/lib/features/auth/kakao.ts`). 비밀은 아니지만 세 값을 한곳에 둔다(#30). 카카오 디벨로퍼스의 Redirect URI에도 같은 값을 등록한다 |

- 비밀은 모두 같은 옵션으로 만든다: `--replication-policy=user-managed --locations=asia-northeast3`(서울에만 둔다). 이 옵션이 없으면 비밀이 여러 지역에 복제된다. 근거: 4단계·위 솔라피 명령의 같은 옵션.
- **비밀을 만든 뒤에는 읽기 권한을 준다(6단계 1번 "비밀 권한").** 권한 없이 Cloud Run을 배포하거나 실행하면 비밀을 읽지 못해 배포가 실패한다. 비밀을 나중에 하나 더 만들 때도(솔라피·카카오) 같은 권한 명령을 다시 실행한다. 이 순서를 어기는 것이 첫 배포에서 가장 흔한 막힘이다.
- `database-url`의 유닉스 소켓 형식(`?host=/cloudsql/...`)은 2026-11-20 로컬 asyncpg로 확인했다(소켓 디렉터리를 `host`로 넘김).
- `KMS_KEK_URI`는 비밀이 아니다. 서비스의 일반 환경 변수로 넣는다.
- 솔라피 세 값(#64)은 대표가 솔라피 계정·발신번호 등록·충전·키 발급을 마친 뒤 넣는다(비용, 대표 승인). 값이 셸 기록에 남지 않게 표준 입력으로 넣는다. 저장소·로그·채팅에 붙이지 않는다.
  ```bash
  for name in solapi-api-key solapi-api-secret solapi-sender-number; do
    printf '%s 값: ' "$name"; read -rs V; echo
    printf '%s' "$V" | gcloud secrets create "$name" \
      --replication-policy=user-managed --locations=asia-northeast3 --data-file=-
    unset V
  done
  ```
- 카카오 세 값(#30)은 대표가 카카오 디벨로퍼스에서 앱을 만들고(카카오 로그인 켜기, 동의항목 없음, 클라이언트 시크릿 켜기, 돌아올 주소 등록) 넣는다. 카카오 로그인 API는 무료다. 넣는 방법은 솔라피와 같다(`for name in kakao-rest-api-key kakao-client-secret kakao-redirect-uri; do ... done`). 셋 중 하나라도 빠지거나 형식이 틀리면 시작 로그에 `Kakao login is off (<변수 이름> missing or invalid)` WARNING이 남고 카카오 엔드포인트는 503이다. 셋 다 넣지 않으면 경고 없이 꺼짐이다(카카오 출시 전 배포).
- 솔라피 API 키에 "허용 IP"를 켜면 Cloud Run의 나가는 IP가 고정돼 있지 않아 막힌다. 켜지 않거나, 고정 IP(NAT, 비용)를 따로 정한다.

## 6. 서비스 계정과 권한 (대표)

순서: 1번(계정 만들기) → 2번(권한) → 3번(배포용) → 4번(WIF). 비밀 권한(2번의 마지막 묶음)은 **비밀을 만들 때마다 다시 실행한다**(아래 "비밀 권한"). 근거: Context7 gcloud 참조 `iam service-accounts add-iam-policy-binding`, `secrets add-iam-policy-binding`, `kms keys add-iam-policy-binding`, `projects add-iam-policy-binding`(모두 `--member=serviceAccount:<이메일> --role=<역할>` 형식), `iam workload-identity-pools providers create-oidc`.

1. 서비스 계정 셋을 만든다. 실행용 `retrospect-run`, 배포용 `retrospect-deploy`, 공개일 예약용 `retrospect-scheduler`(7b단계):
   ```bash
   for sa in retrospect-run retrospect-deploy retrospect-scheduler; do
     gcloud iam service-accounts create "$sa" --display-name="$sa"
   done
   ```
   (`gcloud iam service-accounts create`는 위 참조의 같은 `iam service-accounts` 묶음이다. 첫 인자가 계정 ID다.)
2. 실행용 `$RUN_SA`: `roles/cloudsql.client`, 열 비밀에 `roles/secretmanager.secretAccessor`, KMS 키 `phone-keysets`에 `roles/cloudkms.cryptoKeyDecrypter`.
   ```bash
   gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$RUN_SA" --role=roles/cloudsql.client
   gcloud kms keys add-iam-policy-binding phone-keysets --keyring=retrospect --location="$REGION" \
     --member="serviceAccount:$RUN_SA" --role=roles/cloudkms.cryptoKeyDecrypter
   ```
   **비밀 권한**(비밀을 만든 뒤 언제든 다시 실행해도 된다. 없는 비밀은 건너뛰고, 이미 준 권한은 그대로다):
   ```bash
   for s in database-url phone-aead-keyset phone-mac-keyset origin-secret \
            solapi-api-key solapi-api-secret solapi-sender-number \
            kakao-rest-api-key kakao-client-secret kakao-redirect-uri; do
     if gcloud secrets describe "$s" >/dev/null 2>&1; then
       gcloud secrets add-iam-policy-binding "$s" \
         --member="serviceAccount:$RUN_SA" --role=roles/secretmanager.secretAccessor
     else
       echo "건너뜀: 비밀 $s 이(가) 아직 없다. 만든 뒤 이 묶음을 다시 실행한다."
     fi
   done
   ```
   - `describe`가 실패(없음·권한 없음)하면 건너뛴다. 이 명령은 비밀 값을 읽지 않고 이름과 설정만 본다.
   - 이 묶음을 실행한 뒤에 만든 비밀은 Cloud Run이 읽지 못한다. 솔라피·카카오 비밀을 나중에 만들면 8단계 "나중에 켜기" 전에 이 묶음을 다시 실행한다.
3. 배포용 `$DEPLOY_SA`: `roles/run.developer`, Artifact Registry 저장소에 `roles/artifactregistry.writer`, 실행용 계정에 `roles/iam.serviceAccountUser`.
   ```bash
   gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$DEPLOY_SA" --role=roles/run.developer
   gcloud artifacts repositories add-iam-policy-binding retrospect --location="$REGION" \
     --member="serviceAccount:$DEPLOY_SA" --role=roles/artifactregistry.writer
   gcloud iam service-accounts add-iam-policy-binding "$RUN_SA" \
     --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser
   ```
   - `gcloud artifacts repositories add-iam-policy-binding`은 위 `add-iam-policy-binding` 묶음과 같은 형식이다(`--location` 필요, 이 참조 페이지는 확인하지 못함, `--help`로 확인한다).
   - 마이그레이션 Job 갱신·실행(`run jobs update`, `execute`)과 공개일·정리 Job 이미지 갱신(`run jobs list`, `update`)도 `roles/run.developer`로 한다(가정: Cloud Run 개발자 역할에 Job 권한이 들어 있다. 배포가 `PERMISSION_DENIED`로 실패하면 로그의 권한 이름을 에이전트에게 알린다).
4. Workload Identity Federation: 풀과 GitHub 공급자를 만든다. 조건은 `assertion.repository == 'yommyjooin/retrospect'`이고 `assertion.environment == 'production'`이다(배포 워크플로 job이 `environment: production`이다, `.github/workflows/deploy.yml`). 배포용 계정에 그 주체로 `roles/iam.workloadIdentityUser`를 준다.
   ```bash
   # 새 셸이면 변수가 비어 있다. 여기서 다시 구하고, 비면 아무것도 만들지 않는다(exit은 Cloud Shell 창을 닫으므로 쓰지 않는다).
   PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')"
   if [ -n "$PROJECT_NUMBER" ]; then
     gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
     gcloud iam workload-identity-pools providers create-oidc github-provider \
       --location=global --workload-identity-pool=github \
       --issuer-uri="https://token.actions.githubusercontent.com" \
       --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.environment=assertion.environment" \
       --attribute-condition="assertion.repository == 'yommyjooin/retrospect' && assertion.environment == 'production'"
     gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
       --role=roles/iam.workloadIdentityUser \
       --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/yommyjooin/retrospect"
     # 9단계 GCP_WIF_PROVIDER에 넣을 값:
     gcloud iam workload-identity-pools providers describe github-provider --location=global \
       --workload-identity-pool=github --format='value(name)'
   else
     echo "멈춤: PROJECT_NUMBER가 비었다(PROJECT=$PROJECT). 변수 블록을 다시 실행한다." >&2
   fi
   ```
   - 근거: `create-oidc`의 `--issuer-uri`(필수), `--attribute-mapping`(OIDC는 `google.subject` 매핑이 필수), `--attribute-condition`(CEL, 조건에 맞지 않는 자격 증명을 거절). 주체 형식 `principalSet://iam.googleapis.com/projects/{project}/locations/{location}/workloadIdentityPools/{pool}/attribute.{custom_attribute}/{value}`는 같은 참조 페이지의 형식이다. GitHub 발급자 `https://token.actions.githubusercontent.com`과 `environment` 클레임은 GitHub OIDC 문서의 값이다(Context7에서 확인하지 못함, 가정).
   - 조건이 `environment == 'production'`이라 9단계 1번의 환경 `production`을 만들기 전에는 인증이 거절된다.
   - `principalSet`의 `attribute.repository`는 위 매핑으로 만든 속성이다. 환경 조건은 공급자 조건이 막는다.
5. 키 파일(JSON)은 만들지 않는다.

## 7. 마이그레이션 Job (대표, 처음 한 번)

처음에는 이미지가 없다. 10단계 1번으로 이미지를 먼저 올린 뒤 이 Job을 만든다.

```bash
gcloud run jobs create retrospect-migrate --region="$REGION" --image="$IMAGE" \
  --command=alembic --args=upgrade,head \
  --service-account="$RUN_SA" \
  --set-cloudsql-instances="$CONN_NAME" \
  --set-secrets=DATABASE_URL=database-url:latest \
  --max-retries=0 --task-timeout=600s
```

- 마이그레이션은 `DATABASE_URL`만 쓴다(`migrations/env.py`).
- 재시도는 0이다. 실패하면 사람이 원인을 본다.
- (#99, db-reviewer) 로그인 없는 초대 열기(`GET /invites/{code}`)도 `users`를 읽는다(AccessShareLock). `users`에 ACCESS EXCLUSIVE를 잡는 마이그레이션은 짧은 `lock_timeout`을 걸고 공개일 저녁(몰림)을 피해 올린다.
- 리비전 `0009`(사람 아이콘, #76)는 `users`를 ACCESS EXCLUSIVE로 잡고 테이블을 다시 쓴다. 시간은 `users` 행 수에 비례한다(40만 행에서 약 3초). 앱 `lock_timeout`이 3초라 그동안 로그인 요청이 `503`일 수 있으니 사용이 적은 시간에 올린다. 배포 순서는 0009 먼저, 새 코드 나중(리비전 주석).
- 리비전 `0010`(닉네임 띄어쓰기 무시·잡아 둔 이름, #76 2b)도 올리기·내리기 모두 `users`를 ACCESS EXCLUSIVE로 먼저 잡는다(`lock_timeout` 5초, 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다). 닉네임 있는 행을 모두 읽어 파이썬에서 키를 다시 계산하고 바뀐 행만 고친다(테이블을 다시 쓰지 않는다, 새 열은 메타데이터만). 38만 행(10% 키 바뀜)에서 올리기·내리기 각각 약 5초(alembic 시작 포함). 그동안 로그인·닉네임 요청이 `503`일 수 있으니 사용이 적은 시간에 올린다. 띄어쓰기만 다른 닉네임이 두 계정에 있으면 실패한다(오류 문구에 계정 id만): 사람이 한쪽을 정리한 뒤 다시 돌린다. 배포 순서는 0010 먼저, 새 코드 나중. 새 코드는 시작할 때 `app/nickname_words.toml`을 읽어 틀리면 뜨지 않는다(시작 프로브에서 걸린다).
- 리비전 `0011`(나만 보는 답·연출 본 기록, #76 3덩어리)은 `answers`에 ACCESS EXCLUSIVE를 잠깐 잡으므로(`lock_timeout` 5초, 열 추가는 메타데이터만) 공개 시각을 피해서 배포하고, 잠금 대기로 실패하면 다시 실행한다(아무것도 바뀌지 않는다). 닉네임 변경·계정 삭제 요청과 겹치면 교착 오류로 마이그레이션이나 그 요청 하나가 실패할 수 있다. 데이터는 바뀌지 않으니 다시 실행한다. `downgrade`는 `users`·`seasons`도 잠깐 막는다. 배포 순서는 0011 먼저, 새 코드 나중.
- 리비전 `0015`(지운 시즌·답 FK RESTRICT, #176)는 **`seasons`, `questions`, `answers` 세 표 모두 ACCESS EXCLUSIVE**를 커밋까지 잡는다(`lock_timeout` 5초 바로 뒤 `LOCK TABLE seasons, questions, answers` 한 문장, db-reviewer 3a). 이 순서는 초대 경로(시즌 → 질문 → 답)와 같다. 답 행에서 시작하는 `PATCH`·`DELETE /answers/{id}`와는 교착할 수 있고(db-reviewer 3c 재현), 그때 그 요청이 `503`이거나 마이그레이션이 실패한다(아무것도 바뀌지 않으니 다시 실행). 그동안 초대 열기·시즌 요약·답 목록·답 쓰기·내 시즌 목록이 모두 기다리고 앱 `lock_timeout`(3초)을 넘으면 `503`이다. FK 다시 만들기는 `answers` 전체를 한 번 검사한다(답 1.03M행에서 0.3초). 공개 시각(시즌 `reveal_at` 근처)과 공개일 저녁을 피해 사용이 적은 시간에 올리고, 잠금 대기로 실패하면 다시 실행한다(아무것도 바뀌지 않는다). `downgrade`도 같은 세 표 잠금이고 지운 시즌이 하나라도 있으면 실패한다. 배포 순서는 0015 먼저, 새 코드 나중(옛 코드는 `deleted_at`을 모르지만 지운 시즌을 만드는 길이 아직 없다).

- 리비전 `0016`(질문 상태·시즌 닫기·질문 위치 범위, #280)은 `seasons`와 `questions`를 ACCESS EXCLUSIVE로 한 번에 잡는다(`lock_timeout` 2초, 못 잡으면 실패하고 아무것도 바뀌지 않으니 다시 돌린다). 새 열은 메타데이터만 바뀌고 CHECK 둘은 `NOT VALID` 뒤 `VALIDATE`다. 같은 `alembic upgrade head`로 0015 뒤에 올라간다(순서 0015 → 0016. 2026-12-24부터 올리기는 리비전마다 커밋한다, 아래 0022·0023 줄). 배포 순서는 0016 먼저 → 새 코드다. `downgrade`는 보관·지운 질문이나 닫힌 시즌이 있으면 실패한다(운영에서는 내리지 않는다). 근거: 리비전 파일 `server/migrations/versions/0016_season_manage.py`의 머리말.
- **첫 배포(빈 DB)**: 위 리비전들은 `alembic upgrade head` 한 번으로 0001부터 모두 올라간다. 표가 비어 있어 잠금은 문제가 되지 않고 위 "공개 시각을 피한다" 주의도 적용되지 않는다. 사용자가 생긴 뒤부터 이 메모가 의미가 있다. 0016 다음(0017 이후) 리비전을 올릴 때는 그 리비전 파일의 머리말에 적힌 잠금·배포 순서를 이 절에 한 줄로 옮긴다(backend-dev가 리비전을 만들 때 함께 고친다).

## 7b. 공개일 작업 (Cloud Run Job + Cloud Scheduler, 대표, 처음 한 번, **12/25 전에 꼭**)

공개 시각이 지난 시즌마다 얼굴 장식 명단을 한 번 고정하는 작업이다(`python -m app.jobs.reveal`, 계약 `contracts/reveal-job.md`). 이 작업이 돌지 않아도 답은 `reveal_at`이 지나면 열린다(시각 비교, 계약 `reveal-job.md` "다루지 않는 것"). 하지만 시즌의 얼굴 장식 명단(`ornament_rosters`)이 고정되지 않아 공개일 장면에 쓸 명단이 없다. 그래서 켠다. 겹쳐 돌거나 늦게 돌아도 안전하다(계약 "동시성"). 작업은 환경 변수 `DATABASE_URL`만 쓴다(`server/app/jobs/reveal.py` 진입점이 `DATABASE_URL`만 읽는다).

1. API: 1단계의 `cloudscheduler.googleapis.com`이 켜져 있어야 한다.
2. Job을 만든다. 이미지는 마이그레이션 Job과 같다. 10단계 1번으로 이미지를 올린 뒤 만든다.
   ```bash
   gcloud run jobs create retrospect-reveal --region="$REGION" --image="$IMAGE" \
     --command=python --args=-m,app.jobs.reveal \
     --service-account="$RUN_SA" \
     --set-cloudsql-instances="$CONN_NAME" \
     --set-secrets=DATABASE_URL=database-url:latest \
     --max-retries=0 --task-timeout=300s
   ```
   - 근거: `--command`·`--args`(쉼표로 여러 인자)는 Cloud Run 문서(Context7 `jobs/containers`)의 `gcloud run jobs create JOB --image --command --args` 형식이고 7단계 마이그레이션 Job과 같은 방식이다. 이미지 작업 디렉터리 `/app`에서 `python -m app.jobs.reveal`이 돈다(`server/Dockerfile` `WORKDIR /app`, 진입점 `app/jobs/reveal.py`).
   - 재시도 0: 실패하면 다음 실행(5분 뒤)이 이어서 한다(대상은 `roster_fixed_at IS NULL`인 시즌이라 멱등). 종료 코드 1이면 로그의 예외 종류를 본다(번호·답 본문·접속 문자열은 로그에 없다).
3. Scheduler가 Job을 부를 서비스 계정 `$SCHED_SA`(6단계 1번)에 Job 실행 권한을 준다.
   ```bash
   gcloud run jobs add-iam-policy-binding retrospect-reveal --region="$REGION" \
     --member="serviceAccount:$SCHED_SA" --role=roles/run.invoker
   ```
   - 근거: Cloud Run 문서 "Configure a Cloud Run job to execute on a schedule"의 필요한 역할에 `roles/run.invoker`(Job 실행)가 있고, `run.invoker`로 Job을 실행할 수 있다(QA 확인 12-12). `run jobs add-iam-policy-binding`은 `add-iam-policy-binding` 묶음의 같은 형식이다(이 참조 페이지는 확인하지 못함, `--help`로 확인한다).
4. 5분마다 부르는 Scheduler 작업을 만든다(UTC 기준 5분 간격이라 시간대는 상관없다).
   ```bash
   gcloud scheduler jobs create http retrospect-reveal-every-5m --location="$REGION" \
     --schedule="*/5 * * * *" \
     --uri="https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/retrospect-reveal:run" \
     --http-method=POST \
     --oauth-service-account-email="$SCHED_SA" \
     --attempt-deadline=60s --max-retry-attempts=3 --min-backoff=10s
   ```
   - 근거: Cloud Run 문서의 같은 절(URI 형식 `https://run.googleapis.com/v2/projects/PROJECT_ID/locations/CLOUD_RUN_REGION/jobs/JOB:run`, `--http-method POST`, `--oauth-service-account-email`)과 gcloud 참조 `scheduler jobs create http`(`--attempt-deadline`, `--max-retry-attempts` 0–5, `--min-backoff`).
   - Cloud Scheduler는 서울(`asia-northeast3`)에서 쓸 수 있다(QA 확인 12-12). 명령이 지역 오류로 실패하면 `gcloud scheduler locations list`로 가까운 지역(예: `asia-northeast1`)을 골라 `--location`만 바꾼다. Job 자체는 서울에 있어야 한다.
   - 재시도는 호출이 실패했을 때(401·403·5xx)만이다. Job 실행이 시작되면 응답은 바로 오므로, 작업이 종료 코드 1로 끝나도 Scheduler는 다시 부르지 않는다(다음 5분이 이어서 한다).
   - 5분 간격은 대표 결정 12-12다(#339). 공개 시각 뒤 명단이 고정되기까지 최대 5분 걸린다. 그동안은 위 "동시성" 규칙이 응답을 맞춘다(`contracts/reveal-job.md` "공개로 보는 곳", 고정 전에도 `now >= reveal_at`이면 공개).
5. **새 이미지로 바꾸기(릴리즈마다, 워크플로가 한다, #342)**: 배포 워크플로가 서비스 배포 뒤에 `gcloud run jobs update retrospect-reveal --region="$REGION" --image="$IMAGE"`를 한다(7c의 `retrospect-cleanup`도 같다). 이미지는 서비스와 같은 `server:<커밋 해시>`다. Job이 아직 없으면 워크플로는 경고(`::warning::`)만 남기고 실패하지 않는다. 그래서 첫 배포(10단계)를 Job보다 먼저 해도 된다. Job을 만든 뒤 처음 릴리즈부터 따라간다. 손으로 바꿀 때만 아래 명령을 쓴다.
   ```bash
   gcloud run jobs update retrospect-reveal --region="$REGION" --image="<새 이미지>"
   ```
6. 확인(대표 또는 에이전트, 만든 직후와 12/24):
   ```bash
   gcloud scheduler jobs run retrospect-reveal-every-5m --location="$REGION"     # 지금 한 번 부른다
   gcloud run jobs executions list --job=retrospect-reveal --region="$REGION" --limit=3
   ```
   - 가장 위 실행이 `1 / 1 완료`(Succeeded)여야 한다. 실행 로그(Cloud Run Job 로그, Logs Explorer에서 `resource.type="cloud_run_job"`, `resource.labels.job_name="retrospect-reveal"`)의 마지막 JSON 줄이 `{"job": "reveal", "seasons_fixed": N, "roster_rows": M}`다(`contracts/reveal-job.md` "`python -m app.jobs.reveal`"). 대상 시즌이 없으면 `0`과 `0`이다.
   - 실행 목록이 비어 있으면: Scheduler 작업 상태(`gcloud scheduler jobs describe retrospect-reveal-every-5m --location="$REGION"`의 `status`)에서 403이면 3번의 권한, 404면 4번의 URI(프로젝트·지역·Job 이름)를 본다.
   - 공개일 당일: 첫 공개 시각 뒤 5분 안에 `seasons_fixed`가 1 이상인 실행이 있어야 한다. 없으면 위를 본다. 공개일 전날(12/24) 저녁에 시즌 하나로 한 번 연습해 본다(공개 시각을 몇 분 뒤로 잡은 시즌의 로그를 본다).
7. 비용: Scheduler는 작업 3개까지 무료, 이후 작업당 월 $0.10이다(가정, 가격표 확인 전). Cloud Run Job은 5분마다 몇 초 도는 양이라 무료 한도 안이다(가정). 연결은 실행 때 1개이므로 "연결 풀 계산"의 `1`(마이그레이션 Job) 자리에 겹쳐 들어간다.

## 7c. 정리 Job과 Scheduler (대표, #284)

만료된 세션(만료 1일 뒤)과 지난 인증번호(발급 2일 뒤) 행을 지운다. 7b절 공개일 Job과 같은 방식이다. 아래는 적어 둔 것이고 아직 아무것도 만들지 않았다(대표 승인 뒤 실행).

```bash
gcloud run jobs create retrospect-cleanup --region=asia-northeast3 --image=<IMAGE> \
  --command=python --args=-m,app.jobs.cleanup \
  --service-account=retrospect-run@<PROJECT>.iam.gserviceaccount.com \
  --set-cloudsql-instances=<연결 이름> \
  --set-secrets=DATABASE_URL=database-url:latest \
  --max-retries=1 --task-timeout=300s

# 하루 한 번, 한국 시간 04:30(공개 시각·공개일 저녁을 피한다)
gcloud scheduler jobs create http retrospect-cleanup-daily --location=asia-northeast3 \
  --schedule="30 4 * * *" --time-zone="Asia/Seoul" --http-method=POST \
  --uri="https://asia-northeast3-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/<PROJECT>/jobs/retrospect-cleanup:run" \
  --oauth-service-account-email=<스케줄러 계정>@<PROJECT>.iam.gserviceaccount.com
```

- 릴리즈마다 이미지는 배포 워크플로가 바꾼다(7b절 5번과 같다, Job이 없으면 경고만).
- `DATABASE_URL`만 쓴다. 문자 발송기·KMS·다른 비밀은 필요 없다.
- 스케줄러 계정에는 그 Job만 실행할 권한(`roles/run.invoker`, Job 단위)을 준다. 6절 계정과 따로 만든다.
- 겹쳐 돌아도(재시도 포함) 안전하다(행을 기다리지 않고 건너뛴다). 처음 실행은 쌓인 행이 많아 몇 분 걸릴 수 있다. 1000행씩 지운다.
- 첫 실행 확인: `gcloud run jobs execute retrospect-cleanup --region=asia-northeast3 --wait` 뒤 로그의 마지막 줄이 `{"job": "cleanup", "sessions_deleted": n, "otps_deleted": m}`이고 실행 상태가 성공이다. 바로 다시 실행하면 둘 다 `0`이다. 실패하면 종료 코드 1이고 `cleanup job failed: <예외 종류>` 한 줄만 남는다(`DATABASE_URL` 없음 포함). 다음 실행이 남은 행을 지운다.

## 8. Cloud Run 서비스 (대표, 처음 한 번)

처음 배포는 **비밀 셋(`database-url`, 번호 키셋 둘)만** 건다. 솔라피·카카오·`ORIGIN_SECRET`은 아래 "나중에 켜기"로 더한다(이 비밀들은 대표 승인·Worker 배포 뒤에 생기기 때문이다). 6단계 2번의 "비밀 권한"을 이 세 비밀에 대해 먼저 실행해 둔다. 풀 값은 대표 결정(2026-12-01)의 P 4 / O 4 / N 3이다.

```bash
gcloud run deploy retrospect-api --region="$REGION" --image="$IMAGE" \
  --service-account="$RUN_SA" \
  --add-cloudsql-instances="$CONN_NAME" \
  --set-secrets=DATABASE_URL=database-url:latest,PHONE_AEAD_KEYSET=phone-aead-keyset:latest,PHONE_MAC_KEYSET=phone-mac-keyset:latest \
  --set-env-vars=KMS_KEK_URI="$KMS_KEK_URI",DB_POOL_SIZE=4,DB_MAX_OVERFLOW=4,WEB_ORIGINS=https://retrospect.dogu.im \
  --cpu=1 --memory=512Mi --concurrency=40 --min-instances=0 --max-instances=3 \
  --cpu-boost --allow-unauthenticated \
  --startup-probe=httpGet.path=/health,initialDelaySeconds=0,periodSeconds=2,failureThreshold=15 \
  --liveness-probe=httpGet.path=/health,periodSeconds=30
```

- 근거: 변수 이름 `DATABASE_URL`, `PHONE_AEAD_KEYSET`, `PHONE_MAC_KEYSET`, `KMS_KEK_URI`(`server/app/config.py`), `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`(같은 파일 `DatabaseSettings`), `WEB_ORIGINS`(`server/app/main.py` 환경 변수 읽기).
- 이 명령은 **처음 한 번만** 쓴다. `--set-secrets`·`--set-env-vars`는 값을 통째로 바꾼다. 다시 돌리면 "나중에 켜기"로 더한 비밀·변수(`ORIGIN_SECRET`, `SOLAPI_*`, `KAKAO_*`, `SMS_SENDER`)가 사라진다. 설정을 바꿀 때는 `gcloud run services update retrospect-api --region="$REGION"`에 `--update-secrets`, `--update-env-vars`(더하거나 바꾼다), `--remove-secrets`, `--remove-env-vars`를 쓴다. 근거: Cloud Run 문서의 `--update-secrets`(위 `ORIGIN_SECRET` 절차가 이미 쓴다)는 기존 비밀을 남기고 더한다.
- 배포 워크플로(`deploy.yml`)는 이미지만 바꾸고(`deploy-cloudrun`의 `image` 입력) 환경 변수·비밀은 그대로 둔다(가정: 그 액션은 `image`만 줄 때 서비스 설정을 유지한다. 첫 릴리즈 배포 뒤 `gcloud run services describe retrospect-api --region="$REGION"`으로 비밀이 남아 있는지 본다).
- `API_DOCS`는 운영에 넣지 않는다(#670). 없으면 `/docs`, `/redoc`, `/openapi.json`이 404다.
- `WEB_ORIGINS`는 이 명령에 들어 있다(아래 "WEB_ORIGINS" 항목). 풀 값 근거는 "연결 풀 계산".

### 나중에 켜기

모두 `update`다. 새 리비전이 뜬다. 비밀을 만든 뒤 6단계 2번 "비밀 권한" 묶음을 **먼저** 다시 실행한다(안 하면 이 명령이 비밀을 읽지 못해 새 리비전이 뜨지 않는다. 기존 리비전은 계속 트래픽을 받는다).

```bash
# 솔라피(대표 승인 뒤, 5단계 솔라피 세 비밀과 "비밀 권한"을 마친 뒤)
gcloud run services update retrospect-api --region="$REGION" \
  --update-secrets=SOLAPI_API_KEY=solapi-api-key:latest,SOLAPI_API_SECRET=solapi-api-secret:latest,SOLAPI_SENDER_NUMBER=solapi-sender-number:latest \
  --update-env-vars=SMS_SENDER=solapi

# 카카오(5단계 카카오 세 비밀과 "비밀 권한"을 마친 뒤)
gcloud run services update retrospect-api --region="$REGION" \
  --update-secrets=KAKAO_REST_API_KEY=kakao-rest-api-key:latest,KAKAO_CLIENT_SECRET=kakao-client-secret:latest,KAKAO_REDIRECT_URI=kakao-redirect-uri:latest

# 기본 주소 직접 접근 막기(아래 `ORIGIN_SECRET` 절차의 3번, 11-2단계 6번)
gcloud run services update retrospect-api --region="$REGION" \
  --update-secrets=ORIGIN_SECRET=origin-secret:latest
```

- 근거: `--update-secrets`와 `--update-env-vars`의 이름·값 형식은 기존 문서의 `ORIGIN_SECRET` 절차와 같고(`NAME=secret:version`, `NAME=value`), 변수 이름은 `server/app/main.py`(`SOLAPI_*`, `_KAKAO_ENV`, `SMS_SENDER`)와 같다.
- 확인은 아래 "솔라피"·"카카오" 항목과 10단계 6번의 시작 로그 점검이다.
- 솔라피나 카카오가 필요 없는 동안에는 아무것도 하지 않는다(발송기·카카오 꺼짐, 경고 없음).
- 화면(#649): 웹은 `GET /auth/methods`로 켜진 로그인 방법만 보인다. 위 명령으로 켜면 웹을 다시 빌드하지 않아도 새 리비전이 뜬 뒤 그 버튼이 나타난다. 확인: `curl -s https://api.retro.dogu.im/auth/methods`가 `{"phone":true,"kakao":true}` 류. 둘 다 꺼진 동안 화면은 "지금은 로그인할 수 없어요."다.
- 카카오는 한 번 켜면 끄지 않는다(#649, 대표 12-21). 끄면 카카오로 가입한 계정은 다시 들어올 수 없다(번호 계정과 합치기 없음). 비밀을 바꿀 때는 지우지 말고 새 버전을 넣는다.

- 가정: `--startup-probe`, `--liveness-probe` 플래그는 설치한 gcloud 버전에 있다. 없으면 `gcloud beta run deploy`를 쓰거나 콘솔의 "상태 확인"에서 같은 값을 넣는다.
- `--concurrency=40`은 시작값이다. 운영 사양 부하 테스트(#65) 뒤 다시 정한다.
- Cloud Run은 Dockerfile의 `HEALTHCHECK`를 쓰지 않는다. 시작·활성 프로브를 위처럼 따로 건다.
- 프로브는 `/health`(DB 없이 200)를 본다. `/health/db`를 프로브로 쓰지 않는다. DB가 잠깐 끊길 때 인스턴스가 모두 재시작되지 않게 하기 위해서다.
- `SMS_SENDER=solapi`(#64). 기본 uvicorn 설정에서는 `app` 로거의 INFO가 로그에 보이지 않는다(`SMS sender: solapi` 줄은 나오지 않는 것이 정상이다). 시작 로그에 `SMS sender SOLAPI is not ready (<변수 이름>, ...)`나 `SMS_SENDER is missing or unknown ...` WARNING이 없으면 발송기가 준비된 것이다. `SMS sender SOLAPI is not ready` WARNING이 있으면 그 비밀이 없거나 형식이 틀린 것이다(로그에 값은 없다). 실제 동작 확인은 10단계 6번의 첫 실제 발송(대표 승인)으로 한다. 솔라피 비밀을 아직 넣지 않았을 때는(처음 배포) `SMS_SENDER`와 `SOLAPI_*` 없이 둔다. 그러면 인증번호 요청(`/auth/otp/request`, `/me/delete/otp`)이 503이다(#47, 의도한 동작). `console`은 운영에 쓰지 않는다.
- 카카오(#30): 카카오 세 비밀을 아직 만들지 않았으면 `KAKAO_*`를 걸지 않는다(처음 배포, 카카오 꺼짐, 경고 없음). 위 "나중에 켜기"로 걸고 시작 로그에 `Kakao login is off` WARNING이 없어야 한다(INFO `Kakao login: on`은 기본 uvicorn 설정에서 보이지 않는다). 카카오 호출 실패는 `kakao <호출> failed: reason=<이유>`(`app.kakao`) WARNING이다. 마이그레이션 `0013`(`users.kakao_id` → `kakao_hash`, CHECK 추가)을 새 코드보다 먼저 올린다. `users`를 ACCESS EXCLUSIVE로 잠깐 잡는다(카탈로그 변경과 CHECK 검사 한 번 읽기, `lock_timeout` 5초). `kakao_id`에 값이 있는 행이 있으면 행 수만 담은 오류로 실패하고 아무것도 바뀌지 않는다.
  - 0011(#181)·0012(#182)와 한 배포에서 `alembic upgrade head` 한 번으로 함께 올라간다. 2026-12-24 전에는 한 트랜잭션이었다(지금은 리비전마다 커밋, 0022·0023 줄). 순서는 0011(`answers` ACCESS EXCLUSIVE, `reveal_seen` FK로 `users`·`seasons` SHARE ROW EXCLUSIVE) → 0012(`seasons`, `lock_timeout` 2초) → 0013(`users` ACCESS EXCLUSIVE, `lock_timeout` 5초). 잠금은 모두 커밋까지 쥐므로 `answers`·`seasons`·`users`를 쓰는 요청이 그동안(카탈로그 변경뿐이라 짧다) 기다린다. 공개 시각을 피한다. 잠금 대기·교착으로 실패하면 함께 올라간 리비전이 모두 롤백되어 그 앞(예: 0010)에 남는다. 그대로 다시 실행한다.
  - 0014(#173 공개일 작업, `seasons`·새 표 `ornament_rosters`, `lock_timeout` 2초)와 0015(#176 지운 시즌, `seasons`·`questions`·`answers` ACCESS EXCLUSIVE, `lock_timeout` 5초)도 같은 `alembic upgrade head`로 올라간다. 순서는 0013 → 0014 → 0015다. (당시 서술: 한 트랜잭션이라 잠금을 마지막 커밋까지 쥔다. 지금은 리비전마다 커밋한다.) 그동안 `users`·`seasons`·`questions`·`answers`를 쓰는 요청이 기다리므로 공개 시각을 피한다. 한 단계가 실패하면 그 리비전만 롤백되고 앞 리비전은 남는다. 그대로 다시 실행한다. 배포 순서는 둘 다 마이그레이션 먼저 → 새 코드다. 0015를 내리려면 지운 시즌이 없어야 한다(있으면 개수만 담은 오류로 실패).
  - 0017(#295 #330, 질문 구역·지난 시즌 전환 간격·`uq_questions_season_id_position`을 지연 가능으로, `seasons`·`questions` ACCESS EXCLUSIVE, `lock_timeout` 2초)도 같은 `alembic upgrade head`로 올라간다. 배포 순서는 마이그레이션 먼저 → 새 코드이고 둘을 잇달아 한다. `questions.zone`에는 공개 뒤 질문을 받는 DB 기본값이 없어서, 0017 뒤에 옛 코드가 공개일 질문(`after_reveal`)을 INSERT하면 CHECK 위반이다(시즌 만들기가 그 사이 잠깐 실패한다. 운영 배포는 아직 없다, 12-12). 공개 시각을 피한다. 0017을 내리려면 구역을 `present`가 아닌 값으로 정한 질문과 간격을 14일이 아닌 값으로 바꾼 시즌이 없어야 한다(있으면 개수만 담은 오류로 실패).
  - 0018(#487, `users.icon_change_tickets` 기본 1·`icon_holds` 표, `users` ACCESS EXCLUSIVE, `lock_timeout` 2초. #481 한마디는 이 뒤 0019·0020)도 같은 `alembic upgrade head`로 올라간다. 배포 순서는 마이그레이션 먼저 → 새 코드. 옛 코드가 함께 도는 동안에는 옛 처음 짓기·후보가 잡아 둔 아이콘을 모르고 내줄 수 있다(첫날에는 잡아 둔 아이콘이 거의 없다). 내리면 변경권과 잡아 둔 아이콘을 잃는다. 0018은 `users.nickname_changed_at`도 지우고 `nickname_change_tickets`(기본 1)를 더한다(12-17 닉네임 변경권). 운영 배포가 아직 없어 한 단계로 지운다(backend.md 6절의 예외). 0018과 새 코드 사이에는 옛 코드의 `GET /me/profile`·`PUT /me/nickname`이 503이다. 되돌릴 때는 코드와 downgrade를 함께 한다(코드만 되돌리면 두 엔드포인트가 계속 503). 내리면 바꾼 시각·닉네임 변경권·잡아 둔 이름도 잃는다.
  - 0019(#481, 한마디 `comments` 표, `lock_timeout` 2초 뒤 `users`·`answers` `SHARE ROW EXCLUSIVE`)도 같은 `alembic upgrade head`로 올라간다. 새 표만 더하니 배포 순서는 마이그레이션 먼저 → 새 코드이고 옛 코드는 영향이 없다. 0019를 내리려면 한마디가 없어야 한다(있으면 본문도 개수도 없는 메시지로 실패).
  - 0020(#481 Q7-481b, `comments`만 ACCESS EXCLUSIVE, `lock_timeout` 2초, 인덱스 교체)도 같은 `alembic upgrade head`로 올라간다. 마이그레이션 먼저 → 새 코드. 되돌릴 때는 코드 먼저 → `downgrade 0019`(잃는 값 없음).
  - 0021(#552 아지트 말풍선, `users.azit_bubbles` 열과 CHECK, `users` ACCESS EXCLUSIVE, `lock_timeout` 2초, 표 재작성 없음: 20만 행 약 30 ms)도 같은 `alembic upgrade head`로 올라간다. 배포 순서는 마이그레이션 먼저 → 새 코드. 옛 코드는 영향이 없다(열에 기본값이 있고 `select(User)`로 모든 열을 읽는 곳이 없다). 내리면 모든 말풍선 글을 잃으므로 운영에서 내리지 않는다.
  - 0022(#737 질문 보태기, `questions.added_by_user_id` 열·FK·CHECK·부분 인덱스, `lock_timeout` 2초 뒤 `questions` ACCESS EXCLUSIVE → `users` SHARE ROW EXCLUSIVE, 질문 30만 행에서 올리기 약 65 ms)도 같은 `alembic upgrade head`로 올라간다. 마이그레이션 먼저 → 새 코드(옛 코드는 새 열을 모른다). 리비전마다 커밋하고 실패하면 앞 리비전까지 남으니 다시 실행한다. 보탠 질문이 하나라도 있으면 `downgrade 0021`은 개수만 담아 실패하고 아무것도 바꾸지 않는다.
  - **리비전마다 커밋(2026-12-24, #737)**: `server/migrations/env.py`가 `alembic upgrade`일 때 `transaction_per_migration`을 켠다(내리기는 한 트랜잭션 그대로: 내리기 실패는 아무것도 바꾸지 않는다). 이유: 0022가 `questions`·`users` 잠금을 쥔 채 0023의 `seasons` 잠금을 기다리면, 시즌 행을 쥐고 `questions`를 기다리는 요청과 교착이 난다(부하 실험: 한 트랜잭션 194/22,349건 실패, 리비전마다 커밋 0/21,883). 0022 또는 0023이 `lock_timeout`으로 실패하면 앞 리비전까지는 커밋되어 남는다. 그대로 `alembic upgrade head`를 다시 실행하면 이어서 올라간다(0022만 올라간 사이에도 옛 코드·새 코드 모두 영향이 없다: 새 열이 NULL 허용이다).
  - 0023(#737 보태기 마감, `seasons.contribute_deadline` 열 하나, NULL 허용·기본값 없음·FK/CHECK/인덱스 없음, `lock_timeout` 2초 뒤 `seasons` ACCESS EXCLUSIVE, 시즌 30만 행에서 올리기 수 밀리초, 표 재작성 없음)도 같은 `alembic upgrade head`로 올라간다. 마이그레이션 먼저 → 새 코드(리비전마다 커밋, 실패하면 앞 리비전까지 남으니 다시 실행). 이미 있는 시즌은 모두 NULL(공개 때까지)이라 데이터는 하나도 바뀌지 않는다. 옛 코드는 새 열을 모르고 INSERT에서 빠져도 NULL이라 계속 돈다(코드만 되돌려도 안전). 정한 마감이 있는 시즌이 하나라도 있으면 `downgrade 0022`는 개수만 담아 실패하고 아무것도 바꾸지 않는다.
  - 0024–0026(#872 알림 모아보기, `lock_timeout` 2초): 0024는 `users` ACCESS EXCLUSIVE(열 둘, 수 ms), 0025는 `users` EXCLUSIVE → `answers` SHARE ROW EXCLUSIVE(`comment_seen`과 백필, 답 124만, 한마디 107만에서 약 4–7초, 부하에 따라 더 김, 그동안 로그인한 쓰기 요청이 기다리거나 `503`), 0026은 `users` EXCLUSIVE → `seasons`·`answers` SHARE ROW EXCLUSIVE(빈 표 둘). 공개 시각을 피해 올리고 잠금 실패면 `alembic upgrade head`를 다시 실행한다(앞 리비전까지는 남는다). 마이그레이션 먼저 → 새 코드. 한마디가 100만 개에 가까워지기 전에 올린다. 운영에서는 downgrade하지 않는다(본 시각과 지운 기록을 잃는다).
  - 카카오 계정이 하나라도 생긴 뒤 `downgrade 0012`를 하면 값이 `kakao_id`에 남아 다시 `upgrade`가 사전 검사로 실패한다. 운영에서는 downgrade하지 않고 앞으로 고치는 리비전을 만든다.
- 솔라피 시도는 한 번에 5초, 연결을 맺지 못했을 때만 한 번 더 보낸다. 실패하면 `solapi send failed: reason=<이유>` WARNING이 남고 그 요청은 503이다.
- `WEB_ORIGINS=https://retrospect.dogu.im`은 위 8단계 명령의 `--set-env-vars`에 들어 있다(#80, 허용 출처, 비밀 아님). 값이 하나라도 형식에 맞지 않으면 목록 전체가 비고, 웹 로그인과 쿠키로 하는 모든 쓰기가 `403 forbidden`이 된다. 배포 뒤 시작 로그에 `WEB_ORIGINS` WARNING이 없는지 보고, `curl -i -X OPTIONS https://api.retrospect.dogu.im/seasons -H 'Origin: https://retrospect.dogu.im' -H 'Access-Control-Request-Method: POST'`가 200과 `access-control-allow-origin: https://retrospect.dogu.im`인지 확인한다. 미리 보기·스테이징 웹 주소를 쓰면 그 주소도 쉼표로 더한다.
- `ORIGIN_SECRET`(#80, 기본 주소 직접 접근 막기). 처음 배포는 Worker의 `UPSTREAM_URL`에 Cloud Run 주소가 필요해서 이 순서다:
  1. 위 명령으로 `ORIGIN_SECRET` 없이 배포한다(검사 꺼짐). 출력된 기본 주소(`https://retrospect-api-….a.run.app`)를 적는다.
  2. Worker: 11-2단계 2–3번(`infra/worker/README.md` "배포 절차")대로 `origin-secret`을 만들고 같은 값을 `wrangler secret put ORIGIN_SECRET`, `UPSTREAM_URL`에 1의 주소, `wrangler deploy --domain api.retrospect.dogu.im`. `origin-secret`을 만든 직후 6단계 2번의 "비밀 권한"을 다시 실행한다(3번 전에).
  3. Cloud Run에 비밀을 건다: `gcloud run services update retrospect-api --region=asia-northeast3 --update-secrets=ORIGIN_SECRET=origin-secret:latest`. 새 리비전이 뜬다.
  4. 확인: `curl -i https://<run.app 주소>/health/db`는 404, `curl -i https://api.retrospect.dogu.im/health/db`는 200. `/health`는 프로브용이라 검사하지 않으므로 확인에 쓰지 않는다.
  - 다음 배포부터는 배포 워크플로가 이미지만 바꾸므로 `ORIGIN_SECRET`은 그대로 남는다. 8단계 처음 명령을 다시 돌리지 않는다(돌리면 `ORIGIN_SECRET`이 빠져 검사가 꺼진다).
  - 알려진 로그: 비밀 없이 WebSocket 연결을 시도하는 요청(주로 run.app 스캐너)을 404로 막을 때마다 `ERROR: ASGI callable returned without completing handshake.`가 한 줄 남는다. uvicorn 0.54 websockets-sansio 구현의 문제이고 무해하다(클라이언트는 404만 받음). 경보 규칙에서 뺀다(대표 결정 12-06). `contracts/events-and-logs.md` 구현 뒤에는 앱이 이 줄을 DEBUG로 낮춰 표준 출력에 나오지 않는다.
- 공개일 최소 인스턴스 1 (대표 승인 12-22, 12/24–25): 첫 요청의 콜드 스타트를 없앤다. 공개 전날 켜고 공개일 다음 날 되돌린다. 서비스 설정만 바꾼다(새 리비전이 뜬다. 환경 변수·비밀은 그대로다). 요청이 몰리는 공개 시각 근처에는 하지 않는다.
  ```bash
  # 12/24 켜기
  gcloud run services update retrospect-api --region=asia-northeast3 --project=retrospect-518412 --min-instances=1
  # 12/26 되돌리기
  gcloud run services update retrospect-api --region=asia-northeast3 --project=retrospect-518412 --min-instances=0
  # 확인 (켠 뒤 1, 되돌린 뒤 0)
  gcloud run services describe retrospect-api --region=asia-northeast3 --project=retrospect-518412 \
    --format='value(spec.template.metadata.annotations["autoscaling.knative.dev/minScale"])'
  ```
  - 비용 추정: 놀고 있는 인스턴스 1개(1 vCPU, 512Mi)의 유휴 요금은 시간당 약 $0.02 이하(가정, 가격표 확인 전)다. 2일(48시간)이면 약 $1, 약 1,500원 이하다. 켜 둔 채 한 달이면 약 $10–15다.
  - 배포 워크플로가 이미지만 바꾸므로 이 값은 배포 뒤에도 남는다(가정, 위 "배포 워크플로" 항목과 같은 확인). 되돌리는 것을 잊지 않는다.
  - 공개일 부하 테스트(`loadtest.md` "운영 사양 실행 계획")에서 인스턴스가 늦게 떠서 첫 열기가 나쁘면 값을 2로 올릴지 대표에게 묻는다.

## 연결 풀 계산

풀 값은 환경 변수로 정한다(#45, `server/README.md`): `DB_POOL_SIZE`(P, 기본 5), `DB_MAX_OVERFLOW`(O, 기본 10), `DB_POOL_TIMEOUT_MS`(기본 5000).

조건: N x (P + O) + N x P + 1 + 3 + 3 < Cloud SQL `max_connections`.

- N: 최대 인스턴스 수(`--max-instances`).
- P + O: 인스턴스 하나가 여는 최대 연결.
- N x P: 배포 중 겹침. 새 리비전이 뜨는 동안 옛 리비전 인스턴스가 유휴 연결(P개)을 들고 남는다. `--max-instances`는 리비전마다 따로 센다.
  - 가정: 트래픽이 넘어간 뒤의 값이다. 넘어가는 순간 옛 인스턴스가 요청을 처리 중이면 P + O까지 쓴다. 그래서 요청이 몰릴 때 배포하지 않는다.
- 1: 마이그레이션 Job. 공개일 작업(7b)도 실행 때 연결 하나를 쓴다. 두 작업이 겹치면 2가 되지만 g1-small 표는 43 → 44 < 50, f1-micro는 18 → 19 < 25라 표를 바꾸지 않는다(마이그레이션은 배포 때만 돌고 공개일 작업은 몇 초뿐이다).
- 3: Cloud SQL 관리 연결과 사람이 `psql`로 붙는 연결(가정).
- 3: PostgreSQL `superuser_reserved_connections`(기본 3). 일반 사용자 `retrospect`는 이 자리를 쓰지 못한다(가정: Cloud SQL도 기본값).

| Cloud SQL 사양 | 기본 `max_connections` | 권장 P / O / N | 계산 |
|---|---|---|---|
| `db-f1-micro` (공유 코어, 0.6GB) | 25 | 3 / 5 / **1** | 1 x 8 + 1 x 3 + 7 = 18 < 25. N = 2면 29 |
| `db-g1-small` (공유 코어, 1.7GB) | 50 | 4 / 4 / **3** | 3 x 8 + 3 x 4 + 7 = 43 < 50. N = 4면 55 |
| 참고: 기본값 그대로 | — | 5 / 10 | f1-micro는 N = 1도 겹침에서 27 > 25. g1-small은 N = 2(47) |

- 8단계의 `--set-env-vars`에 `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`를 표의 값으로 넣는다. `--max-instances`는 표의 N이다.
- `DB_POOL_TIMEOUT_MS`는 5000 그대로 둔다. 연결을 5초 안에 못 받으면 503으로 빨리 실패한다. 로컬 부하 테스트에서 이 503이 1건 나왔다(`loadtest.md` 2차). 풀을 키워도 CPU 병목은 그대로라서, 인스턴스를 늘려 푼다.
- 권장 P / O는 계산으로 정한 시작값이다. 운영 사양 부하 테스트(#65, 계획은 `loadtest.md` "운영 사양 실행 계획 (12-22)")에서 다시 정한다.
- 공유 코어 사양은 Cloud SQL SLA 대상이 아니다(ADR 0004에서 감수하기로 함).
- 대표 결정(2026-12-01): `db-g1-small`, P 4 / O 4 / N 3.
- 공개일 당일에는 배포하지 않는다.
- `max_connections` 플래그를 직접 바꾸지 않는다. 바꾸면 사양을 올려도 값이 따라 오르지 않는다.

## 9. GitHub Variables와 환경 (대표)

1. 저장소 Settings → Environments에서 `production`을 만든다. 필수 리뷰어에 대표를 넣는다(배포 전 승인).
2. 저장소 Variables에 넣는다(비밀이 아니므로 Secrets가 아니라 Variables):

| 이름 | 값 |
|---|---|
| `GCP_PROJECT_ID` | 프로젝트 id |
| `GCP_REGION` | `asia-northeast3` |
| `GCP_WIF_PROVIDER` | `projects/<번호>/locations/global/workloadIdentityPools/github/providers/github-provider`(6단계 4번 마지막 명령이 같은 값을 출력한다) |
| `GCP_DEPLOY_SA` | `retrospect-deploy@<PROJECT>.iam.gserviceaccount.com` |
| `GCP_AR_REPO` | `retrospect` |
| `CLOUD_RUN_SERVICE` | `retrospect-api` |
| `CLOUD_RUN_MIGRATE_JOB` | `retrospect-migrate` |

- `GCP_PROJECT_ID`를 넣는 순간 워크플로가 켜진다. 다른 변수가 하나라도 비어 있으면 워크플로가 "변수 확인" 단계에서 실패하고 아무것도 바꾸지 않는다.

## 10. 첫 배포와 확인

처음에는 Job과 서비스가 없어서 워크플로의 마이그레이션 단계가 실패한다. 그래서 처음 한 번은 이 순서로 한다.

1. (대표) Cloud Shell에서 이미지를 빌드해 Artifact Registry에 올린다. `$IMAGE`(위 변수)는 `asia-northeast3-docker.pkg.dev/<PROJECT>/retrospect/server:first`다.
   ```bash
   # 레포는 2026-12-10부터 공개라 GitHub 로그인이 필요 없다(`AGENTS.md`)
   if [ -d ~/retrospect/.git ]; then git -C ~/retrospect pull --ff-only; else git clone https://github.com/yommyjooin/retrospect ~/retrospect; fi   # 4단계에서 받았으면 최신으로
   cd ~/retrospect
   gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
   docker build --platform linux/amd64 -t "$IMAGE" server
   docker push "$IMAGE"
   ```
2. (대표) 7단계로 Job을 만든다. `gcloud run jobs execute retrospect-migrate --region="$REGION" --wait`로 마이그레이션을 올린다.
3. (대표) 8단계로 서비스를 만든다. 7b단계(공개일 작업)와 11단계(웹·Worker)도 이어서 한다.
4. (에이전트) 확인한다:
   ```bash
   # <서비스 주소>: gcloud run services describe retrospect-api --region="$REGION" --format='value(status.url)'
   curl -fsS https://<서비스 주소>/health        # {"status":"ok"}
   curl -fsS https://<서비스 주소>/health/db     # {"database":"ok"}
   curl -s -o /dev/null -w '%{http_code}\n' https://<서비스 주소>/auth/me   # 401 (503이면 키셋·KMS 설정 문제)
   ```
5. (대표) 9단계 Variables를 넣는다. 그 뒤로는 릴리즈 PR 머지 → 배포 워크플로가 이미지 빌드 → 마이그레이션 → 배포 → 트래픽 최신으로를 한다.
   - 릴리즈 PR 머지 한 번이면 `Release` 워크플로가 릴리즈를 만들고 `Deploy`를 부른다(`workflow_call`). release-please는 `GITHUB_TOKEN`으로 릴리즈를 만들어서 `release: published` 트리거는 시작되지 않는다(2026-12-22 0.7.0에서 확인). 그래서 그 트리거는 뺐다.
   - `Deploy`의 job은 `environment: production`이라 9단계 1번의 필수 리뷰어(대표) 승인을 기다린다. 대표가 Actions 화면에서 Approve해야 배포가 시작된다. 부르는 쪽에서도 보호 규칙은 그대로 걸린다(GitHub 문서: 환경을 쓰는 job은 보호 규칙이 모두 통과해야 실행된다). 첫 릴리즈 뒤에 승인 대기가 실제로 뜨는지 확인한다(확인 필요).
   - 손으로 다시 배포할 때는 Actions → Deploy → Run workflow(main)이다(`workflow_dispatch`).

6. (대표, 솔라피 비밀을 넣고 8단계 "나중에 켜기"를 한 뒤 한 번) 시작 로그에 `SMS sender SOLAPI is not ready ...`나 `SMS_SENDER is missing or unknown ...` WARNING이 없는지 확인하고(기본 uvicorn 설정에서는 INFO `SMS sender: solapi`가 보이지 않는다), 대표 본인 번호로 문자가 오는지 본다(실제 발송, 비용). 503이면 로그의 `solapi send failed: reason=...`를 본다. 보내는 방법은 둘 중 하나다(대표 결정 12-12: A).
   - A (추천): 11단계로 웹이 올라간 뒤 `https://retrospect.dogu.im`에서 로그인 화면에 본인 번호를 넣는다. 사용자가 보는 길 전체(웹 → Worker → Cloud Run → 솔라피)를 한 번에 본다. 인증번호를 입력해 로그인까지 끝내면 계정이 하나 생긴다(시험 계정, 필요 없으면 `/more/delete`로 지운다).
   - B: 웹 없이 API만. 인증번호 요청만 하고 번호는 문자로만 받는다(응답에 번호가 없다).
     ```bash
     curl -si -X POST https://api.retrospect.dogu.im/auth/otp/request \
       -H 'Content-Type: application/json' -d '{"phone":"010-0000-0000"}'   # 본인 번호로 바꾼다. 202와 문자가 와야 한다
     ```
     근거: `contracts/auth.md` `POST /auth/otp/request`(인증 없음, 요청 `{"phone": str}`, 성공 `202`). `X-Client: web`이 없는 요청은 앱 요청이라 Origin 검사를 받지 않는다. 번호가 셸 기록에 남으므로 시험 뒤 `history -c`를 한다. 60초 안에 다시 보내면 `429`다.

`/auth/me`가 503이면 서버 로그에서 `phone crypto is not ready (<예외 종류>)`를 찾는다. 로그에는 예외 종류만 있다.

## 11. 도메인, 웹, Worker (대표, 결정 12-05)

웹 `retrospect.dogu.im`(Cloudflare Pages), API `api.retrospect.dogu.im`(Cloudflare Worker → Cloud Run). 도메인·DNS·Pages 도메인 연결·비용 절차는 `docs/ops/domain.md`. 아래는 웹과 Worker를 **올리는** 절차다.

**어디서 돌리나**: 대표의 Mac 터미널이다(추천). `wrangler login`이 브라우저를 열고 로컬 주소로 돌아오는 방식이라 Cloud Shell(원격)에서는 로그인이 안 될 수 있다(가정, `wrangler login --browser=false`는 주소만 출력하고 돌아오는 주소가 원격이라 안 맞는다). Cloud Shell에서 해야 하면 Cloudflare API 토큰(Workers 편집·Pages 편집 권한만)을 만들어 `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` 환경 변수로 넣는다. 이 변수가 있으면 wrangler는 브라우저 로그인 대신 토큰을 쓴다. 토큰은 쓰고 나면 지운다. 근거: Context7 Cloudflare 문서(`wrangler login` 옵션 `--browser=false`, CI의 `CLOUDFLARE_API_TOKEN`·`CLOUDFLARE_ACCOUNT_ID`). Mac에는 Node 22.17 이상이 필요하다(`web/package.json` `engines.node`).

### 11-0. Mac 준비 (한 번)

Cloud Shell의 변수는 Mac에 없다. Mac 터미널에서 아래를 먼저 실행한다(새 터미널을 열 때마다 `export` 세 줄은 다시 한다).

```bash
export WEB_PROJECT=retrospect-web              # 대표 결정 12-12: 추천값
export REPO_ROOT="$HOME/retrospect"
export REGION=asia-northeast3                  # 11-2의 gcloud 명령용(Mac에 gcloud가 있을 때)
if [ -d "$REPO_ROOT/.git" ]; then git -C "$REPO_ROOT" pull --ff-only; else git clone https://github.com/yommyjooin/retrospect "$REPO_ROOT"; fi
```

11-2의 1·2·6번(`gcloud` 명령)은 Cloud Shell에서 한다(Mac에 gcloud가 없으면). 거기서는 위 "이 문서의 변수"가 이미 있다. Mac에서는 `wrangler` 명령만 한다.

### 11-1. 웹 올리기 (Cloudflare Pages, 직접 올리기)

웹은 정적 SPA다(`@sveltejs/adapter-static`, `web/vite.config.ts`). 빌드 결과는 `web/build/`이고, API 주소는 코드에 없다. 운영 빌드는 환경 변수 `VITE_API_BASE_URL`을 꼭 받는다(`https://` 출처, 값이 없으면 빌드가 실패한다. `docs/engineering/frontend.md`).

```bash
cd "$REPO_ROOT/web"
npm ci
VITE_API_BASE_URL=https://api.retrospect.dogu.im npm run build   # vite build 뒤 build/_headers의 CSP를 채운다(web/package.json "build")
npx wrangler login                 # 브라우저가 열린다(한 번)
npx wrangler pages project create "$WEB_PROJECT"        # 질문에 production branch는 main
npx wrangler pages deploy build --project-name="$WEB_PROJECT" --branch=main
```

- 근거: Context7 Cloudflare 문서 "Direct Upload": `wrangler pages project create`(빈 직접 올리기 프로젝트), `wrangler pages deploy <OUTPUT_DIRECTORY>`(production 올리기), `--branch=<이름>`(production이 아닌 브랜치는 미리 보기 환경으로 간다). 출력 폴더 이름 `build`는 `web/vite.config.ts`의 `pages: 'build'`다.
- 이름 `$WEB_PROJECT`는 `retrospect-web`이다(대표 결정 12-12, #339). 올리면 `https://<이름>.pages.dev` 주소가 생긴다.
- 그 뒤 `docs/ops/domain.md` 3번(Pages 프로젝트에 사용자 지정 도메인 `retrospect.dogu.im` 달기)을 한다. 도메인이 붙기 전에 `pages.dev` 주소로는 화면만 볼 수 있다. 로그인·답 남기기는 서버 허용 출처(`WEB_ORIGINS=https://retrospect.dogu.im`)와 달라 `403 forbidden`이다. 정상이다.
- 확인(올린 직후, 순서를 지킨다. #713):
  1. `wrangler pages deploy`가 출력한 **배포별 주소**(`https://<해시>.<프로젝트>.pages.dev`)로 모든 JS·CSS를 확인한다. 이 주소는 운영 도메인 영역의 캐시를 거치지 않아 확인 요청이 캐시를 채우지 않는다.
     ```bash
     node scripts/verify-deploy.mjs https://<해시>.<프로젝트>.pages.dev --expect-404 /_app/immutable/nodes/zz.NOPE.js   # web/에서. 틀린 것 0개여야 한다(끝 코드 0)
     ```
     `--expect-404`는 이 빌드에 없는 이름이 404인지와 `/i/ABCD-EFGH`가 200 HTML인지 본다. 배포별 주소와 로컬에서만 되고 운영 도메인에는 거절한다.
  2. 통과한 뒤에 운영 주소를 같은 명령(`--expect-404` 없이)으로 확인한다: `node scripts/verify-deploy.mjs https://retrospect.dogu.im`. 스크립트는 먼저 그 주소의 `/_app/version.json`(커밋 해시)과 `/`의 시작 파일 이름(`entry/start`·`entry/app`)이 이 빌드와 같은지 보고, 다르면 파일을 요청하지 않고 멈춘다(끝 코드 1). 옛 배포가 아직 답하는 때 파일을 요청하면 틀린 답이 영역 캐시에 들어갈 수 있어서다. 같은 커밋을 다른 환경 변수(`VITE_CWA_TOKEN` 등)로 다시 빌드하면 version은 같고 파일 이름만 달라서 이름도 비교한다. 한계: 이 확인이 맞아도 다음 요청이 옛 배포를 답하는 가장자리에 닿을 수 있다. 멈추거나 틀린 것이 나오면 잠시 뒤 다시 한다. 이 빌드에 없는 파일 이름은 운영에 요청하지 않는다. 연결이 끊긴 요청은 "틀림"으로 세고 계속한다.
  3. 화면 확인:
     ```bash
     curl -sI https://retrospect.dogu.im/ | grep -i -E '^(HTTP|content-security-policy)'   # 200, CSP 헤더가 있다
     curl -s -o /dev/null -w '%{http_code}\n' https://retrospect.dogu.im/i/ABCD-EFGH        # 200 (SPA라 모든 경로가 index.html)
     curl -s -o /dev/null -w '%{http_code}\n' https://retrospect.dogu.im/auth/kakao         # 200 (카카오가 돌아오는 주소)
     ```
  - **보호가 시작되는 때(한계)**: `_app/404.html`이 지키는 것은 새 파일을 모르는 **옛 배포**가 새 파일 요청에 HTML 200을 주는 일이다. 그래서 이 파일이 든 배포가 운영에 올라간 **다음 배포부터** 보호된다. 2026-12-24 21:40에 0.13.0(986c4ac3) 빌드에 이 파일만 더해 운영에 올렸다(배포 62bc4157, 대표 승인). 그래서 다음 버전부터 보호된다. 이 파일이 없는 배포로 되돌렸다면 보호도 사라지니 아래 순서를 다시 밟는다:
    1. 그때 운영에 있는 버전의 커밋을 운영과 같은 환경 변수(`VITE_API_BASE_URL` 등)로 빌드하고, `build/_app/404.html`만 더한다. 아직 올리지 않는다.
    2. `node scripts/verify-deploy.mjs https://retrospect.dogu.im`을 돌린다. 운영과 다른 빌드면 파일을 요청하지 않고 멈춘다. 멈추면 올리지 않고 환경 변수를 다시 맞춘다.
    3. 올린 뒤 배포별 주소에서 `--expect-404`로 없는 이름이 404, `/i/ABCD-EFGH`가 200인지 본다. 운영 도메인에는 없는 이름을 요청하지 않는다.
    4. 그 뒤에 새 버전을 올린다.
  - **빌드와 올리기 사이에 `npm test`·`npx vitest`를 돌리지 않는다.** `web/tests/rules/build-output.test.ts`가 `build/`를 가짜 API 주소로 다시 빌드한다. 그대로 올리면 앱이 API에 닿지 못하고, `verify-deploy.mjs`는 같은 `build/`와 비교하므로 잡지 못한다.
  - 틀린 JS가 나왔을 때(복구): 운영 영역 캐시에서 그 주소만 지운다(대시보드 캐싱 > 구성 > 사용자 지정 제거 > URL). 전체 지우기는 필요 없다. 영역 캐시를 지워도 이미 받은 방문자의 브라우저에는 1년 캐시된 HTML이 남을 수 있다(추론, 확인 안 함). 그때는 파일 이름이 바뀐 새 빌드를 올려야 그 방문자가 새 주소를 요청한다.
  - 루트 `404.html`을 두면 SPA 폴백이 꺼져 위 두 번째·세 번째가 404가 된다. 두지 않는다.
  - 데모 빌드(`VITE_DEMO_ROUTES=1`, `build-demo/`)는 올리지 않는다(`web/vite.config.ts`).
- 웹을 고쳐 다시 올릴 때는 `VITE_API_BASE_URL=https://api.retrospect.dogu.im npm run build`와 마지막 `wrangler pages deploy` 줄만 다시 한다.
- 방문 분석(Cloudflare Web Analytics, #671)을 켜려면 빌드 줄에 `VITE_CWA_TOKEN=<사이트 토큰>`을 더한다. 값이 없으면 비콘 없이 빌드된다. 대시보드 할 일과 확인은 `docs/ops/analytics.md`.
- 후속: 릴리즈마다 웹을 올리는 GitHub Actions(이슈 #339 PR 본문). 지금은 손으로 한다.

### 11-2. Worker 올리기 (`api.retrospect.dogu.im`)

Cloud Run 서비스를 8단계로 만든 뒤에 한다(`UPSTREAM_URL`에 그 주소가 필요하다). 먼저 `dogu.im`이 Cloudflare 영역이어야 한다(`domain.md` 1–2번).

1. 기본 주소를 알아낸다: `gcloud run services describe retrospect-api --region="$REGION" --format='value(status.url)'`(`https://retrospect-api-….run.app` 형식, 8단계 첫 배포 직후).
2. `origin-secret`을 만들고 **바로 권한을 준다**(비밀은 Worker에도 같은 값을 넣어야 해서 여기서 만든다). 서울 위치 옵션을 꼭 넣는다(다른 비밀과 같다, 5단계):
   ```bash
   openssl rand -base64 48 | tr '+/' '-_' | tr -d '=' | tee /dev/stderr |
     gcloud secrets create origin-secret --replication-policy=user-managed --locations="$REGION" --data-file=-
   ```
   - `tee /dev/stderr`가 값을 화면에 한 번 보여 준다. 3번에 붙여 넣을 때 쓰고, 파일·채팅·이슈에 붙이지 않는다. 지우려면 터미널을 지운다(`clear`). 값이 길다(64자). 이 값을 잃으면 `gcloud secrets versions access latest --secret=origin-secret`로 읽을 수 있다(읽기 권한이 필요하다).
   - 이어서 6단계 2번의 "비밀 권한" 묶음을 실행한다.
3. 같은 값을 Worker에 넣는다. Mac에서:
   ```bash
   cd "$REPO_ROOT/infra/worker"
   npx wrangler login                    # 11-1에서 했으면 건너뛴다
   npx wrangler secret put ORIGIN_SECRET # 프롬프트에 2번의 값을 붙여 넣는다
   ```
   Worker가 아직 없으면 wrangler가 새 Worker를 만들지 묻는다(가정). `y`를 누른다.
4. `infra/worker/wrangler.toml`의 `UPSTREAM_URL`을 1번 주소로 바꾼다(경로 없이 `https://…run.app`). 바꾼 파일을 **저장소에도 반영한다**: 에이전트에게 주소를 알려 PR(`chore(worker): set UPSTREAM_URL`)을 만들게 하고 대표가 머지한다. 이 반영을 빠뜨리면 나중에 저장소의 `wrangler.toml`로 다시 올릴 때 자리표시자로 돌아가 Worker가 모든 요청에 `503`을 준다. 먼저 올리고 PR을 나중에 해도 된다.
5. 올린다: `npx wrangler deploy --domain api.retrospect.dogu.im`(`infra/worker/`에서). 사용자 지정 도메인은 이 `--domain` 플래그가 만든다(`wrangler.toml`에는 도메인이 없다. DNS·인증서는 Cloudflare가 만든다). 근거: Context7 Cloudflare Workers SDK, `wrangler deploy --domains`(별칭 `--domain`)는 "Custom domains to deploy to"이고 `custom_domain` 경로로 바뀐다. `workers_dev = false`는 `wrangler.toml`에 그대로 있다.
6. 8단계 "나중에 켜기"의 `ORIGIN_SECRET` 명령을 실행한다(Cloud Run이 비밀을 걸고 새 리비전이 뜬다).
7. 확인은 `infra/worker/README.md` "배포 뒤 확인"과 8단계의 `WEB_ORIGINS` curl이다(`/health/db`: Worker 경유 200, run.app 직접 404).

## 12. 로그 버킷·싱크·경보 (대표, 버킷은 첫 배포 전, 결정 12-06)

서울 로그 버킷 셋(90/30/14일), 싱크, Cloud Run 기본 요청 로그 제외, 서버 쪽 경보, 배포 뒤 확인. 절차는 `docs/ops/logging.md`(ADR 0010).

## 되돌리기

- 앱: 이전 리비전으로 트래픽을 옮긴다.
  ```bash
  gcloud run revisions list --service=retrospect-api --region=asia-northeast3
  gcloud run services update-traffic retrospect-api --region=asia-northeast3 --to-revisions=<이전 리비전>=100
  ```
- 마이그레이션: 운영에서 `downgrade`를 쓰지 않는다. 앞으로 고치는 마이그레이션을 새로 만든다(`backend.md` 6절). 그래서 새 마이그레이션은 이전 리비전의 코드와도 동작해야 한다(열 추가 먼저, 삭제는 다음 릴리즈).
- 0008(#70, 게스트 답 지우기)은 이 규칙의 예외다: 새 코드의 `ON CONFLICT (question_id, user_id)`가 0007 스키마에서 실패한다. 올릴 때는 0008 먼저 → 새 코드, 되돌릴 때는 코드 먼저 → `downgrade 0007`(출시 전에만. 잃는 값은 없다).
  0008이 적용된 뒤 새 리비전으로 트래픽이 넘어가기 전까지(되돌릴 때도 그 사이) 옛 코드의 답 쓰기는 실패한다(무중단 아님, 출시 전이라 허용).
- 되돌린 뒤 고친 릴리즈를 내면, 배포 워크플로의 마지막 단계(`update-traffic --to-latest`)가 트래픽을 새 리비전으로 옮긴다. 손으로 되돌린 뒤 워크플로 없이 다시 배포했다면 직접 실행한다:
  ```bash
  gcloud run services update-traffic retrospect-api --region=asia-northeast3 --to-latest
  ```
  `--to-revisions`로 트래픽을 고정하면 그 뒤 배포한 리비전에 트래픽이 가지 않는다(가정: Cloud Run 문서 기준).
- 데이터: Cloud SQL 시점 복구로 새 인스턴스에 복원한 뒤 확인하고 바꾼다. 데이터 삭제·복구는 대표 승인 사항이다.
- `X-Account`(#755): 올릴 때는 서버 먼저, 웹 나중이다. 웹이 이 헤더를 보내기 시작한 뒤 서버를 이 기능 앞 판으로 되돌려야 하면 **웹을 먼저** 되돌린다. 순서가 바뀌면 사전 요청이 막혀 웹의 쓰기가 모두 실패한다(`contracts/auth.md` "요청한 계정 확인").
- 배포 워크플로 자체를 끄려면 `GCP_PROJECT_ID` 변수를 지운다.

## 예상 월 비용 (2026-12 가격, USD, 트래픽 적음)

| 항목 | 예상 | 근거 |
|---|---|---|
| Cloud SQL `db-g1-small` 서울 (결정 2026-12-01) | 약 $33 + 저장소·백업 $2–4 | 인스턴스 시간 요금(가격 비교 사이트의 MySQL 서울 값, PostgreSQL도 같다고 가정), SSD 10GB |
| 참고: Cloud SQL `db-f1-micro` 서울 | 약 $10 + 저장소·백업 $2–4 | 쓰지 않음 |
| Cloud Run | $0 근처 | 요청 기반 과금, 월 무료 한도(요청 200만, vCPU 180,000초) 안 |
| Secret Manager | 월 약 $0.06(카카오를 넣으면 약 $0.24) | 활성 비밀 버전 6개까지 무료, 넘는 것은 버전·위치마다 월 $0.06(가격표 12-07 확인). 지금 7개, 카카오를 넣으면 10개(`database-url`, `phone-aead-keyset`, `phone-mac-keyset`, 솔라피 3개, `origin-secret`, 카카오 3개, #30) — 각 비밀의 옛 버전은 비활성화가 아니라 destroy해야 무료 |
| Cloud KMS | 약 $0.06 + 사용량 | 키 버전 1개. 시작 때 한 번 푼다 |
| Artifact Registry | $0–1 (가정) | 이미지 정리 정책으로 10개만 |
| Cloud Scheduler | $0 (가정) | 작업 3개까지 무료. 공개일 작업 하나(7b). 무료 한도를 넘으면 작업당 월 약 $0.10(가격표 확인 전) |
| Cloudflare Workers | $0 → 공개일 전 $5 | 무료 하루 10만 요청. 공개일 전 유료 월 $5(월 1,000만 요청 포함, 대표 승인 12-05). Pages·DNS는 무료 |
| **합계** | **약 $36–40, 공개일 전부터 약 $41–45** | |

- 문자 발송(솔라피) 비용은 따로다(ADR 0005).
- 로그·경보 비용은 따로다: `docs/ops/logging.md` "비용"(경보 대략 월 $2, 로그 받기는 무료 한도 안, 가정).
- 새 결제 계정의 무료 크레딧이 있으면 그 안에서 시작할 수 있다.

## 출시 전에 아직 남은 것 (이 절차서 밖)

`backend.md` 9절의 점검 목록 중 서버 코드 변경이 필요한 것. 각각 이슈로 진행한다.

1. 문자 발송기: 코드는 들어왔다(#64, `SMS_SENDER=solapi`). 남은 것은 대표 몫이다(비용, 승인): 솔라피 계정, 발신번호 사전등록, 충전, API 키 발급, 5단계 비밀 등록, 8단계 재배포, 10단계 6번 첫 실제 발송 확인. 그 전까지 운영에서 인증번호 요청이 503이라 문자로 로그인할 수 없다.
2. 운영 풀 값과 Cloud Run 최대 인스턴스: 운영 사양 부하 테스트로 정한다(#65).
3. 요청 크기 상한, IP별 제한, 요청 ID. 요청 ID는 구현됨(`contracts/events-and-logs.md`, #80 PR ①). 클라이언트 보고의 IP별 횟수는 계약 확정(`contracts/client-reports.md`), 구현 예정(#80 PR ②).
4. 만료된 세션·인증번호 정리 작업: 코드는 들어왔다(#284, `python -m app.jobs.cleanup`, 계약 `contracts/cleanup-job.md`). 남은 것은 대표 몫이다: 7c절로 Job과 Scheduler를 만든다.
5. CORS·웹 세션 쿠키·CSRF: 서버 구현됨(#80). 운영은 8절 `WEB_ORIGINS`. API 주소 `api.retrospect.dogu.im` 연결(Cloudflare Worker, 기본 주소 직접 접근 막기)은 `docs/ops/domain.md`, #80 Worker PR.
6. 시즌의 답 보기 응답 크기(#44, `loadtest.md` "후속").
7. 자동 백업 복구 연습 한 번(대표).
