"""`/invites/{code}/summary`, `/invites/{code}/answers`, `/invites/{code}/reveal-seen`,
`/answers/{answer_id}` 엔드포인트 (docs/architecture/contracts/answers.md).
`/me/nickname`은 accounts 기능이다.

모두 로그인이 필요하다. `/invites/{code}/*`는 혼자 시즌(`private`)도 그 주인에게는 찾아 준다
(`viewer_id`, #172). 주인이 아니면 형식이 틀린 코드·없는 코드와 같은 404다.
인증은 경로의 다른 검사(초대 코드 형식, `answer_id` 형식, 존재 여부)보다
먼저다(`app.features.auth.logged_in`). 형식이 틀린 초대 코드는 세션을 확인한 뒤 시즌을 찾는
SELECT 없이 404다.

`GET /invites/{code}/answers`는 401 → 404 → limit → cursor → question_id → author_nickname 순서로
검사한다.

응답의 답(`AnswerItem`)에는 계정 id, 번호가 없다. 로그에는 예외 종류 이름만 남긴다.

행동 이벤트(`answer_written`, `answer_edited`, `answer_deleted`, `reveal_seen`,
contracts/events-and-logs.md)는 커밋이 끝난 뒤 성공 응답을 만들기 직전에 남긴다.
`reveal_seen`은 처음 기록한 `201`에만 남긴다. 이벤트 값은 이미 실행하는 문장에서 읽은 것만 쓴다.

OpenAPI(#86): 아래 `_` 모델은 문서용이다. 엔드포인트는 모든 분기에서
`Response`를 직접 돌려주므로 FastAPI가 응답을 이 모델로 거르거나 바꾸지 않는다.
본문·쿼리는 직접 읽는다(`openapi_extra`로 문서에만).
문서 모델에는 기본값·예시를 두지 않는다(공개 전 남의 답 본문이 문서에 들어갈 자리가 없게).
"""

from __future__ import annotations

import dataclasses
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Annotated, Any, Final, Literal

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, WithJsonSchema, create_model
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.datastructures import QueryParams

from app.core.clock import Clock
from app.core.http import (
    encode_cursor,
    error,
    iso,
    json_object,
    not_found,
    read_page,
)
from app.core.nickname import nickname_lookup_key
from app.core.openapi import (
    CLOSED,
    NOT_FOUND_DOC,
    UNAUTHORIZED_DOC,
    UNAVAILABLE_DOC,
    page_params,
    request_body,
)
from app.core.text import parse_uuid
from app.features.answers import service
from app.features.answers.service import AnswerView, Icon
from app.features.auth import logged_in
from app.features.seasons import (
    find_by_invite_code,
    find_invite_with_owner_nickname,
    invite_season,
)
from app.invite_codes import normalize_invite_code
from app.logs import log_event

_WHAT = "answer"

# `GET /invites/{code}/answers` 페이지 크기 (contracts/answers.md).
_PAGE_DEFAULT = 50
_PAGE_MAX = 100

# 계약의 오류 코드 → 상태 코드. 닉네임·처음 짓기 코드(`invalid_nickname`, `nickname_taken`,
# `invalid_icon`, `icon_taken`, `profile_exists`, `profile_required`)는 accounts 기능이다.
_STATUS: Final = {
    "invalid_body": 400,
    "invalid_question": 400,
    "invalid_nickname": 400,
    "invalid_answer_body": 400,
    "not_participant": 403,
    "not_found": 404,
    "nickname_required": 409,
    "question_not_open": 409,
    "already_answered": 409,
    "season_full": 409,
    "not_revealed": 409,
    "last_visible_answer": 409,
    "solo_season": 409,
    "season_deleted": 409,
    "season_closed": 409,
    "season_past": 409,
    "question_deleted": 409,
    "question_archived": 409,
}


# ---------------------------------------------------------------- OpenAPI 문서용 모양

