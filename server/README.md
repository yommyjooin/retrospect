# Retrospect API 서버

Python 3.12 + FastAPI + SQLAlchemy 2 (async) + PostgreSQL 16. 모듈 계약은
[`docs/architecture/server-foundation.md`](../docs/architecture/server-foundation.md), 구조는
[`docs/architecture/overview.md`](../docs/architecture/overview.md).

## 준비

```bash
cd server
uv sync                      # 의존성 설치 (CI는 uv sync --locked)
cp .env.example .env         # 값 채우기. 키 생성법은 파일 안 주석 참고
```

PostgreSQL 16이 필요하다. Docker라면:

```bash
docker run -d --name retrospect-pg -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16
createdb -h localhost -U postgres retrospect
createdb -h localhost -U postgres retrospect_test
```

## 로컬 실행

앱은 `.env` 파일을 직접 읽지 않는다. 환경 변수로 넣는다.

```bash
set -a; source .env; set +a
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8080
curl localhost:8080/health      # {"status":"ok"}
curl localhost:8080/health/db   # {"database":"ok"} 또는 503 {"database":"unavailable"}
```

## 검사와 테스트

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy

export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test
uv run pytest                     # 인수 + 단위 (실제 DB, mock 없음)
uv run pytest tests/acceptance    # 인수 테스트만 (수정 금지: docs/engineering/testing.md)

# 마이그레이션 왕복
DATABASE_URL=$TEST_DATABASE_URL uv run alembic upgrade head
DATABASE_URL=$TEST_DATABASE_URL uv run alembic downgrade base
```

pytest는 테스트 DB에 마이그레이션을 올렸다가 끝에 `downgrade base`로 내린다. 개발 DB를 쓰지 않는다.

## 마이그레이션 만들기

```bash
DATABASE_URL=$TEST_DATABASE_URL uv run alembic upgrade head
DATABASE_URL=$TEST_DATABASE_URL uv run alembic revision --autogenerate --rev-id 0002 -m "설명"
```

생성된 파일은 꼭 읽고 고친다. `downgrade()`도 반드시 동작해야 한다.

## 컨테이너

```bash
docker build -t retrospect-server .
docker run --rm -p 8080:8080 --env-file .env retrospect-server
```

비루트 사용자로 `uvicorn app.main:app --port ${PORT:-8080}`을 실행한다. 이미지 시작 시
마이그레이션은 돌리지 않는다.

## 규칙 (요약)

- 공개일 전 남의 답 본문은 SQL 조회 단계에서부터 빠진다 (`app/services/answers.py`).
- 번호 원문, 인증번호, 답 본문은 로그·예외 메시지에 넣지 않는다. 번호는 `mask_phone`으로만.
- 실제 문자 발송 구현(솔라피)은 비용이 드는 설정이라 대표 승인 후 추가한다.
