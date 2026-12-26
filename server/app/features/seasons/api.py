"""`/seasons`, `/invites/{code}` 엔드포인트 (docs/architecture/contracts/seasons.md).

`/seasons*` 검사 순서: 준비 안 됨(503) → Authorization 형식(401) → 시계가 naive면 503 → 세션 조회
(401) → 본문(400) → 생성 횟수(429) → 저장. 세션 조회부터는 DB를 거치므로 DB 오류는 503이다.
`GET /seasons`는 세션 조회 뒤 `limit`(400 invalid_limit) → `cursor`(400 invalid_cursor) →
keyset 페이지.

`PUT /seasons/{season_id}/reveal-at`·`/visibility`(#172): 준비 안 됨(503) → Authorization
형식(401) → 시계가 naive면 503 → 세션 조회(401) → 시즌 id·주인(404) → 시즌 행을 잠근 뒤
`clock()` → 공개(409) → 본문(400) → 값(400·409). 판단과 저장은 서비스(`change_reveal_at`,
`change_visibility`)가 한다.

`GET /season-options`(#172): 인증·DB·시계를 쓰지 않는다. 준비가 안 됐어도 200이다. 본문은 데이터
파일(`app/content/question_sets.json`, 계약 표)을 모듈을 읽을 때 한 번 읽고 검사해 만든다. 파일이
틀리면 import가 실패해 서버가 뜨지 않는다.

`PUT /seasons/{season_id}/past-season-at`(#330): `reveal-at`과 같은 흐름이다. 판단과 저장은 서비스
(`change_past_season_at`)가 한다.

`/invites/{code}`: 준비 안 됨(503) → 코드 형식(404, DB를 거치지 않는다) → 조회(없거나 private면
404) → 시계(naive·예외면 503, #137). 시계는 공개 전 공개일 질문 문장 숨기기와 `invite_opened`의
`season_phase`에 같은 값으로 쓴다. 인증은 쓰지 않는다(자격 증명 유무는 이벤트 값에만, #80).
응답에는 시즌 id, 주인 정보, 열람 범위, 답 본문, 닉네임을 넣지 않는다(함께한 사람은 수만).
함께한 사람 수는 answers 기능의 정의(`people_count`)를 쓰고, 기능 방향(accounts → answers →
seasons → auth)을 지키려고 `app.main`이 `SeasonDeps.people_count`로 넣어 준다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
본문·쿼리는 직접 읽는다(`openapi_extra`로 문서에만).

로그에는 예외 종류 이름만 남긴다. 세션 토큰·번호·답 본문은 넣지 않는다.
"""

from __future__ import annotations

import json
import logging
import re
import uuid
import zoneinfo
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Final, Literal, Protocol

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.clock import Clock, require_aware
from app.core.http import (
    Unavailable,
    encode_cursor,
    error,
    in_transaction,
    iso,
    json_object,
    not_found,
    read_page,
    too_many_requests,
    unavailable,
)
from app.core.limits import Limited
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    TOO_MANY_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    page_params,
)
from app.core.text import clean_text, parse_uuid
from app.db.models import Season
from app.features.auth import logged_in
from app.features.seasons import rules, service
from app.invite_codes import normalize_invite_code
from app.logs import log_event

_logger = logging.getLogger(__name__)

_WHAT = "season"

# 웹 세션 쿠키 이름(contracts/auth.md "웹 세션"). `invite_opened.signed_in`에서 있는지만 본다.
# auth 기능의 이름(`web_session._COOKIE`)은 공개하지 않았으므로 같은 값을 둔다.
_SESSION_COOKIE: Final = "__Host-session"

# `GET /seasons` 페이지 크기 (contracts/seasons.md).
_PAGE_DEFAULT = 20
_PAGE_MAX = 50


class _PeopleCount(Protocol):
    """answers 기능의 `people_count(session, season, *, now)` 모양(#176에서 `now` 추가)."""

    def __call__(
        self, session: AsyncSession, season: Season, *, now: datetime
    ) -> Awaitable[int]: ...


