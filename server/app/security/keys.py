"""번호 암호화·조회 해시용 Tink 키셋 로딩 (ADR 0006).

- AEAD 키셋(AES-256-GCM)으로 `users.phone_enc`를 암호화한다. AAD로 행(`user_id`)에 묶는다.
- MAC 키셋(HMAC-SHA256, 32바이트 태그)으로 `users.phone_hash`를 만든다. 같은 키셋으로
  인증번호 저장용 MAC(`otps.code_tag`)도 만든다. 입력에 용도 접두어를 붙여 번호 해시와 분리한다.
- `KMS_KEK_URI`가 있으면 두 키셋은 KMS 키(KEK)로 암호화된 키셋이다.
  KMS 접근 코드는 이 파일에만 둔다.

예외 메시지에 키셋 내용·번호를 넣지 않고, 원인 예외를 연결하지 않는다(`__cause__`,
`__context__` 모두 None). 그래서 tink 예외를 잡은 `except` 블록 밖에서 `ValueError`를 올린다.

로컬·테스트 키셋 생성: ``python -m app.security.keys generate``
"""

from __future__ import annotations

import json
import sys
from collections.abc import Callable
from typing import Final
from uuid import UUID

import tink
from tink import aead, mac, secret_key_access
from tink.proto import aes_gcm_pb2, common_pb2, hmac_pb2, tink_pb2

from app.config import Settings

aead.register()
mac.register()

AEAD_KEYSET_AAD: Final = b"retrospect:keyset:phone-aead"
MAC_KEYSET_AAD: Final = b"retrospect:keyset:phone-mac"
PHONE_ENC_AAD_PREFIX: Final = b"retrospect:users.phone_enc:"
OTP_TAG_PREFIX: Final = b"retrospect:otps.code_tag:"
_KAKAO_HASH_PREFIX: Final = b"retrospect:users.kakao_hash:"
_MIN_KAKAO_USER_ID: Final = 1
_MAX_KAKAO_USER_ID: Final = 2**63 - 1

_AES_GCM_TYPE_URL: Final = "type.googleapis.com/google.crypto.tink.AesGcmKey"
_HMAC_TYPE_URL: Final = "type.googleapis.com/google.crypto.tink.HmacKey"
_AES_GCM_KEY_BYTES: Final = 32
_HMAC_TAG_BYTES: Final = 32
_HMAC_MIN_KEY_BYTES: Final = 32

_GCP_KMS_PREFIX: Final = "gcp-kms://"


def _attempt[T](fn: Callable[[], T]) -> T | None:
    """`fn()`의 결과, 실패하면 None. 원인 예외는 버린다(키셋 조각이 실려 있을 수 있다)."""
    try:
        return fn()
    except Exception:  # tink, protobuf, json 오류를 모두 같은 설정 오류로 본다
        return None


def _aes256_gcm_ok(key: tink_pb2.Keyset.Key) -> bool:
    if key.key_data.type_url != _AES_GCM_TYPE_URL:
        return False
    parsed = aes_gcm_pb2.AesGcmKey.FromString(key.key_data.value)
    return len(parsed.key_value) == _AES_GCM_KEY_BYTES


def _hmac_sha256_ok(key: tink_pb2.Keyset.Key) -> bool:
    if key.key_data.type_url != _HMAC_TYPE_URL:
        return False
    parsed = hmac_pb2.HmacKey.FromString(key.key_data.value)
    return (
        parsed.params.hash == common_pb2.SHA256
        and parsed.params.tag_size == _HMAC_TAG_BYTES
        and len(parsed.key_value) >= _HMAC_MIN_KEY_BYTES
    )


def _is_destroyed_without_material(key: tink_pb2.Keyset.Key) -> bool:
    """키 재료(keyData.value)가 없는 DESTROYED 키. 다시 쓸 수 없으므로 형식을 따지지 않는다."""
    return key.status == tink_pb2.DESTROYED and not key.key_data.value


