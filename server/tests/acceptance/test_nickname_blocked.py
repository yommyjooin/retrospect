"""계약: `docs/architecture/contracts/answers.md` "막는 이름"(#76 2b, 12-06 대표 N8, 0f09585).

- 목록은 `server/app/nickname_words.toml` 하나. 문자열 배열 6개: `impersonation_exact`,
  `impersonation_contains`, `profanity`, `profanity_allow`, `modifiers`, `nouns`.
  각 낱말은 그 낱말의 `nickname_key_of` 값으로 맞춘다.
- 정리한 닉네임의 비교 키 K: (1) K가 `impersonation_exact`의 한 낱말과 같다 (2) K가
  `impersonation_contains`의 한 낱말을 품는다 (3) `profanity`의 한 낱말이 K에 나타나는 자리 중
  `profanity_allow`의 어떤 낱말이 나타나는 자리에 완전히 덮이지 않는 것이 있다 → 막는 이름.
- 막는 이름은 `400 invalid_nickname`. `POST /me/profile`, `PUT /me/nickname`,
  `POST /me/nickname-suggestions`의 입력에 적용한다. 이미 저장된 닉네임은 그대로 둔다(N16).
- 반드시 있는 것: `impersonation_exact`에 `나`, `impersonation_contains`에 `운영자`, `관리자`,
  `Retrospect`, `탈퇴한 사용자`, `profanity`에 `시발`, `rape`, `profanity_allow`에 `시발점`,
  `grape`(`rape`가 `grape`의 끝에 맞닿은 쌍, 12-07 대표, fd6bc9b).
- `modifiers`·`nouns`의 낱말은 그 자체로 닉네임 규칙을 통과하고 막는 이름이 아니다. 모든
  `modifiers` + U+0020 + 모든 `nouns` 조합도 막는 이름이 아니고 20자 이하다.
- 응답과 로그에 목록이나 걸린 낱말이 나오지 않는다.

테스트는 반드시 있는 낱말만 이름으로 쓴다. 성질 테스트의 기대값은 파일의 목록에 계약 규칙을 적용해
계산한다.
"""

from __future__ import annotations

import json
import logging
import os
import shutil
import subprocess
import sys
import tomllib
import uuid
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_answers import (
    AnswerApi,
    Person,
    assert_error,
    nickname_result,
    temp_nickname,
)
from tests.acceptance.support_icons import fresh_icon
from tests.acceptance.support_nickname import (
    REQUIRED_WORDS,
    WORD_LISTS,
    WORDS_FILE,
    assert_suggestions,
    is_blocked,
    load_words,
    profile_now,
    word_key,
)

BLOCKED = [
    pytest.param("나", id="na-exact"),
    pytest.param(" 나 ", id="na-exact-spaces"),
    pytest.param("운영자", id="operator"),
    pytest.param("진짜운영자", id="operator-inside"),
    pytest.param("운 영 자 1", id="operator-spaced"),
    pytest.param("관리자", id="admin"),
    pytest.param("관리자님", id="admin-prefix"),
    pytest.param("Retrospect", id="retrospect"),
    pytest.param("retrospect", id="retrospect-lower"),
    pytest.param("RETROSPECT봇", id="retrospect-upper-bot"),
    pytest.param("re trospect", id="retrospect-spaced"),
    pytest.param("\uff32\uff45\uff54\uff52\uff4f\uff53\uff50\uff45\uff43\uff54", id="retro-fullw"),
    pytest.param("나의Retrospect", id="retrospect-inside"),
    pytest.param("탈퇴한 사용자", id="withdrawn"),
    pytest.param("탈퇴한사용자", id="withdrawn-joined"),
    pytest.param("탈퇴한 사용자2", id="withdrawn-suffix"),
    pytest.param("시발", id="profanity"),
    pytest.param("시 발", id="profanity-spaced"),
    pytest.param("시발점시발", id="allow-then-profanity"),
    pytest.param("시발시발점", id="profanity-then-allow"),
    pytest.param("점시발", id="profanity-after-jeom"),
]
ALLOWED = [
    pytest.param("나무", id="namu"),
    pytest.param("하나", id="hana"),
    pytest.param("나 무", id="na-mu-spaced"),
    pytest.param("시발점", id="allow-word"),
    pytest.param("시발 점", id="allow-word-spaced"),
    pytest.param("시발점시발점", id="allow-twice"),
]


def _value(param: Any) -> str:
    value: str = param.values[0]
    return value


# ---------------------------------------------------------------- 목록 파일


