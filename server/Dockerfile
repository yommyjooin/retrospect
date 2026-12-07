# Cloud Run용 API 서버 이미지 (ADR 0004). 런타임은 ADR 0002의 Python 3.12.
# 빌드: server/ 에서 `docker build -t retrospect-server .`

# ---------- build: 잠금 파일대로 의존성 설치 ----------
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim AS build

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./

# ---------- runtime ----------
FROM python:3.12-slim-bookworm AS runtime

RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app

WORKDIR /app
COPY --from=build --chown=app:app /app /app

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

USER 10001:10001
EXPOSE 8080

# 로컬·CI용 헬스체크(curl 없이 표준 라이브러리로). Cloud Run은 Docker HEALTHCHECK를 쓰지 않으므로
# 운영 헬스체크는 Cloud Run 시작·활성 프로브로 따로 건다(docs/ops/deploy.md).
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import os, urllib.request; urllib.request.urlopen(f\"http://127.0.0.1:{os.environ.get('PORT', '8080')}/health\", timeout=2)"]

# Cloud Run이 PORT를 넣어준다. 마이그레이션은 이미지 시작 때 돌리지 않는다(별도 Job으로).
# 접근 로그는 끈다: 줄에 실제 경로(초대 코드)가 들어간다. 요청 로그는 앱이 JSON 한 줄로 남긴다
# (contracts/events-and-logs.md, docs/ops/logging.md). 앱도 uvicorn.access를 막는다(이중 안전).
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --no-access-log"]
