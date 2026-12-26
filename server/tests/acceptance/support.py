"""인수 테스트 공용 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import importlib
import io
import json
import logging
import os
import re
import secrets
import subprocess
import threading
import traceback
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx
import pytest
import tink
from alembic.config import CommandLine, Config
from alembic.util import CommandError
from tink import aead, mac, secret_key_access
from tink.proto import common_pb2, hmac_pb2, tink_pb2

__all__ = [
    "AEAD_KEYSET_AAD",
    "ANSWER_PHASES",
    "AUTH_T0",
    "CONTRIBUTE_DEADLINES",
    "DETAIL_QUESTION_KEYS",
    "DISPLAY_INVITE_CODE",
    "INVITE_ALPHABET",
    "INVITE_SEASON_KEYS",
    "JOINED_SEASON_ITEM_KEYS",
    "KST",
    "MAC_KEYSET_AAD",
    "MAX_PAGES",
    "OWNED_SEASON_ITEM_KEYS",
    "PAST_INTERVALS",
    "PAST_SEASON_AFTER",
    "QUESTION_KEYS",
    "QUESTION_SETS",
    "SEASON_DETAIL_KEYS",
    "SEASON_STAGES",
    "SERVER_DIR",
    "UTC",
    "ZONES",
    "ZONE_RANK",
    "Auth",
    "AuthFactory",
    "CodeFactory",
    "Factory",
    "FakeClock",
    "RecordingSender",
    "SeasonApi",
    "SeasonAppFactory",
    "alembic_command",
    "assert_invite_season",
    "assert_joined_season_item",
    "assert_owned_season_item",
    "assert_page_cursor",
    "assert_questions_shape",
    "assert_season_detail",
    "assert_season_list_item",
    "count_rows",
    "create_auth_app",
    "dashed",
    "distinct_hex",
    "dump_database",
    "e164",
    "edit_key",
    "encrypt_keyset",
    "extract_code",
    "hmac_sha256_keyset",
    "instant",
    "intl",
    "invite_codes",
    "keyset_from_templates",
    "keyset_secrets",
    "new_aead_keyset",
    "new_kek",
    "new_mac_keyset",
    "new_phone",
    "parse_keyset",
    "phone_leak_forms",
    "primary_key_id",
    "query_string",
    "random_invite_code",
    "rotate_keyset",
    "run_alembic",
    "run_concurrently",
    "season_body",
    "season_detail_part",
    "tables_renamed",
    "tink_prefix",
    "truncate_public_tables",
    "with_prefix",
    "without_key_material",
    "wrong_code",
]

aead.register()
mac.register()

# 계약(ADR 0006): 암호화된 키셋을 풀 때 쓰는 용도별 고정 AAD.
AEAD_KEYSET_AAD = b"retrospect:keyset:phone-aead"
MAC_KEYSET_AAD = b"retrospect:keyset:phone-mac"

SERVER_DIR = Path(__file__).resolve().parents[2]

KST = timezone(timedelta(hours=9))


# `migrations/env.py`는 접속 문자열을 os.environ["DATABASE_URL"]에서 읽는다. 같은 프로세스에서
# 부르는 동안 환경 변수를 바꿨다가 되돌리므로 한 번에 하나만 돌린다.
_ALEMBIC_LOCK = threading.Lock()

# 예전 별도 프로세스 실행(`subprocess.run(timeout=120)`)과 같은 제한 시간.
ALEMBIC_TIMEOUT_SECONDS = 120.0

# 제한 시간을 넘긴 실행 스레드. 파이썬 스레드는 밖에서 죽일 수 없으므로 남아서 계속 돈다.
# 그 스레드는 끝날 때 DATABASE_URL을 되돌리므로, 뒤에 부른 실행의 환경 변수를 덮어쓸 수 있다.
# 그래서 이 스레드가 살아 있는 동안에는 다음 실행을 바로 실패시킨다.
_stuck_thread: threading.Thread | None = None


def _alembic_config(stdout: io.StringIO) -> Config:
    """`alembic.ini`의 [alembic] 설정 중 필요한 것만 옮긴 파일 없는 Config.

    파일 이름이 있으면 env.py가 `logging.config.fileConfig`를 불러 루트 로거의 핸들러
    (pytest의 로그 수집 포함)를 갈아 끼운다. 파일 없는 Config면 env.py가 그 줄을 건너뛴다.

    `prepend_sys_path`는 옮기지 않는다. 옮기면 `ScriptDirectory.from_config`가 부를 때마다
    `sys.path` 앞에 "."을 더해 호출 수만큼 늘어난다. 테스트 프로세스는 `server/`에서 돌고
    `app`이 이미 import돼 있으므로 필요 없다.
    """
    ini = Config(str(SERVER_DIR / "alembic.ini"))
    cfg = Config(stdout=stdout)
    for key in ("script_location", "path_separator"):
        value = ini.get_main_option(key)
        if value is not None:
            cfg.set_main_option(key, value)
    return cfg


def _alembic_in_thread(database_url: str, args: tuple[str, ...]) -> tuple[int, str, str]:
    """alembic 명령줄과 같은 해석으로 `args`를 실행하고 (종료 코드, stdout, stderr)를 돌려준다.

    성공과 실패의 판정(0인지 아닌지)은 별도 프로세스의 `python -m alembic`과 같다. 종료 코드
    값과 출력 위치는 명령줄과 다를 수 있다.
    - 성공: 0. 명령이 찍는 출력(`heads` 등)은 stdout. 명령줄과 같다.
    - `CommandError`: 1, stderr에 `FAILED: <메시지>`. 명령줄은 종료 코드 255이고 `FAILED:`
      줄을 stdout에 쓰며, stderr에 `ERROR [alembic.util.messaging] <메시지>` 줄을 더 쓴다.
    - 그 밖의 예외(마이그레이션이 올린 오류 등): 1, stderr에 traceback 전체. 명령줄도 1과
      traceback(stderr)이다.
    - alembic 로거(INFO)의 출력은 stderr. `alembic.ini`의 로깅 설정과 같은 형식.

    테스트는 종료 코드가 0인지 아닌지와 stdout + stderr 합본만 보므로 이 차이는 판정에 영향이
    없다. 종료 코드 값이나 출력 위치를 확인하는 테스트를 새로 쓴다면 이 차이를 고려한다.
    """
    stdout, stderr = io.StringIO(), io.StringIO()
    cli = CommandLine(prog="alembic")
    try:
        options = cli.parser.parse_args(list(args))
    except SystemExit:  # argparse 오류. alembic CLI도 종료 코드 2로 끝난다.
        return 2, "", f"alembic: bad arguments {args}\n"
    cfg = _alembic_config(stdout)
    cfg.cmd_opts = options
    fn, positional, kwarg = options.cmd

    handler = logging.StreamHandler(stderr)
    handler.setFormatter(logging.Formatter("%(levelname)-5.5s [%(name)s] %(message)s"))
    alembic_logger = logging.getLogger("alembic")
    old_level = alembic_logger.level
    alembic_logger.addHandler(handler)
    alembic_logger.setLevel(logging.INFO)
    old_url = os.environ.get("DATABASE_URL")
    os.environ["DATABASE_URL"] = database_url
    code = 0
    try:
        fn(
            cfg,
            *[getattr(options, k, None) for k in positional],
            **{k: getattr(options, k, None) for k in kwarg},
        )
    except CommandError as exc:
        code = 1
        stderr.write(f"FAILED: {exc}\n")
    except Exception:
        code = 1
        stderr.write(traceback.format_exc())
    finally:
        if old_url is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = old_url
        alembic_logger.removeHandler(handler)
        alembic_logger.setLevel(old_level)
    return code, stdout.getvalue(), stderr.getvalue()


def alembic_command(database_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    """`alembic <args>`를 DATABASE_URL=database_url 로 **같은 프로세스에서** 실행한다(#152).

    실패해도 테스트를 멈추지 않는다. 결과는 별도 프로세스 실행과 같은 꼴(종료 코드, stdout,
    stderr)이다. env.py가 `asyncio.run`을 부르므로, 이벤트 루프가 도는 테스트 안에서도 부를 수
    있게 새 스레드에서 실행하고 끝날 때까지 기다린다.

    `ALEMBIC_TIMEOUT_SECONDS`를 넘기면 테스트를 실패시킨다(예전 `subprocess.run`의
    `TimeoutExpired`처럼 테스트가 멈추지 않고 끝난다). 한계: 스레드는 죽일 수 없어 데몬
    스레드로 남아 계속 돈다(DB 연결과 잠금도 그 스레드가 끝날 때까지 남는다). 그 스레드가
    살아 있는 동안 이 프로세스의 다음 alembic 실행은 바로 실패한다. 프로세스가 끝날 때 데몬
    스레드는 기다리지 않고 버려진다.
    """
    global _stuck_thread
    with _ALEMBIC_LOCK:
        if _stuck_thread is not None and _stuck_thread.is_alive():
            pytest.fail(
                f"alembic {' '.join(args)}: 앞서 제한 시간을 넘긴 alembic 실행이 아직 돌고 있다"
            )
        box: list[tuple[int, str, str]] = []
        worker = threading.Thread(
            target=lambda: box.append(_alembic_in_thread(database_url, args)),
            name="alembic-in-process",
            daemon=True,
        )
        worker.start()
        worker.join(ALEMBIC_TIMEOUT_SECONDS)
        if worker.is_alive():
            _stuck_thread = worker
            pytest.fail(
                f"alembic {' '.join(args)}: {ALEMBIC_TIMEOUT_SECONDS:g}초 안에 끝나지 않았다"
            )
    if not box:  # _alembic_in_thread는 예외를 잡아 돌려주므로 여기 오지 않는다.
        pytest.fail(f"alembic {' '.join(args)}: 실행 스레드가 결과 없이 끝났다")
    code, out, err = box[0]
    return subprocess.CompletedProcess(["alembic", *args], code, out, err)


def run_alembic(database_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    """`server/`에서 `alembic <args>`를 DATABASE_URL=database_url 로 실행한다.

    실패하면 테스트를 실패시킨다.
    """
    result = alembic_command(database_url, *args)
    if result.returncode != 0:
        pytest.fail(
            f"alembic {' '.join(args)} 실패 (exit {result.returncode})\n"
            f"--- stdout ---\n{result.stdout}\n--- stderr ---\n{result.stderr}"
        )
    return result


class Factory:
    """계약에 있는 모델 필드만으로 행을 만든다. 각 호출은 자기 세션에서 커밋한다."""

    def __init__(self, sessionmaker: Any) -> None:
        self.sessionmaker = sessionmaker

    async def _save(self, obj: Any) -> Any:
        async with self.sessionmaker() as s:
            s.add(obj)
            await s.commit()
            await s.refresh(obj)
        return obj

    async def user(self, **kw: Any) -> Any:
        from app.db.models import User

        return await self._save(User(**kw))

    async def season(
        self,
        owner: Any = None,
        *,
        reveal_at: datetime | None = None,
        title: str = "2026 크리스마스 회고",
        **kw: Any,
    ) -> Any:
        from app.db.models import Season

        if owner is None:
            owner = await self.user()
        kw.setdefault("theme", "올해의 나")
        return await self._save(
            Season(
                owner_user_id=owner.id,
                title=title,
                reveal_at=reveal_at or datetime(2026, 12, 25, 0, 0, tzinfo=KST),
                **kw,
            )
        )

    async def question(
        self,
        season: Any,
        *,
        position: int = 1,
        text: str = "올해 가장 고마웠던 순간은?",
        **kw: Any,
    ) -> Any:
        from app.db.models import Question

        return await self._save(Question(season_id=season.id, text=text, position=position, **kw))

    async def answer(
        self,
        question: Any,
        *,
        nickname: str = "지니",
        user: Any = None,
        body: str = "답",
        created_at: datetime | None = None,
    ) -> Any:
        """답 행. `user`를 주지 않으면 새 계정을 만들어 그 계정의 답으로 넣는다.

        `Answer.user_id`는 NOT NULL이다(server-foundation, #70). 답이 있는 계정은 닉네임과 아이콘이
        있다(answers 계약 #76 2a): 새 계정은 겹치지 않는 닉네임과 아이콘을 가진다.
        """
        from app.db.models import Answer

        # isort: split
        from tests.acceptance.support_icons import fresh_icon, icon_columns

        if user is None:
            nick = f"답{uuid.uuid4().hex[:12]}"
            user = await self.user(nickname=nick, nickname_key=nick, **icon_columns(fresh_icon()))
        kw: dict[str, Any] = {}
        if created_at is not None:
            kw["created_at"] = created_at
        return await self._save(
            Answer(
                question_id=question.id,
                author_nickname=nickname,
                user_id=user.id,
                body=body,
                **kw,
            )
        )


# -------------------------------------------- Tink 키셋 (tink 공개 API로 직접 만든다)


def _new_handle(template: Any) -> tink.KeysetHandle:
    return tink.new_keyset_handle(template)


def new_aead_keyset() -> str:
    """평문 Tink JSON AEAD 키셋 (AES-256-GCM)."""
    handle = _new_handle(aead.aead_key_templates.AES256_GCM)
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def new_mac_keyset() -> str:
    """평문 Tink JSON MAC 키셋 (HMAC-SHA256, 256비트 태그)."""
    handle = _new_handle(mac.mac_key_templates.HMAC_SHA256_256BITTAG)
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def parse_keyset(keyset_json: str) -> tink.KeysetHandle:
    return tink.json_proto_keyset_format.parse(keyset_json, secret_key_access.TOKEN)


def new_kek() -> aead.Aead:
    """KMS 대신 쓰는 로컬 Tink AEAD (키셋 암호화 키)."""
    return _new_handle(aead.aead_key_templates.AES256_GCM).primitive(aead.Aead)


def encrypt_keyset(keyset_json: str, kek: aead.Aead, associated_data: bytes) -> str:
    return tink.json_proto_keyset_format.serialize_encrypted(
        parse_keyset(keyset_json), kek, associated_data
    )


def primary_key_id(keyset_json: str) -> int:
    return parse_keyset(keyset_json).keyset_info().primary_key_id


def tink_prefix(keyset_json: str) -> bytes:
    """Tink 출력 prefix: 버전 0x01 + primary 키 id(빅엔디언 4바이트)."""
    return b"\x01" + primary_key_id(keyset_json).to_bytes(4, "big")


def rotate_keyset(keyset_json: str, template: Any) -> str:
    """키셋에 같은 종류의 새 키를 추가하고 그 키를 primary로 승격한 키셋.

    tink-py에는 KeysetManager 같은 공개 키셋 편집 API가 없어서, tink가 공개하는
    `tink.proto.tink_pb2.Keyset` 메시지와 `tink.proto_keyset_format`으로 합친다.
    옛 키는 ENABLED 그대로 남는다.
    """
    old = tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(parse_keyset(keyset_json), secret_key_access.TOKEN)
    )
    old_ids = {k.key_id for k in old.key}
    while True:
        new = tink_pb2.Keyset.FromString(
            tink.proto_keyset_format.serialize(_new_handle(template), secret_key_access.TOKEN)
        )
        if new.primary_key_id not in old_ids:
            break
    old.key.extend(new.key)
    old.primary_key_id = new.primary_key_id
    handle = tink.proto_keyset_format.parse(old.SerializeToString(), secret_key_access.TOKEN)
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def with_prefix(template: Any, prefix_type: Any) -> Any:
    """같은 키 템플릿에서 출력 prefix 타입만 바꾼 것 (`tink_pb2.RAW` 등)."""
    out = tink_pb2.KeyTemplate()
    out.CopyFrom(template)
    out.output_prefix_type = prefix_type
    return out


def keyset_from_templates(primary: Any, *others: Any) -> str:
    """첫 템플릿의 키를 primary로, 나머지 템플릿의 키는 ENABLED 보조 키로 담은 평문 키셋.

    tink-py에 공개 키셋 편집 API가 없어 `tink.proto`로 합친다 (계약에서 허용).
    """
    merged = tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(_new_handle(primary), secret_key_access.TOKEN)
    )
    for template in others:
        ids = {k.key_id for k in merged.key}
        while True:
            extra = tink_pb2.Keyset.FromString(
                tink.proto_keyset_format.serialize(_new_handle(template), secret_key_access.TOKEN)
            )
            if extra.primary_key_id not in ids:
                break
        merged.key.extend(extra.key)
    handle = tink.proto_keyset_format.parse(merged.SerializeToString(), secret_key_access.TOKEN)
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def keyset_secrets(keyset_json: str) -> list[str]:
    """오류 메시지·repr에 나오면 안 되는 문자열들 (키 재료 base64, 암호화 키셋 본문)."""
    data = json.loads(keyset_json)
    secrets = [k["keyData"]["value"] for k in data.get("key", [])]
    if "encryptedKeyset" in data:
        secrets.append(data["encryptedKeyset"])
    # 너무 짧은 조각은 우연히 겹칠 수 있으니 16자 이상만 확인한다.
    return [x for x in secrets if len(x) >= 16]


def edit_key(
    keyset_json: str,
    index: int,
    *,
    status: str | None = None,
    key_material_type: str | None = None,
) -> str:
    """키셋 JSON의 `index`번째 키의 상태(`"DISABLED"` 등)나 키 재료 타입(`"REMOTE"` 등)만 바꾼다.

    tink JSON 키셋 형식의 필드 이름(`status`, `keyData.keyMaterialType`)을 그대로 고친다.
    tink 자체는 이렇게 바꾼 키셋도 읽는다(테스트 작성 시 확인).
    """
    data = json.loads(keyset_json)
    key = data["key"][index]
    if status is not None:
        key["status"] = status
    if key_material_type is not None:
        key["keyData"]["keyMaterialType"] = key_material_type
    return json.dumps(data)


def _hmac_sha256_key(key_size: int, key_id: int) -> tink_pb2.Keyset.Key:
    hmac_key = hmac_pb2.HmacKey(
        version=0,
        params=hmac_pb2.HmacParams(hash=common_pb2.SHA256, tag_size=32),
        key_value=os.urandom(key_size),
    )
    return tink_pb2.Keyset.Key(
        key_data=tink_pb2.KeyData(
            type_url="type.googleapis.com/google.crypto.tink.HmacKey",
            value=hmac_key.SerializeToString(),
            key_material_type=tink_pb2.KeyData.SYMMETRIC,
        ),
        status=tink_pb2.ENABLED,
        key_id=key_id,
        output_prefix_type=tink_pb2.TINK,
    )


def hmac_sha256_keyset(primary_key_size: int, *other_key_sizes: int) -> str:
    """HMAC-SHA256, 태그 32바이트, TINK prefix 키로 된 평문 MAC 키셋. 키 길이(바이트)만 고른다.

    tink 템플릿은 키 길이 32바이트만 만들므로 `tink.proto`로 직접 만든다 (계약에서 허용).
    """
    sizes = (primary_key_size, *other_key_sizes)
    keys = [_hmac_sha256_key(size, 1000 + i) for i, size in enumerate(sizes)]
    keyset = tink_pb2.Keyset(primary_key_id=keys[0].key_id, key=keys)
    handle = tink.proto_keyset_format.parse(keyset.SerializeToString(), secret_key_access.TOKEN)
    return tink.json_proto_keyset_format.serialize(handle, secret_key_access.TOKEN)


def without_key_material(keyset_json: str, index: int, how: str, *, status: str) -> str:
    """`index`번째 키의 키 재료를 없앤 키셋 JSON. 상태도 `status`로 바꾼다.

    how: `"empty-value"`(keyData.value를 빈 문자열로) 또는 `"no-key-data"`(keyData 필드 삭제).
    """
    data = json.loads(keyset_json)
    key = data["key"][index]
    key["status"] = status
    if how == "empty-value":
        key["keyData"]["value"] = ""
    elif how == "no-key-data":
        del key["keyData"]
    else:
        raise AssertionError(how)
    return json.dumps(data)


# ------------------------------------------- 인증 계약(contracts/auth.md)용 도우미

# 가짜 시계의 시작 시각. 실제 시각과 멀리 떨어뜨려, 구현이 `clock` 대신 벽시계나 DB `now()`를 쓰면
# 시간 규칙 테스트가 깨지게 한다. 마이크로초는 0이라 경계 계산이 정확하다.
AUTH_T0 = datetime(2031, 3, 14, 1, 0, 0, tzinfo=UTC)

_SIX_DIGITS = re.compile(r"(?<![0-9])[0-9]{6}(?![0-9])")
_used_phones: set[str] = set()


class FakeClock:
    """`create_app(clock=...)`에 넘기는 조작 가능한 시계. 실제 sleep 없이 시간을 움직인다."""

    def __init__(self, start: datetime = AUTH_T0) -> None:
        self.now = start

    def __call__(self) -> datetime:
        return self.now

    def set(self, when: datetime) -> datetime:
        self.now = when
        return when

    def advance(self, delta: timedelta) -> datetime:
        self.now = self.now + delta
        return self.now


class RecordingSender:
    """`SmsSender`를 흉내 낸다. 보낸 `(to_e164, text)`를 순서대로 쌓는다.

    여러 스레드에서 불려도 안전하다.
    """

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []
        self._lock = threading.Lock()

    async def send(self, to_e164: str, text: str) -> None:
        with self._lock:
            self.sent.append((to_e164, text))

    def texts_to(self, to_e164: str) -> list[str]:
        with self._lock:
            return [text for to, text in self.sent if to == to_e164]

    def codes(self) -> list[str]:
        with self._lock:
            return [extract_code(text) for _, text in self.sent]


def extract_code(text: str) -> str:
    """문자 본문에서 인증번호를 꺼낸다. 본문에 독립된 6자리 숫자열이 정확히 하나 있다고 본다."""
    found = _SIX_DIGITS.findall(text)
    assert len(found) == 1, f"문자 본문에 6자리 숫자가 정확히 하나여야 한다: {len(found)}개"
    code: str = found[0]
    return code


def wrong_code(code: str, k: int = 1) -> str:
    """`code`와 다른, 형식이 맞는(ASCII 숫자 6자리) 인증번호.

    k가 다르면 서로도 다르다(1 <= k < 10**6).
    """
    assert 1 <= k < 1_000_000
    return f"{(int(code) + k) % 1_000_000:06d}"


def new_phone() -> str:
    """이 테스트 세션에서 처음 쓰는 무작위 휴대폰 번호. 국내 형식 `010XXXXXXXX`.

    실행마다 다른 번호를 써서, 누출 검사에서 우연히 겹치는 일을 피한다.
    """
    from app.security.phone import normalize_phone

    while True:
        subscriber = str(secrets.choice("23456789")) + "".join(
            secrets.choice("0123456789") for _ in range(7)
        )
        national = "010" + subscriber
        if national in _used_phones:
            continue
        try:
            normalize_phone(national)
        except ValueError:
            continue
        _used_phones.add(national)
        return national


def dashed(national: str) -> str:
    """`01012345678` -> `010-1234-5678`"""
    return f"{national[:3]}-{national[3:7]}-{national[7:]}"


def intl(national: str) -> str:
    """`01012345678` -> `+82 10 1234 5678`"""
    return f"+82 {national[1:3]} {national[3:7]} {national[7:]}"


def e164(national: str) -> str:
    """`01012345678` -> `+821012345678`"""
    return "+82" + national[1:]


def phone_leak_forms(national: str) -> list[str]:
    """응답·로그·DB에 나오면 안 되는 번호 원문의 여러 형식."""
    e = e164(national)
    return [e, e.removeprefix("+"), national, national[1:], dashed(national), intl(national)]


def create_auth_app(**kwargs: Any) -> Any:
    """`app.main.create_app(**kwargs)`.

    계약에 있는 이름이지만 구현 전에는 모듈에 없으므로, mypy가 import 단계에서 막지 않도록
    `importlib`로 가져온다. 이름이 없으면 여기서 AttributeError로 실패한다.
    """
    module = importlib.import_module("app.main")
    return module.create_app(**kwargs)


class Auth:
    """앱 인스턴스 하나에 대한 `/auth/*` 호출 도우미. 받은 모든 응답을 `history`에 남긴다."""

    def __init__(self, client: Any, clock: FakeClock, sender: RecordingSender) -> None:
        self.client = client
        self.clock = clock
        self.sender = sender
        self.history: list[httpx.Response] = []
        self._lock = threading.Lock()

    def _keep(self, response: httpx.Response) -> httpx.Response:
        with self._lock:
            self.history.append(response)
        return response

    def request(self, phone: object) -> httpx.Response:
        return self._keep(self.client.post("/auth/otp/request", json={"phone": phone}))

    def verify(self, phone: object, code: object) -> httpx.Response:
        return self._keep(self.client.post("/auth/otp/verify", json={"phone": phone, "code": code}))

    def post_raw(self, path: str, content: bytes) -> httpx.Response:
        return self._keep(
            self.client.post(path, content=content, headers={"Content-Type": "application/json"})
        )

    def post_json(self, path: str, body: object) -> httpx.Response:
        return self._keep(self.client.post(path, json=body))

    def me(self, token: str | None = None, *, authorization: str | None = None) -> httpx.Response:
        return self._keep(self.client.get("/auth/me", headers=_auth_headers(token, authorization)))

    def logout(
        self, token: str | None = None, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.post("/auth/logout", headers=_auth_headers(token, authorization))
        )

    def issue(self, phone: str) -> str:
        """인증번호를 요청해 202를 확인하고, 그 번호로 새로 온 문자 하나에서 인증번호를 꺼낸다."""
        from app.security.phone import normalize_phone

        to = normalize_phone(phone)
        before = len(self.sender.texts_to(to))
        r = self.request(phone)
        assert r.status_code == 202, r.text
        texts = self.sender.texts_to(to)
        assert len(texts) == before + 1, "수락된 요청마다 문자는 정확히 한 번"
        return extract_code(texts[-1])

    def login(self, phone: str) -> dict[str, Any]:
        code = self.issue(phone)
        r = self.verify(phone, code)
        assert r.status_code == 200, r.text
        body: dict[str, Any] = r.json()
        return body


AuthFactory = Callable[..., Auth]
"""`auth_factory` 픽스처의 타입: `(*, sms_sender=None, app_clock=None) -> Auth`."""


def _auth_headers(token: str | None, authorization: str | None) -> dict[str, str]:
    if authorization is not None:
        return {"Authorization": authorization}
    if token is not None:
        return {"Authorization": f"Bearer {token}"}
    return {}


def run_concurrently[T](calls: list[Callable[[], T]]) -> list[T]:
    """모든 호출을 각자 스레드에서 같은 순간(Barrier)에 시작한다."""
    barrier = threading.Barrier(len(calls))

    def start(fn: Callable[[], T]) -> T:
        barrier.wait(timeout=30)
        return fn()

    with ThreadPoolExecutor(max_workers=len(calls)) as pool:
        futures = [pool.submit(start, fn) for fn in calls]
        return [f.result(timeout=120) for f in futures]


async def truncate_public_tables(engine: Any) -> None:
    """`public` 스키마의 모든 테이블(`alembic_version` 제외)을 비운다.

    인증 구현이 어떤 테이블을 만들지 계약에 없으므로 모델 메타데이터가 아니라 DB 카탈로그로 찾는다.
    """
    from sqlalchemy import text

    async with engine.begin() as conn:
        names = (
            await conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                )
            )
        ).scalars()
        preparer = engine.sync_engine.dialect.identifier_preparer
        quoted = ", ".join(preparer.quote(n) for n in names)
        if quoted:
            await conn.execute(text(f"TRUNCATE {quoted} RESTART IDENTITY CASCADE"))


async def dump_database(engine: Any) -> tuple[str, list[bytes]]:
    """`public` 스키마 모든 테이블의 모든 행.

    돌려주는 것: 행 전체를 `::text`로 바꾼 텍스트, bytea 열의 원래 바이트 목록.
    두 값은 행의 물리 순서에 기대지 않는다(#520). 행 텍스트 줄과 bytea 목록은 정렬해서 돌려준다.
    정렬은 개수를 바꾸지 않는다. 그래서 같은 값이 하나 늘거나 줄어도 `==` 비교가 다르다고 본다.
    """
    from sqlalchemy import text

    preparer = engine.sync_engine.dialect.identifier_preparer
    rows_text: list[str] = []
    raw: list[bytes] = []
    async with engine.connect() as conn:
        tables = list(
            (
                await conn.execute(
                    text(
                        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' "
                        "ORDER BY tablename"
                    )
                )
            ).scalars()
        )
        for table in tables:
            q = preparer.quote(table)
            result = await conn.execute(text(f"SELECT CAST(t AS text) FROM {q} AS t"))  # noqa: S608
            rows_text.extend(f"{table}: {row}" for row in result.scalars())
        columns = (
            await conn.execute(
                text(
                    "SELECT table_name, column_name FROM information_schema.columns "
                    "WHERE table_schema = 'public' AND data_type = 'bytea' "
                    "ORDER BY table_name, column_name"
                )
            )
        ).all()
        for table, column in columns:
            result = await conn.execute(
                text(f"SELECT {preparer.quote(column)} FROM {preparer.quote(table)}")  # noqa: S608
            )
            raw.extend(bytes(v) for v in result.scalars() if v is not None)
    return "\n".join(sorted(rows_text)), sorted(raw)


# 이 프로세스에서 `distinct_hex`가 이미 내준 값. 병렬 워커는 프로세스와 DB가 따로라 겹쳐도 된다.
_issued_hex: set[str] = set()


def distinct_hex(n_chars: int) -> str:
    """무작위 소문자 hex `n_chars`자. 이 프로세스에서 이미 내준 값은 다시 내주지 않는다(#510).

    짧은 무작위 꼬리표로 한 테스트 안에서 닉네임을 여럿 만들면 생일 충돌로 `nickname_key` 유일
    제약에 걸릴 수 있다. 이 함수는 만들 때부터 겹치지 않게 한다. 값의 순서는 무작위로 남는다.
    """
    while True:
        value = secrets.token_hex((n_chars + 1) // 2)[:n_chars]
        if value not in _issued_hex:
            _issued_hex.add(value)
            return value


# ------------------------------------------- 시즌 계약(contracts/seasons.md)용 도우미

# 계약: 초대 코드 글자 집합(Crockford Base32). `I`, `L`, `O`, `U`가 없다.
INVITE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def invite_codes() -> Any:
    """`app.invite_codes` 모듈.

    구현 전에는 모듈이 없으므로 mypy가 import 단계에서 막지 않도록 `importlib`로 가져온다.
    """
    return importlib.import_module("app.invite_codes")


def random_invite_code() -> str:
    """테스트가 직접 만드는 정규형 초대 코드(앱 구현과 독립)."""
    return "".join(secrets.choice(INVITE_ALPHABET) for _ in range(8))


class CodeFactory:
    """`create_app(invite_code_factory=...)`에 넘기는 흉내. 정해 둔 코드를 순서대로 돌려준다.

    목록을 다 쓰면 `then`이 있으면 그것을 부르고, 없으면 AssertionError(너무 많이 불렸다).
    여러 스레드에서 불려도 안전하다.
    """

    def __init__(self, codes: list[str] | None = None, then: Callable[[], str] | None = None):
        self.codes = list(codes or [])
        self.then = then
        self.calls = 0
        self.returned: list[str] = []
        self._lock = threading.Lock()

    def __call__(self) -> str:
        with self._lock:
            self.calls += 1
            if self.codes:
                code = self.codes.pop(0)
            elif self.then is not None:
                code = self.then()
            else:
                raise AssertionError("invite_code_factory가 정해 둔 횟수보다 많이 불렸다")
            self.returned.append(code)
            return code


class SeasonApi(Auth):
    """앱 인스턴스 하나에 대한 `/auth/*`, `/seasons`, `/invites/*` 호출 도우미."""

    def login_user(self, phone: str | None = None) -> tuple[str, str]:
        """새 번호(또는 주어진 번호)로 로그인해 (token, user_id)를 돌려준다."""
        body = self.login(phone or new_phone())
        return body["token"], body["user"]["id"]

    def create_season(
        self, token: str | None, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        r = self._keep(
            self.client.post("/seasons", json=body, headers=_auth_headers(token, authorization))
        )
        if r.status_code == 201 and isinstance(body, dict):
            made = r.json()["season"]
            _remember_deadline(
                made["id"], body.get("contribute_closes_at"), instant(made["reveal_at"])
            )
        return r

    def create_raw(
        self, token: str | None, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(self.client.post("/seasons", content=content, headers=headers))

    def list_seasons(
        self,
        token: str | None,
        *,
        authorization: str | None = None,
        limit: str | int | None = None,
        cursor: str | None = None,
        query: str | None = None,
    ) -> httpx.Response:
        """`GET /seasons`. `query`를 주면 쿼리 문자열을 그대로(인코딩한 채로) 붙인다."""
        url = "/seasons" + query_string(query, limit=limit, cursor=cursor)
        return self._keep(self.client.get(url, headers=_auth_headers(token, authorization)))

    def seasons_page(
        self, token: str, *, limit: str | int | None = None, cursor: str | None = None
    ) -> dict[str, Any]:
        """`GET /seasons` 한 페이지. 200과 모양(`seasons`, `next_cursor`)을 확인한다."""
        r = self.list_seasons(token, limit=limit, cursor=cursor)
        assert r.status_code == 200, r.text
        body: dict[str, Any] = r.json()
        assert set(body) == {"seasons", "next_cursor"}, sorted(body)
        assert isinstance(body["seasons"], list)
        for s in body["seasons"]:
            assert_season_list_item(s)
        assert_page_cursor(body["next_cursor"], body["seasons"])
        if limit is not None:
            assert len(body["seasons"]) <= int(limit)
        return body

    def seasons_all(self, token: str, *, limit: str | int | None = None) -> list[dict[str, Any]]:
        """`next_cursor`를 따라 끝까지 받은 내 시즌 전부. 같은 시즌이 두 번 오면 실패한다.

        #257: 답한 시즌 항목(`JoinedSeasonItem`)에는 `id`가 없어 `invite_code`로 같은 시즌을 가린다.
        """
        out: list[dict[str, Any]] = []
        cursor: str | None = None
        for _ in range(MAX_PAGES):
            body = self.seasons_page(token, limit=limit, cursor=cursor)
            out.extend(body["seasons"])
            cursor = body["next_cursor"]
            if cursor is None:
                codes = [s["invite_code"] for s in out]
                assert len(codes) == len(set(codes)), "이어 받는 중 같은 시즌이 두 번 왔다"
                return out
        raise AssertionError(f"{MAX_PAGES} 페이지를 넘어도 next_cursor가 끝나지 않는다")

    def get_season(
        self, token: str | None, season_id: str, *, authorization: str | None = None
    ) -> httpx.Response:
        return self._keep(
            self.client.get(f"/seasons/{season_id}", headers=_auth_headers(token, authorization))
        )

    # ------------------------------------------------ 시즌 설정(#172)

    def season_options(self, *, headers: dict[str, str] | None = None) -> httpx.Response:
        """`GET /season-options`."""
        return self._keep(self.client.get("/season-options", headers=headers or {}))

    def put_reveal_at(
        self, token: str | None, season_id: str, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        """`PUT /seasons/{season_id}/reveal-at`."""
        return self._keep(
            self.client.put(
                f"/seasons/{season_id}/reveal-at",
                json=body,
                headers=_auth_headers(token, authorization),
            )
        )

    def put_reveal_at_raw(
        self, token: str | None, season_id: str, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.put(f"/seasons/{season_id}/reveal-at", content=content, headers=headers)
        )

    def put_contribute_closes_at(
        self, token: str | None, season_id: str, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        """`PUT /seasons/{season_id}/contribute-closes-at` (#737)."""
        r = self._keep(
            self.client.put(
                f"/seasons/{season_id}/contribute-closes-at",
                json=body,
                headers=_auth_headers(token, authorization),
            )
        )
        if r.status_code == 200 and isinstance(body, dict):
            _remember_deadline(
                season_id,
                body["contribute_closes_at"],
                instant(r.json()["season"]["reveal_at"]),
            )
        return r

    def put_contribute_closes_at_raw(
        self, token: str | None, season_id: str, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.put(
                f"/seasons/{season_id}/contribute-closes-at", content=content, headers=headers
            )
        )

    def put_visibility(
        self, token: str | None, season_id: str, body: object, *, authorization: str | None = None
    ) -> httpx.Response:
        """`PUT /seasons/{season_id}/visibility`."""
        return self._keep(
            self.client.put(
                f"/seasons/{season_id}/visibility",
                json=body,
                headers=_auth_headers(token, authorization),
            )
        )

    def put_visibility_raw(
        self, token: str | None, season_id: str, content: bytes, *, authorization: str | None = None
    ) -> httpx.Response:
        headers = {"Content-Type": "application/json", **_auth_headers(token, authorization)}
        return self._keep(
            self.client.put(f"/seasons/{season_id}/visibility", content=content, headers=headers)
        )

    def invite(self, code: str, *, headers: dict[str, str] | None = None) -> httpx.Response:
        """`GET /invites/{code}`. `code`는 경로 조각 그대로(퍼센트 인코딩 포함) 보낸다."""
        return self._keep(self.client.get(f"/invites/{code}", headers=headers or {}))


# 이어 받기 도우미가 멈추는 상한(무한 커서 방지). 테스트 데이터는 이보다 훨씬 적다.
MAX_PAGES = 2000


def query_string(raw: str | None, **params: str | int | None) -> str:
    """쿼리 문자열. `raw`가 있으면 그대로, 없으면 `None`이 아닌 값을 퍼센트 인코딩해 붙인다.

    공백은 `%20`, `+`는 `%2B`로 보낸다(서버가 받는 값이 보낸 글자 그대로가 되게).
    """
    if raw is not None:
        return "?" + raw if raw else ""
    parts = [
        f"{quote(k, safe='')}={quote(str(v), safe='')}" for k, v in params.items() if v is not None
    ]
    return "?" + "&".join(parts) if parts else ""


def assert_page_cursor(next_cursor: object, items: list[Any]) -> None:
    """`next_cursor`는 `null`이거나 길이 1~200 문자열. 빈 페이지 뒤에는 남은 항목이 없다."""
    if next_cursor is None:
        return
    assert isinstance(next_cursor, str), next_cursor
    assert 1 <= len(next_cursor) <= 200, len(next_cursor)
    assert items, "빈 페이지인데 next_cursor가 있다"


SeasonAppFactory = Callable[..., SeasonApi]
"""`season_app_factory` 픽스처의 타입.

`(*, app_clock=None, invite_code_factory=None, sms_sender=None) -> SeasonApi`.
"""


class tables_renamed:
    """`public`의 모든 테이블(alembic_version 제외) 이름을 잠시 바꿔 요청 중 DB 오류를 일으킨다."""

    def __init__(self, engine: Any) -> None:
        self.engine = engine
        self.names: list[str] = []

    async def __aenter__(self) -> None:
        from sqlalchemy import text

        preparer = self.engine.sync_engine.dialect.identifier_preparer
        async with self.engine.begin() as conn:
            self.names = list(
                (
                    await conn.execute(
                        text(
                            "SELECT tablename FROM pg_tables "
                            "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
                        )
                    )
                ).scalars()
            )
            for n in self.names:
                await conn.execute(
                    text(f"ALTER TABLE {preparer.quote(n)} RENAME TO {preparer.quote(n + '__off')}")
                )

    async def __aexit__(self, *exc: object) -> None:
        from sqlalchemy import text

        preparer = self.engine.sync_engine.dialect.identifier_preparer
        async with self.engine.begin() as conn:
            for n in self.names:
                await conn.execute(
                    text(f"ALTER TABLE {preparer.quote(n + '__off')} RENAME TO {preparer.quote(n)}")
                )


DISPLAY_INVITE_CODE = re.compile(f"^[{INVITE_ALPHABET}]{{4}}-[{INVITE_ALPHABET}]{{4}}$")

# 계약 "시즌 상세 (`SeasonDetail`)", "초대 화면 시즌 (`InviteSeason`)": 키는 정확히 이것뿐이다.
SEASON_DETAIL_KEYS = frozenset(
    {
        "id",
        "title",
        "theme",
        "object_type",
        "visibility",
        "question_set",
        "reveal_at",
        "contribute_closes_at",
        "past_season_at",
        "created_at",
        "invite_code",
        "questions",
        # #280 "`SeasonDetail`·`InviteSeason`에 더하는 것"
        "closed",
        "others_answered",
    }
)
# 계약 seasons `SeasonDetail.question_set`(#172): 저장할 수 있는 값 네 가지.
QUESTION_SETS = ("year_end", "n_day_challenge", "relationship", "custom")
# 계약 seasons "경계와 오류"(#172): 지난 시즌 전환 시각 = reveal_at + 전환 간격(#330, 만든 직후
# 1,209,600초). 마이크로초까지 같은 시각이다. 보태기 마감은 아래 `expected_closes_at`(#737).
PAST_SEASON_AFTER = timedelta(seconds=1_209_600)
# 계약 seasons "초대 화면 시즌 (`InviteSeason`)": 키는 정확히 이것뿐이다. `owner_nickname`은 #99.
INVITE_SEASON_KEYS = frozenset(
    {
        "invite_code",
        "title",
        "theme",
        "object_type",
        "reveal_at",
        "questions",
        "people_count",
        "owner_nickname",
        "closed",  # #280
        "stage",  # #293
    }
)
# 계약 seasons "SeasonDetail"/"InviteSeason" 질문 항목 + answers "seasons 계약에 더하는 것":
# 질문 항목 키는 정확히 {"id", "position", "text", "answer_phase", "zone"}(#295 `zone`).
QUESTION_KEYS = frozenset({"id", "position", "text", "answer_phase", "zone"})
# #280: `SeasonDetail.questions` 항목에는 `archived`, `has_answers`를 더한다(일곱 키).
# #737: `added_by_nickname`(str | null)을 더해 여덟 키다(seasons 계약 "`SeasonDetail`에 더하는 것").
# `InviteSeason` 질문 항목은 다섯 키다.
DETAIL_QUESTION_KEYS = QUESTION_KEYS | {"archived", "has_answers", "added_by_nickname"}
# 질문 항목에서 bool이 아닌 더한 키(#737). 나머지 더한 키(`archived`, `has_answers`)는 bool이다.
NULLABLE_TEXT_QUESTION_KEYS = frozenset({"added_by_nickname"})
ANSWER_PHASES = ("before_reveal", "after_reveal")
# 계약 seasons "질문 구역과 순서 (#295)" "구역 값": 세 값과 구역 순위.
ZONES = ("past", "present", "future")
ZONE_RANK = {"past": 0, "present": 1, "future": 2}
# 계약 seasons "지난 시즌 전환 간격 (#330)": 시즌마다 전환 간격이 있다(기본 14일).
# `PUT /seasons/{id}/past-season-at`으로 간격을 바꾼 테스트는 여기에 시즌 id → 간격을 적는다.
# 적지 않은 시즌은 기본 14일이다. `assert_season_detail`이 `past_season_at`을 이 값으로 확인한다.
PAST_INTERVALS: dict[str, timedelta] = {}
# 계약 seasons "보태기 마감 정하기 (#737)": 시즌 주인이 정한 마감(시즌 id → 시각). 여기에 없는
# 시즌은 정하지 않은 시즌이다(공개 때까지). `SeasonApi.create_season`과 `put_contribute_closes_at`이
# 성공할 때 보낸 값으로 적는다. 응답의 `contribute_closes_at`으로 적지 않는다(틀린 응답을 기대값으로
# 삼지 않게). 여러 요청을 동시에 보내는 테스트는 적은 순서가 잠금 순서와 다를 수 있으니
# `assert_season_detail`을 쓰지 않고 직접 판정한다.
CONTRIBUTE_DEADLINES: dict[str, datetime] = {}


def instant(value: object) -> datetime:
    """응답의 시각 문자열을 aware datetime으로. UTC 오프셋이 있어야 한다."""
    assert isinstance(value, str), value
    parsed = datetime.fromisoformat(value)
    assert parsed.utcoffset() is not None, f"UTC 오프셋이 없다: {value}"
    return parsed


def expected_closes_at(season_id: str, reveal_at: datetime) -> datetime:
    """계약의 보태기 마감: 정하지 않았으면 `reveal_at`, 정했으면 정한 시각과 이른 것."""
    deadline = CONTRIBUTE_DEADLINES.get(season_id)
    return reveal_at if deadline is None else min(deadline, reveal_at)


def _remember_deadline(season_id: str, sent: object, reveal_at: datetime) -> None:
    """성공한 요청이 보낸 마감을 적는다. `null`과 `reveal_at`과 같은 시각은 "공개 때까지"다."""
    if sent is None or instant(sent) == reveal_at:
        CONTRIBUTE_DEADLINES.pop(season_id, None)
    else:
        CONTRIBUTE_DEADLINES[season_id] = instant(sent)


def assert_questions_shape(
    questions: object,
    *,
    after_reveal_text_may_be_null: bool = False,
    keys: frozenset[str] = QUESTION_KEYS,
) -> list[dict[str, Any]]:
    """질문 항목 모양. `SeasonDetail`의 `text`는 늘 글이다.

    `InviteSeason`(#137)은 공개 전에 `"after_reveal"` 질문의 `text`가 `null`이다.
    `"before_reveal"` 질문의 `text`는 언제나 글이다. 언제 `null`인지는 시각을 아는 테스트가 본다.
    """
    assert isinstance(questions, list), questions
    for q in questions:
        assert isinstance(q, dict), q
        assert set(q) == keys, q
        for flag in keys - QUESTION_KEYS - NULLABLE_TEXT_QUESTION_KEYS:
            assert type(q[flag]) is bool, q
        for name in keys & NULLABLE_TEXT_QUESTION_KEYS:
            # #737: 보탠 사람의 지금 닉네임 또는 null. 빈 문자열은 닉네임이 될 수 없다.
            assert q[name] is None or (isinstance(q[name], str) and q[name]), q
        uuid.UUID(q["id"])
        assert type(q["position"]) is int, q
        assert q["answer_phase"] in ANSWER_PHASES, q
        # #295: 공개 전 질문의 구역은 늘 세 값 중 하나다. 공개 뒤 질문의 구역(❓Q-295a)은
        # 여기서 정하지 않는다(`test_*q295a*`가 본다).
        if q["answer_phase"] == "before_reveal":
            assert q["zone"] in ZONES, q
        else:
            assert q["zone"] is None or q["zone"] in ZONES, q
        if after_reveal_text_may_be_null and q["answer_phase"] == "after_reveal":
            assert q["text"] is None or isinstance(q["text"], str), q
        else:
            assert isinstance(q["text"], str), q
    positions = [q["position"] for q in questions]
    assert positions == sorted(positions), "질문은 position 오름차순"
    # #295 position 불변식 2: 공개 전 질문은 position 순으로 구역 순위가 줄지 않는다.
    ranks = [ZONE_RANK[q["zone"]] for q in questions if q["answer_phase"] == "before_reveal"]
    assert ranks == sorted(ranks), "공개 전 질문은 구역별로 묶여 나온다"
    return questions


def assert_season_detail(season: object) -> dict[str, Any]:
    """`SeasonDetail` 모양(키 집합과 타입)을 확인하고 돌려준다."""
    assert isinstance(season, dict), season
    assert set(season) == SEASON_DETAIL_KEYS, sorted(season)
    assert str(uuid.UUID(season["id"])) == season["id"]
    assert isinstance(season["title"], str)
    assert season["theme"] is None or isinstance(season["theme"], str)
    assert season["object_type"] == "tree"
    # 저장된 값. 이 API로는 "private"·"link"만 생긴다(생성 테스트가 따로 확인한다, #172).
    assert season["visibility"] in ("private", "link", "public"), season["visibility"]
    assert season["question_set"] in QUESTION_SETS, season["question_set"]
    reveal = instant(season["reveal_at"])
    # #737: 보태기 마감 = 정한 시각과 reveal_at 중 이른 것, 정하지 않았으면 reveal_at.
    closes = expected_closes_at(season["id"], reveal)
    assert instant(season["contribute_closes_at"]) == closes, (closes, season)
    # #330: past_season_at = reveal_at + 그 시즌의 전환 간격(바꾸지 않은 시즌은 14일).
    interval = PAST_INTERVALS.get(season["id"], PAST_SEASON_AFTER)
    assert instant(season["past_season_at"]) == reveal + interval, (interval, season)
    instant(season["created_at"])
    assert isinstance(season["invite_code"], str)
    assert DISPLAY_INVITE_CODE.fullmatch(season["invite_code"]), season["invite_code"]
    assert_questions_shape(season["questions"], keys=DETAIL_QUESTION_KEYS)
    assert type(season["closed"]) is bool, season
    assert type(season["others_answered"]) is bool, season
    return season


# 계약 seasons "`GET /seasons`"(#257): 목록 항목은 두 모양이다. 키는 정확히 이것뿐이다.
SEASON_STAGES = ("before_reveal", "revealed", "past")
OWNED_SEASON_ITEM_KEYS = SEASON_DETAIL_KEYS | frozenset({"is_owner", "stage"})
# #322: `closed`를 더해 일곱 개(seasons 계약 "`closed`(#322, `JoinedSeasonItem`)").
JOINED_SEASON_ITEM_KEYS = frozenset(
    {"invite_code", "title", "object_type", "reveal_at", "stage", "closed", "is_owner"}
)


def season_detail_part(item: dict[str, Any]) -> dict[str, Any]:
    """`OwnedSeasonItem`에서 `SeasonDetail` 키만 남긴 것(`GET /seasons/{id}`와 비교할 때)."""
    return {k: v for k, v in item.items() if k in SEASON_DETAIL_KEYS}


def assert_owned_season_item(item: object) -> dict[str, Any]:
    """`OwnedSeasonItem`: `SeasonDetail` 키 모두 + `is_owner: true` + `stage`. 키는 이것뿐."""
    assert isinstance(item, dict), item
    assert set(item) == OWNED_SEASON_ITEM_KEYS, sorted(item)
    assert item["is_owner"] is True, item
    assert item["stage"] in SEASON_STAGES, item["stage"]
    assert_season_detail(season_detail_part(item))
    return item


def assert_joined_season_item(item: object) -> dict[str, Any]:
    """`JoinedSeasonItem`(#257, #322): 키는 정확히 일곱 개.

    `closed`는 bool, `is_owner`는 `false`.
    """
    assert isinstance(item, dict), item
    assert set(item) == JOINED_SEASON_ITEM_KEYS, sorted(item)
    assert isinstance(item["invite_code"], str)
    assert DISPLAY_INVITE_CODE.fullmatch(item["invite_code"]), item["invite_code"]
    assert isinstance(item["title"], str)
    assert item["object_type"] == "tree"
    instant(item["reveal_at"])
    assert item["stage"] in SEASON_STAGES, item["stage"]
    assert type(item["closed"]) is bool, item
    assert item["is_owner"] is False, item
    return item


def assert_season_list_item(item: object) -> dict[str, Any]:
    """`GET /seasons` 항목 하나. `is_owner`로 두 모양을 가른다(계약이 정한 구분 값)."""
    assert isinstance(item, dict), item
    assert type(item.get("is_owner")) is bool, item
    if item["is_owner"]:
        return assert_owned_season_item(item)
    return assert_joined_season_item(item)


def assert_invite_season(season: object) -> dict[str, Any]:
    """`InviteSeason` 모양(키 집합과 타입)을 확인하고 돌려준다."""
    assert isinstance(season, dict), season
    assert set(season) == INVITE_SEASON_KEYS, sorted(season)
    assert isinstance(season["invite_code"], str)
    assert DISPLAY_INVITE_CODE.fullmatch(season["invite_code"]), season["invite_code"]
    assert isinstance(season["title"], str)
    assert season["theme"] is None or isinstance(season["theme"], str)
    assert season["object_type"] == "tree"
    instant(season["reveal_at"])
    assert_questions_shape(season["questions"], after_reveal_text_may_be_null=True)
    assert type(season["closed"]) is bool, season
    assert season["stage"] in SEASON_STAGES, season["stage"]
    assert type(season["people_count"]) is int and season["people_count"] >= 0, season
    # #99: 주인의 지금 닉네임 또는 null. 빈 문자열은 계약상 닉네임이 될 수 없다.
    owner_nickname = season["owner_nickname"]
    assert owner_nickname is None or (isinstance(owner_nickname, str) and owner_nickname), season
    return season


def season_body(clock: Callable[[], datetime], **overrides: Any) -> dict[str, Any]:
    """`POST /seasons`의 정상 요청 본문. 공개일은 시계 기준 30일 뒤."""
    body: dict[str, Any] = {
        "title": "2031 봄 회고",
        "theme": "올해의 나",
        "questions": ["지난 계절에 가장 고마웠던 순간은?", "오늘 나를 웃게 한 것은?"],
        "reveal_at": (clock() + timedelta(days=30)).isoformat(),
    }
    body.update(overrides)
    return body


async def count_rows(engine: Any, model: Any) -> int:
    from sqlalchemy import text

    table = engine.sync_engine.dialect.identifier_preparer.quote(model.__table__.name)
    async with engine.connect() as conn:
        return int((await conn.execute(text(f"SELECT count(*) FROM {table}"))).scalar_one())  # noqa: S608