@dataclass(frozen=True)
class SeasonDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.seasons`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock
    invite_code_factory: service.CodeFactory
    # 함께한 사람 수(answers 기능의 `people_count`, 정의는 공개 전후로 같다, #420).
    # `app.main`이 넣는다.
    people_count: _PeopleCount
    # 질문 글이 욕설에 걸리면 True(accounts 기능의 `profanity_problem`, #737). 기능 방향을 지키려고
    # `app.main`이 넣는다.
    profanity_problem: Callable[[str], bool]


# 접두어를 두지 않는다: `/season-options`도 이 라우터에 둔다(라우터를 하나 더 공개하지 않으려고).
seasons_router = APIRouter()
invites_router = APIRouter(prefix="/invites")


# ---------------------------------------------------------------- OpenAPI 문서용 모양

_Phase = Literal["before_reveal", "after_reveal"]
_Zone = Literal["past", "present", "future"]
_ZONE: Final = Field(description="질문 구역(#295). 공개 전 질문은 셋 중 하나, 공개일 질문은 null")
_ObjectType = Literal["tree"]
_Visibility = Literal["private", "link", "public"]
_QuestionSet = Literal["year_end", "n_day_challenge", "relationship", "custom"]
_SHOWN_CODE: Final = Field(
    description="보여주는 형 `XXXX-XXXX`",
    pattern=r"^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$",
)

_Question = create_model(
    "SeasonQuestion",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    position=(int, ...),
    text=(str, ...),
    answer_phase=(_Phase, ...),
    zone=(_Zone | None, _ZONE),
    archived=(bool, Field(description="보관한 질문이면 true(#280)")),
    has_answers=(bool, Field(description="그 질문에 답 행이 있으면 true. 나만 보는 답 포함(#280)")),
    added_by_nickname=(
        str | None,
        Field(description="보탠 질문이면 보탠 사람의 지금 닉네임. 아니면 null(#737)"),
    ),
)
# `InviteSeason`의 질문. 공개 전 공개일(`after_reveal`) 질문은 `text`가 null이다(#137).
_InviteQuestion = create_model(
    "InviteSeasonQuestion",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    position=(int, ...),
    text=(
        str | None,
        Field(description="공개 전에는 `answer_phase`가 `after_reveal`인 질문이면 null"),
    ),
    answer_phase=(_Phase, ...),
    zone=(_Zone | None, _ZONE),
)
_SeasonDetail = create_model(
    "SeasonDetail",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    title=(str, ...),
    theme=(str | None, ...),
    object_type=(_ObjectType, ...),
    visibility=(_Visibility, ...),
    question_set=(_QuestionSet, Field(description="시즌을 만들 때 고른 질문 세트(기록)")),
    reveal_at=(datetime, ...),
    contribute_closes_at=(
        datetime,
        Field(
            description="질문 보태기 마감(#737): 주인이 정한 시각과 reveal_at 중 이른 것. "
            "정하지 않았으면 reveal_at"
        ),
    ),
    past_season_at=(
        datetime,
        Field(description="지난 시즌 전환 시각 = reveal_at + 전환 간격(#330, 기본 14일)"),
    ),
    created_at=(datetime, ...),
    invite_code=(str, _SHOWN_CODE),
    questions=(
        list[_Question],
        Field(description="`position` 오름차순. 보이는 질문과 보관한 질문, 지운 질문은 없다"),
    ),
    closed=(bool, Field(description="닫힌 시즌이면 true(#280)")),
    others_answered=(bool, Field(description="남의 답 행이 있으면 true(#280)")),
)
_Stage = Literal["before_reveal", "revealed", "past"]
_STAGE: Final = Field(description="시즌 단계. 공개 전, 공개 뒤 전환 시각 전, 그 뒤(지난 시즌)")
# `GET /seasons`의 두 항목(#257). `is_owner`로 가른다.
_OwnedSeasonItem = create_model(
    "OwnedSeasonItem",
    __base__=_SeasonDetail,
    is_owner=(Literal[True], ...),
    stage=(_Stage, _STAGE),
)
_JoinedSeasonItem = create_model(
    "JoinedSeasonItem",
    __config__=CLOSED,
    invite_code=(str, _SHOWN_CODE),
    title=(str, ...),
    object_type=(_ObjectType, ...),
    reveal_at=(datetime, ...),
    stage=(_Stage, _STAGE),
    closed=(bool, Field(description="닫힌 시즌이면 true(#322)")),
    is_owner=(Literal[False], ...),
)
_InviteSeason = create_model(
    "InviteSeason",
    __config__=CLOSED,
    invite_code=(str, _SHOWN_CODE),
    title=(str, ...),
    theme=(str | None, ...),
    object_type=(_ObjectType, ...),
    reveal_at=(datetime, ...),
    stage=(_Stage, _STAGE),
    questions=(list[_InviteQuestion], Field(description="`position` 오름차순. 보이는 질문만")),
    closed=(bool, Field(description="닫힌 시즌이면 true(#280)")),
    people_count=(int, Field(ge=0, description="함께한 사람 수")),
    owner_nickname=(
        str | None,
        Field(description="시즌 주인의 지금 닉네임. 주인이 없거나 닉네임이 없으면 null"),
    ),
)
_SeasonResult = create_model("SeasonResult", __config__=CLOSED, season=(_SeasonDetail, ...))
_SeasonPage = create_model(
    "SeasonPage",
    __config__=CLOSED,
    seasons=(list[_OwnedSeasonItem | _JoinedSeasonItem], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)
_InviteResult = create_model("InviteResult", __config__=CLOSED, season=(_InviteSeason, ...))
_SetQuestion = create_model(
    "QuestionSetQuestion",
    __config__=CLOSED,
    text=(str, ...),
    zone=(_Zone, _ZONE),
)
_QuestionSetOption = create_model(
    "QuestionSetOption",
    __config__=CLOSED,
    key=(_QuestionSet, ...),
    available=(bool, ...),
    questions=(
        list[_SetQuestion],
        Field(description="2단계에 미리 채우는 공개 전 질문, 순서대로(구역 순위가 줄지 않는다)"),
    ),
    reveal_question=(str | None, Field(description="3단계 공개일 질문에 미리 채우는 문장")),
)
_SeasonOptions = create_model(
    "SeasonOptions",
    __config__=CLOSED,
    question_sets=(list[_QuestionSetOption], Field(description="1단계 카드 순서")),
    default_reveal_time=(str, Field(description="공개일 단계에서 처음 골라진 시각(HH:MM, 24시간)")),
    time_zone=(str, Field(description="IANA 시간대 이름")),
)

# 요청 본문은 직접 읽는다(검사 순서와 오류 코드가 계약대로). 질문 항목은 글 또는 객체.
_QUESTION_TEXT_SCHEMA: Final[dict[str, str]] = {
    "type": "string",
    "description": "앞뒤 공백을 지운 1-200자(유니코드 코드 포인트)",
}
_NEW_SEASON: Final[dict[str, Any]] = {
    "title": "NewSeason",
    "type": "object",
    "required": ["title", "questions", "reveal_at"],
    "properties": {
        "title": {"type": "string", "description": "앞뒤 공백을 지운 1-40자"},
        "theme": {"anyOf": [{"type": "string"}, {"type": "null"}], "description": "0-40자"},
        "questions": {
            "type": "array",
            "minItems": 1,
            "maxItems": 33,
            "description": "공개 전 질문 1-30개와 공개일 질문 0-3개",
            "items": {
                "anyOf": [
                    _QUESTION_TEXT_SCHEMA,
                    {
                        "type": "object",
                        "required": ["text"],
                        "properties": {
                            "text": _QUESTION_TEXT_SCHEMA,
                            "answer_phase": {
                                "type": "string",
                                "enum": ["before_reveal", "after_reveal"],
                            },
                            "zone": {
                                "anyOf": [
                                    {"type": "string", "enum": ["past", "present", "future"]},
                                    {"type": "null"},
                                ],
                                "description": "공개 전 질문의 구역. 없거나 null이면 present. 공개 "
                                "전 질문을 배열 순서대로 늘어놓았을 때 구역 순위가 줄면 안 된다",
                            },
                        },
                    },
                ]
            },
        },
        "reveal_at": {
            "type": "string",
            "format": "date-time",
            "description": "UTC 오프셋 포함 ISO 8601",
        },
        "visibility": {
            "anyOf": [{"type": "string", "enum": ["link", "private"]}, {"type": "null"}],
            "description": "없거나 null이면 link",
        },
        "question_set": {
            "anyOf": [
                {"type": "string", "enum": ["year_end", "relationship", "custom"]},
                {"type": "null"},
            ],
            "description": "없거나 null이면 custom. 기록일 뿐 질문을 바꾸지 않는다",
        },
        "contribute_closes_at": {
            "anyOf": [{"type": "string", "format": "date-time"}, {"type": "null"}],
            "description": "참여자가 질문을 보탤 수 있는 마감(#737). 없거나 null이면 공개 때까지. "
            "지금보다 늦고 reveal_at 이하",
        },
    },
}
_CONTRIBUTE_CLOSES_AT_CHANGE: Final[dict[str, Any]] = {
    "title": "ContributeClosesAtChange",
    "type": "object",
    "required": ["contribute_closes_at"],
    "properties": {
        "contribute_closes_at": {
            "anyOf": [{"type": "string", "format": "date-time"}, {"type": "null"}],
            "description": "UTC 오프셋 포함 ISO 8601. null이면 공개 때까지. 지금보다 늦고 "
            "reveal_at 이하",
        },
    },
}
_REVEAL_AT_CHANGE: Final[dict[str, Any]] = {
    "title": "RevealAtChange",
    "type": "object",
    "required": ["reveal_at"],
    "properties": {
        "reveal_at": {
            "type": "string",
            "format": "date-time",
            "description": "UTC 오프셋 포함 ISO 8601. 지금 + 1시간 이상, 지금 + 365일 이하",
        },
    },
}
_PAST_SEASON_AT_CHANGE: Final[dict[str, Any]] = {
    "title": "PastSeasonAtChange",
    "type": "object",
    "required": ["past_season_at"],
    "properties": {
        "past_season_at": {
            "type": "string",
            "format": "date-time",
            "description": "UTC 오프셋 포함 ISO 8601. 공개일 + 1일 이상, 공개일 + 90일 이하, "
            "지금 + 1시간 이상",
        },
    },
}
_VISIBILITY_CHANGE: Final[dict[str, Any]] = {
    "title": "VisibilityChange",
    "type": "object",
    "required": ["visibility"],
    "properties": {"visibility": {"type": "string", "enum": ["link", "private"]}},
}

# `GET /season-options` 본문. 원본 문서는 `docs/content/questions/`, 데이터는 아래 파일 하나다
# (계약 표와 같은 PR에서 고친다). DB 표로 옮기는 것은 #335.
_QUESTION_SETS_FILE: Final = Path(__file__).resolve().parents[2] / "content" / "question_sets.json"
_SET_KEYS: Final = ("year_end", "n_day_challenge", "relationship", "custom")
_ZONE_ORDER: Final = ("past", "present", "future")
_HHMM: Final = re.compile(r"([01][0-9]|2[0-3]):[0-5][0-9]")
_SET_QUESTIONS_MAX: Final = (
    service._BEFORE_REVEAL_MAX
)  # 30(#768): `POST /seasons`의 공개 전 질문 상한


def _checked_text(raw: object, where: str) -> str:
    """`POST /seasons`의 질문 규칙(앞뒤 공백 없는 1-200자, 금지 글자 없음)을 지키는 글."""
    if not isinstance(raw, str) or clean_text(raw, 200) != raw:
        raise ValueError(f"{where}: 질문 글 규칙 위반")
    return raw


def _checked_set(raw: object, key: str) -> dict[str, Any]:
    if not isinstance(raw, dict) or set(raw) != {
        "key",
        "available",
        "questions",
        "reveal_question",
    }:
        raise ValueError(
            f"{key}: 키가 정확히 key, available, questions, reveal_question이어야 한다"
        )
    available, questions, reveal = raw["available"], raw["questions"], raw["reveal_question"]
    if not isinstance(available, bool) or not isinstance(questions, list):
        raise ValueError(f"{key}: available(bool)·questions(배열) 형식 위반")
    if len(questions) > _SET_QUESTIONS_MAX:
        raise ValueError(f"{key}: 질문이 {_SET_QUESTIONS_MAX}개를 넘는다")
    checked: list[dict[str, str]] = []
    for n, item in enumerate(questions, start=1):
        where = f"{key}[{n}]"
        if not isinstance(item, dict) or set(item) != {"text", "zone"}:
            raise ValueError(f"{where}: 키가 정확히 text, zone이어야 한다")
        zone = item["zone"]
        if not isinstance(zone, str) or zone not in _ZONE_ORDER:
            raise ValueError(f"{where}: zone이 구역 값이 아니다")
        checked.append({"text": _checked_text(item["text"], where), "zone": zone})
    ranks = [_ZONE_ORDER.index(q["zone"]) for q in checked]
    if ranks != sorted(ranks):
        raise ValueError(f"{key}: 구역 순위가 줄어든다")
    if available:
        reveal = _checked_text(reveal, f"{key}.reveal_question")
    elif checked or reveal is not None:
        raise ValueError(f"{key}: available가 false면 questions는 비고 reveal_question은 null")
    return {"key": key, "available": available, "questions": checked, "reveal_question": reveal}


def _load_season_options(path: Path) -> dict[str, Any]:
    """데이터 파일을 읽고 검사한다. 틀리면 `ValueError`(서버가 뜨지 않는다). 파일 없음·깨진
    JSON·UTF-8이 아님도 같다. 오류 문구에는 세트 key와 순번만 담는다."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ValueError(f"세트 데이터를 읽을 수 없다: {type(exc).__name__}") from None
    if not isinstance(raw, dict) or set(raw) != {
        "question_sets",
        "default_reveal_time",
        "time_zone",
    }:
        raise ValueError(
            "세트 데이터의 키가 정확히 question_sets, default_reveal_time, time_zone이어야 한다"
        )
    sets = raw["question_sets"]
    if not isinstance(sets, list) or [
        x.get("key") if isinstance(x, dict) else None for x in sets
    ] != list(_SET_KEYS):
        raise ValueError(f"question_sets의 key는 정확히 {', '.join(_SET_KEYS)} 순서다")
    time, zone = raw["default_reveal_time"], raw["time_zone"]
    if not isinstance(time, str) or _HHMM.fullmatch(time) is None:
        raise ValueError("default_reveal_time은 HH:MM(24시간)이어야 한다")
    try:
        zoneinfo.ZoneInfo(str(zone))
    except (ValueError, zoneinfo.ZoneInfoNotFoundError, OSError):
        raise ValueError("time_zone이 IANA 이름이 아니다") from None
    return {
        "question_sets": [_checked_set(x, key) for x, key in zip(sets, _SET_KEYS, strict=True)],
        "default_reveal_time": time,
        "time_zone": zone,
    }


_SEASON_OPTIONS: Final = _load_season_options(_QUESTION_SETS_FILE)
_SEASON_OPTIONS_BODY: Final = bytes(JSONResponse(_SEASON_OPTIONS).body)

# `PUT`과 시즌 관리(#280)의 거절 코드 → 상태 코드.
_CHANGE_STATUS: Final = {
    "not_found": 404,
    "season_revealed": 409,
    "season_closed": 409,
    "season_past": 409,
    "others_answered": 409,
    "duplicate_question": 409,
    "too_many_questions": 409,
    "question_locked": 409,
    "last_question": 409,
    "reveal_question": 409,
    "question_holds_last_visible_answer": 409,
    "invalid_body": 400,
    "invalid_reveal_at": 400,
    "invalid_contribute_closes_at": 400,
    "invalid_past_season_at": 400,
    "invalid_zone": 400,
    "invalid_zone_index": 400,
    "invalid_visibility": 400,
    "invalid_title": 400,
    "invalid_question_text": 400,
    "not_contributor": 403,
    "contribute_closed": 409,
    "question_text_blocked": 400,
}


def _deps(request: Request) -> SeasonDeps | None:
    deps: SeasonDeps | None = getattr(request.app.state, "seasons", None)
    return deps


def _questions(view: service.SeasonView, *, detail: bool = False) -> list[dict[str, Any]]:
    """`detail`이면 `SeasonDetail`의 여덟 키(`archived`, `has_answers`, `added_by_nickname` 더함,
    #737), 아니면 다섯 키."""
    shown = [
        {
            "id": str(q.id),
            "position": q.position,
            "text": q.text,
            "answer_phase": q.answer_phase,
            "zone": q.zone,
        }
        for q in view.questions
    ]
    if detail:
        for item, q in zip(shown, view.questions, strict=True):
            item["archived"] = q.state == "archived"
            item["has_answers"] = q.has_answers
            item["added_by_nickname"] = q.added_by_nickname
    return shown


def _season_detail(view: service.SeasonView) -> dict[str, Any]:
    """계약 `SeasonDetail`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "visibility": view.visibility,
        "question_set": view.question_set,
        "reveal_at": iso(view.reveal_at),
        "contribute_closes_at": iso(view.contribute_closes_at),
        "past_season_at": iso(rules.past_season_at(view.reveal_at, view.past_season_interval)),
        "created_at": iso(view.created_at),
        "invite_code": view.shown_invite_code,
        "questions": _questions(view, detail=True),
        "closed": view.closed,
        "others_answered": view.others_answered,
    }


def _stage(view: service.SeasonView) -> str:
    """시즌 단계. 채우지 않은 뷰로 응답을 만들면 조용히 틀린 값이 나가지 않고 오류로 드러난다."""
    if view.stage is None:
        raise ValueError("SeasonView.stage was not filled")
    return view.stage


def _season_item(view: service._ListedSeason) -> dict[str, Any]:
    """계약 `OwnedSeasonItem`(주인) 또는 `JoinedSeasonItem`(답한 시즌). 키는 각 모양뿐이다."""
    if view.is_owner:
        return {**_season_detail(view), "is_owner": True, "stage": _stage(view)}
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "object_type": view.object_type,
        "reveal_at": iso(view.reveal_at),
        "stage": _stage(view),
        "closed": view.closed,
        "is_owner": False,
    }


def invite_season(
    view: service.SeasonView, people_count: int, owner_nickname: str | None
) -> dict[str, Any]:
    """계약 `InviteSeason`. 시즌 id, 주인 계정 정보, 열람 범위, 생성 시각은 넣지 않는다.

    `people_count`는 함께한 사람 수(answers 기능의 `people_count`)다. `owner_nickname`은 주인의
    지금 `nickname`(`find_invite_with_owner_nickname`, #99)이다.
    """
    return {
        "invite_code": view.shown_invite_code,
        "title": view.title,
        "theme": view.theme,
        "object_type": view.object_type,
        "reveal_at": iso(view.reveal_at),
        "stage": _stage(view),
        "questions": _questions(view),
        "closed": view.closed,
        "people_count": people_count,
        "owner_nickname": owner_nickname,
    }


@seasons_router.post(
    "/seasons",
    status_code=201,
    response_model=_SeasonResult,
    responses={
        400: {
            "description": "`invalid_body`, `invalid_title`, `invalid_theme`, "
            "`invalid_questions`, `invalid_reveal_at`, `invalid_visibility`, "
            "`invalid_question_set`, `invalid_contribute_closes_at`"
        },
        **UNAUTHORIZED_DOC,
        **TOO_MANY_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _NEW_SEASON}},
        }
    },
)
async def create(request: Request) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    code_factory = deps.invite_code_factory
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | service.Invalid | Limited | service.CodesExhausted:
        # 인증(401)이 본문 검사(400)보다 먼저라서 세션을 확인한 뒤에 본문 결과를 쓴다.
        if body is None:
            return service.Invalid("invalid_body")
        new = service.parse_new_season(body, now)
        if isinstance(new, service.Invalid):
            return new
        return await service.create_season(session, user_id, new, now, code_factory)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Invalid):
        return error(400, result.code)
    if isinstance(result, Limited):
        return too_many_requests(result.retry_after)
    if isinstance(result, service.CodesExhausted):
        _logger.warning("season request failed (invite codes exhausted)")
        return unavailable()
    log_event(request, "season_created", season_id=str(result.id))
    return JSONResponse({"season": _season_detail(result)}, status_code=201)


@seasons_router.get(
    "/seasons",
    response_model=_SeasonPage,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`"},
        **UNAUTHORIZED_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={"parameters": page_params(_PAGE_DEFAULT, _PAGE_MAX)},
)
async def list_mine(request: Request) -> Response:
    # 쿼리 검사는 DB가 필요 없지만 인증(401)이 먼저라 세션을 확인한 뒤에 결과를 쓴다.
    page = read_page(request.query_params, default=_PAGE_DEFAULT, maximum=_PAGE_MAX)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[list[service._ListedSeason], bool] | str:
        if isinstance(page, str):
            return page
        limit, after = page
        return await service.list_seasons(session, user_id, limit=limit, after=after, now=now)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    views, more = result
    cursor = encode_cursor(views[-1].created_at, views[-1].id) if more and views else None
    return JSONResponse({"seasons": [_season_item(v) for v in views], "next_cursor": cursor})


