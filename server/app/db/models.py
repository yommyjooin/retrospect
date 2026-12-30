"""데이터 모델. 규칙은 DB 제약(UNIQUE, FK, NOT NULL, CHECK)으로도 강제한다 (ADR 0003).

문자열은 모두 ``Text``다. 길이 규칙은 varchar 길이가 아니라 ``char_length`` CHECK로 둔다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import (
    ARRAY,
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Interval,
    LargeBinary,
    Text,
    UniqueConstraint,
    Uuid,
    event,
    false,
    func,
    text,
)
from sqlalchemy.engine.default import DefaultExecutionContext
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
# 질문 구역(#295). 순서가 구역 순위다(지난날 0, 오늘 1, 다가올 날 2).
_QUESTION_ZONES = ("past", "present", "future")
_PAST_SEASON_INTERVAL_DEFAULT = timedelta(days=14)


def _zone_default(context: DefaultExecutionContext) -> str | None:
    """ORM으로 질문을 만들 때 `zone`을 생략하면: 공개 전 질문 "present", 공개 뒤 질문 NULL."""
    params = context.get_current_parameters()  # type: ignore[no-untyped-call]
    phase = params.get("answer_phase", "before_reveal")
    return "present" if phase == "before_reveal" else None


# 시즌을 만들 때 고른 질문 세트(contracts/seasons.md "데이터" `Season.question_set`, #172).
# 마이그레이션 0012가 같은 값을 고정해 가진다.
_QUESTION_SETS = ("year_end", "n_day_challenge", "relationship", "custom")
_QUESTION_SET_DEFAULT = "custom"

# 사람 아이콘(contracts/answers.md "사람 아이콘", #76 2a). (부위 키, 개수). 열 이름은 `icon_<키>`.
_ICON_PARTS: tuple[tuple[str, int], ...] = (
    ("skin", 5),
    ("hair_style", 4),
    ("hair_color", 8),
    ("headwear", 5),
    ("headwear_color", 8),
    ("accessory", 2),
    ("accessory_color", 8),
    ("outfit_color", 8),
    ("scarf_color", 8),
)
_ICON_NULLS = ", ".join(f"icon_{k}" for k, _ in _ICON_PARTS)
# 비교 키 `icon_key_of`의 DB 식(생성 열). 숫자·ASCII뿐이라 locale과 상관없고 IMMUTABLE이다.
# 없음(0)인 부위의 색 자리는 `-`, `scarf_color`는 들지 않는다. 파이썬 사본은
# `app.features.accounts.service._icon_key_of`이고, 단위 테스트가 380,160개 키 전부로 둘을 대조한다.
# 마이그레이션 0009가 같은 식을 고정해 가진다. 식을 바꾸면 새 리비전이 열을 다시 만든다.
_ICON_KEY_SQL = (
    "icon_skin::text || '.' || icon_hair_style::text || '.' || icon_hair_color::text || '.' || "
    "icon_headwear::text || '.' || "
    "CASE WHEN icon_headwear = 0 THEN '-' ELSE icon_headwear_color::text END || '.' || "
    "icon_accessory::text || '.' || "
    "CASE WHEN icon_accessory = 0 THEN '-' ELSE icon_accessory_color::text END || '.' || "
    "icon_outfit_color::text"
)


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


# 마이그레이션 0021의 CHECK 식과 같은 글자다. alembic check는 CHECK 식을 비교하지 않으니
# 눈으로 맞춘다.
_BUBBLES_SHAPE_SQL = """CASE
  WHEN cardinality(azit_bubbles) = 0 THEN true
  WHEN array_ndims(azit_bubbles) = 1 AND array_lower(azit_bubbles, 1) = 1
       AND cardinality(azit_bubbles) <= 3 THEN
    (char_length(azit_bubbles[1]) BETWEEN 1 AND 20) IS TRUE
    AND (cardinality(azit_bubbles) < 2 OR char_length(azit_bubbles[2]) BETWEEN 1 AND 20) IS TRUE
    AND (cardinality(azit_bubbles) < 3 OR char_length(azit_bubbles[3]) BETWEEN 1 AND 20) IS TRUE
  ELSE false
