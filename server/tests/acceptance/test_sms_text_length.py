"""계약(#64): `docs/architecture/server-foundation.md` "`app.sms`" — 문자 본문은 지금 문구를 그대로
쓰고, 로그인(`contracts/auth.md`)과 계정 삭제(`contracts/accounts-delete.md`) 본문 둘 다 단문(SMS)
90바이트 안이다. `SolapiSender`는 `type`을 `SMS`로 고정하므로 넘으면 솔라피가 거절한다.

바이트 수는 국내 단문 기준인 cp949(EUC-KR 계열)로 센다. cp949로 인코딩할 수 없는 글자가 있으면
그 자체로 실패다. 인증번호 자리는 실제로 발급된 6자리라 길이가 늘 같다.
"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from fastapi.testclient import TestClient

# isort: split
from tests.acceptance.support import FakeClock, create_auth_app, e164, extract_code, new_phone
from tests.acceptance.support_delete import DELETE_SMS_WORDS

SMS_MAX_BYTES = 90


def test_login_and_account_delete_sms_texts_fit_in_90_cp949_bytes(auth_db: Any) -> None:
    from app.sms import ConsoleSender

    sender = ConsoleSender()
    clock = FakeClock()
    phone = new_phone()
    with TestClient(create_auth_app(sms_sender=sender, clock=clock)) as client:
        r = client.post("/auth/otp/request", json={"phone": phone})
        assert r.status_code == 202, r.text
        login_text = sender.sent[-1][1]
        v = client.post("/auth/otp/verify", json={"phone": phone, "code": extract_code(login_text)})
        assert v.status_code == 200, v.text
        clock.advance(timedelta(seconds=60))
        d = client.post("/me/delete/otp", headers={"Authorization": f"Bearer {v.json()['token']}"})
        assert d.status_code == 202, d.text
        delete_text = sender.sent[-1][1]

    assert [to for to, _ in sender.sent] == [e164(phone)] * 2
    assert DELETE_SMS_WORDS in delete_text
    for kind, text in (("login", login_text), ("account_delete", delete_text)):
        size = len(text.encode("cp949"))
        assert size <= SMS_MAX_BYTES, f"{kind} 문자 본문이 단문 90바이트를 넘는다: {size}바이트"
