"""예약 작업 층(#173, contracts/reveal-job.md "코드 자리").

기능(`app.features.*`) 위의 층이다. `app.core`, 기반 모듈(`app.config`, `app.db`, `app.security`,
`app.logs`), 기능 패키지의 공개 이름만 import하고 `app.sms`는 import하지 않는다. 거꾸로 코어·기능·
`app.main`·`app.api`는 이 층을 import하지 않는다(`server/pyproject.toml` import-linter).
"""