@seasons_router.get(
    "/seasons/{season_id}",
    response_model=_SeasonResult,
    responses={**UNAUTHORIZED_DOC, **NOT_FOUND_DOC, **UNAVAILABLE_DOC},
)
async def detail(request: Request, season_id: str) -> Response:
    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | None:
        wanted = parse_uuid(season_id)
        if wanted is None:
            return None
        return await service.get_season(session, user_id, wanted)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if result is None:
        return not_found()
    return JSONResponse({"season": _season_detail(result)})


@seasons_router.get("/season-options", response_model=_SeasonOptions)
async def season_options() -> Response:
    # 인증·DB·시계를 쓰지 않는다(준비 실패에도 200, 계약 "`GET /season-options`").
    return Response(_SEASON_OPTIONS_BODY, media_type="application/json")


_CHANGE_DOCS: Final[dict[int | str, dict[str, Any]]] = {
    **UNAUTHORIZED_DOC,
    **NOT_FOUND_DOC,
    **UNAVAILABLE_DOC,
}

_Change = Callable[..., Awaitable[service.SeasonView | service.Refused]]


async def _change(request: Request, season_id: str, change: _Change) -> Response:
    """두 `PUT`의 공통 흐름. 인증(401)이 먼저이고, 본문 결과는 서비스가 404·409 뒤에 쓴다."""
    deps = _deps(request)
    if deps is None:
        return unavailable()
    clock = deps.clock
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | service.Refused:
        # `now`(인증용)는 쓰지 않는다. 판단은 시즌 행을 잠근 뒤 서비스가 읽는 `clock()`으로 한다.
        return await change(session, user_id, parse_uuid(season_id), body, clock)

    result = await logged_in(request, deps, work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return error(_CHANGE_STATUS[result.code], result.code)
    return JSONResponse({"season": _season_detail(result)})


@seasons_router.put(
    "/seasons/{season_id}/reveal-at",
    response_model=_SeasonResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_reveal_at`"},
        409: {"description": "`season_revealed`"},
        **_CHANGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _REVEAL_AT_CHANGE}},
        }
    },
)
async def change_reveal_at(request: Request, season_id: str) -> Response:
    return await _change(request, season_id, service.change_reveal_at)


@seasons_router.put(
    "/seasons/{season_id}/contribute-closes-at",
    response_model=_SeasonResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_contribute_closes_at`"},
        409: {"description": "`season_revealed`, `season_closed`"},
        **_CHANGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _CONTRIBUTE_CLOSES_AT_CHANGE}},
        }
    },
)
async def change_contribute_closes_at(request: Request, season_id: str) -> Response:
    return await _change(request, season_id, service.change_contribute_closes_at)