END"""


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            f"char_length(nickname) BETWEEN 1 AND {NICKNAME_MAX}", name="nickname_length"
        ),
        # `nickname_key`(`app.features.accounts.nickname_key_of`)는 파이썬에서만 계산한다.
        # DB의 `lower()`는 정렬 규칙(locale)에 따라 달라질 수 있어 CHECK로 묶지 않는다(0006).
        # 둘 다 NULL이거나 둘 다 NULL이 아니다(0006).
        CheckConstraint("(nickname IS NULL) = (nickname_key IS NULL)", name="nickname_key_pair"),
        # 사람 아이콘(0009): 부위마다 범위, 9개 열은 함께 NULL이거나 함께 값, 닉네임과 함께 있다.
        # `icon_key`는 9개 열의 생성 열이라 9개가 모두 있을 때만 NULL이 아니다.
        *(
            CheckConstraint(f"icon_{key} BETWEEN 0 AND {count - 1}", name=f"icon_{key}_range")
            for key, count in _ICON_PARTS
        ),
        CheckConstraint(f"num_nulls({_ICON_NULLS}) IN (0, 9)", name="icon_all_or_none"),
        CheckConstraint("(nickname IS NULL) = (icon_skin IS NULL)", name="icon_with_nickname"),
        # 로그인 방법은 계정마다 많아야 하나다: 번호(`phone_hash`) 또는 카카오(`kakao_hash`)(0013,
        # #30).
        CheckConstraint("num_nonnulls(phone_hash, kakao_hash) <= 1", name="one_login_method"),
        # 변경권(0018, #487)은 0장 아래로 내려가지 않는다.
        CheckConstraint("icon_change_tickets >= 0", name="icon_change_tickets_nonneg"),
        CheckConstraint("nickname_change_tickets >= 0", name="nickname_change_tickets_nonneg"),
        # 아지트 말풍선(0021, #552): 1차원 배열, 3개 이하, 각 글 길이 1-20.
        # NULL 원소는 `IS TRUE`로 거절한다.
        CheckConstraint(_BUBBLES_SHAPE_SQL, name="azit_bubbles_shape"),
    )

    id: Mapped[uuid.UUID] = _id()
    phone_enc: Mapped[bytes | None] = mapped_column(LargeBinary)
    phone_hash: Mapped[str | None] = mapped_column(Text, unique=True)
    # 카카오 회원번호의 키 있는 해시(`PhoneCrypto.kakao_hash`, ADR 0011, 0011). 원문·암호문은 두지
    # 않는다.
    kakao_hash: Mapped[str | None] = mapped_column(Text, unique=True)
    nickname: Mapped[str | None] = mapped_column(Text)
    nickname_key: Mapped[str | None] = mapped_column(Text, unique=True)
    created_at: Mapped[datetime] = _created_at()
    icon_skin: Mapped[int | None] = mapped_column(Integer)
    icon_hair_style: Mapped[int | None] = mapped_column(Integer)
    icon_hair_color: Mapped[int | None] = mapped_column(Integer)
    icon_headwear: Mapped[int | None] = mapped_column(Integer)
    icon_headwear_color: Mapped[int | None] = mapped_column(Integer)
    icon_accessory: Mapped[int | None] = mapped_column(Integer)
    icon_accessory_color: Mapped[int | None] = mapped_column(Integer)
    icon_outfit_color: Mapped[int | None] = mapped_column(Integer)
    icon_scarf_color: Mapped[int | None] = mapped_column(Integer)
    # 앱은 이 열을 쓰지 않는다(DB가 계산한다). UNIQUE `uq_users_icon_key`.
    icon_key: Mapped[str | None] = mapped_column(
        Text, Computed(_ICON_KEY_SQL, persisted=True), unique=True
    )
    # 닉네임 변경권 장수(#487, 12-17). `PUT /me/nickname`이 실제로 바꿀 때만 1 줄인다. 처음 짓기·
    # 제안·거절은 세지 않는다. 늘리는 길은 이 계약 밖이다. 그 길은 계정 행을 FOR UPDATE로 잠그거나
    # `SET nickname_change_tickets = nickname_change_tickets + n`처럼 한 문장으로 늘려야 한다
    # (`set_nickname`은 RETN 앞에서 계정 행을 잠근 호출자 아래에서 장수를 읽는다).
    # DB 기본값은 마이그레이션 0018의 `DEFAULT 1`과 같은 글자다.
    nickname_change_tickets: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )
    # 얼굴 바꾸기 변경권 장수(#487). `PUT /me/icon`이 실제로 바꿀 때만 1 줄인다. 처음 짓기·후보는
    # 세지 않는다. 늘리는 길은 이 계약 밖(예정)이다. 그 길은 계정 행을 FOR UPDATE로 잠그거나 한
    # 문장으로 `SET icon_change_tickets = icon_change_tickets + n`처럼 원자적으로 늘려야 한다
    # (`change_icon`은 장수를 잠근 뒤가 아니라 계정 행을 잠근 호출자 아래에서 읽는다).
    # DB 기본값은 마이그레이션 0018의 `DEFAULT 1`과 같은 글자다.
    icon_change_tickets: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default=text("1")
    )
    # 아지트 말풍선 목록(#552, contracts/azits.md). 순서가 있고 정리한 값이다.
    # 상한 3(N)은 CHECK도 담는다.
    # DB 기본값은 마이그레이션 0021의 `DEFAULT '{}'::text[]`와 같은 글자다.
    azit_bubbles: Mapped[list[str]] = mapped_column(
        ARRAY(Text), nullable=False, server_default=text("'{}'::text[]")
    )
    # 알림 모아보기(0024, #872, contracts/notifications.md): 마지막 연 시각과 모두 지운 시각.
    notices_opened_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notices_cleared_through: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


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
        CheckConstraint(
            "question_set IN ({})".format(", ".join(f"'{v}'" for v in _QUESTION_SETS)),
            name="question_set_allowed",
        ),
        # 내 시즌 목록(`GET /seasons`, created_at DESC, id keyset)과 주인별 조회,
        # FK `ON DELETE SET NULL`이 쓴다(0008).
        Index(
            "ix_seasons_owner_user_id_created_at_id",
            "owner_user_id",
            text("created_at DESC"),
            "id",
        ),
        # 공개일 예약 작업의 대상 조회(`reveal_at <= now`, 아직 고정 전, `(reveal_at, id)` keyset,
        # #173 0014). 고정된 시즌은 빠지므로 작게 남는다.
        Index(
            "ix_seasons_reveal_at_unfixed",
            "reveal_at",
            "id",
            postgresql_where=text("roster_fixed_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = _id()
    # NULL = 주인 없는 시즌. 계정 삭제(contracts/accounts-delete.md)로만 생긴다(0007).
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL")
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
    # 지운 시즌(#176, 0015, seasons 계약 "지운 시즌"). NULL이 아니면 어느 경로에서도 열리지 않는다.
    # 행·질문·답은 남는다. 인덱스 없음: 거르기는 늘 다른 조건(초대 코드, id, 주인 목록)으로 찾은
    # 행에서 한다.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #172. `evaluates_none()`: `None`을 명시하면 INSERT에 NULL을 그대로 보낸다(NOT NULL 위반). 이게
    # 없으면 ORM이 `None`을 "값 없음"으로 보고 열을 빼서 `server_default`가 채운다. 생략하면
    # `_fill_invite_code`가 'custom'을 넣는다(`invite_code`와 같은 방식).
    question_set: Mapped[str] = mapped_column(
        Text().evaluates_none(), nullable=False, server_default=_QUESTION_SET_DEFAULT
    )
    # #173: 얼굴 장식 명단을 고정한 작업의 `clock()` 값. NULL = 아직 고정 전. 한 번 정해지면 바뀌지
    # 않고, 정해진 시즌은 `clock()`과 상관없이 공개로 본다(contracts/reveal-job.md, 0014).
    roster_fixed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #280, 0016: 닫은 시각(`clock()`). NULL = 열린 시즌. 닫기가 채우고 다시 열기가 NULL로 되돌린다.
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #737, 0023: 시즌 주인이 정한 보태기 마감. NULL = 공개 때까지. `reveal_at`과 비교하는 CHECK는
    # 없다(공개일을 앞당기면 더 늦을 수 있다). 마감 = `min(이 값, reveal_at)`(`seasons.rules`).
    contribute_deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # #330, 0017: 지난 시즌 전환 간격(1일~90일). `past_season_at` = `reveal_at` + 이 값. 더하기는
    # 파이썬에서만 한다(SQL에서 timestamptz + interval은 세션 TimeZone에 따라 달라진다).
    past_season_interval: Mapped[timedelta] = mapped_column(
        Interval(),
        nullable=False,
        default=_PAST_SEASON_INTERVAL_DEFAULT,
        server_default=text("'14 days'::interval"),
    )


@event.listens_for(Season, "init")
def _fill_invite_code(target: Season, args: tuple[object, ...], kwargs: dict[str, object]) -> None:
    """`Season(...)`에 `invite_code`·`question_set` 키가 없을 때만 채운다. `None` 명시는 그대로
    둔다(NOT NULL 위반)."""
    if "invite_code" not in kwargs:
        kwargs["invite_code"] = generate_invite_code()
    if "question_set" not in kwargs:
        kwargs["question_set"] = _QUESTION_SET_DEFAULT


class Question(Base):
    __tablename__ = "questions"
    __table_args__ = (
        # `DEFERRABLE INITIALLY IMMEDIATE`(#295, 0017): 지연 가능 UNIQUE는 검사를 문장 끝에 한다.
        # 그래서 `position`을 다시 매기는 한 문장 `UPDATE`가 중간에 겹쳐도 막히지 않는다.
        # 검사를 커밋까지
        # 미루지는 않는다(`INITIALLY IMMEDIATE`). `alembic check`는 이 속성을 비교하지 않으므로
        # `tests/unit/test_zone_interval_schema.py`가 `pg_constraint`로 확인한다.
        UniqueConstraint("season_id", "position", deferrable=True, initially="IMMEDIATE"),
        # 질문 행 상한(#280, 0016): 더하기·지우기를 되풀이해도 행이 끝없이 쌓이지 않는다.
        CheckConstraint("position >= 1 AND position <= 200", name="position_range"),
        CheckConstraint(
            "state IN ('visible', 'archived', 'deleted')",
            name="state_allowed",
        ),
        CheckConstraint(
            "answer_phase IN ({})".format(", ".join(f"'{p}'" for p in _ANSWER_PHASES)),
            name="answer_phase_allowed",
        ),
        # #295, 0017: 공개 전 질문은 구역 셋 중 하나, 공개 뒤 질문(공개일 질문)은 구역 없음.
        CheckConstraint(
            "(answer_phase = 'before_reveal' AND zone IS NOT NULL AND zone IN ({})) "
            "OR (answer_phase = 'after_reveal' AND zone IS NULL)".format(
                ", ".join(f"'{z}'" for z in _QUESTION_ZONES)
            ),
            name="zone_by_phase",
        ),
        # #737, 0022: 보탠 질문은 공개 전 질문뿐이다.
        CheckConstraint(
            "added_by_user_id IS NULL OR answer_phase = 'before_reveal'",
            name="added_by_before_reveal",
        ),
        # #737, 0022: 부분 인덱스. 질문의 대부분은 NULL이다. 계정 삭제(FK `SET NULL`과 보탠 질문
        # 정리)가 이 계정의 보탠 질문을 찾는다.
        Index(
            "ix_questions_added_by_user_id",
            "added_by_user_id",
            postgresql_where=text("added_by_user_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = _id()
    season_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seasons.id", ondelete="CASCADE"), nullable=False
    )
    # #737, 0022: 이 질문을 보탠 참여자. 시즌 주인의 질문과 이미 있던 질문은 NULL. 계정을 지우면
    # NULL이 된다(답 있는 보탠 질문은 남는다).
    added_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    text: Mapped[str] = mapped_column(Text, nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    answer_phase: Mapped[str] = mapped_column(
        Text, nullable=False, default="before_reveal", server_default="before_reveal"
    )
    # #295, 0017: 구역. 공개 전 질문은 "past"·"present"·"future"(기본 "present"), 공개 뒤 질문은
    # NULL(`_zone_default`). `server_default`는 "present"다.
    zone: Mapped[str | None] = mapped_column(
        Text().evaluates_none(),
        nullable=True,
        default=_zone_default,
        server_default="present",
    )
    # #280, 0016: "visible"(보이는 질문), "archived"(보관), "deleted"(지움, 행·글·답은 남는다).
    state: Mapped[str] = mapped_column(
        Text, nullable=False, default="visible", server_default="visible"
    )


class Answer(Base):
    __tablename__ = "answers"
    __table_args__ = (
        CheckConstraint(
            f"char_length(author_nickname) BETWEEN 1 AND {NICKNAME_MAX}",
            name="author_nickname_length",
        ),
        CheckConstraint(f"char_length(body) BETWEEN 1 AND {BODY_MAX}", name="body_length"),
        # 한 계정은 질문 하나에 답 하나(`uq_answers_question_id_user_id`, 0008).
        # 접두 `question_id`는 FK RESTRICT 검사와 질문별 조회가 쓴다(`question_id` 인덱스는 따로
        # 없다).
        UniqueConstraint("question_id", "user_id"),
    )

    id: Mapped[uuid.UUID] = _id()
    # RESTRICT(#176, 0015): 답이 있는 질문 행은 지울 수 없다. 그래서 답이 있는 질문의 시즌 행도
    # 지울 수 없다(`questions.season_id` CASCADE가 막힌다). 지운 시즌의 답은 그대로 남는다.
    question_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("questions.id", ondelete="RESTRICT"), nullable=False
    )
    author_nickname: Mapped[str] = mapped_column(Text, nullable=False)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id"), nullable=False, index=True
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = _created_at()
    # 나만 보는 답(#76 3덩어리, 0011). 쓴 계정에게만 보인다. 인덱스 없음: 거르기는 늘 시즌의
    # 답 또는 계정의 답(시즌당 최대 1000행, 계정당 `ix_answers_user_id`) 안에서 한다.
    is_private: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )


class RevealSeen(Base):
    """연출 본 기록 하나(#76 3덩어리, 0011): 이 계정이 이 시즌의 공개일 연출을 처음 연 시각.

    `POST /invites/{code}/reveal-seen`만 만들고 어느 엔드포인트도 고치거나 지우지 않는다(답을
    모두 지워도 남는다). 계정·시즌이 지워지면 FK CASCADE로 함께 지워진다. 기본 키
    `(season_id, user_id)`가 조회·`ON CONFLICT`·시즌 CASCADE를, `user_id` 인덱스가 계정 CASCADE를
    받친다.
    """

    __tablename__ = "reveal_seen"

    season_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seasons.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class OrnamentRoster(Base):
    """얼굴 장식 명단 한 줄(#173, contracts/reveal-job.md "데이터"): 시즌의 공개 전 참여자 한 명.

    공개일 예약 작업(`app.jobs.reveal`)만 넣는다. `first_answered_at`은 고정하는 순간 남아 있던 그
    계정의 그 시즌 공개 전 답 중 가장 이른 `created_at`이다. 계정·시즌을 지우면 함께 지워진다(FK
    CASCADE). 시즌 FK 인덱스는 기본 키 앞부분이 겸한다.
    """

    __tablename__ = "ornament_rosters"

    season_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seasons.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    first_answered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


_COMMENT_BODY_MAX = 200


class Comment(Base):
    """한마디 하나(#481, contracts/comments.md "데이터"): 한 계정이 남의 답 하나에 쓴 짧은 글.

    답 행이 지워지거나 쓴 계정 행이 지워지면 함께 지워진다(FK CASCADE). 같은 글 두 번도 저장한다
    (UNIQUE 없음). `created_at`은 `clock()`으로 넣는다(기본값 없음, 어느 요청도 바꾸지 않는다).
    인덱스 둘: 목록 정렬과 답 지울 때의 CASCADE는 `(answer_id, created_at, id)`, 계정 지울 때의
    CASCADE와 계정의 60초 창 요청 수 세기(0020)는 `(user_id, created_at)`가 받친다.
    마이그레이션 0019·0020이 같은
    이름으로 만든다.
    """

    __tablename__ = "comments"
    __table_args__ = (
        CheckConstraint(f"char_length(body) BETWEEN 1 AND {_COMMENT_BODY_MAX}", name="body_length"),
        Index("ix_comments_answer_id_created_at_id", "answer_id", "created_at", "id"),
        Index("ix_comments_user_id_created_at", "user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = _id()
    answer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("answers.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    is_hidden: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=false()
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


# ---------------------------------------------------------------- 알림 (contracts/notifications.md)


class CommentSeen(Base):
    """한마디를 본 시각(0025, #872): 계정 x 내 답. 계정·답이 지워지면 함께 지워진다."""

    __tablename__ = "comment_seen"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    answer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("answers.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NoticeAnswerDismissal(Base):
    """한마디 줄을 지운 기록(0026, #872): `through`보다 늦은 한마디가 오면 줄이 다시 생긴다."""

    __tablename__ = "notice_answer_dismissals"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    answer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("answers.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    through: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NoticeSeasonDismissal(Base):
    """시즌 줄(지금은 공개됨)을 지운 기록(0026, #872). 되돌리기 전에는 돌아오지 않는다."""

    __tablename__ = "notice_season_dismissals"
    __table_args__ = (CheckConstraint("kind IN ('revealed')", name="kind"),)

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    season_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("seasons.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    kind: Mapped[str] = mapped_column(Text, primary_key=True)
    through: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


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


class IconCandidateRequest(Base):
    """수락된 `POST /me/icon-candidates` 하나(#76 2a). 요청 제한(1분 10번, 1시간 100번)을 센다.

    수락할 때 1시간이 지난 행을 지우므로 계정마다 100행 이하다. 계정을 지우면 함께 지워진다.
    """

    __tablename__ = "icon_candidate_requests"
    __table_args__ = (
        Index("ix_icon_candidate_requests_user_id_requested_at", "user_id", "requested_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NicknameHold(Base):
    """잡아 둔 이름 하나(#76 2b): 바꾸기로 떠난 닉네임의 비교 키.

    `clock() < release_at`인 행만 잡아 둔 이름이다. 풀린 행은 그 키를 얻거나 떠나는
    `PUT /me/nickname`이 지우거나 넘겨받는다(키마다 한 행, PK). 지금 키(`users.nickname_key`)와
    잡아 둔 키 사이의 유일성은 시각에 따라 달라 제약으로 둘 수 없고 API가 잠금(RETN)으로 지킨다
    (backend.md 3절 예외). 계정을 지우면 함께 지워진다.
    """

    __tablename__ = "nickname_holds"
    __table_args__ = (CheckConstraint("nickname_key <> ''", name="nickname_key_nonempty"),)

    nickname_key: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    release_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class IconHold(Base):
    """잡아 둔 아이콘 하나(#487): 얼굴 바꾸기로 떠난 아이콘의 비교 키(9개 부위 값은 두지 않는다).

    `clock() < release_at`인 행만 잡아 둔 아이콘이다. 풀린 행은 그 키를 얻거나 떠나는
    `PUT /me/icon`이 지우거나 넘겨받는다(키마다 한 행, PK). 지금 키(`users.icon_key`)와 잡아 둔
    키 사이의 유일성은 시각에 따라 달라 제약으로 둘 수 없고 API가 잠금(RETI)으로 지킨다
    (backend.md 3절 예외). 계정을 지우면 함께 지워진다.
    """

    __tablename__ = "icon_holds"
    __table_args__ = (CheckConstraint("icon_key <> ''", name="icon_key_nonempty"),)

    icon_key: Mapped[str] = mapped_column(Text, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    release_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class NicknameSuggestionRequest(Base):
    """수락된 `POST /me/nickname-suggestions` 하나(#76 2b). 아이콘 후보와 따로 요청 제한을 센다.

    수락할 때 1시간이 지난 행을 지우므로 계정마다 100행 이하다. 계정을 지우면 함께 지워진다.
    """

    __tablename__ = "nickname_suggestion_requests"
    __table_args__ = (
        Index("ix_nickname_suggestion_requests_user_id_requested_at", "user_id", "requested_at"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
