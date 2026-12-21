"""인수 테스트 공용 픽스처.

이 파일은 `docs/architecture/server-foundation.md` 계약에 있는 공개 API만 쓴다.
구현 내부(`server/app/`의 비공개 구조)를 가정하지 않는다.

- DB가 필요한 테스트는 `TEST_DATABASE_URL`이 없으면 **실패**한다 (조용히 skip 하지 않는다).
- 세션 시작 시 `server/`에서 `alembic upgrade head`, 끝날 때 `alembic downgrade base`.
- 각 테스트가 끝나면 모델의 모든 테이블을 TRUNCATE 해서 다음 테스트는 빈 DB에서 시작한다.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator
from contextlib import ExitStack
from datetime import UTC, datetime
from typing import Any

import pytest
import pytest_asyncio

from tests.acceptance.support import (
    Auth,
    AuthFactory,
    CodeFactory,
    Factory,
    FakeClock,
    RecordingSender,
    SeasonApi,
    SeasonAppFactory,
    create_auth_app,
    new_aead_keyset,
    new_mac_keyset,
    run_alembic,
    truncate_public_tables,
)
from tests.acceptance.support_answers import AnswerApi, AnswerAppFactory
from tests.acceptance.support_client_reports import (
    CONNECTION_IP,
    ReportsApp,
    ReportsFactory,
    SwitchClock,
)
from tests.acceptance.support_delete import DeleteApi, DeleteAppFactory
from tests.acceptance.support_errors import ConsoleSends, patch_console_sender
from tests.acceptance.support_icons import detect_icon_key_generated, set_icon_key_generated
from tests.acceptance.support_kakao import FakeKakao, KakaoAppFactory, KakaoWeb
from tests.acceptance.support_lines import LogsAppFactory
from tests.acceptance.support_snapshot import drop_leftover_snapshots
from tests.acceptance.support_web import ORIGIN, WebApi, WebAppFactory

# 앱 모듈을 import 하기 전에 환경 변수를 채운다. 키셋은 테스트 세션마다 tink로 새로 만든다.
# 평문 키셋이므로 KMS_KEK_URI는 비운다 (ADR 0006: 로컬·테스트 경로).
TEST_PHONE_AEAD_KEYSET = new_aead_keyset()
TEST_PHONE_MAC_KEYSET = new_mac_keyset()
os.environ["PHONE_AEAD_KEYSET"] = TEST_PHONE_AEAD_KEYSET
os.environ["PHONE_MAC_KEYSET"] = TEST_PHONE_MAC_KEYSET
os.environ.pop("KMS_KEK_URI", None)
for _old in ("PHONE_ENC_KEY", "PHONE_HASH_KEY"):
    os.environ.pop(_old, None)
# `SMS_SENDER`(#47)는 개발자 셸 값에 따라 결과가 바뀌지 않도록 비운다(= 발송기 없음).
# 기본 발송기가 필요한 테스트는 monkeypatch로 직접 정한다. 하위 프로세스도 이 환경을 물려받는다.
os.environ.pop("SMS_SENDER", None)
# `WEB_ORIGINS`(#80)도 셸 값에 따라 결과가 바뀌지 않도록 비운다(= 빈 목록). 필요한 테스트가 정한다.
os.environ.pop("WEB_ORIGINS", None)
# `ORIGIN_SECRET`(#80 Worker)도 같다(= 검사 안 함). 값이 남아 있으면 기존 테스트가 모두 404가 된다.
os.environ.pop("ORIGIN_SECRET", None)
# `API_DOCS`(#670)도 같다(= 문서 주소 닫힘). 문서 주소를 여는 테스트는 monkeypatch로 직접 정한다.
os.environ.pop("API_DOCS", None)
# `SOLAPI_*`(#64)도 비운다. 개발자 셸에 실제 솔라피 값이 있으면 `SMS_SENDER=solapi`를 쓰는 테스트가
# 실제 문자를 보낼 수 있다. 솔라피 테스트는 가짜 솔라피만 쓴다(`support_solapi`).
for _solapi in ("SOLAPI_API_KEY", "SOLAPI_API_SECRET", "SOLAPI_SENDER_NUMBER"):
    os.environ.pop(_solapi, None)
# `KAKAO_*`(#30)도 비운다(= 카카오 꺼짐, 경고 없음). 개발자 셸에 실제 카카오 값이 있으면 기본 앱이
# 실제 카카오를 부를 수 있다. 카카오 테스트는 `create_app(kakao_client=<가짜>)`를 쓴다
# (`support_kakao`).
for _kakao in ("KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI"):
    os.environ.pop(_kakao, None)
_TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
if _TEST_DATABASE_URL:
    os.environ["DATABASE_URL"] = _TEST_DATABASE_URL

MISSING_DB_MESSAGE = (
    "TEST_DATABASE_URL 환경 변수가 없습니다. DB 인수 테스트는 실제 PostgreSQL 16이 필요합니다. "
    "예: export TEST_DATABASE_URL=postgresql+asyncpg://postgres@localhost:5432/retrospect_test"
)


# ---------------------------------------------------------------- keysets


@pytest.fixture
def aead_keyset() -> str:
    """테스트마다 새로 만든 평문 AEAD 키셋 JSON."""
    return new_aead_keyset()


@pytest.fixture
def mac_keyset() -> str:
    """테스트마다 새로 만든 평문 MAC 키셋 JSON."""
    return new_mac_keyset()


# ---------------------------------------------------------------- database


@pytest.fixture(scope="session")
def database_url() -> str:
    if not _TEST_DATABASE_URL:
        pytest.fail(MISSING_DB_MESSAGE, pytrace=False)
    return _TEST_DATABASE_URL


@pytest.fixture(scope="session")
def migrated(database_url: str) -> Iterator[str]:
    """스키마를 `alembic upgrade head`로 만들고, 세션 끝에 `downgrade base`."""
    run_alembic(database_url, "upgrade", "head")
    yield database_url
    run_alembic(database_url, "downgrade", "base")


@pytest_asyncio.fixture(scope="session")
async def engine(migrated: str) -> AsyncIterator[Any]:
    from app.config import DatabaseSettings
    from app.db.session import create_engine

    eng = create_engine(migrated, DatabaseSettings())
    # 계약 밖에서 행을 넣는 도우미가 `icon_key`를 직접 쓸지 정한다(생성 열이면 쓰지 않는다).
    set_icon_key_generated(await detect_icon_key_generated(eng))
    # 지난 실행이 남긴 세계 사진 스키마를 지운다(#153, `support_snapshot`).
    await drop_leftover_snapshots(eng)
    yield eng
    await eng.dispose()


@pytest.fixture(scope="session")
def sessionmaker(engine: Any) -> Any:
    from app.db.session import create_sessionmaker

    return create_sessionmaker(engine)


async def truncate_all(engine: Any) -> None:
    from sqlalchemy import text

    # isort: split
    from app.db.base import Base

    preparer = engine.sync_engine.dialect.identifier_preparer
    names = ", ".join(preparer.format_table(t) for t in Base.metadata.sorted_tables)
    if not names:
        return
    async with engine.begin() as conn:
        await conn.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))


@pytest_asyncio.fixture
async def db(engine: Any, sessionmaker: Any) -> AsyncIterator[Any]:
    """빈 DB에서 시작하는 테스트용. sessionmaker를 돌려주고, 끝나면 모든 테이블을 비운다."""
    await truncate_all(engine)
    yield sessionmaker
    await truncate_all(engine)


@pytest_asyncio.fixture
async def session(db: Any) -> AsyncIterator[Any]:
    """제약 위반 확인용 단일 세션. 끝나면 롤백하고 닫는다."""
    s = db()
    try:
        yield s
    finally:
        await s.rollback()
        await s.close()


@pytest.fixture
def make(db: Any) -> Factory:
    return Factory(db)


# ---------------------------------------------------------------- auth (contracts/auth.md)


@pytest_asyncio.fixture
async def auth_db(engine: Any) -> AsyncIterator[Any]:
    """인증 테스트용. `public` 스키마의 모든 테이블을 테스트 전후로 비운다. 엔진을 돌려준다."""
    await truncate_public_tables(engine)
    yield engine
    await truncate_public_tables(engine)


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


@pytest.fixture
def sender() -> RecordingSender:
    return RecordingSender()


@pytest.fixture
def auth_factory(auth_db: Any, clock: FakeClock, sender: RecordingSender) -> Iterator[AuthFactory]:
    """같은 DB를 쓰는 새 `create_app()` 인스턴스를 띄운다(lifespan 포함).

    기본은 공용 시계(`clock`)와 공용 문자 흉내(`sender`).
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_auth(
            *, sms_sender: RecordingSender | None = None, app_clock: FakeClock | None = None
        ) -> Auth:
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            app = create_auth_app(sms_sender=s, clock=c)
            client = stack.enter_context(TestClient(app))
            return Auth(client, c, s)

        yield make_auth