@seasons_router.put(
    "/seasons/{season_id}/past-season-at",
    response_model=_SeasonResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_past_season_at`"},
        409: {"description": "`season_past`"},
        **_CHANGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _PAST_SEASON_AT_CHANGE}},
        }
    },
)
async def change_past_season_at(request: Request, season_id: str) -> Response:
    return await _change(request, season_id, service.change_past_season_at)


@seasons_router.put(
    "/seasons/{season_id}/visibility",
    response_model=_SeasonResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_visibility`"},
        409: {"description": "`season_revealed`, `others_answered`"},
        **_CHANGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _VISIBILITY_CHANGE}},
        }
    },
)
async def change_visibility(request: Request, season_id: str) -> Response:
    return await _change(request, season_id, service.change_visibility)


# ---------------------------------------------------------------- 시즌 관리 (#280)

_MANAGE_DOCS: Final[dict[int | str, dict[str, Any]]] = {
    409: {
        "description": "`season_revealed`, `season_closed`, `season_past`, `others_answered`, "
        "`duplicate_question`, `too_many_questions`, `question_locked`, `last_question`, "
        "`reveal_question`, `question_holds_last_visible_answer`"
    },
    **_CHANGE_DOCS,
}
_TITLE_CHANGE: Final[dict[str, Any]] = {
    "title": "SeasonRename",
    "type": "object",
    "required": ["title"],
    "properties": {"title": {"type": "string", "description": "앞뒤 공백을 지운 1-40자"}},
}
_NEW_QUESTION: Final[dict[str, Any]] = {
    "title": "NewSeasonQuestion",
    "type": "object",
    "required": ["text"],
    "properties": {
        "text": _QUESTION_TEXT_SCHEMA,
        "zone": {
            "anyOf": [
                {"type": "string", "enum": ["past", "present", "future"]},
                {"type": "null"},
            ],
            "description": "없거나 null이면 present. 그 구역의 맨 끝에 놓인다",
        },
    },
}
_QUESTION_CHANGE: Final[dict[str, Any]] = {
    "title": "SeasonQuestionChange",
    "type": "object",
    "description": "키 묶음이 정확히 `{text}`, `{archived}`, `{zone}`, `{text, zone}`, "
    "`{zone_index}` 중 하나",
    "properties": {
        "text": _QUESTION_TEXT_SCHEMA,
        "archived": {"type": "boolean"},
        "zone": {"type": "string", "enum": ["past", "present", "future"]},
        "zone_index": {"type": "integer", "minimum": 1, "description": "구역 안 자리(1부터)"},
    },
}