def test_the_word_file_is_toml_with_exactly_the_six_string_arrays() -> None:
    with WORDS_FILE.open("rb") as f:
        data = tomllib.load(f)
    assert set(data) == set(WORD_LISTS), sorted(data)
    for name in WORD_LISTS:
        assert isinstance(data[name], list), name
        assert all(isinstance(w, str) for w in data[name]), name


@pytest.mark.parametrize(
    ("list_name", "word"),
    [(name, w) for name, ws in REQUIRED_WORDS.items() for w in ws],
    ids=[
        "exact-na",
        "contains-operator",
        "contains-admin",
        "contains-retrospect",
        "contains-withdrawn",
        "profanity",
        "profanity-rape",
        "profanity-allow",
        "profanity-allow-grape",
    ],
)
def test_the_word_file_has_every_word_the_contract_requires(list_name: str, word: str) -> None:
    words = load_words()
    assert word_key(word) in words.keys(list_name), (list_name, word)


def test_every_modifier_and_noun_passes_the_rules_and_is_not_blocked() -> None:
    words = load_words()
    for w in (*words.modifiers, *words.nouns):
        assert nickname_result(w) is not None, w
        assert not is_blocked(w, words), w


def test_every_modifier_space_noun_pair_is_not_blocked_and_at_most_20_chars() -> None:
    words = load_words()
    for m in words.modifiers:
        for n in words.nouns:
            pair = f"{m} {n}"
            assert len(pair) <= 20, pair
            assert not is_blocked(pair, words), pair


def test_the_contract_examples_follow_from_the_rule_and_the_file() -> None:
    words = load_words()
    for p in BLOCKED:
        assert is_blocked(_value(p), words), _value(p)
    for p in ALLOWED:
        assert not is_blocked(_value(p), words), _value(p)


# ---------------------------------------------------------------- 세 엔드포인트