def _every_key_allowed(
    handle: tink.KeysetHandle, key_ok: Callable[[tink_pb2.Keyset.Key], bool]
) -> bool:
    """키셋 안의 모든 키(primary가 아니어도, 비활성이어도)가 허용 형식이고 TINK prefix인지.

    예외: 키 재료가 없는 DESTROYED 키는 검사하지 않는다. 재료가 남은 DESTROYED 키는 검사한다.
    """
    keyset = tink_pb2.Keyset.FromString(
        tink.proto_keyset_format.serialize(handle, secret_key_access.TOKEN)
    )
    if not keyset.key:
        return False
    return all(
        _is_destroyed_without_material(key)
        or (
            key.output_prefix_type == tink_pb2.TINK
            and key.key_data.key_material_type == tink_pb2.KeyData.SYMMETRIC
            and key_ok(key)
        )
        for key in keyset.key
    )


def _read_handle(keyset_json: str, kek: aead.Aead | None, keyset_aad: bytes) -> tink.KeysetHandle:
    if kek is None:
        return tink.json_proto_keyset_format.parse(keyset_json, secret_key_access.TOKEN)
    return tink.json_proto_keyset_format.parse_encrypted(keyset_json, kek, keyset_aad)


def _load_aead(keyset_json: str, kek: aead.Aead | None) -> aead.Aead | None:
    def load() -> aead.Aead | None:
        handle = _read_handle(keyset_json, kek, AEAD_KEYSET_AAD)
        if not _every_key_allowed(handle, _aes256_gcm_ok):
            return None
        return handle.primitive(aead.Aead)

    return _attempt(load)


def _load_mac(keyset_json: str, kek: aead.Aead | None) -> mac.Mac | None:
    def load() -> mac.Mac | None:
        handle = _read_handle(keyset_json, kek, MAC_KEYSET_AAD)
        if not _every_key_allowed(handle, _hmac_sha256_ok):
            return None
        return handle.primitive(mac.Mac)

    return _attempt(load)


def _kek_from_kms(uri: str) -> aead.Aead | None:
    """운영 경로: Tink의 KMS 클라이언트로 KEK를 얻는다. 실패하면 None.

    GCP KMS 클라이언트는 `tink[gcpkms]` extra가 필요하므로 여기서만 지연 import 한다.
    """
    if not uri.startswith(_GCP_KMS_PREFIX):
        return None

    def connect() -> aead.Aead:
        from tink.integration import gcpkms

        client = gcpkms.GcpKmsClient(uri, None)
        kek: aead.Aead = client.get_aead(uri)
        return kek

    return _attempt(connect)