_Manage = Callable[..., Awaitable[service.SeasonView | service.Refused | None]]


async def _manage(
    request: Request,
    call: _Manage,
    *,
    season_id: str,
    question_id: str | None = None,
    with_body: bool = False,
    ok_status: int = 200,
) -> Response:
    """시즌 관리 엔드포인트의 공통 흐름. 인증(401)이 먼저이고, 시즌 잠금·`clock()`·검사는 서비스가
    한다. 본문을 보지 않는 엔드포인트(`with_body=False`)는 본문을 읽지 않는다."""
    deps = _deps(request)
    if deps is None:
        return unavailable()
    clock = deps.clock
    body = await json_object(request) if with_body else None

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.SeasonView | service.Refused | None:
        args: list[Any] = [session, user_id, parse_uuid(season_id)]
        if question_id is not None:
            args.append(parse_uuid(question_id))
        if with_body:
            args.append(body)
        return await call(*args, clock)

    result = await logged_in(request, deps, work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return error(_CHANGE_STATUS[result.code], result.code)
    if result is None:
        return Response(status_code=204)
    return JSONResponse({"season": _season_detail(result)}, status_code=ok_status)


@seasons_router.patch(
    "/seasons/{season_id}",
    response_model=_SeasonResult,
    responses={400: {"description": "`invalid_body`, `invalid_title`"}, **_MANAGE_DOCS},
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _TITLE_CHANGE}},
        }
    },
)
async def rename_season(request: Request, season_id: str) -> Response:
    return await _manage(request, service.rename_season, season_id=season_id, with_body=True)


