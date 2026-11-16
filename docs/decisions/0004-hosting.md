# 0004. 호스팅: API는 Cloud Run(서울), 웹은 Cloudflare

- 상태: 결정
- 날짜: 2026-11-15
- 결정한 사람: 대표

## 맥락

사용자는 한국에 있다. 서버와 DB는 가까이 있어야 한다. 국내 문자 발송 규제가 국외 접근을 막는 방향이라 서버는 국내에 두는 편이 안전하다. 대표는 Cloudflare 또는 Cloud Run을 선호한다.

## 선택지

1. API를 Cloudflare Python Workers로 — 엣지 배포는 매력적이지만 런타임이 Pyodide(WebAssembly)라 스레드 등이 동작하지 않고, DB 연결은 Hyperdrive의 트랜잭션 풀링을 전제로 해야 한다. 일반 FastAPI + SQLAlchemy 서버를 그대로 올리기 어렵다.
2. API를 Cloud Run 서울(asia-northeast3)로 — 일반 컨테이너, 요청 없으면 0대로 축소, 사용량 과금. Cloud SQL 서울과 같은 리전.
3. Fly.io / Railway / Render — 서울 리전이 없다.

## 결정

- API: Cloud Run, `asia-northeast3`(서울). 컨테이너 이미지는 표준 Dockerfile.
- DB: Cloud SQL for PostgreSQL, 서울. MVP는 가장 작은 공유 코어 인스턴스로 시작 (SLA 비대상이라는 점 감수), 트래픽이 생기면 전용 코어로 올린다.
- 예약 작업(공개일 처리, 알림 문자): 같은 코드베이스의 CLI(`python -m app.jobs.reveal`)를 Cloud Run Jobs로 실행, Cloud Scheduler가 주기적으로 트리거. 작업 자체는 멱등.
- 웹(SvelteKit): Cloudflare (Pages/Workers) + 도메인·DNS도 Cloudflare.
- 비밀값: Secret Manager → 환경 변수. 코드는 환경 변수만 읽는다.

## 결과

- 서버·DB 코드는 GCP 전용 API를 쓰지 않는다. 다른 곳으로 옮길 때 바뀌는 건 배포 설정뿐.
- 웹과 API의 도메인이 다르므로 CORS와 쿠키/토큰 정책을 아키텍처 문서에 명시한다.

> 2026-11-16: KMS는 ADR 0006에 따라 Tink KMS 클라이언트를 통해서만 쓴다 (`app/security/keys.py` 한 곳).