def via_profile(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person()
    return api.post_profile(p.token, {"nickname": value, "icon": fresh_icon()}), p


def via_put(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person(temp_nickname())
    return api.put_nickname(p.token, {"nickname": value}), p


def via_suggestions(api: AnswerApi, value: str) -> tuple[httpx.Response, Person]:
    p = api.person()
    return api.nickname_suggestions(p.token, {"nickname": value}), p


ENDPOINTS = [
    pytest.param(via_profile, id="post-profile"),
    pytest.param(via_put, id="put-nickname"),
    pytest.param(via_suggestions, id="suggestions"),
]
Call = Callable[[AnswerApi, str], tuple[httpx.Response, Person]]


@pytest.mark.parametrize("call", ENDPOINTS)
@pytest.mark.parametrize("value", BLOCKED)
def test_a_blocked_name_is_400_invalid_nickname_and_changes_nothing(
    aapi: AnswerApi, call: Call, value: str
) -> None:
    r, p = call(aapi, value)
    assert_error(r, 400, "invalid_nickname")
    assert r.json() == {"error": "invalid_nickname"}
    assert profile_now(aapi, p)["nickname"] == p.nickname


@pytest.mark.parametrize("call", ENDPOINTS)
@pytest.mark.parametrize("value", ALLOWED)
def test_a_name_that_only_looks_close_to_a_blocked_word_is_accepted(
    aapi: AnswerApi, call: Call, value: str
) -> None:
    r, p = call(aapi, value)
    if call is via_suggestions:
        assert_suggestions(r)
        return
    assert r.status_code in (200, 201), (value, r.text)
    assert r.json()["nickname"] == nickname_result(value)
    assert profile_now(aapi, p)["nickname"] == nickname_result(value)


def test_the_400_for_a_blocked_name_cannot_be_told_apart_from_a_forbidden_character(
    aapi: AnswerApi,
) -> None:
    p = aapi.person(temp_nickname())
    blocked = aapi.put_nickname(p.token, {"nickname": "관리자"})
    forbidden = aapi.put_nickname(p.token, {"nickname": "Gini​"})
    assert (blocked.status_code, blocked.content) == (forbidden.status_code, forbidden.content)
    assert "관리자" not in blocked.text


def test_blocked_names_leave_no_word_in_the_logs(
    aapi: AnswerApi, caplog: pytest.LogCaptureFixture
) -> None:
    p = aapi.person(temp_nickname())
    with caplog.at_level(logging.DEBUG):
        for value in ("관리자", "RETROSPECT봇", "시발점시발", "탈퇴한사용자"):
            assert_error(aapi.put_nickname(p.token, {"nickname": value}), 400, "invalid_nickname")
            assert_error(
                aapi.nickname_suggestions(p.token, {"nickname": value}), 400, "invalid_nickname"
            )
    logs = "\n".join(r.getMessage() for r in caplog.records).lower()
    for fragment in ("관리자", "retrospect", "시발", "탈퇴한"):
        assert fragment not in logs, fragment


# ---------------------------------------------------------------- 이미 저장된 이름


async def test_an_already_saved_blocked_name_is_left_as_it_is(
    aapi: AnswerApi, auth_db: Any
) -> None:
    # 계약 밖에서 저장된 막는 이름(목록이 늘기 전에 지은 이름과 같은 상태)을 만든다.
    p = aapi.person(temp_nickname())
    from sqlalchemy import text

    async with auth_db.begin() as conn:
        await conn.execute(
            text("UPDATE users SET nickname = '관리자', nickname_key = '관리자' WHERE id = :id"),
            {"id": uuid.UUID(p.user_id)},
        )
    body = profile_now(aapi, p)
    assert body["nickname"] == "관리자"
    assert aapi.get_nickname(p.token).json() == {"nickname": "관리자"}
    # 다른 계정은 여전히 그 키를 쓸 수 없다(겹침 검사 전에 막는 이름 검사가 400).
    q = aapi.person()
    r = aapi.post_profile(q.token, {"nickname": "관리자", "icon": fresh_icon()})
    assert_error(r, 400, "invalid_nickname")
    # 그대로 둔 계정도 다른 이름으로는 바꿀 수 있다.
    r = aapi.put_nickname(p.token, {"nickname": "Qzx별빛"})
    assert r.status_code == 200, r.text
    assert profile_now(aapi, p)["nickname"] == "Qzx별빛"


# ---------------------------------------------------------------- 성질

FRAGMENTS = st.sampled_from(
    [
        "나",
        "무",
        "하",
        "가",
        "운영",
        "자",
        "관리",
        "시",
        "발",
        "점",
        "탈퇴한",
        "사용자",
        "Retro",
        "spect",
        "RE",
        "tro",
        " ",
        "별",
    ]
)
PROPERTY_SETTINGS = settings(
    deadline=None,
    suppress_health_check=[HealthCheck.too_slow, HealthCheck.function_scoped_fixture],
    max_examples=150,
)


def test_a_name_is_rejected_as_blocked_exactly_when_the_rule_says_so(aapi: AnswerApi) -> None:
    # 프로필이 이미 있는 계정의 `POST /me/profile`: ② 닉네임 검사 다음이 ③ 아이콘 검사다.
    # 아이콘을 틀리게 보내면 막는 이름은 `invalid_nickname`, 아니면 `invalid_icon`이고
    # 바뀌는 것이 없다.
    words = load_words()
    p = aapi.person(temp_nickname())

    @given(parts=st.lists(FRAGMENTS, min_size=1, max_size=8))
    @PROPERTY_SETTINGS
    def check(parts: list[str]) -> None:
        value = "".join(parts)
        if nickname_result(value) is None:
            return
        r = aapi.post_profile(p.token, {"nickname": value, "icon": {}})
        expected = "invalid_nickname" if is_blocked(value, words) else "invalid_icon"
        assert_error(r, 400, expected)

    check()


# ---------------------------------------------------------------- 규칙 3의 자리 경계
#
# "완전히 덮인다" = 욕설 자리 (s, e)와 허용 낱말 자리 (a, b)에서 a <= s 이고 e <= b.
# 반드시 있는 쌍 중 `시발`/`시발점`은 시작이, `rape`/`grape`는 끝이 맞닿는다(fd6bc9b).
# 이 두 쌍은 늘 쓰고(skip 없음), 파일에서 같은 성질을 가진 쌍을 더 찾으면 그것도 쓴다.

_REQUIRED_TOUCHING = {"start": ("시발점", "시발"), "end": ("grape", "rape")}


def _touching_allow_words(where: str) -> list[str]:
    """`profanity` 낱말이 시작(`"start"`)이나 끝(`"end"`)에 맞닿아 들어 있는 허용 낱말 중
    규칙상 막는 이름이 아니고 닉네임 규칙을 통과하는 것(반드시 있는 쌍은 빼고)."""
    words = load_words()
    profanity = words.keys("profanity")
    required = word_key(_REQUIRED_TOUCHING[where][0])
    out = []
    for a in sorted(words.keys("profanity_allow")):
        if a == required:
            continue
        touching = [
            p
            for p in profanity
            if p != a and (a.startswith(p) if where == "start" else a.endswith(p))
        ]
        if touching and nickname_result(a) == a and not is_blocked(a, words):
            out.append(a)
    return out


@pytest.mark.parametrize(
    "name",
    ["grape", "별grape", "grape별", "별grape별", "grapegrape"],
    ids=["grape", "star-grape", "grape-star", "star-grape-star", "grape-twice"],
)
def test_rape_at_the_end_of_grape_is_covered_so_the_name_is_accepted(
    aapi: AnswerApi, name: str
) -> None:
    # 욕설 `rape`의 끝 e와 허용 `grape`의 끝 b가 같다(e == b): 덮인다.
    p = aapi.person(temp_nickname())
    r = aapi.post_profile(p.token, {"nickname": name, "icon": {}})
    assert_error(r, 400, "invalid_icon")


@pytest.mark.parametrize(
    "name",
    ["rape", "별rape", "rape별", "graperape", "rapegrape", "rape grape"],
    ids=["rape", "star-rape", "rape-star", "grape-rape", "rape-grape", "rape-sp-grape"],
)
def test_rape_not_covered_by_grape_is_blocked(aapi: AnswerApi, name: str) -> None:
    # `grape`의 맞닿지 않은 쪽(`g`)을 자르면 허용 낱말이 사라지고 욕설 자리는 남는다.
    # 허용 낱말 바깥에 `rape`가 한 번 더 나오면 그 자리는 덮이지 않는다.
    p = aapi.person(temp_nickname())
    r = aapi.post_profile(p.token, {"nickname": name, "icon": {}})
    assert_error(r, 400, "invalid_nickname")


@pytest.mark.parametrize("where", ["start", "end"], ids=["start-touch", "end-touch"])
def test_a_profanity_word_touching_the_edge_of_an_allow_word_is_covered(
    aapi: AnswerApi, where: str
) -> None:
    words = load_words()
    required_allow, required_profanity = _REQUIRED_TOUCHING[where]
    # 반드시 있는 쌍: 조건 없이 단언한다.
    assert is_blocked(required_profanity, words)
    assert not is_blocked(required_allow, words)
    p = aapi.person(temp_nickname())
    for name in (
        required_allow,
        f"별{required_allow}",
        f"{required_allow}별",
        f"별{required_allow}별",
    ):
        r = aapi.post_profile(p.token, {"nickname": name, "icon": {}})
        assert_error(r, 400, "invalid_icon")
    cut = required_allow[1:] if where == "end" else required_allow[:-1]
    assert cut == required_profanity
    r = aapi.post_profile(p.token, {"nickname": cut, "icon": {}})
    assert_error(r, 400, "invalid_nickname")

    # 파일에서 더 찾은 쌍(있으면).
    extra = _touching_allow_words(where)
    for a in extra:
        # 낱말 그대로, 그리고 앞뒤에 다른 글자를 붙여 K 안의 자리를 옮긴 이름.
        for name in (a, f"별{a}", f"{a}별", f"별{a}별"):
            if nickname_result(name) is None or is_blocked(name, words):
                continue
            r = aapi.post_profile(p.token, {"nickname": name, "icon": {}})
            assert_error(r, 400, "invalid_icon")
    # 대조: 맞닿지 않은 쪽 글자를 하나 자르면 허용 낱말이 사라지고 욕설 자리는 남아 막힌다.
    for a in extra:
        cut = a[1:] if where == "end" else a[:-1]
        if nickname_result(cut) is None or not is_blocked(cut, words):
            continue
        r = aapi.post_profile(p.token, {"nickname": cut, "icon": {}})
        assert_error(r, 400, "invalid_nickname")


def test_a_touching_allow_word_is_accepted_by_put_nickname_too(aapi: AnswerApi) -> None:
    p = aapi.person(temp_nickname())
    r = aapi.put_nickname(p.token, {"nickname": "grape"})
    assert r.status_code == 200, r.text
    assert profile_now(aapi, p)["nickname"] == "grape"
    r = aapi.put_nickname(p.token, {"nickname": "rape"})
    assert_error(r, 400, "invalid_nickname")
    assert profile_now(aapi, p)["nickname"] == "grape"


def _file_fragments() -> list[str]:
    """파일의 욕설·허용 낱말과 그 앞·뒤 조각(자리 경계를 만드는 재료)."""
    words = load_words()
    frags: set[str] = {"별", "Qz"}
    for w in (*words.keys("profanity"), *words.keys("profanity_allow")):
        frags.add(w)
        for i in range(1, len(w)):
            frags.update((w[:i], w[i:]))
    return sorted(f for f in frags if f)


def test_names_made_of_listed_words_are_blocked_exactly_when_rule_3_says_so(
    aapi: AnswerApi,
) -> None:
    words = load_words()
    p = aapi.person(temp_nickname())

    @given(parts=st.lists(st.sampled_from(_file_fragments()), min_size=1, max_size=4))
    @PROPERTY_SETTINGS
    def check(parts: list[str]) -> None:
        value = "".join(parts)
        if nickname_result(value) is None:
            return
        r = aapi.post_profile(p.token, {"nickname": value, "icon": {}})
        expected = "invalid_nickname" if is_blocked(value, words) else "invalid_icon"
        assert_error(r, 400, expected)

    check()


# ---------------------------------------------------------------- 틀린 목록 파일
#
# 계약(53cb0e9): 파일을 읽지 못하거나, 배열 6개 중 하나라도 없거나 문자열 배열이 아니거나,
# "반드시 있는 것"이 빠졌으면 `create_app`이 예외로 끝난다. 계약은 파일 위치
# (`server/app/nickname_words.toml`)만 정하고 바꿔 끼울 방법은 정하지 않는다.
# 그래서 `app/` 폴더를 임시 폴더에 복사해 그 사본의 파일만 바꾸고, 별도 프로세스에서
# 그 사본의 `create_app()`을 부른다.

_START_SCRIPT = """
import sys
sys.path.insert(0, sys.argv[1])
import app
assert app.__file__.startswith(sys.argv[1]), app.__file__
try:
    from app.main import create_app
    create_app()
except Exception:
    print("RAISED")
    sys.exit(3)
print("STARTED")
"""


def _start(server_copy: Any) -> subprocess.CompletedProcess[str]:
    env = {k: v for k, v in os.environ.items() if k not in {"PYTHONPATH"}}
    return subprocess.run(  # noqa: S603
        [sys.executable, "-c", _START_SCRIPT, str(server_copy)],
        cwd=server_copy,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def _toml(data: dict[str, Any]) -> str:
    lines = []
    for name, value in data.items():
        if isinstance(value, list):
            items = ", ".join(json.dumps(v, ensure_ascii=False) for v in value)
            lines.append(f"{name} = [{items}]")
        else:
            lines.append(f"{name} = {json.dumps(value, ensure_ascii=False)}")
    return "\n".join(lines) + "\n"


@pytest.fixture
def server_copy(tmp_path: Any) -> Any:
    dst = tmp_path / "server"
    shutil.copytree(
        WORDS_FILE.parents[1] / "app",
        dst / "app",
        ignore=shutil.ignore_patterns("__pycache__"),
    )
    return dst


def _original() -> dict[str, Any]:
    with WORDS_FILE.open("rb") as f:
        return dict(tomllib.load(f))


def test_the_app_starts_with_an_unchanged_copy_of_the_word_file(server_copy: Any) -> None:
    # 아래 실패 테스트의 대조군: 사본 자체는 시작한다.
    r = _start(server_copy)
    assert r.returncode == 0 and "STARTED" in r.stdout, (r.stdout, r.stderr[-2000:])


def _broken_cases() -> list[Any]:
    cases: list[Any] = [
        pytest.param("missing-file", id="missing-file"),
        pytest.param("not-toml", id="not-toml"),
    ]
    cases += [pytest.param(f"drop:{n}", id=f"drop-{n}") for n in WORD_LISTS]
    cases += [pytest.param(f"number:{n}", id=f"number-in-{n}") for n in WORD_LISTS]
    cases += [pytest.param(f"string:{n}", id=f"string-not-array-{n}") for n in WORD_LISTS]
    i = 0
    for name, words in REQUIRED_WORDS.items():
        for _w in words:
            cases.append(pytest.param(f"required:{name}:{i}", id=f"without-required-{i}"))
            i += 1
    return cases


def _required_by_index(i: int) -> tuple[str, str]:
    return [(n, w) for n, ws in REQUIRED_WORDS.items() for w in ws][i]


@pytest.mark.parametrize("case", _broken_cases())
def test_create_app_raises_when_the_word_file_is_broken(server_copy: Any, case: str) -> None:
    path = server_copy / "app" / WORDS_FILE.name
    data = _original()
    kind, _, rest = case.partition(":")
    if kind == "missing-file":
        path.unlink()
    elif kind == "not-toml":
        path.write_text("modifiers = [\n", encoding="utf-8")
    else:
        if kind == "drop":
            del data[rest]
        elif kind == "number":
            data[rest] = [*data[rest], 7]
        elif kind == "string":
            data[rest] = "낱말"
        elif kind == "required":
            name, word = _required_by_index(int(rest.split(":")[1]))
            data[name] = [w for w in data[name] if word_key(w) != word_key(word)]
        path.write_text(_toml(data), encoding="utf-8")
    r = _start(server_copy)
    assert r.returncode == 3 and "RAISED" in r.stdout, (case, r.stdout, r.stderr[-2000:])