@seasons_router.post(
    "/seasons/{season_id}/questions",
    status_code=201,
    response_model=_SeasonResult,
    responses={
        400: {
            "description": "`invalid_body`, `invalid_question_text`, `invalid_zone`, "
            "`invalid_zone_index`"
        },
        **_MANAGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _NEW_QUESTION}},
        }
    },
)
async def add_question(request: Request, season_id: str) -> Response:
    return await _manage(
        request, service.add_question, season_id=season_id, with_body=True, ok_status=201
    )


@seasons_router.patch(
    "/seasons/{season_id}/questions/{question_id}",
    response_model=_SeasonResult,
    responses={
        400: {
            "description": "`invalid_body`, `invalid_question_text`, `invalid_zone`, "
            "`invalid_zone_index`"
        },
        **_MANAGE_DOCS,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _QUESTION_CHANGE}},
        }
    },
)
async def change_question(request: Request, season_id: str, question_id: str) -> Response:
    return await _manage(
        request,
        service.change_question,
        season_id=season_id,
        question_id=question_id,
        with_body=True,
    )


@seasons_router.delete(
    "/seasons/{season_id}/questions/{question_id}",
    response_model=_SeasonResult,
    responses=_MANAGE_DOCS,
)
async def delete_question(request: Request, season_id: str, question_id: str) -> Response:
    return await _manage(
        request, service.delete_question, season_id=season_id, question_id=question_id
    )


