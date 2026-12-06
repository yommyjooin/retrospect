"""계약 경로 `app.api.common` (server-foundation "예외 로그", contracts/answers.md "페이지 나누기").

#46부터 정의는 `app.core.http`에 있고 이 모듈은 같은 함수를 다시 내보내기만 한다. 새 코드는 이
경로를 import하지 않는다(`app.core.http`를 쓴다). `log_failure`의 로거 이름은 그대로
`app.api.common`이다.
"""

from app.core.http import encode_cursor, log_failure, read_page

__all__ = ["encode_cursor", "log_failure", "read_page"]
