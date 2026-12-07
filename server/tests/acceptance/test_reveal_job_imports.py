"""계약: `docs/architecture/contracts/reveal-job.md` (#173) "코드 자리 (`app.jobs`)".

- `app.jobs`는 `app.core`, 기반 모듈(`app.config`, `app.db`, `app.security`, `app.logs`), 기능
  패키지의 공개 이름(`app.features.<기능>` 패키지)만 import한다.
  기능의 `service`·`api` 모듈을 직접 import하지 않는다. `app.sms`는 import하지 않는다.
- `app.core`, `app.features.*`, `app.main`, `app.api`는 `app.jobs`를 import하지 않는다(간접 포함).
- `server/pyproject.toml`의 `[tool.importlinter]`에 이 규칙이 있고 `lint-imports`가 통과한다.

import 그래프는 import-linter가 쓰는 `grimp`로 직접 만든다(설정 파일과 상관없이 확인한다).
"""

from __future__ import annotations

import subprocess
import tomllib
from typing import Any

import grimp
import pytest

# isort: split
from tests.acceptance.support import SERVER_DIR

FOUNDATION = ("app.core", "app.config", "app.db", "app.security", "app.logs", "app.jobs")
FEATURES = ("auth", "seasons", "answers", "accounts")


@pytest.fixture(scope="module")
def graph() -> Any:
    return grimp.build_graph("app")


def _under(module: str, package: str) -> bool:
    return module == package or module.startswith(package + ".")


def test_app_jobs_reveal_module_exists(graph: Any) -> None:
    assert "app.jobs.reveal" in graph.modules


def test_app_jobs_imports_only_core_foundation_and_feature_packages(graph: Any) -> None:
    jobs = sorted(m for m in graph.modules if _under(m, "app.jobs"))
    assert jobs
    allowed_features = {f"app.features.{f}" for f in FEATURES} | {"app.features"}
    bad: list[tuple[str, str]] = []
    for m in jobs:
        for imported in graph.find_modules_directly_imported_by(m):
            if not _under(imported, "app"):
                continue
            if any(_under(imported, p) for p in FOUNDATION) or imported in allowed_features:
                continue
            bad.append((m, imported))
    assert bad == []


def test_app_jobs_does_not_import_app_sms(graph: Any) -> None:
    jobs = sorted(m for m in graph.modules if _under(m, "app.jobs"))
    assert jobs
    bad = [
        (m, imported)
        for m in jobs
        for imported in graph.find_modules_directly_imported_by(m)
        if _under(imported, "app.sms")
    ]
    assert bad == []


@pytest.mark.parametrize(
    "importer", ["app.core", "app.features", "app.main", "app.api"], ids=lambda m: m
)
def test_lower_layers_do_not_import_app_jobs(graph: Any, importer: str) -> None:
    assert importer in graph.modules
    assert not graph.chain_exists(importer=importer, imported="app.jobs", as_packages=True)


def test_import_linter_config_mentions_app_jobs_and_passes() -> None:
    config = tomllib.loads((SERVER_DIR / "pyproject.toml").read_text(encoding="utf-8"))
    contracts = config["tool"]["importlinter"]["contracts"]
    mentioning = [c for c in contracts if "app.jobs" in repr(c)]
    assert len(mentioning) >= 2, "app.jobs 규칙 두 개(위 층·아래 층)"
    result = subprocess.run(
        ["uv", "run", "lint-imports"],  # noqa: S607 - 개발 도구
        cwd=SERVER_DIR,
        capture_output=True,
        text=True,
        timeout=300,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