# 계약 "사람 아이콘"의 `Icon`: 9개 정수 키와 개수(`0 ≤ 값 < 개수`). 문서용 사본이다.
# accounts 기능의 부위 표와 같아야 한다(단위 테스트가 대조한다).
_ICON_PARTS: Final[tuple[tuple[str, int], ...]] = (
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
# 문서 모델 `Icon`. 답·참여자(여기)와 프로필·후보(accounts 기능)가 같은 스키마 하나를 가리키도록
# 공개한다(`IconDoc`).
IconDoc = create_model(
    "Icon",
    __config__=CLOSED,
    **{  # type: ignore[call-overload]
        name: (
            Annotated[int, WithJsonSchema({"type": "integer", "minimum": 0, "maximum": count - 1})],
            ...,
        )
        for name, count in _ICON_PARTS
    },
)

_AnswerItem = create_model(
    "AnswerItem",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    question_id=(uuid.UUID, ...),
    author_nickname=(str, ...),
    author_icon=(IconDoc, Field(description="쓴 계정의 지금 아이콘")),
    created_at=(datetime, ...),
    body=(
        str | None,
        Field(
            description=(
                "볼 수 없는 본문은 null(계약 `AnswerItem`). 공개 전에는 남의 답 행이 오지 않는다"
            )
        ),
    ),
    is_mine=(bool, ...),
    is_private=(
        bool,
        Field(description="나만 보는 답인지. 남의 나만 보는 답은 오지 않으므로 남의 답은 늘 false"),
    ),
)
_AnswerResult = create_model("AnswerResult", __config__=CLOSED, answer=(_AnswerItem, ...))
_AnswerPage = create_model(
    "AnswerPage",
    __config__=CLOSED,
    answers=(list[_AnswerItem], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)
_Viewer = create_model(
    "SummaryViewer",
    __config__=CLOSED,
    is_owner=(bool, ...),
    is_participant=(bool, ...),
    reveal_seen=(bool, Field(description="이 시즌의 연출 본 기록이 있는지(답을 모두 지워도 남음)")),
    can_contribute=(
        bool,
        Field(
            description="질문을 보탤 수 있는 계정이면 true(주인이 아닌 참여자, 공개 전, 마감 전)"
        ),
    ),
    contribute_closes_at=(
        datetime | None,
        Field(description="can_contribute가 true이면 보태기 마감, 아니면 null(#737)"),
    ),
)
_QuestionSummary = create_model(
    "QuestionSummary",
    __config__=CLOSED,
    question_id=(uuid.UUID, ...),
    has_mine=(bool, ...),
    added_by_nickname=(str | None, Field(description="보탠 질문이면 보탠 사람의 지금 닉네임")),
    added_by_me=(bool, ...),
    locked=(
        bool | None,
        Field(description="내가 보탠 질문이면 그 질문의 답 있음. 남이 보탠 질문은 null"),
    ),
)
_Participant = create_model(
    "SummaryParticipant",
    __config__=CLOSED,
    nickname=(str, ...),
    icon=(IconDoc, ...),
    is_me=(bool, ...),
)
_SeasonSummary = create_model(
    "SeasonSummary",
    __config__=CLOSED,
    questions=(list[_QuestionSummary], ...),
    participants=(list[_Participant], ...),
)
# 시즌 모양은 seasons 라우터가 문서에 올린 `InviteSeason`을 가리킨다(같은 값, seasons 계약).
# `$ref` 하나만 두면 pydantic이 자기 정의에서 찾으려다 실패하므로 `allOf`로 감싼다.
_InviteSeasonRef = Annotated[
    dict[str, Any],
    WithJsonSchema({"allOf": [{"$ref": "#/components/schemas/InviteSeason"}]}),
]
_SummaryResult = create_model(
    "SummaryResult",
    __config__=CLOSED,
    season=(_InviteSeasonRef, ...),
    viewer=(_Viewer, ...),
    summary=(
        _SeasonSummary | None,
        Field(description="볼 수 있는 계정(참여자·시즌 주인)이 아니면 null"),
    ),
)

_NewAnswer = create_model("NewAnswer", question_id=(str, ...), body=(str, ...))
# PATCH 본문 문서. 두 키 모두 선택이지만 하나 이상 있어야 한다(없으면 `invalid_body`).
# 요청 본문은 직접 읽으므로(`_patch_fields`) 손으로 쓴 스키마로 문서에만 적는다
# (seasons `NewSeason`과 같은 방식).
_ANSWER_EDIT: Final[dict[str, Any]] = {
    "title": "AnswerEdit",
    "type": "object",
    "description": "`body`·`is_private` 중 하나 이상(둘 다 없으면 `invalid_body`)",
    "properties": {
        "body": {"type": "string", "description": "앞뒤 공백을 지운 1-2000자"},
        "is_private": {"type": "boolean", "description": "true 나만 보기, false 다시 남기기"},
    },
}
_RevealSeenResult = create_model(
    "RevealSeenResult",
    __config__=CLOSED,
    reveal_seen_at=(datetime, Field(description="처음 기록한 시각")),
)

# `GET /invites/{code}/answers` 쿼리 문서. 값은 `read_page`·`_question_filter`가 직접 읽는다.
# 문서 순서: question_id → author_nickname → limit → cursor.
_PAGE_PARAMS: Final[list[dict[str, Any]]] = [
    {
        "name": "question_id",
        "in": "query",
        "required": False,
        "description": "이 시즌의 질문 하나만",
        "schema": {"type": "string", "format": "uuid"},
    },
    {
        "name": "author_nickname",
        "in": "query",
        "required": False,
        "description": "이 닉네임의 계정이 남긴 답만(범위 안에서)",
        "schema": {"type": "string"},
    },
    *page_params(_PAGE_DEFAULT, _PAGE_MAX),
]


@dataclass(frozen=True)
class AnswerDeps:
    """시작할 때 준비가 끝난 것들. DB 엔진이나 `PhoneCrypto`가 없으면 `app.state.answers`는 None."""

    sessionmaker: async_sessionmaker[AsyncSession]
    clock: Clock


invite_answers_router = APIRouter(prefix="/invites")
answers_router = APIRouter(prefix="/answers")
diary_router = APIRouter(prefix="/me")


def _deps(request: Request) -> AnswerDeps | None:
    deps: AnswerDeps | None = getattr(request.app.state, "answers", None)
    return deps


def _refused(refusal: service.Refused) -> JSONResponse:
    return error(_STATUS[refusal.code], refusal.code)


def _icon_body(icon: Icon) -> dict[str, int]:
    """계약 `Icon`: 9개 키와 저장한 값 그대로."""
    return dataclasses.asdict(icon)


def _answer_item(view: AnswerView) -> dict[str, Any]:
    """계약 `AnswerItem`. 키는 정확히 이것뿐이다."""
    return {
        "id": str(view.id),
        "question_id": str(view.question_id),
        "author_nickname": view.author_nickname,
        "author_icon": _icon_body(view.author_icon),
        "created_at": iso(view.created_at),
        "body": view.body,
        "is_mine": view.is_mine,
        "is_private": view.is_private,
    }


def _invite_code(code: str) -> str | None:
    try:
        return normalize_invite_code(code)
    except ValueError:
        return None


# ---------------------------------------------------------------- /invites/{code}/*


@invite_answers_router.get(
    "/{code}/summary",
    response_model=_SummaryResult,
    responses={**UNAUTHORIZED_DOC, **NOT_FOUND_DOC, **UNAVAILABLE_DOC},
)
async def summary(request: Request, code: str) -> Response:
    normal = _invite_code(code)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | None:
        if normal is None:
            return None  # 형식이 틀린 코드: 시즌을 찾지 않는다
        found = await find_invite_with_owner_nickname(session, normal, viewer_id=user_id)
        if found is None:
            return None
        season, owner_nickname = found
        result = await service.read_summary(session, season, user_id, now)
        return _summary_body(result, owner_nickname)

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if result is None:
        return not_found()
    return JSONResponse(result)


def _summary_body(result: service.SummaryResult, owner_nickname: str | None) -> dict[str, Any]:
    """`read_summary` 결과와 주인의 지금 닉네임(#99) → 응답 본문."""
    summary = None
    if result.summary is not None:
        summary = {
            "questions": [
                {
                    "question_id": str(q.question_id),
                    "has_mine": q.has_mine,
                    "added_by_nickname": q.added_by_nickname,
                    "added_by_me": q.added_by_me,
                    "locked": q.locked,
                }
                for q in result.summary.questions
            ],
            "participants": [
                {"nickname": p.nickname, "icon": _icon_body(p.icon), "is_me": p.is_me}
                for p in result.summary.participants
            ],
        }
    return {
        "season": invite_season(result.season, result.people_count, owner_nickname),
        "viewer": {
            "is_owner": result.is_owner,
            "is_participant": result.participant,
            "reveal_seen": result.reveal_seen,
            "can_contribute": result.can_contribute,
            "contribute_closes_at": (
                iso(result.contribute_closes_at) if result.contribute_closes_at else None
            ),
        },
        "summary": summary,
    }


def _question_filter(request: Request) -> tuple[bool, uuid.UUID | None]:
    """(맞는지, 질문 id). 없으면 (True, None).

    여러 번이거나 UUID가 아니면(빈 값 포함) (False, None).
    """
    values = request.query_params.getlist("question_id")
    if not values:
        return True, None
    wanted = parse_uuid(values[0]) if len(values) == 1 else None
    return wanted is not None, wanted


def _author_filter(request: Request) -> tuple[bool, str | None]:
    """(맞는지, 조회 키). 없으면 (True, None).

    여러 번이거나 조회 키가 없으면(빈 값·길이 밖·금지 글자) (False, None).
    """
    values = request.query_params.getlist("author_nickname")
    if not values:
        return True, None
    key = nickname_lookup_key(values[0]) if len(values) == 1 else None
    return key is not None, key


@invite_answers_router.get(
    "/{code}/answers",
    response_model=_AnswerPage,
    responses={
        400: {
            "description": (
                "`invalid_limit`, `invalid_cursor`, `invalid_question`, `invalid_nickname`"
            )
        },
        **UNAUTHORIZED_DOC,
        **NOT_FOUND_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={"parameters": _PAGE_PARAMS},
)
async def list_page(request: Request, code: str) -> Response:
    normal = _invite_code(code)
    # 쿼리 검사는 DB가 필요 없지만 401 → 404 → limit → cursor → question_id → author_nickname
    # 순서로 알린다.
    page = read_page(request.query_params, default=_PAGE_DEFAULT, maximum=_PAGE_MAX)
    question_ok, question_id = _question_filter(request)
    author_ok, author_key = _author_filter(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[list[AnswerView], bool] | service.Refused | str:
        if normal is None:
            return service.Refused("not_found")
        season = await find_by_invite_code(session, normal, viewer_id=user_id)
        if season is None:
            return service.Refused("not_found")
        if isinstance(page, str):
            return page
        if not question_ok:
            return service.Refused("invalid_question")
        limit, after = page
        return await service.list_answer_page(
            session,
            season,
            user_id,
            now,
            question_id=question_id,
            author=(author_ok, author_key),
            limit=limit,
            after=after,
        )

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    if isinstance(result, service.Refused):
        return _refused(result)
    views, more = result
    cursor = encode_cursor(views[-1].created_at, views[-1].id) if more and views else None
    return JSONResponse({"answers": [_answer_item(v) for v in views], "next_cursor": cursor})


@invite_answers_router.post(
    "/{code}/answers",
    status_code=201,
    response_model=_AnswerResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_question`, `invalid_answer_body`"},
        **UNAUTHORIZED_DOC,
        403: {"description": "`not_participant`"},
        **NOT_FOUND_DOC,
        409: {
            "description": "`nickname_required`, `question_not_open`, `already_answered`, "
            "`season_full`, `season_closed`, `season_past`"
        },
        **UNAVAILABLE_DOC,
    },
    openapi_extra=request_body(_NewAnswer),
)
async def create(request: Request, code: str) -> Response:
    normal = _invite_code(code)
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[AnswerView, uuid.UUID, str] | service.Refused:
        if normal is None:
            return service.Refused("not_found")
        season = await find_by_invite_code(session, normal, viewer_id=user_id)
        if season is None:
            return service.Refused("not_found")
        if body is None:
            return service.Refused("invalid_body")
        made = await service.create_answer(session, season, user_id, body, now)
        if isinstance(made, service.Refused):
            return made
        written, phase = made
        return written, season.id, phase

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    written, season_id, phase = result
    # 커밋 뒤(contracts/events-and-logs.md "행동 이벤트").
    log_event(request, "answer_written", season_id=str(season_id), question_phase=phase)
    return JSONResponse({"answer": _answer_item(written)}, status_code=201)


@invite_answers_router.post(
    "/{code}/reveal-seen",
    status_code=201,
    response_model=_RevealSeenResult,
    responses={
        200: {"description": "이미 기록됨(처음 값)", "model": _RevealSeenResult},
        **UNAUTHORIZED_DOC,
        403: {"description": "`not_participant`"},
        **NOT_FOUND_DOC,
        409: {"description": "`not_revealed`"},
        **UNAVAILABLE_DOC,
    },
)
async def reveal_seen(request: Request, code: str) -> Response:
    """연출 본 기록. 요청 본문은 보지 않는다."""
    normal = _invite_code(code)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[datetime, bool, uuid.UUID] | service.Refused:
        if normal is None:
            return service.Refused("not_found")
        season = await find_by_invite_code(session, normal, viewer_id=user_id)
        if season is None:
            return service.Refused("not_found")
        recorded = await service.record_reveal_seen(session, season, user_id, now)
        if isinstance(recorded, service.Refused):
            return recorded
        seen_at, created = recorded
        return seen_at, created, season.id

    result = await logged_in(request, _deps(request), work, _WHAT)
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    seen_at, created, season_id = result
    if created:
        # 커밋 뒤, 처음 기록한 201에만(contracts/events-and-logs.md).
        log_event(request, "reveal_seen", season_id=str(season_id))
    return JSONResponse({"reveal_seen_at": iso(seen_at)}, status_code=201 if created else 200)


# ---------------------------------------------------------------- /answers/{answer_id}


async def _mine(
    session: AsyncSession, answer_id: str, user_id: uuid.UUID
) -> service.MyAnswer | None:
    wanted = parse_uuid(answer_id)
    if wanted is None:
        return None
    return await service.find_my_answer(session, wanted, user_id)


def _patch_fields(body: dict[str, Any] | None) -> tuple[str | None, bool | None] | service.Refused:
    """PATCH 본문 검사 ③④ → (새 본문, 새 `is_private`). 없는 키는 None.

    ③ `invalid_body`: JSON 객체가 아님, `body`·`is_private` 키가 둘 다 없음, `is_private`가 JSON
    `true`/`false`가 아님. ④ `body` 키가 있으면 작성과 같은 규칙(`invalid_answer_body`).
    """
    if body is None or ("body" not in body and "is_private" not in body):
        return service.Refused("invalid_body")
    is_private: bool | None = None
    if "is_private" in body:
        raw = body["is_private"]
        if type(raw) is not bool:  # JSON true/false만(0, 1, "true", null은 아니다)
            return service.Refused("invalid_body")
        is_private = raw
    text: str | None = None
    if "body" in body:
        text = service.parse_body(body["body"])
        if text is None:
            return service.Refused("invalid_answer_body")
    return text, is_private


@answers_router.patch(
    "/{answer_id}",
    response_model=_AnswerResult,
    responses={
        400: {"description": "`invalid_body`, `invalid_answer_body`"},
        **UNAUTHORIZED_DOC,
        **NOT_FOUND_DOC,
        409: {
            "description": "`season_deleted`, `question_deleted`, `question_archived`, "
            "`season_closed`, `season_past`, `solo_season`, `last_visible_answer`"
        },
        **UNAVAILABLE_DOC,
    },
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": _ANSWER_EDIT}},
        }
    },
)
async def edit(request: Request, answer_id: str) -> Response:
    """고쳐 남기기, 나만 보기, 다시 남기기, 저장. 공개 전후 상관없이 받는다.

    지운 시즌의 답, 지운·보관한 질문의 답(#353), 지난 시즌에서 `body`가 있는 요청(#293),
    닫힌 시즌에서 `body`가 있거나 다시 남기기인 요청(#426), 혼자 시즌의 나만 보기 상태 바꾸기,
    마지막 보이는 답 숨기기(공개 전후 같다)만 409다(#176, #420).
    계정 행을 `FOR UPDATE`로 잠가 같은 계정의 고치기·지우기를 줄 세운다
    (`account_lock="exclusive"`).
    """
    body = await json_object(request)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> tuple[AnswerView, uuid.UUID] | service.Refused:
        mine = await _mine(session, answer_id, user_id)
        if mine is None:
            return service.Refused("not_found")
        fields = _patch_fields(body)
        if isinstance(fields, service.Refused):
            return fields
        text, is_private = fields
        updated = await service.update_answer(
            session, mine, body=text, is_private=is_private, now=now
        )
        if isinstance(updated, service.Refused):
            return updated
        return updated, mine.season_id

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    edited, season_id = result
    log_event(request, "answer_edited", season_id=str(season_id))
    return JSONResponse({"answer": _answer_item(edited)})


@answers_router.delete(
    "/{answer_id}",
    status_code=204,
    responses={
        **UNAUTHORIZED_DOC,
        **NOT_FOUND_DOC,
        409: {"description": "`last_visible_answer`"},
        **UNAVAILABLE_DOC,
    },
)
async def delete(request: Request, answer_id: str) -> Response:
    """내 답 지우기. 마지막 보이는 답(공개 전후 같다)만 409다(혼자 시즌 제외, 시즌 주인도
    같다, #176, #420).
    계정 행을 `FOR UPDATE`로 잠근다(PATCH와 같다).
    """

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> service.Refused | uuid.UUID:
        mine = await _mine(session, answer_id, user_id)
        if mine is None:
            return service.Refused("not_found")
        refused = await service.delete_answer(session, mine, now=now)
        if refused is not None:
            return refused
        return mine.season_id

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="exclusive")
    if isinstance(result, Response):
        return result
    if isinstance(result, service.Refused):
        return _refused(result)
    log_event(request, "answer_deleted", season_id=str(result))
    return Response(status_code=204)


# ---------------------------------------------------------------- /me/diary (contracts/diary.md)

_DIARY_PAGE_DEFAULT = 20
_DIARY_PAGE_MAX = 50
_DIARY_CURSOR_MAX = 200

_QuestionStateDoc = Literal["visible", "archived", "deleted"]
_DiaryAnswerDoc = create_model(
    "DiaryAnswer",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    question_id=(uuid.UUID, ...),
    question_text=(str, ...),
    answer_phase=(str, Field(description="`before_reveal` 또는 `after_reveal`")),
    question_state=(
        _QuestionStateDoc,
        Field(description="질문 상태(#322). 보관한 질문·지운 질문의 답도 든다"),
    ),
    body=(str, Field(description="보는 계정의 답 본문. 나만 보는 답·지운 시즌도 있다")),
    created_at=(datetime, ...),
    is_private=(bool, ...),
)
_DiaryStage = Literal["before_reveal", "revealed", "past"]
_DiarySeasonDoc = create_model(
    "DiarySeason",
    __config__=CLOSED,
    id=(uuid.UUID, ...),
    title=(str, ...),
    reveal_at=(datetime, ...),
    revealed=(bool, ...),
    stage=(
        _DiaryStage,
        Field(description="시즌 단계(#293). 닫힌 시즌·지운 시즌도 같게 계산한다"),
    ),
    is_solo=(bool, ...),
    is_deleted=(bool, ...),
    is_closed=(bool, Field(description="닫힌 시즌이면 true(#322)")),
    invite_code=(
        str | None,
        Field(description="보여주는 형 XXXX-XXXX. 지운 시즌이면 null(#544)"),
    ),
    answers=(
        list[_DiaryAnswerDoc],
        Field(description="이 시즌의 보는 계정의 답 전부. 비지 않는다"),
    ),
)
_DiaryPageDoc = create_model(
    "DiaryPage",
    __config__=CLOSED,
    seasons=(list[_DiarySeasonDoc], ...),
    next_cursor=(str | None, Field(description="다음 페이지 커서. 없으면 null")),
)


def _diary_page(params: QueryParams) -> tuple[int, str | None] | str:
    """`limit`(`read_page` 규칙)과 `cursor`(한 번, 길이 1~200)를 읽는다.

    커서 모양은 서비스가 본다.
    """
    limit = read_page(
        QueryParams([(k, v) for k, v in params.multi_items() if k == "limit"]),
        default=_DIARY_PAGE_DEFAULT,
        maximum=_DIARY_PAGE_MAX,
    )
    if isinstance(limit, str):
        return limit
    cursors = params.getlist("cursor")
    if not cursors:
        return limit[0], None
    if len(cursors) > 1 or not 1 <= len(cursors[0]) <= _DIARY_CURSOR_MAX:
        return "invalid_cursor"
    return limit[0], cursors[0]


@diary_router.get(
    "/diary",
    response_model=_DiaryPageDoc,
    responses={
        400: {"description": "`invalid_limit`, `invalid_cursor`"},
        **UNAUTHORIZED_DOC,
        **UNAVAILABLE_DOC,
    },
    openapi_extra={"parameters": page_params(_DIARY_PAGE_DEFAULT, _DIARY_PAGE_MAX)},
)
async def diary(request: Request) -> Response:
    page = _diary_page(request.query_params)

    async def work(
        session: AsyncSession, user_id: uuid.UUID, now: datetime
    ) -> dict[str, Any] | str:
        if isinstance(page, str):
            return page
        limit, cursor = page
        return await service.read_diary(session, user_id, now, limit=limit, cursor=cursor)

    result = await logged_in(request, _deps(request), work, _WHAT, account_lock="none")
    if isinstance(result, Response):
        return result
    if isinstance(result, str):
        return error(400, result)
    return JSONResponse(result)
