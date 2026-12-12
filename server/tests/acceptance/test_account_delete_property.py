"""계약: `docs/architecture/contracts/accounts-delete.md` "용어", `GET /me/delete/preview`, `POST
/me/delete`.

성질(무작위 시즌·답 배치마다):
- 미리 보기의 `seasons_to_delete`는 내가 주인이고 남의 답(다른 계정의 답)이 없는
  시즌, `seasons_to_keep`은 남의 답이 하나 이상인 내 시즌. 둘 다 `created_at` 내림차순, 같으면 `id`
  오름차순. `answer_count`는 모든 시즌의 내 답 개수.
- 삭제 뒤 남는 행: 지울 시즌과 그 질문·답은 없고, 남길 시즌은 `owner_user_id`가 `NULL`, 남의 시즌은
  그대로.
  답은 "내 답이 아니고 지운 시즌의 답도 아닌 것"이 정확히 남는다. 질문은 지우지 않은 시즌의 것이
  남는다.

배치는 DB에 직접 넣는다(계약 밖에서 넣은 행: 공개 뒤 질문의 답 포함).
"""

from __future__ import annotations

import asyncio
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support import UTC, random_invite_code
from tests.acceptance.support_answers import AFTER, BEFORE, Person
from tests.acceptance.support_delete import DeleteApi

AUTHORS = ("me", "other", "third", "fourth")
PHASES = (BEFORE, BEFORE, AFTER)  # 질문 세 개: 앞, 앞, 뒤
BASE = datetime(2030, 6, 1, tzinfo=UTC)


@dataclass
class SeasonPlan:
    owner: str  # "me" | "other"
    created: int  # BASE + created초 (같은 값이면 created_at이 같다)
    answers: list[tuple[int, str]]  # (질문 번호, 쓴 사람)


@dataclass
class Seeded:
    seasons: dict[uuid.UUID, SeasonPlan] = field(default_factory=dict)
    titles: dict[uuid.UUID, str] = field(default_factory=dict)
    created: dict[uuid.UUID, datetime] = field(default_factory=dict)
    questions: dict[uuid.UUID, uuid.UUID] = field(default_factory=dict)  # 질문 -> 시즌
    answers: dict[uuid.UUID, tuple[uuid.UUID, str]] = field(
        default_factory=dict
    )  # 답 -> (시즌, 쓴 사람)


@st.composite
def season_plans(draw: st.DrawFn) -> SeasonPlan:
    owner = draw(st.sampled_from(["me", "me", "other"]))
    created = draw(st.integers(0, 3))
    raw = draw(
        st.lists(st.tuples(st.integers(0, 2), st.sampled_from(AUTHORS)), min_size=0, max_size=7)
    )
    seen: set[tuple[int, str]] = set()
    answers: list[tuple[int, str]] = []
    for q, who in raw:
        if (q, who) in seen:  # 계정은 질문 하나에 답 하나(answers 계약)
            continue
        seen.add((q, who))
        answers.append((q, who))
    return SeasonPlan(owner=owner, created=created, answers=answers)


def seed(url: str, plans: list[SeasonPlan], ids: dict[str, str]) -> Seeded:
    from sqlalchemy import insert

    # isort: split
    from app.db.models import Answer, Question, Season
    from app.db.session import create_engine

    out = Seeded()

    async def go() -> None:
        eng = create_engine(url)
        try:
            async with eng.begin() as conn:
                for i, plan in enumerate(plans):
                    sid = uuid.uuid4()
                    created = BASE + timedelta(seconds=plan.created)
                    title = f"성질 시즌 {i}-{sid.hex[:6]}"
                    await conn.execute(
                        insert(Season).values(
                            id=sid,
                            owner_user_id=uuid.UUID(ids[plan.owner]),
                            title=title,
                            theme=None,
                            reveal_at=datetime(2031, 12, 25, tzinfo=UTC),
                            invite_code=random_invite_code(),
                            created_at=created,
                        )
                    )
                    out.seasons[sid] = plan
                    out.titles[sid] = title
                    out.created[sid] = created
                    qids = [uuid.uuid4() for _ in PHASES]
                    for pos, (qid, phase) in enumerate(zip(qids, PHASES, strict=True), start=1):
                        await conn.execute(
                            insert(Question).values(
                                id=qid,
                                season_id=sid,
                                text=f"질문 {pos}",
                                position=pos,
                                answer_phase=phase,
                                # #295: 공개 전 질문 행은 구역이 있어야 한다(CHECK).
                                zone="present" if phase == BEFORE else None,
                            )
                        )
                        out.questions[qid] = sid
                    for n, (q, who) in enumerate(plan.answers):
                        aid = uuid.uuid4()
                        await conn.execute(
                            insert(Answer).values(
                                id=aid,
                                question_id=qids[q],
                                author_nickname=f"닉{who}",
                                user_id=uuid.UUID(ids[who]),
                                body=f"성질 답 {n} {aid.hex}",
                                created_at=created + timedelta(microseconds=n),
                            )
                        )
                        out.answers[aid] = (sid, who)
        finally:
            await eng.dispose()

    asyncio.run(go())
    return out


