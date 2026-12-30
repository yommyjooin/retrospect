"""scripts/precheck.py의 시험(#883). python3 -m unittest discover -s scripts

임시 git 레포를 만들어 명령을 그대로 돌린다. uv, openapi-typescript, vitest는 가짜를 쓰고
git과 node, gen-api-types.mjs는 진짜를 쓴다.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.dont_write_bytecode = True

import precheck  # noqa: E402 - 위 줄이 먼저여야 __pycache__가 안 생긴다

_SCRIPT = Path(__file__).with_name("precheck.py")
_GEN = _SCRIPT.parents[1] / "web/scripts/gen-api-types.mjs"

_FAKE_UV = """#!/bin/sh
[ "$1" = sync ] && exit ${FAKE_UV_SYNC:-0}
[ "$PYTHONDONTWRITEBYTECODE" = 1 ] || exit 9
if [ -f boom ]; then
  echo "Traceback (most recent call last):" >&2
  echo "ModuleNotFoundError: No module named 'boom'" >&2
  exit 1
fi
cat openapi-source.json
"""
_FAKE_CLI = """
const fs = require('fs');
const [input, , output] = process.argv.slice(2);
fs.writeFileSync(output, '// types of ' + fs.readFileSync(input, 'utf8'));
"""
_FAKE_VITEST = """
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
// 레포의 vite 설정을 읽거나 캐시를 쓰면 레포에 파일이 남는다
if (!['--no-cache', '--fsModuleCache=false'].every((a) => args.includes(a))) process.exit(1);
if (!args.some((a) => a.startsWith('--config=/'))) process.exit(1);
process.exit(readFileSync('../.github/workflows/ci.yml', 'utf8').includes('BROKEN') ? 1 : 0);
"""
_CI = """jobs:
  web-e2e:
    steps:
      - run: |
          grep -q 'acceptance/a/old.e2e.ts' "$RUNNER_TEMP/pw-list.txt"
          for f in one two; do
            grep -q "acceptance/b/$f.e2e.ts" "$RUNNER_TEMP/pw-list.txt"
          done