@pytest.fixture
def auth(auth_factory: AuthFactory) -> Auth:
    """`create_app(sms_sender=sender, clock=clock)` 앱 하나."""
    return auth_factory()


# ---------------------------------------------------------------- seasons (contracts/seasons.md)


@pytest.fixture
def season_app_factory(
    auth_db: Any, clock: FakeClock, sender: RecordingSender
) -> Iterator[SeasonAppFactory]:
    """같은 DB를 쓰는 새 `create_app()` 인스턴스(lifespan 포함)를 `SeasonApi`로 감싸 띄운다.

    기본은 공용 시계(`clock`), 공용 문자 흉내(`sender`), `invite_code_factory=None`(기본 생성기).
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(
            *,
            app_clock: Any = None,
            invite_code_factory: CodeFactory | None = None,
            sms_sender: RecordingSender | None = None,
        ) -> SeasonApi:
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            kwargs: dict[str, Any] = {"sms_sender": s, "clock": c}
            if invite_code_factory is not None:
                kwargs["invite_code_factory"] = invite_code_factory
            app = create_auth_app(**kwargs)
            client = stack.enter_context(TestClient(app))
            return SeasonApi(client, c, s)

        yield make_app


@pytest.fixture
def api(season_app_factory: SeasonAppFactory) -> SeasonApi:
    """`create_app(sms_sender=sender, clock=clock)` 앱 하나 (시즌 계약용 도우미)."""
    return season_app_factory()


# ---------------------------------------------------------------- answers (contracts/answers.md)


@pytest.fixture
def answer_app_factory(
    auth_db: Any, clock: FakeClock, sender: RecordingSender
) -> Iterator[AnswerAppFactory]:
    """같은 DB를 쓰는 새 `create_app()` 인스턴스(lifespan 포함)를 `AnswerApi`로 감싸 띄운다.

    기본은 공용 시계(`clock`), 공용 문자 흉내(`sender`).
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(
            *, app_clock: Any = None, sms_sender: RecordingSender | None = None
        ) -> AnswerApi:
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            app = create_auth_app(sms_sender=s, clock=c)
            client = stack.enter_context(TestClient(app))
            return AnswerApi(client, c, s)

        yield make_app


