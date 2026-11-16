"""인수 테스트 공용 도우미.

conftest가 아닌 일반 모듈이라 테스트에서 import 해도 conftest가 다시 실행되지 않는다.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid
from datetime import UTC, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import pytest
import tink
from tink import aead, mac, secret_key_access
from tink.proto import common_pb2, hmac_pb2, tink_pb2

__all__ = [
    "AEAD_KEYSET_AAD",
    "KST",
    "MAC_KEYSET_AAD",
    "SERVER_DIR",
    "UTC",
    "Factory",
    "edit_key",
    "encrypt_keyset",
    "hmac_sha256_keyset",
    "keyset_from_templates",
    "keyset_secrets",
    "new_aead_keyset",
    "new_guest_token",
    "new_kek",
    "new_mac_keyset",
    "parse_keyset",
    "primary_key_id",
    "rotate_keyset",
    "run_alembic",
    "tink_prefix",
    "with_prefix",
    "without_key_material",
]

aead.register()
mac.register()

# 계약(ADR 0006): 암호화된 키셋을 풀 때 쓰는 용도별 고정 AAD.
AEAD_KEYSET_AAD = b"retrospect:keyset:phone-aead"
MAC_KEYSET_AAD = b"retrospect:keyset:phone-mac"

SERVER_DIR = Path(__file__).resolve().parents[2]

KST = timezone(timedelta(hours=9))


def run_alembic(database_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    """`server/`에서 `alembic <args>`를 DATABASE_URL=database_url 로 실행한다.

    실패하면 테스트를 실패시킨다.
    """
    env = {**os.environ, "DATABASE_URL": database_url}
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-m", "alembic", *args],
        cwd=SERVER_DIR,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )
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
        self, season: Any, *, position: int = 1, text: str = "올해 가장 고마웠던 순간은?"
    ) -> Any:
        from app.db.models import Question

        return await self._save(Question(season_id=season.id, text=text, position=position))

    async def answer(
        self,
        question: Any,
        *,
        nickname: str = "지니",
        user: Any = None,
        guest_token: str | None = None,
        body: str = "답",
        created_at: datetime | None = None,
    ) -> Any:
        from app.db.models import Answer

        kw: dict[str, Any] = {}
        if created_at is not None:
            kw["created_at"] = created_at
        return await self._save(
            Answer(
                question_id=question.id,
                author_nickname=nickname,
                user_id=user.id if user is not None else None,
                guest_token=guest_token,
                body=body,
                **kw,
            )
        )


def new_guest_token() -> str:
    return f"guest-{uuid.uuid4().hex}"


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
