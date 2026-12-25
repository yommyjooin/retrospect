"""계약(#649) 성질: `GET /auth/methods`의 값과 각 엔드포인트의 준비 실패 `503`이 서로 맞는다.

`docs/architecture/contracts/auth.md` "`GET /auth/methods`":
- `phone`은 `POST /auth/otp/request`가 준비 실패 `503`을 주지 않는 상태일 때만 `true`다.
- `kakao`는 카카오 엔드포인트가 준비 실패 `503`을 주지 않는 상태일 때만 `true`다.

같은 설정으로 띄운 앱 하나에서 어떤 설정이든:
- `phone == false` ⇔ `POST /auth/otp/request`(형식이 틀린 번호)가 `503 unavailable`.
  준비된 앱이면 `400`이다("실행 환경": 발송기 없음·준비 실패 `503`은 `400`보다 먼저).
- `kakao == false` ⇔ `POST /auth/kakao/start`(Origin 없음)가 `503 unavailable`.
  준비된 앱이면 CSRF `403`이다(카카오 꺼짐·준비 실패 `503`은 `403`보다 먼저).
- 값은 "실행 환경"의 발송기 선택·카카오 켜짐과 시작할 때의 준비에서 나온 기대값과 같다.

설정 입력: `sms_sender` 줌/안 줌, `SMS_SENDER`(없음·빈 값·console·solapi·모르는 값),
`SOLAPI_*`(셋 다·하나 빠짐·하나 틀림·없음), `kakao_client` 줌/안 줌, `KAKAO_*`(셋 다·하나만·
하나 빠짐·하나 틀림·없음), `DATABASE_URL`(그대로·없음·엔진을 만들 수 없음).
키셋 준비 실패는 새 프로세스가 필요해 `test_auth_methods_unready.py`가 본다.
"""

from __future__ import annotations

import pytest
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

# isort: split
from tests.acceptance.support_auth_methods import (
    KAKAO_PROBE_READY,
    OTP_PROBE_READY,
    SOLAPI_VARS,
    Config,
    config_app,
    get_methods,
    is_readiness_503,
    kakao_probe,
    methods_of,
    otp_probe,
)
from tests.acceptance.support_kakao import KAKAO_ENV

_SMS_ENV = st.sampled_from([None, "", "console", " Console\t", "solapi", "SOLAPI ", "nope"])
_SOLAPI = st.sampled_from(
    ["ok", "none", *(f"missing:{n}" for n in SOLAPI_VARS), *(f"bad:{n}" for n in SOLAPI_VARS)]
)
_KAKAO_ENV = st.sampled_from(
    [
        "ok",
        "none",
        *(f"only:{n}" for n in KAKAO_ENV),
        *(f"missing:{n}" for n in KAKAO_ENV),
        *(f"bad:{n}" for n in KAKAO_ENV),
    ]
)
_DATABASE = st.sampled_from(["keep", "keep", "keep", "none", "broken"])

configs = st.builds(
    Config,
    sender=st.booleans(),
    sms_env=_SMS_ENV,
    solapi=_SOLAPI,
    kakao=st.booleans(),
    kakao_env=_KAKAO_ENV,
    database=_DATABASE,
)


@settings(
    max_examples=60,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(c=configs)
def test_methods_matches_the_readiness_503_of_otp_request_and_kakao_start(
    migrated: str, c: Config
) -> None:
    with pytest.MonkeyPatch.context() as mp, config_app(mp, c) as (client, sender, kakao):
        phone, kakao_on = methods_of(get_methods(client))
        otp = otp_probe(client)
        start = kakao_probe(client)
        again = methods_of(get_methods(client))
    # phone == false ⇔ otp/request 준비 실패 503
    assert (not phone) == is_readiness_503(otp), (c, phone, otp.status_code, otp.text)
    if phone:
        assert otp.status_code == OTP_PROBE_READY, (c, otp.status_code, otp.text)
    # kakao == false ⇔ kakao/start 준비 실패 503
    assert (not kakao_on) == is_readiness_503(start), (c, kakao_on, start.status_code, start.text)
    if kakao_on:
        assert start.status_code == KAKAO_PROBE_READY, (c, start.status_code, start.text)
    # 계약 문장으로 낸 기대값
    assert (phone, kakao_on) == (c.expected_phone(), c.expected_kakao()), c
    # 다른 요청이 오가도 값은 그대로
    assert again == (phone, kakao_on), c
    assert sender.sent == []
    assert kakao.calls() == (0, 0, 0)


@pytest.mark.parametrize(
    ("sms_env", "solapi"),
    [
        (None, "ok"),
        ("console", "none"),
        ("solapi", "ok"),
        ("solapi", "missing:SOLAPI_SENDER_NUMBER"),
        ("nope", "ok"),
    ],
    ids=["unset", "console", "solapi-ok", "solapi-missing-number", "unknown"],
)
@pytest.mark.parametrize("database", ["keep", "none"], ids=["ready", "no-engine"])
def test_phone_matches_otp_request_503_for_each_sender_setting(
    migrated: str, sms_env: str | None, solapi: str, database: str
) -> None:
    c = Config(
        sender=False,
        sms_env=sms_env,
        solapi=solapi,
        kakao=False,
        kakao_env="none",
        database=database,
    )
    with pytest.MonkeyPatch.context() as mp, config_app(mp, c) as (client, _sender, _kakao):
        phone, _ = methods_of(get_methods(client))
        otp = otp_probe(client)
    assert phone == c.expected_phone()
    assert (not phone) == is_readiness_503(otp), (otp.status_code, otp.text)


@pytest.mark.parametrize(
    "kakao_env",
    [
        "ok",
        "none",
        "only:KAKAO_REST_API_KEY",
        "missing:KAKAO_REDIRECT_URI",
        "bad:KAKAO_CLIENT_SECRET",
    ],
    ids=["all-three", "none", "only-key", "no-redirect", "bad-secret"],
)
@pytest.mark.parametrize("database", ["keep", "broken"], ids=["ready", "no-engine"])
def test_kakao_matches_kakao_start_503_for_each_kakao_setting(
    migrated: str, kakao_env: str, database: str
) -> None:
    c = Config(
        sender=True,
        sms_env=None,
        solapi="none",
        kakao=False,
        kakao_env=kakao_env,
        database=database,
    )
    with pytest.MonkeyPatch.context() as mp, config_app(mp, c) as (client, _sender, kakao):
        _, kakao_on = methods_of(get_methods(client))
        start = kakao_probe(client)
    assert kakao_on == c.expected_kakao()
    assert (not kakao_on) == is_readiness_503(start), (start.status_code, start.text)
    assert kakao.calls() == (0, 0, 0)