@pytest.fixture
def aapi(answer_app_factory: AnswerAppFactory) -> AnswerApi:
    """`create_app(sms_sender=sender, clock=clock)` 앱 하나 (답 계약용 도우미)."""
    return answer_app_factory()


# ---------------------------------------------------- account delete (contracts/accounts-delete.md)


@pytest.fixture
def delete_app_factory(
    auth_db: Any, clock: FakeClock, sender: RecordingSender
) -> Iterator[DeleteAppFactory]:
    """같은 DB를 쓰는 새 `create_app()` 인스턴스(lifespan 포함)를 `DeleteApi`로 감싸 띄운다.

    기본은 공용 시계(`clock`), 공용 문자 흉내(`sender`).
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(*, app_clock: Any = None, sms_sender: Any = None) -> DeleteApi:
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            app = create_auth_app(sms_sender=s, clock=c)
            client = stack.enter_context(TestClient(app))
            return DeleteApi(client, c, s)

        yield make_app


@pytest.fixture
def dapi(delete_app_factory: DeleteAppFactory) -> DeleteApi:
    """`create_app(sms_sender=sender, clock=clock)` 앱 하나 (계정 삭제 계약용 도우미)."""
    return delete_app_factory()


# ---------------------------------------------------- 문자 발송기 선택 (#47, contracts/auth.md)


@pytest.fixture
def console_sends(monkeypatch: pytest.MonkeyPatch) -> ConsoleSends:
    """`app.sms.ConsoleSender.send`를 바꿔 끼워, 어느 인스턴스로 보낸 것이든 모은다."""
    return patch_console_sender(monkeypatch)


@pytest.fixture
def no_sender_factory(
    auth_db: Any,
    clock: FakeClock,
    monkeypatch: pytest.MonkeyPatch,
    console_sends: ConsoleSends,
) -> Iterator[DeleteAppFactory]:
    """`SMS_SENDER`가 없는 환경에서 `create_app(clock=...)` 앱(= 발송기 없음)을 띄운다.

    같은 DB, 같은 공용 시계(`clock`). 돌려주는 `DeleteApi.sender`는 앱에 넘기지 않은 빈 흉내라
    언제나 비어 있어야 한다. `ConsoleSender`로 보낸 것은 `console_sends`에 모인다.
    """
    from fastapi.testclient import TestClient

    monkeypatch.delenv("SMS_SENDER", raising=False)
    with ExitStack() as stack:

        def make_app(*, app_clock: Any = None) -> DeleteApi:
            c = app_clock if app_clock is not None else clock
            app = create_auth_app(clock=c)
            client = stack.enter_context(TestClient(app))
            return DeleteApi(client, c, RecordingSender())

        yield make_app


@pytest.fixture
def bare(no_sender_factory: DeleteAppFactory) -> DeleteApi:
    """발송기 없음 앱 하나(`SMS_SENDER` 없음, `sms_sender` 안 줌). 공용 `clock`과 DB를 쓴다."""
    return no_sender_factory()


# ---------------------------------------------------- 웹 세션 (#80, contracts/auth.md "웹 세션")


@pytest.fixture
def web_app_factory(
    auth_db: Any, clock: FakeClock, sender: RecordingSender, monkeypatch: pytest.MonkeyPatch
) -> Iterator[WebAppFactory]:
    """`WEB_ORIGINS=origins`로 `create_app()`을 부르고 띄워 `WebApi`로 감싼다(lifespan 포함).

    `origins`가 `None`이면 `WEB_ORIGINS`를 지운다. `origin_secret`이 `None`이면 `ORIGIN_SECRET`을
    지우고(= 검사 안 함), 문자열이면 그 값으로 둔다. 같은 DB, 기본은 공용 시계와 공용 문자 흉내.
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(
            *,
            origins: str | None = ORIGIN,
            app_clock: Any = None,
            sms_sender: Any = None,
            raise_server_exceptions: bool = True,
            origin_secret: str | None = None,
        ) -> WebApi:
            if origins is None:
                monkeypatch.delenv("WEB_ORIGINS", raising=False)
            else:
                monkeypatch.setenv("WEB_ORIGINS", origins)
            if origin_secret is None:
                monkeypatch.delenv("ORIGIN_SECRET", raising=False)
            else:
                monkeypatch.setenv("ORIGIN_SECRET", origin_secret)
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            app = create_auth_app(sms_sender=s, clock=c)
            client = stack.enter_context(
                TestClient(app, raise_server_exceptions=raise_server_exceptions)
            )
            return WebApi(client, c, s)

        yield make_app