@seasons_router.post(
    "/seasons/{season_id}/close", response_model=_SeasonResult, responses=_MANAGE_DOCS
)
async def close_season(request: Request, season_id: str) -> Response:
    return await _manage(request, service.close_season, season_id=season_id)


@seasons_router.post(
    "/seasons/{season_id}/reopen", response_model=_SeasonResult, responses=_MANAGE_DOCS
)
async def reopen_season(request: Request, season_id: str) -> Response:
    return await _manage(request, service.reopen_season, season_id=season_id)


@seasons_router.delete("/seasons/{season_id}", status_code=204, responses=_MANAGE_DOCS)
async def delete_season(request: Request, season_id: str) -> Response:
    return await _manage(request, service.delete_season, season_id=season_id)


# ---------------------------------------------------------------- 질문 보태기 (#737)

_ContributedQuestion = create_model(
    "ContributedQuestion", __config__=CLOSED, question_id=(uuid.UUID, ...)
)
_CONTRIBUTE_CHANGE: Final[dict[str, Any]] = {
    "title": "ContributedQuestionChange",
    "type": "object",
    "description": "키 묶음이 정확히 `{text}`, `{zone}`, `{text, zone}` 중 하나",
    "properties": {
        "text": _QUESTION_TEXT_SCHEMA,
        "zone": {"type": "string", "enum": ["past", "present", "future"]},
    },
}
_CONTRIBUTE_DOCS: Final[dict[int | str, dict[str, Any]]] = {
    400: {
        "description": "`invalid_body`, `invalid_question_text`, `invalid_zone`, "
        "`question_text_blocked`"
    },
    **UNAUTHORIZED_DOC,
    403: {"description": "`not_contributor`"},
    **NOT_FOUND_DOC,
    409: {
        "description": "`season_revealed`, `season_closed`, `contribute_closed`, "
        "`duplicate_question`, `too_many_questions`, `question_locked`, `last_question`"
    },
    **UNAVAILABLE_DOC,
}