"""


class _Case(unittest.TestCase):
    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory(prefix="precheck-test-")
        self.addCleanup(temp.cleanup)
        self.temp = Path(temp.name).resolve()
        self.repo = self.temp / "repo"
        self.bin = self.temp / "bin"
        self.repo.mkdir()
        self.bin.mkdir()
        for tool in ("git", "node"):
            found = shutil.which(tool)
            self.assertTrue(found, f"이 시험에는 {tool}가 있어야 한다")
            (self.bin / tool).symlink_to(str(found))
        self.env = {
            "PATH": os.pathsep.join([str(self.bin), "/bin"]),
            "HOME": str(self.temp),
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_AUTHOR_NAME": "t",
            "GIT_AUTHOR_EMAIL": "t@example.test",
            "GIT_COMMITTER_NAME": "t",
            "GIT_COMMITTER_EMAIL": "t@example.test",
        }
        self.git("init", "-q", "-b", "main")
        self.write(".gitignore", "node_modules/\n.venv/\n")
        self.write("base.txt", "base\n")
        self.write(".github/workflows/ci.yml", _CI)
        self.write("docs/ops/deploy.md", "리비전 `0001`\n")
        self.commit()
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.git("switch", "-q", "-c", "work")

    def git(self, *args: str) -> str:
        command = ["git", *args]
        return subprocess.run(  # noqa: S603 - 시험이 정한 git 명령
            command, cwd=self.repo, env=self.env, check=True, capture_output=True, text=True
        ).stdout

    def write(self, path: str, text: str) -> None:
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")

    def commit(self) -> None:
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "c")

    def advance_main(self, path: str, text: str) -> None:
        self.git("switch", "-q", "main")
        self.write(path, text)
        self.commit()
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.git("switch", "-q", "work")

    def check(self, *args: str) -> tuple[int, str]:
        done = subprocess.run(  # noqa: S603 - 시험 대상 스크립트
            [sys.executable, "-B", str(_SCRIPT), "--repo", str(self.repo), *args],
            env=self.env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(done.stderr, "")
        return done.returncode, done.stdout

    def line(self, output: str, number: int) -> str:
        return next(x for x in output.splitlines() if x.startswith("[") and f"] {number} " in x)

    def make_base(self) -> None:
        """지금까지 쓴 것을 기준(origin/main)에 넣는다."""
        self.commit()
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")

    def note(self) -> None:
        self.write("progress/2026-01-01-1-x.md", "# x\n")


class NoteTest(_Case):
    def test_missing_note_fails(self) -> None:
        self.write("base.txt", "changed\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1)
        self.assertIn("[실패]", self.line(out, 1))

    def test_new_note_passes_and_clean_branch_exits_zero(self) -> None:
        self.note()
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn("[통과]", self.line(out, 1))

    def test_edited_old_note_is_not_a_new_note(self) -> None:
        self.note()
        self.make_base()
        self.write("progress/2026-01-01-1-x.md", "# x\nmore\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("[실패]", self.line(out, 1))

    def test_renamed_old_note_is_not_a_new_note(self) -> None:
        self.note()
        self.make_base()
        self.git("mv", "progress/2026-01-01-1-x.md", "progress/y.md")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("이름만 바꿨다", out)

    def test_empty_note_and_readme_are_not_notes(self) -> None:
        self.write("progress/a.md", "\n")
        self.write("progress/README.md", "# r\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("빈 노트: progress/a.md", out)


class BaseTest(_Case):
    def stack(self) -> None:
        self.note()
        self.commit()
        self.git("switch", "-q", "-c", "child")
        self.write("base.txt", "child\n")
        self.commit()

    def test_note_line_shows_the_commit_it_came_from(self) -> None:
        self.stack()
        parent = self.git("rev-parse", "--short", "work").strip()
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn(f"(더한 커밋 {parent} c)", out)
        self.assertIn("기준: origin/main", out)

    def test_stacked_branch_ignores_the_parent_note_with_base(self) -> None:
        self.stack()
        code, out = self.check("--base", "work")
        self.assertEqual(code, 1, out)
        self.assertIn("[실패]", self.line(out, 1))
        self.assertIn("기준: work", out)

    def test_unknown_base_is_not_a_pass(self) -> None:
        code, out = self.check("--base", "nope")
        self.assertEqual(code, 2, out)
        self.assertIn("nope", out)

    def test_changes_are_counted_from_the_common_ancestor(self) -> None:
        self.note()
        self.commit()
        self.advance_main("server/app/theirs.py", "x\n")
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn("[해당 없음]", self.line(out, 2))


class RunTest(_Case):
    def repo_with_budget(self, seconds: float) -> precheck._Repo:
        repo = precheck._Repo(str(self.repo), "origin/main")
        repo.deadline = time.monotonic() + seconds
        return repo

    def test_timeout_is_unchecked_and_kills_grandchildren(self) -> None:
        repo = self.repo_with_budget(1.0)
        script = "/bin/sleep 30 & echo $! > pid; wait"
        started = time.monotonic()
        with self.assertRaisesRegex(precheck._Unchecked, "시간 안에"):
            repo.run(["/bin/sh", "-c", script])
        self.assertLess(time.monotonic() - started, 10)
        pid = int((self.repo / "pid").read_text())
        for _ in range(100):
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return
            time.sleep(0.02)
        self.fail("손자 프로세스가 남았다")

    def test_nothing_runs_after_the_budget(self) -> None:
        repo = self.repo_with_budget(-1.0)
        with self.assertRaisesRegex(precheck._Unchecked, "넘겨"):
            repo.run(["/bin/sh", "-c", "exit 0"])


class ApiTypesTest(_Case):
    def setUp(self) -> None:
        super().setUp()
        uv = self.bin / "uv"
        uv.write_text(_FAKE_UV, encoding="utf-8")
        uv.chmod(0o755)
        (self.bin / "cat").symlink_to("/bin/cat")
        # 입력 파일은 기준에 둔다. 브랜치의 변경이 서버 코드 하나일 때도 2번이 돌아야 한다.
        self.write("web/scripts/gen-api-types.mjs", _GEN.read_text(encoding="utf-8"))
        self.write(
            "web/package-lock.json",
            '{"packages": {"node_modules/openapi-typescript": {"version": "1.0.0"}}}',
        )
        self.write("web/node_modules/openapi-typescript/package.json", '{"version": "1.0.0"}')
        self.write("web/node_modules/openapi-typescript/bin/cli.js", _FAKE_CLI)
        (self.repo / "server/.venv").mkdir(parents=True)
        self.write("server/openapi-source.json", '{"v": 2}\n')
        self.make_base()
        self.note()
        self.write("server/app/main.py", "# api\n")

    def types(self, version: int) -> None:
        self.write("web/src/lib/api/openapi.json", f'{{"v": {version}}}\n')
        self.write("web/src/lib/api/schema.d.ts", f'// types of {{"v": {version}}}\n')
        self.commit()

    def test_stale_types_fail_without_touching_the_repo(self) -> None:
        self.types(1)
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("옛 타입", out)
        self.assertEqual(self.git("status", "--porcelain"), "")

    def test_fresh_types_pass(self) -> None:
        self.types(2)
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn("[통과]", self.line(out, 2))

    def test_stale_schema_alone_fails(self) -> None:
        self.write("web/src/lib/api/openapi.json", '{"v": 2}\n')
        self.write("web/src/lib/api/schema.d.ts", "// old\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("옛 타입: web/src/lib/api/schema.d.ts", out)

    def test_each_input_alone_triggers_the_check(self) -> None:
        (self.repo / "server/app/main.py").unlink()
        self.commit()
        for path in (
            "server/app/x.py",
            "server/pyproject.toml",
            "server/uv.lock",
            "web/scripts/gen-api-types.mjs",
            "web/package-lock.json",
            "web/src/lib/api/openapi.json",
            "web/src/lib/api/schema.d.ts",
        ):
            with self.subTest(path=path):
                self.git("switch", "-q", "-C", "probe", "work")
                target = self.repo / path
                before = target.read_text() if target.exists() else ""
                self.write(path, before + "\n")
                self.commit()
                _, out = self.check()
                self.assertNotIn("[해당 없음]", self.line(out, 2), out)

    def test_wrong_tool_version_is_not_a_pass(self) -> None:
        self.types(2)
        self.write("web/node_modules/openapi-typescript/package.json", '{"version": "0.9.0"}')
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("lock과 다르다", out)

    def test_missing_venv_is_not_a_pass(self) -> None:
        self.types(2)
        shutil.rmtree(self.repo / "server/.venv")
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("server/.venv가 없다", out)

    def test_server_import_error_shows_the_cause(self) -> None:
        self.write("server/boom", "")
        self.types(2)
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("ModuleNotFoundError: No module named 'boom'", out)

    def test_failure_wins_over_unchecked(self) -> None:
        self.types(2)
        (self.bin / "uv").unlink()
        self.write("untracked.txt", "x\n")
        code, out = self.check()
        self.assertEqual(code, 1, out)

    def test_slow_check_runs_after_the_tree_check(self) -> None:
        self.types(2)
        _, out = self.check()
        self.assertLess(out.index("] 5 "), out.index("] 2 "), out)

    def test_missing_uv_is_not_a_pass(self) -> None:
        self.types(2)
        (self.bin / "uv").unlink()
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("[확인 못 함]", self.line(out, 2))

    def test_missing_node_modules_is_not_a_pass(self) -> None:
        self.types(2)
        shutil.rmtree(self.repo / "web/node_modules")
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("npm ci", out)

    def test_unsynced_venv_is_not_a_pass(self) -> None:
        self.types(2)
        self.env["FAKE_UV_SYNC"] = "1"
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("uv sync --locked", out)


class E2eListTest(_Case):
    def setUp(self) -> None:
        super().setUp()
        self.note()
        self.write("web/node_modules/vitest/vitest.mjs", _FAKE_VITEST)

    def listed_base(self) -> None:
        for path in ("a/old", "b/one", "b/two"):
            self.write(f"web/tests/acceptance/{path}.e2e.ts", "x\n")
        self.make_base()
        # 앞의 노트는 기준에 들어갔다. 이 브랜치의 노트를 새로 쓴다.
        self.write("progress/2026-01-02-2-y.md", "# y\n")

    def test_unlisted_new_e2e_fails_and_prints_repeat_command(self) -> None:
        self.listed_base()
        self.write("web/tests/acceptance/b/three.e2e.ts", "x\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("web/tests/acceptance/b/three.e2e.ts", out)
        self.assertIn(
            "gh workflow run e2e-pick.yml -f ref=work -f paths=tests/acceptance/b/three.e2e.ts"
            " -f repeat=10",
            out,
        )

    def test_listed_new_e2e_passes(self) -> None:
        for path in ("a/old", "b/one", "b/two"):
            self.write(f"web/tests/acceptance/{path}.e2e.ts", "x\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn("[통과]", self.line(out, 3))

    def test_renamed_e2e_must_be_listed_and_old_name_removed(self) -> None:
        self.listed_base()
        self.git("mv", "web/tests/acceptance/b/one.e2e.ts", "web/tests/acceptance/b/uno.e2e.ts")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("목록에 없다", out)
        self.assertIn("web/tests/acceptance/b/uno.e2e.ts", out)
        self.assertIn("파일이 없다", out)

    def test_deleted_e2e_left_in_the_list_fails(self) -> None:
        self.listed_base()
        self.git("rm", "-q", "web/tests/acceptance/b/one.e2e.ts")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("web/tests/acceptance/b/one.e2e.ts", out)

    def test_listed_file_that_never_existed_fails_when_ci_changes(self) -> None:
        self.listed_base()
        extra = """          grep -q 'acceptance/a/none.e2e.ts' "$RUNNER_TEMP/pw-list.txt"\n"""
        self.write(".github/workflows/ci.yml", _CI + extra)
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("web/tests/acceptance/a/none.e2e.ts", out)

    def test_comment_and_loop_variable_after_done_do_not_count(self) -> None:
        self.listed_base()
        extra = (
            """          # grep -q 'acceptance/b/three.e2e.ts' "$RUNNER_TEMP/pw-list.txt"\n"""
            """          grep -q "acceptance/c/$f.e2e.ts" "$RUNNER_TEMP/pw-list.txt"\n"""
        )
        self.write(".github/workflows/ci.yml", _CI + extra)
        self.write("web/tests/acceptance/b/three.e2e.ts", "x\n")
        self.write("web/tests/acceptance/c/one.e2e.ts", "x\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("  web/tests/acceptance/b/three.e2e.ts", out)
        self.assertIn("  web/tests/acceptance/c/one.e2e.ts", out)

    def test_printed_command_quotes_shell_characters(self) -> None:
        self.git("switch", "-q", "-c", "a;$(id)")
        self.write("web/tests/e2e/$(x).e2e.ts", "x\n")
        self.commit()
        _, out = self.check()
        self.assertIn("-f ref='a;$(id)' -f paths='tests/e2e/$(x).e2e.ts'", out)

    def test_failing_ci_steps_test_fails(self) -> None:
        self.listed_base()
        self.write(".github/workflows/ci.yml", _CI + "# BROKEN\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("ci-steps.test.ts 실패", out)

    def test_missing_node_modules_is_not_a_pass(self) -> None:
        self.listed_base()
        shutil.rmtree(self.repo / "web/node_modules")
        self.write(".github/workflows/ci.yml", _CI + "# changed\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 2, out)
        self.assertIn("[확인 못 함]", self.line(out, 3))


class MigrationTest(_Case):
    def setUp(self) -> None:
        super().setUp()
        self.note()
        self.write("server/migrations/versions/0002_x.py", "x = 1\n")
        # server/app은 건드리지 않아 2번은 해당 없음이다.

    def test_number_missing_from_deploy_doc_fails(self) -> None:
        self.write("docs/ops/deploy.md", "리비전 `0001`, 10002\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("0002", self.line(out, 4))

    def test_issue_number_is_not_a_revision(self) -> None:
        self.write("docs/ops/deploy.md", "#0002 이슈를 본다\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)

    def test_number_in_deploy_doc_passes(self) -> None:
        self.write("docs/ops/deploy.md", "리비전 `0001`\n0002도 같이 올라간다\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 0, out)


class TreeAndMergeTest(_Case):
    def setUp(self) -> None:
        super().setUp()
        self.note()
        self.write("base.txt", "mine\n")
        self.commit()

    def objects(self) -> set[Path]:
        return set((self.repo / ".git/objects").rglob("*"))

    def test_dirty_tree_fails(self) -> None:
        self.write("untracked.txt", "x\n")
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("untracked.txt", out)

    def test_untracked_file_fails_even_when_git_hides_it(self) -> None:
        self.git("config", "status.showUntrackedFiles", "no")
        self.write("untracked.txt", "x\n")
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("untracked.txt", out)

    def test_conflict_with_main_fails(self) -> None:
        self.advance_main("base.txt", "theirs\n")
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("충돌한다", out)
        self.assertIn("base.txt", out)

    def test_clean_merge_passes_and_leaves_no_objects(self) -> None:
        self.advance_main("other.txt", "theirs\n")
        before = self.objects()
        code, out = self.check()
        self.assertEqual(code, 0, out)
        self.assertIn("[통과]", self.line(out, 5))
        self.assertEqual(self.objects(), before)

    def test_all_problems_are_reported_together(self) -> None:
        self.git("rm", "-q", "progress/2026-01-01-1-x.md")
        self.commit()
        self.write("untracked.txt", "x\n")
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("[실패]", self.line(out, 1))
        self.assertIn("[실패]", self.line(out, 5))

    def test_without_origin_main_is_not_a_pass(self) -> None:
        self.git("update-ref", "-d", "refs/remotes/origin/main")
        code, out = self.check()
        self.assertEqual(code, 2, out)


if __name__ == "__main__":
    unittest.main()