@pytest.fixture
def web(web_app_factory: WebAppFactory) -> WebApi:
    """`WEB_ORIGINS=ORIGIN`, `create_app(sms_sender=sender, clock=clock)` 앱 하나."""
    return web_app_factory()


# ---------------------------------------------- 로그·이벤트 (#80, contracts/events-and-logs.md)


@pytest.fixture
def logs_app_factory(
    auth_db: Any, clock: FakeClock, sender: RecordingSender, monkeypatch: pytest.MonkeyPatch
) -> Iterator[LogsAppFactory]:
    """환경 변수(`K_REVISION`, `WEB_ORIGINS`, `ORIGIN_SECRET`)를 정하고 `create_app()`을 띄운다.

    `k_revision`이 `None`이면 `K_REVISION`을 지운다(셸 값에 따라 결과가 바뀌지 않게).
    `setup(app)`은 `TestClient`를 열기 전에 부른다(테스트 전용 라우트 붙이기 등).
    돌려주는 것은 `WebApi`(로그인·시즌·답·삭제 도우미와 `send`).
    같은 DB, 기본은 공용 시계·문자 흉내.
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(
            *,
            k_revision: str | None = None,
            origins: str | None = ORIGIN,
            origin_secret: str | None = None,
            app_clock: Any = None,
            sms_sender: Any = None,
            invite_code_factory: Any = None,
            setup: Any = None,
            raise_server_exceptions: bool = True,
        ) -> WebApi:
            for name, value in (
                ("K_REVISION", k_revision),
                ("WEB_ORIGINS", origins),
                ("ORIGIN_SECRET", origin_secret),
            ):
                if value is None:
                    monkeypatch.delenv(name, raising=False)
                else:
                    monkeypatch.setenv(name, value)
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            kwargs: dict[str, Any] = {"sms_sender": s, "clock": c}
            if invite_code_factory is not None:
                kwargs["invite_code_factory"] = invite_code_factory
            app = create_auth_app(**kwargs)
            if setup is not None:
                setup(app)
            client = stack.enter_context(
                TestClient(app, raise_server_exceptions=raise_server_exceptions)
            )
            return WebApi(client, c, s)

        yield make_app


# ---------------------------------------------- 카카오 로그인 (#30, contracts/auth.md)


@pytest.fixture
def fake_kakao() -> FakeKakao:
    return FakeKakao()


@pytest.fixture
def kakao_app_factory(
    auth_db: Any,
    clock: FakeClock,
    sender: RecordingSender,
    fake_kakao: FakeKakao,
    monkeypatch: pytest.MonkeyPatch,
) -> Iterator[KakaoAppFactory]:
    """`create_app(sms_sender=..., clock=..., kakao_client=<가짜>)`를 띄워 `KakaoWeb`으로 감싼다.

    - `kakao`: 넘길 가짜. 기본은 공용 `fake_kakao`. `kakao_off=True`면 `kakao_client`를 넘기지 않고
      `KAKAO_*`를 지운다(= 카카오 꺼짐). 돌려주는 `KakaoWeb.kakao`는 그래도 가짜다(불리면 안 된다).
    - `origins`, `origin_secret`, `k_revision`: 환경 변수(`None`이면 지운다).
    - `without_sender=True`면 발송기 없음이다. 돌려주는 `sender`는 앱에 넘기지 않은 빈 흉내다.
    같은 DB, 기본은 공용 시계·문자 흉내.
    """
    from fastapi.testclient import TestClient

    with ExitStack() as stack:

        def make_app(
            *,
            kakao: FakeKakao | None = None,
            kakao_off: bool = False,
            origins: str | None = ORIGIN,
            origin_secret: str | None = None,
            k_revision: str | None = None,
            app_clock: Any = None,
            sms_sender: Any = None,
            without_sender: bool = False,
            raise_server_exceptions: bool = True,
        ) -> KakaoWeb:
            for name, value in (
                ("WEB_ORIGINS", origins),
                ("ORIGIN_SECRET", origin_secret),
                ("K_REVISION", k_revision),
            ):
                if value is None:
                    monkeypatch.delenv(name, raising=False)
                else:
                    monkeypatch.setenv(name, value)
            for name in ("KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI"):
                monkeypatch.delenv(name, raising=False)
            fake = kakao if kakao is not None else fake_kakao
            s = sms_sender if sms_sender is not None else sender
            c = app_clock if app_clock is not None else clock
            kwargs: dict[str, Any] = {"clock": c}
            if without_sender:  # 발송기 없음(#47): `sms_sender`를 넘기지 않고 `SMS_SENDER`도 없다
                monkeypatch.delenv("SMS_SENDER", raising=False)
                s = RecordingSender()
            else:
                kwargs["sms_sender"] = s
            if not kakao_off:
                kwargs["kakao_client"] = fake
            app = create_auth_app(**kwargs)
            client = stack.enter_context(
                TestClient(app, raise_server_exceptions=raise_server_exceptions)
            )
            return KakaoWeb(client, c, s, fake)

        yield make_app


@pytest.fixture
def kweb(kakao_app_factory: KakaoAppFactory) -> KakaoWeb:
    """`WEB_ORIGINS=ORIGIN`, `create_app(sms_sender, clock, kakao_client=fake_kakao)` 앱 하나."""
    return kakao_app_factory()


# ---------------------------------------------- 클라이언트 보고 (#80, contracts/client-reports.md)

REPORTS_T0 = datetime(2031, 3, 14, 1, 0, 10, tzinfo=UTC)


@pytest.fixture
def reports_factory(monkeypatch: pytest.MonkeyPatch) -> Iterator[ReportsFactory]:
    """`WEB_ORIGINS`, `ORIGIN_SECRET`을 정하고 `create_app(clock=...)`을 띄운다(lifespan 포함).

    DB를 쓰지 않는 엔드포인트라 DB 픽스처에 기대지 않는다. `unready=True`면 `DATABASE_URL`을
    지운 채 띄운다(= 준비 안 됨). 테스트 클라이언트의 연결 주소는 기본 `CONNECTION_IP`이고,
    `client_host`로 바꾼다(예: TestClient 기본값 `"testclient"`, 계약 C-80h).
    기본 시계는 `SwitchClock(REPORTS_T0)`(앱마다 새것).
    """
    from fastapi.testclient import TestClient

    with ExitStack() as outer:

        def make_app(
            *,
            origins: str | None = ORIGIN,
            origin_secret: str | None = None,
            app_clock: SwitchClock | None = None,
            unready: bool = False,
            raise_server_exceptions: bool = True,
            client_host: str = CONNECTION_IP,
        ) -> ReportsApp:
            for name, value in (("WEB_ORIGINS", origins), ("ORIGIN_SECRET", origin_secret)):
                if value is None:
                    monkeypatch.delenv(name, raising=False)
                else:
                    monkeypatch.setenv(name, value)
            if unready:
                monkeypatch.delenv("DATABASE_URL", raising=False)
            c = app_clock if app_clock is not None else SwitchClock(REPORTS_T0)
            app = create_auth_app(clock=c)
            stack = ExitStack()
            outer.callback(stack.close)
            client = stack.enter_context(
                TestClient(
                    app,
                    raise_server_exceptions=raise_server_exceptions,
                    client=(client_host, 50000),
                )
            )
            return ReportsApp(app, client, c, stack)

        yield make_app


@pytest.fixture
def reports(reports_factory: ReportsFactory) -> ReportsApp:
    """`WEB_ORIGINS=ORIGIN`, `ORIGIN_SECRET` 없음, `create_app(clock=SwitchClock(REPORTS_T0))`."""
    return reports_factory()