async def _contribute(
    request: Request,
    call: Callable[[AsyncSession, uuid.UUID, SeasonDeps], Awaitable[Any]],
    *,
    ok: Callable[[Any], Response],
) -> Response:
    """보태기 세 엔드포인트의 공통 흐름: 인증(401, 쿠키면 CSRF 403) → 서비스. 시즌 잠금·`clock()`·
    검사는 서비스가 한다. 거절은 `Refused`의 코드 그대로 응답한다."""
    deps = _deps(request)
    if deps is None:
        return unavailable()

    async def work(session: AsyncSession, user_id: uuid.UUID, _now: datetime) -> Any:
        return await call(session, user_id, deps)

    result = await logged_in(request, deps, work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return error(_CHANGE_STATUS[result.code], result.code)
    return ok(result)


@invites_router.post(
    "/{code}/questions",
    status_code=201,
    response_model=_ContributedQuestion,
    responses=_CONTRIBUTE_DOCS,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _NEW_QUESTION}},
        }
    },
)
async def contribute_question(request: Request, code: str) -> Response:
    body = await json_object(request)

    async def call(session: AsyncSession, user_id: uuid.UUID, deps: SeasonDeps) -> Any:
        return await service.contribute_question(
            session, user_id, code, body, deps.clock, deps.profanity_problem
        )

    return await _contribute(
        request,
        call,
        ok=lambda made: JSONResponse({"question_id": str(made)}, status_code=201),
    )


@invites_router.patch(
    "/{code}/questions/{question_id}",
    status_code=204,
    responses=_CONTRIBUTE_DOCS,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _CONTRIBUTE_CHANGE}},
        }
    },
)
async def change_contributed_question(request: Request, code: str, question_id: str) -> Response:
    body = await json_object(request)

    async def call(session: AsyncSession, user_id: uuid.UUID, deps: SeasonDeps) -> Any:
        return await service.change_contributed_question(
            session,
            user_id,
            code,
            parse_uuid(question_id),
            body,
            deps.clock,
            deps.profanity_problem,
        )

    return await _contribute(request, call, ok=lambda _: Response(status_code=204))


@invites_router.delete(
    "/{code}/questions/{question_id}", status_code=204, responses=_CONTRIBUTE_DOCS
)
async def delete_contributed_question(request: Request, code: str, question_id: str) -> Response:
    async def call(session: AsyncSession, user_id: uuid.UUID, deps: SeasonDeps) -> Any:
        return await service.delete_contributed_question(
            session, user_id, code, parse_uuid(question_id), deps.clock
        )

    return await _contribute(request, call, ok=lambda _: Response(status_code=204))


@invites_router.get(
    "/{code}", response_model=_InviteResult, responses={**NOT_FOUND_DOC, **UNAVAILABLE_DOC}
)
async def open_invite(request: Request, code: str) -> Response:
    deps = _deps(request)
    if deps is None:
        return unavailable()
    try:
        normal = normalize_invite_code(code)
    except ValueError:
        return not_found()

    async def work(session: AsyncSession) -> tuple[dict[str, Any], uuid.UUID, str] | None:
        # 문장 셋: 시즌(주인 닉네임과 함께), 질문, 함께한 사람 수.
        found = await service.find_invite_with_owner_nickname(session, normal)
        if found is None:
            return None
        season, owner_nickname = found
        # 시즌을 찾은 뒤에만 시계를 읽는다: 없는 코드·private의 404는 시계와 상관없다. naive이거나
        # 예외면 여기서 올라가 503이다(#137). 같은 값을 공개일 질문 숨기기와 이벤트에 쓴다.
        now = require_aware(deps.clock())
        view = await service.view_of(session, season, now)
        people = await deps.people_count(session, season, now=now)
        shown = invite_season(view, people, owner_nickname)
        revealed = rules.is_revealed(season.reveal_at, now, roster_fixed_at=season.roster_fixed_at)
        phase = "after_reveal" if revealed else "before_reveal"
        return shown, season.id, phase

    try:
        found = await in_transaction(deps, work, _WHAT)
    except Unavailable:
        return unavailable()
    if found is None:
        return not_found()
    shown, season_id, phase = found
    _invite_opened(request, season_id, phase)
    return JSONResponse({"season": shown})


def _invite_opened(request: Request, season_id: uuid.UUID, phase: str) -> None:
    """`invite_opened` 이벤트(`200`에서만). `phase`는 응답을 만든 것과 같은 `clock()` 값으로 정했다
    (events-and-logs.md). 자격 증명은 있는지만 본다.
    """
    signed_in = "authorization" in request.headers or _SESSION_COOKIE in request.cookies
    log_event(
        request, "invite_opened", season_id=str(season_id), season_phase=phase, signed_in=signed_in
    )
