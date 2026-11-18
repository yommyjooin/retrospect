"""데이터 모델. 규칙은 DB 제약(UNIQUE, FK, NOT NULL, CHECK)으로도 강제한다 (ADR 0003).

문자열은 모두 ``Text``다. 길이 규칙은 varchar 길이가 아니라 ``char_length`` CHECK로 둔다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    LargeBinary,
    Text,
    UniqueConstraint,
    Uuid,
    event,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.invite_codes import ALPHABET as INVITE_ALPHABET
from app.invite_codes import LENGTH as INVITE_CODE_LENGTH
from app.invite_codes import generate_invite_code

VISIBILITIES = ("private", "link", "public")
NICKNAME_MAX = 20
BODY_MAX = 2000

# 답 계약(contracts/answers.md "데이터"). 이 모듈은 계약 모듈이라 새 이름은 밑줄로 둔다.
_ANSWER_PHASES = ("before_reveal", "after_reveal")


def _now() -> datetime:
    return datetime.now(UTC)


def _id() -> Mapped[uuid.UUID]:
    return mapped_column(
        Uuid, primary_key=True, default=uuid.uuid4, server_default=text("gen_random_uuid()")
    )


def _created_at() -> Mapped[datetime]:
    return mapped_column(
        DateTime(timezone=True), nullable=False, default=_now, server_default=func.now()
    )


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            f"char_length(nickname) BETWEEN 1 AND {NICKNAME_MAX}", name="nickname_length"
        ),
        # `nickname_key`(`app.services.nicknames.nickname_key_of`)는 파이썬에서만 계산한다.
        # DB의 `lower()`는 정렬 규칙(locale)에 따라 달라질 수 있어 CHECK로 묶지 않는다(0006).
        # 둘 다 NULL이거나 둘 다 NULL이 아니다(0006).
        CheckConstraint("(nickname IS NULL) = (nickname_key IS NULL)", name="nickname_key_pair"),
    )

    id: Mapped[uuid.UUID] = _id()
    phone_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    phone_hash: Mapped[str | None] = mapped_column(Text, unique=True)
    kakao_id: Mapped[str | None] = mapped_column(Text, unique=True)
    nickname: Mapped[str | None] = mapped_column(Text)
    nickname_key: Mapped[str | None] = mapped_column(Text, unique=True)
    created_at: Mapped[datetime] = _created_at()


class Season(Base):
    __tablename__ = "seasons"
    __table_args__ = (
        CheckConstraint(
            "visibility IN ({})".format(", ".join(f"'{v}'" for v in VISIBILITIES)),
            name="visibility_allowed",
        ),
        # 정규형만: 글자 집합의 글자로 정확히 8글자. 범위(`A-H`)는 정렬 규칙에 따라 달라질 수 있어
        # 글자를 모두 나열한다. PostgreSQL `~`는 대소문자를 가리고 `$`는 문자열 끝에서만 맞는다.
        CheckConstraint(
            f"invite_code ~ '^[{INVITE_ALPHABET}]{{{INVITE_CODE_LENGTH}}}$'",
            name="invite_code_normal_form",
        ),
    )

    id: Mapped[uuid.UUID] = _id()
    # NULL = 주인 없는 시즌. 계정 삭제(contracts/accounts-delete.md)로만 생긴다(0007).
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    title: Mapped[str] = mapped_column(Text, nullable=False)
    theme: Mapped[str | None] = mapped_column(Text)
    object_type: Mapped[str] = mapped_column(
        Text, nullable=False, default="tree", server_default="tree"
    )
    reveal_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    visibility: Mapped[str] = mapped_column(
        Text, nullable=False, default="link", server_default="link"
    )
    # 생략하면 `_fill_invite_code`가 채운다. `default=`는 None을 명시해도 채워 버리므로 쓰지 않는다.
    invite_code: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    created_at: Mapped[datetime] = _created_at()


@event.listens_for(Season, "init")
def _fill_invite_code(target: Season, args: tuple[object, ...], kwargs: dict[str, object]) -> None:
    """`Season(...)`에 `invite_code` 키가 없을 때만 새 코드를 넣는다. `None` 명시는 그대로 둔다."""
    if "invite_code" not in kwargs:
        kwargs["invite_code"] = generate_invite_code()


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        UniqueConstraint("season_id", "position"),
        CheckConstraint(
            "answer_phase IN ({})".format(", ".join(f"'{p}'" for p in _ANSWER_PHASES)),
            name="answer_phase_allowed",
        ),
    )

    id: Mapped[uuid.UUID] = _id()
    season_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    answer_phase: Mapped[str] = mapped_column(
        Text, nullable=False, default="before_reveal", server_default="before_reveal"
    )


class Answer(Base):
    __tablename__ = "answers"
    __table_args__ = (
        CheckConstraint(
            f"char_length(author_nickname) BETWEEN 1 AND {NICKNAME_MAX}",
            name="author_nickname_length",
        ),
        CheckConstraint(f"char_length(body) BETWEEN 1 AND {BODY_MAX}", name="body_length"),
        CheckConstraint(
            "user_id IS NOT NULL OR guest_token IS NOT NULL", name="has_author_identity"
        ),
        # 빈 문자열은 식별자가 아니다. NULL이거나 1자 이상만 허용한다.
        CheckConstraint(
            "guest_token IS NULL OR char_length(guest_token) >= 1",
            name="guest_token_not_empty",
        ),
        # 한 계정은 질문 하나에 답 하나. 계정 없는 행(게스트)은 묶지 않는다.
        Index(
            "uq_answers_question_id_user_id",
            "question_id",
            "user_id",
            unique=True,
            postgresql_where=text("user_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = _id()
    question_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    author_nickname: Mapped[str] = mapped_column(Text, nullable=False)
    user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id"), index=True)
    guest_token: Mapped[str | None] = mapped_column(Text, index=True)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = _created_at()


# ---------------------------------------------------------------- 인증 (contracts/auth.md)

OTP_MAX_WRONG_ATTEMPTS = 5
# 인증번호 목적 (contracts/accounts-delete.md "인증번호 목적", 0007).
OTP_PURPOSE_LOGIN = "login"
OTP_PURPOSE_ACCOUNT_DELETE = "account_delete"
OTP_PURPOSES = (OTP_PURPOSE_LOGIN, OTP_PURPOSE_ACCOUNT_DELETE)


class Otp(Base):
    """발급한 인증번호 하나 = 수락된 인증번호 요청 하나.

    원문은 저장하지 않는다. `code_tag`는 `PhoneCrypto.otp_tag`(MAC)다. `purpose`는 이 인증번호를
    받아 주는 곳(로그인 확인 또는 계정 삭제)이다. 번호별 "가장 최근 발급"은
    `id`(발급 순서) 기준이다. 다시 받기 간격과 횟수 제한도 이 행들의 `issued_at`으로 센다.
    """

    __tablename__ = "otps"
    __table_args__ = (
        CheckConstraint(
            f"wrong_attempts BETWEEN 0 AND {OTP_MAX_WRONG_ATTEMPTS}", name="wrong_attempts_range"
        ),
        CheckConstraint(
            "purpose IN ({})".format(", ".join(f"'{p}'" for p in OTP_PURPOSES)),
            name="purpose_allowed",
        ),
        Index("ix_otps_phone_hash_id", "phone_hash", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    phone_hash: Mapped[str] = mapped_column(Text, nullable=False)
    code_tag: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    wrong_attempts: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purpose: Mapped[str] = mapped_column(
        Text, nullable=False, default=OTP_PURPOSE_LOGIN, server_default=OTP_PURPOSE_LOGIN
    )


class AuthPhoneState(Base):
    """번호별 연속 실패 수와 잠금. 인증번호를 받은 적 없는 번호도 실패하면 행이 생긴다."""

    __tablename__ = "auth_phone_states"
    __table_args__ = (
        CheckConstraint("consecutive_failures >= 0", name="consecutive_failures_nonnegative"),
    )

    phone_hash: Mapped[str] = mapped_column(Text, primary_key=True)
    consecutive_failures: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSession(Base):
    """로그인 상태 하나(`auth_session`). 토큰 원문 대신 SHA-256(`token_hash`)만 둔다."""

    __tablename__ = "auth_sessions"

    id: Mapped[uuid.UUID] = _id()
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[bytes] = mapped_column(LargeBinary, nullable=False, unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