class PhoneCrypto:
    """번호 암호화와 조회 해시. 키 바이트를 밖으로 노출하지 않는다."""

    __slots__ = ("_aead", "_mac")

    def __init__(self, aead_primitive: aead.Aead, mac_primitive: mac.Mac) -> None:
        self._aead = aead_primitive
        self._mac = mac_primitive

    def __repr__(self) -> str:
        return "PhoneCrypto(<keys hidden>)"

    __str__ = __repr__

    def __reduce__(self) -> str | tuple[object, ...]:
        raise TypeError("PhoneCrypto cannot be pickled")

    @staticmethod
    def _aad(user_id: UUID) -> bytes:
        return PHONE_ENC_AAD_PREFIX + user_id.bytes

    def encrypt(self, e164: str, user_id: UUID) -> bytes:
        """primary AEAD 키로 암호화. 결과 앞 5바이트는 Tink 출력 prefix."""
        token: bytes = self._aead.encrypt(e164.encode("utf-8"), self._aad(user_id))
        return token

    def decrypt(self, token: bytes, user_id: UUID) -> str:
        """`encrypt`의 역. 다른 행·다른 키셋·변조된 토큰이면 ValueError."""
        aad = self._aad(user_id)
        plain = _attempt(lambda: bytes(self._aead.decrypt(token, aad)).decode("utf-8"))
        if plain is None:
            raise ValueError("phone token could not be decrypted")
        return plain

    def hash(self, e164: str) -> str:
        """primary MAC 키로 만든 prefix 포함 MAC의 소문자 hex (74자)."""
        digest: bytes = self._mac.compute_mac(e164.encode("utf-8"))
        return digest.hex()

    @staticmethod
    def _otp_input(e164: str, code: str) -> bytes:
        # `hash`의 입력(E.164, '+'로 시작)과 겹칠 수 없도록 용도 접두어를 붙인다(도메인 분리).
        # 번호와 인증번호 모두 UTF-8 바이트(계약). ASCII 숫자 인증번호는 바이트가 같다.
        return OTP_TAG_PREFIX + e164.encode("utf-8") + b":" + code.encode("utf-8")

    def otp_tag(self, e164: str, code: str) -> bytes:
        """인증번호 저장용 MAC(prefix 5바이트 + 태그 32바이트). 키 없이는 6자리 대입으로 못 푼다."""
        tag: bytes = self._mac.compute_mac(self._otp_input(e164, code))
        return tag

    def kakao_hash(self, kakao_user_id: int) -> str:
        """카카오 회원번호 조회 해시(#30, ADR 0011): primary MAC 키로 만든 소문자 hex 74자.

        입력은 `b"retrospect:users.kakao_hash:" + 10진수`라 같은 숫자의 번호 해시(`+`로 시작)와
        겹치지 않는다. 회원번호 범위는 1..2^63-1(카카오 Long), `int`가 아니면(bool 포함) 거절한다.
        """
        if (
            type(kakao_user_id) is not int
            or not _MIN_KAKAO_USER_ID <= kakao_user_id <= _MAX_KAKAO_USER_ID
        ):
            raise ValueError("kakao user id out of range")
        digest: bytes = self._mac.compute_mac(
            _KAKAO_HASH_PREFIX + str(kakao_user_id).encode("ascii")
        )
        return digest.hex()

    def otp_matches(self, tag: bytes, e164: str, code: str) -> bool:
        """`tag`가 이 번호·인증번호의 `otp_tag`인지. 상수 시간 비교(Tink), 키셋의 모든 키로 확인."""
        try:
            self._mac.verify_mac(tag, self._otp_input(e164, code))
        except tink.TinkError:
            return False
        return True


def load_phone_crypto(settings: Settings, kek: aead.Aead | None = None) -> PhoneCrypto:
    """설정의 두 키셋으로 `PhoneCrypto`를 만든다. 설정이 잘못됐으면 ValueError."""
    uri = settings.kms_kek_uri
    if uri is None:
        if kek is not None:
            raise ValueError("kek was given but KMS_KEK_URI is not set")
    elif kek is None:
        kek = _kek_from_kms(uri)
        if kek is None:
            raise ValueError("could not obtain the key encryption key from KMS_KEK_URI")

    aead_primitive = _load_aead(settings.phone_aead_keyset.get_secret_value(), kek)
    if aead_primitive is None:
        raise ValueError("PHONE_AEAD_KEYSET is not a valid AES-256-GCM (TINK prefix) keyset")
    mac_primitive = _load_mac(settings.phone_mac_keyset.get_secret_value(), kek)
    if mac_primitive is None:
        raise ValueError(
            "PHONE_MAC_KEYSET is not a valid HMAC-SHA256 32-byte tag (TINK prefix) keyset"
        )
    return PhoneCrypto(aead_primitive, mac_primitive)


def generate_plaintext_keysets() -> dict[str, str]:
    """로컬·테스트용 평문 키셋 한 쌍. 운영 키셋은 ADR 0006 절차로 만든다."""
    aead_handle = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    mac_handle = tink.new_keyset_handle(mac.mac_key_templates.HMAC_SHA256_256BITTAG)
    return {
        "phone_aead_keyset": tink.json_proto_keyset_format.serialize(
            aead_handle, secret_key_access.TOKEN
        ),
        "phone_mac_keyset": tink.json_proto_keyset_format.serialize(
            mac_handle, secret_key_access.TOKEN
        ),
    }


def main(argv: list[str]) -> int:
    if argv != ["generate"]:
        print("usage: python -m app.security.keys generate", file=sys.stderr)
        return 2
    print(json.dumps(generate_plaintext_keysets()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
