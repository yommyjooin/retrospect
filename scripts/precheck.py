#!/usr/bin/env python3
"""검수를 부르기 전에 빠진 것을 한 번에 찾는다(#883).

쓰는 법: python3 scripts/precheck.py [--repo 작업폴더]
종료 코드: 0 모두 통과, 1 어긋난 것이 있음, 2 확인하지 못한 것만 있음(통과가 아니다).

읽기만 한다. fetch하지 않고, 레포 파일과 git 객체를 만들지 않는다. 임시 파일은 임시 폴더에 둔다.
`origin/main`과의 공통 조상 뒤에 HEAD가 바꾼 파일을 본다. 커밋하지 않은 변경은 5번이 알린다.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

_BASE = "origin/main"
_BUDGET_SECONDS = 55.0

_OK, _FAIL, _UNKNOWN, _SKIP = "통과", "실패", "확인 못 함", "해당 없음"

_API_INPUTS = (
    "server/app/",
    "server/pyproject.toml",
    "server/uv.lock",
    "web/scripts/gen-api-types.mjs",
    "web/package-lock.json",
    "web/src/lib/api/openapi.json",
    "web/src/lib/api/schema.d.ts",
)
_API_OUTPUTS = ("web/src/lib/api/openapi.json", "web/src/lib/api/schema.d.ts")
_CI_YML = ".github/workflows/ci.yml"
_CI_STEPS_TEST = "web/tests/rules/ci-steps.test.ts"


class _Unchecked(Exception):
    """도구가 없거나 시간이 모자라 확인하지 못했다."""


class _Repo:
    def __init__(self, path: str) -> None:
        self.deadline = time.monotonic() + _BUDGET_SECONDS
        self.root = Path(self.run(["git", "rev-parse", "--show-toplevel"], cwd=Path(path)).strip())
        try:
            self.base_sha = self.git("rev-parse", "--verify", f"{_BASE}^{{commit}}").strip()
            self.merge_base = self.git("merge-base", self.base_sha, "HEAD").strip()
        except _Unchecked as error:
            raise _Unchecked(
                f"{_BASE}을 찾지 못했다. git fetch origin 뒤에 다시 돌린다\n{error}"
            ) from None
        # (상태, 경로). 이름 바꾸기는 지움+더함으로 본다(새 경로도 목록에 있어야 한다).
        fields = self.git(
            "diff", "--name-status", "--no-renames", "-z", self.merge_base, "HEAD"
        ).split("\0")
        self.changes = list(zip(fields[0::2], fields[1::2], strict=False))

    def run(
        self,
        command: list[str],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        ok: tuple[int, ...] = (0,),
    ) -> str:
        return self.result(command, cwd=cwd, env=env, ok=ok).stdout

    def result(
        self,
        command: list[str],
        *,
        cwd: Path | None = None,
        env: dict[str, str] | None = None,
        ok: tuple[int, ...] = (0,),
    ) -> subprocess.CompletedProcess[str]:
        left = self.deadline - time.monotonic()
        name = " ".join(command[:3])
        if left <= 0:
            raise _Unchecked(f"시간 {_BUDGET_SECONDS:.0f}초를 넘겨 돌리지 않았다: {name}")
        try:
            done = subprocess.run(  # noqa: S603 - 셸 없이, 명령은 이 파일이 정한다
                command,
                cwd=cwd or self.root,
                env={**os.environ, **(env or {})},
                capture_output=True,
                text=True,
                errors="replace",
                stdin=subprocess.DEVNULL,
                timeout=left,
            )
        except subprocess.TimeoutExpired:
            raise _Unchecked(f"시간 안에 끝나지 않았다: {name}") from None
        except OSError as error:
            raise _Unchecked(f"실행하지 못했다: {name} ({error})") from None
        if done.returncode not in ok:
            raise _Unchecked(f"명령 실패(종료 {done.returncode}): {name}\n{_tail(done)}")
        return done

    def git(self, *args: str) -> str:
        return self.run(["git", "-c", "core.quotepath=false", *args])

    def show(self, path: str) -> str | None:
        """HEAD에 있는 파일 내용. 없으면 None."""
        if not self.git("ls-tree", "--name-only", "HEAD", "--", path).strip():
            return None
        return self.git("show", f"HEAD:{path}")

    def added(self, pattern: str) -> list[str]:
        return [p for status, p in self.changes if status == "A" and re.fullmatch(pattern, p)]


def _tail(done: subprocess.CompletedProcess[str], lines: int = 12) -> str:
    return "\n".join((done.stdout + done.stderr).strip().splitlines()[-lines:])


def _check_note(repo: _Repo) -> tuple[str, str]:
    notes = [p for p in repo.added(r"progress/[^/]+\.md") if p != "progress/README.md"]
    if notes:
        return _OK, ", ".join(notes)
    return _FAIL, "이 브랜치의 새 노트가 없다. progress/README.md 양식으로 새 파일을 커밋한다"


def _check_api_types(repo: _Repo) -> tuple[str, str]:
    """CI(web/scripts/gen-api-types.mjs)와 같은 스크립트를 임시 폴더에서 돌려 HEAD와 견준다."""
    if not any(p.startswith(_API_INPUTS) for _, p in repo.changes):
        return _SKIP, "서버 API와 타입 생성에 닿는 파일이 바뀌지 않았다"

    web, server = repo.root / "web", repo.root / "server"
    for tool in ("uv", "node"):
        if shutil.which(tool) is None:
            raise _Unchecked(f"{tool}가 없다")
    package = web / "node_modules/openapi-typescript/package.json"
    if not package.is_file():
        raise _Unchecked("web/node_modules가 없다. cd web && npm ci")
    lock = json.loads((web / "package-lock.json").read_text(encoding="utf-8"))
    wanted = lock.get("packages", {}).get("node_modules/openapi-typescript", {}).get("version")
    found = json.loads(package.read_text(encoding="utf-8")).get("version")
    if wanted != found:
        raise _Unchecked(
            f"openapi-typescript가 lock과 다르다({found} != {wanted}). cd web && npm ci"
        )
    # uv run은 환경이 낡으면 스스로 고친다. 고치지 않고 확인만 한 뒤에 돌린다.
    if not (server / ".venv").is_dir():
        raise _Unchecked("server/.venv가 없다. cd server && uv sync --locked")
    if repo.result(["uv", "sync", "--locked", "--check"], cwd=server, ok=(0, 1, 2)).returncode:
        raise _Unchecked("server/.venv가 uv.lock과 다르다. cd server && uv sync --locked")

    with tempfile.TemporaryDirectory(prefix="precheck-api-") as temp:
        copy = Path(temp)
        (copy / "web/scripts").mkdir(parents=True)
        (copy / "web/src/lib/api").mkdir(parents=True)
        (copy / "web/node_modules").symlink_to(web / "node_modules")
        (copy / "server").symlink_to(server)
        shutil.copy(web / "scripts/gen-api-types.mjs", copy / "web/scripts/gen-api-types.mjs")
        repo.run(
            ["node", str(copy / "web/scripts/gen-api-types.mjs")],
            cwd=copy / "web",
            env={"PYTHONDONTWRITEBYTECODE": "1"},
        )
        stale = []
        for path in _API_OUTPUTS:
            made = (copy / path).read_text(encoding="utf-8")
            if made != repo.show(path):
                stale.append(path)
    if stale:
        return _FAIL, f"옛 타입: {', '.join(stale)}\ncd web && npm run api:types 뒤에 커밋한다"
    return _OK, "openapi.json과 schema.d.ts가 서버와 같다"


def _ci_listed(ci: str) -> set[str]:
    """ci.yml의 `grep -q ... pw-list.txt` 줄이 확인하는 파일. `for f in ...` 목록을 펼친다."""
    listed: set[str] = set()
    names: list[str] = []
    for line in ci.replace("\\\n", " ").splitlines():
        loop = re.match(r"\s*for f in (.+?);\s*do\s*$", line)
        if loop:
            names = loop.group(1).split()
        elif line.strip() == "done":
            names = []
        grep = re.match(r"\s*grep -q (['\"])(.+?)\1 .*pw-list\.txt", line)
        if grep:
            pattern = grep.group(2).replace("\\.", ".")
            if "$f" in pattern:
                listed.update(pattern.replace("$f", name) for name in names)
            else:
                listed.add(pattern)
    return listed


def _ci_steps_failure(repo: _Repo) -> str | None:
    """CI 목록의 기대값을 가진 ci-steps.test.ts를 돌린다. 실패했으면 출력 끝부분을 준다."""
    web = repo.root / "web"
    vitest = web / "node_modules/vitest/vitest.mjs"
    if shutil.which("node") is None or not vitest.is_file():
        raise _Unchecked("node 또는 web/node_modules가 없어 ci-steps.test.ts를 돌리지 못했다")
    with tempfile.TemporaryDirectory(prefix="precheck-vitest-") as temp:
        # vite.config.ts를 읽으면 레포에 .svelte-kit이 생긴다. 빈 설정을 주고 캐시를 끈다.
        config = Path(temp) / "config.mjs"
        config.write_text("export default {};\n", encoding="utf-8")
        done = repo.result(
            [
                "node",
                str(vitest),
                "run",
                _CI_STEPS_TEST.removeprefix("web/"),
                f"--config={config}",
                "--root=.",
                "--no-cache",
                "--fsModuleCache=false",
            ],
            cwd=web,
            ok=(0, 1),
        )
    return _tail(done, 25) if done.returncode else None


def _check_e2e_list(repo: _Repo) -> tuple[str, str]:
    new = repo.added(r"web/tests/acceptance/.+\.e2e\.ts")
    touched = {p for _, p in repo.changes} & {_CI_YML, _CI_STEPS_TEST}
    if not new and not touched:
        return _SKIP, "새 인수 e2e도, CI 목록 변경도 없다"

    ci = repo.show(_CI_YML) or ""
    listed = _ci_listed(ci)
    missing = [p for p in new if p.removeprefix("web/tests/") not in listed]
    problems = []
    if missing:
        problems.append(
            f"{_CI_YML}의 확인 목록에 없다(ci-steps.test.ts의 기대 목록에도 더한다)\n"
            + "\n".join(f"  {p}" for p in missing)
        )
    try:
        failure = _ci_steps_failure(repo)
        if failure is not None:
            problems.append(f"ci-steps.test.ts 실패\n{failure}")
    except _Unchecked as error:
        if not problems:
            raise
        problems.append(str(error))
    if problems:
        return _FAIL, "\n".join(problems)
    return _OK, f"새 인수 e2e {len(new)}개가 목록에 있고 ci-steps.test.ts가 통과한다"


def _check_migrations(repo: _Repo) -> tuple[str, str]:
    new = repo.added(r"server/migrations/versions/\d+_[^/]*\.py")
    if not new:
        return _SKIP, "새 마이그레이션이 없다"
    deploy = repo.show("docs/ops/deploy.md") or ""
    numbers = [Path(p).name.split("_", 1)[0] for p in new]
    missing = [n for n in numbers if not re.search(rf"(?<![0-9A-Za-z]){n}(?![0-9A-Za-z])", deploy)]
    if missing:
        return _FAIL, f"docs/ops/deploy.md에 리비전 {', '.join(missing)}의 배포 절차가 없다"
    return _OK, f"리비전 {', '.join(numbers)}이 deploy.md에 있다"


def _check_tree_and_merge(repo: _Repo) -> tuple[str, str]:
    problems = []
    dirty = repo.run(["git", "--no-optional-locks", "status", "--porcelain"]).splitlines()
    if dirty:
        shown = "\n".join(f"  {line}" for line in dirty[:10])
        problems.append(f"커밋하지 않은 것 {len(dirty)}개\n{shown}")

    objects = repo.root / repo.git("rev-parse", "--git-common-dir").strip() / "objects"
    with tempfile.TemporaryDirectory(prefix="precheck-merge-") as temp:
        # merge-tree는 합친 결과를 객체로 쓴다. 임시 폴더에 쓰게 해 레포에 남기지 않는다.
        done = repo.result(
            [
                "git",
                "merge-tree",
                "--write-tree",
                "--name-only",
                "--no-messages",
                "-z",
                repo.base_sha,
                "HEAD",
            ],
            env={"GIT_OBJECT_DIRECTORY": temp, "GIT_ALTERNATE_OBJECT_DIRECTORIES": str(objects)},
            ok=(0, 1),
        )
    if done.returncode:
        files = [name for name in done.stdout.split("\0")[1:] if name]
        problems.append(f"{_BASE}과 충돌한다\n" + "\n".join(f"  {name}" for name in files))
    if problems:
        return _FAIL, "\n".join(problems)
    return _OK, f"작업 폴더가 깨끗하고 {_BASE}과 충돌 없이 합쳐진다"


def _repeat_command(repo: _Repo) -> str | None:
    """새 e2e를 10번 되풀이하는 명령. 돌리지 않고 보이기만 한다."""
    new = repo.added(r"web/tests/(acceptance|e2e)/.+\.e2e\.ts")
    if not new:
        return None
    branch = repo.git("rev-parse", "--abbrev-ref", "HEAD").strip()
    if branch == "HEAD":
        branch = "<브랜치>"
    paths = " ".join(p.removeprefix("web/") for p in new)
    lines = ["새 e2e 10번 되풀이(이 명령은 돌리지 않는다. push한 뒤 직접 돌린다):"]
    if not repo.git(
        "ls-tree", "--name-only", repo.base_sha, "--", ".github/workflows/e2e-pick.yml"
    ):
        lines.append(f"  (e2e-pick.yml이 아직 {_BASE}에 없다. #882 머지 뒤에 쓴다)")
    lines.append(f'  gh workflow run e2e-pick.yml -f ref={branch} -f paths="{paths}" -f repeat=10')
    return "\n".join(lines)


_CHECKS = (
    ("1 progress 노트", _check_note),
    ("2 API 타입", _check_api_types),
    ("3 CI e2e 목록", _check_e2e_list),
    ("4 배포 절차 줄", _check_migrations),
    ("5 깨끗함·합침", _check_tree_and_merge),
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="검수 전 점검(#883)")
    parser.add_argument("--repo", default=".", help="점검할 작업 폴더(기본: 지금 폴더)")
    options = parser.parse_args(argv)
    started = time.monotonic()

    try:
        repo = _Repo(options.repo)
        base = repo.git("log", "-1", "--format=%h %cd", "--date=iso-local", repo.base_sha).strip()
        head = repo.git("rev-parse", "--short", "HEAD").strip()
    except _Unchecked as error:
        print(f"[{_UNKNOWN}] {error}")
        return 2
    print(f"검수 전 점검: {repo.root} (HEAD {head})")
    print(f"기준: {_BASE} {base} (fetch하지 않는다. 오래됐으면 git fetch origin)\n")

    states = []
    for title, check in _CHECKS:
        try:
            state, detail = check(repo)
        except _Unchecked as error:
            state, detail = _UNKNOWN, str(error)
        except (OSError, ValueError) as error:
            state, detail = _UNKNOWN, f"{type(error).__name__}: {error}"
        states.append(state)
        print(f"[{state}] {title}: " + detail.replace("\n", "\n    "))

    try:
        command = _repeat_command(repo)
    except _Unchecked as error:
        command = f"되풀이 명령을 만들지 못했다: {error}"
    if command:
        print(f"\n{command}")

    failed, unknown = states.count(_FAIL), states.count(_UNKNOWN)
    print(f"\n결과: 실패 {failed}, 확인 못 함 {unknown} ({time.monotonic() - started:.1f}초)")
    return 1 if failed else 2 if unknown else 0


if __name__ == "__main__":
    sys.exit(main())
