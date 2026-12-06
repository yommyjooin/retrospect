"""계약 경로 `app.services.answers` (server-foundation.md): `AnswerView`.

#46부터 정의는 answers 기능(`app.features.answers`)에 있고 이 모듈은 다시 내보내기만 한다. 새 코드는
이 경로를 import하지 않는다.
"""

from app.features.answers import AnswerView

__all__ = ["AnswerView"]
