"""FastAPI 앱.

DB 엔진은 lifespan에서 만들지만 접속은 하지 않는다. 접속은 요청 시점에 시도한다.
DB 실패 응답과 로그에는 접속 문자열이나 예외 메시지를 넣지 않는다 (예외 종류 이름만).
"""

from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from app.db.session import create_engine

logger = logging.getLogger(__name__)

DB_CHECK_TIMEOUT_SECONDS = 5.0


def _engine_from_env() -> AsyncEngine | None:
    url = os.environ.get("DATABASE_URL")
    if not url:
        logger.warning("DATABASE_URL is not set; database features are unavailable")
        return None
    try:
        return create_engine(url)
    except Exception as exc:  # 잘못된 URL이어도 앱은 뜬다
        logger.warning("invalid DATABASE_URL (%s)", type(exc).__name__)
        return None


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    engine = _engine_from_env()
    app.state.engine = engine
    try:
        yield
    finally:
        if engine is not None:
            await engine.dispose()


app = FastAPI(title="Retrospect API", lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/db")
async def health_db(request: Request) -> JSONResponse:
    engine: AsyncEngine | None = getattr(request.app.state, "engine", None)
    if engine is not None:
        try:
            async with asyncio.timeout(DB_CHECK_TIMEOUT_SECONDS), engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
        except Exception as exc:  # 어떤 실패든 같은 503
            logger.warning("database health check failed (%s)", type(exc).__name__)
        else:
            return JSONResponse({"database": "ok"})
    return JSONResponse({"database": "unavailable"}, status_code=503)