def snapshot(
    url: str, seeded: Seeded
) -> tuple[dict[uuid.UUID, Any], set[uuid.UUID], set[uuid.UUID]]:
    """이 배치의 시즌(id -> owner), 남은 질문 id, 남은 답 id."""
    from sqlalchemy import select

    # isort: split
    from app.db.models import Answer, Question, Season
    from app.db.session import create_engine

    async def go() -> tuple[dict[uuid.UUID, Any], set[uuid.UUID], set[uuid.UUID]]:
        eng = create_engine(url)
        try:
            async with eng.connect() as conn:
                seasons = {
                    r[0]: r[1]
                    for r in await conn.execute(
                        select(Season.id, Season.owner_user_id).where(
                            Season.id.in_(list(seeded.seasons))
                        )
                    )
                }
                questions = {
                    r[0]
                    for r in await conn.execute(
                        select(Question.id).where(Question.id.in_(list(seeded.questions)))
                    )
                }
                answers = {
                    r[0]
                    for r in await conn.execute(
                        select(Answer.id).where(Answer.id.in_(list(seeded.answers)))
                    )
                }
            return seasons, questions, answers
        finally:
            await eng.dispose()

    return asyncio.run(go())


def expected_lists(seeded: Seeded) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    to_delete: list[uuid.UUID] = []
    to_keep: list[uuid.UUID] = []
    for sid, plan in seeded.seasons.items():
        if plan.owner != "me":
            continue
        if any(who != "me" for _, who in plan.answers):
            to_keep.append(sid)
        else:
            to_delete.append(sid)

    def ordered(ids: list[uuid.UUID]) -> list[dict[str, str]]:
        by_id = sorted(ids, key=str)
        by_time = sorted(by_id, key=lambda s: seeded.created[s], reverse=True)
        return [{"id": str(s), "title": seeded.titles[s]} for s in by_time]

    return ordered(to_delete), ordered(to_keep)


def test_preview_and_deletion_follow_the_season_rules_for_any_arrangement(
    dapi: DeleteApi, migrated: str
) -> None:
    url = migrated
    other = dapi.person("성질남")
    third = dapi.person("성질셋")
    fourth = dapi.person("성질넷")

    @given(plans=st.lists(season_plans(), min_size=0, max_size=5))
    @settings(
        max_examples=30,
        deadline=None,
        suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    )
    def check(plans: list[SeasonPlan]) -> None:
        me: Person = dapi.person()
        ids = {
            "me": me.user_id,
            "other": other.user_id,
            "third": third.user_id,
            "fourth": fourth.user_id,
        }
        seeded = seed(url, plans, ids)
        to_delete, to_keep = expected_lists(seeded)
        my_count = sum(1 for _, who in seeded.answers.values() if who == "me")

        body = dapi.preview_ok(me)
        assert body == {
            "answer_count": my_count,
            "seasons_to_delete": to_delete,
            "seasons_to_keep": to_keep,
        }

        dapi.delete_me(me)

        seasons, questions, answers = snapshot(url, seeded)
        deleted = {uuid.UUID(s["id"]) for s in to_delete}
        kept = {uuid.UUID(s["id"]) for s in to_keep}
        assert set(seasons) == set(seeded.seasons) - deleted
        for sid in kept:
            assert seasons[sid] is None, "남길 시즌은 주인이 없다"
        for sid, plan in seeded.seasons.items():
            if plan.owner == "other":
                assert str(seasons[sid]) == other.user_id, "남의 시즌의 주인은 그대로"
        assert questions == {q for q, s in seeded.questions.items() if s not in deleted}
        assert answers == {
            a for a, (s, who) in seeded.answers.items() if who != "me" and s not in deleted
        }
        assert dapi.me(other.token).status_code == 200
        assert dapi.me(third.token).status_code == 200
        assert dapi.me(fourth.token).status_code == 200

    check()
