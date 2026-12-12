"""계약: `docs/architecture/contracts/cleanup-job.md` (#284) "코드 자리 (`app.jobs`)".

- `app.jobs.cleanup`은 `app.core`, 기반 모듈(`app.config`, `app.db`, `app.logs`), 기능 패키지의
  공개 이름(`app.features.<기능>` 패키지)만 import한다. 기능의 `service`·`api` 모듈과 `app.sms`를
  import하지 않는다.
- 같은 `app.jobs` 안의 모듈 import는 막지 않는다(공용 도우미를 둘 수 있다).

import 그래프는 import-linter가 쓰는 `grimp`로 직접 만든다.
"""

from __future__ import annotations

from typing import Any

import grimp
import pytest

ALLOWED = ("app.core", "app.config", "app.db", "app.logs", "app.jobs")
FEATURES = ("auth", "seasons", "answers", "accounts")
MODULE = "app.jobs.cleanup"


@pytest.fixture(scope="module")
def graph() -> Any:
    return grimp.build_graph("app")


def _under(module: str, package: str) -> bool:
    return module == package or module.startswith(package + ".")


def test_app_jobs_cleanup_module_exists(graph: Any) -> None:
    assert MODULE in graph.modules


def test_app_jobs_cleanup_imports_only_core_foundation_and_feature_packages(graph: Any) -> None:
    allowed_features = {f"app.features.{f}" for f in FEATURES} | {"app.features"}
    imported = graph.find_modules_directly_imported_by(MODULE)
    bad = sorted(
        m
        for m in imported
        if _under(m, "app") and not any(_under(m, p) for p in ALLOWED) and m not in allowed_features
    )
    assert bad == []


def test_app_jobs_cleanup_does_not_reach_app_sms_or_feature_services(graph: Any) -> None:
    imported = graph.find_modules_directly_imported_by(MODULE)
    assert [m for m in imported if _under(m, "app.sms")] == []
    for f in FEATURES:
        for part in ("service", "api"):
            target = f"app.features.{f}.{part}"
            assert [m for m in imported if _under(m, target)] == []
