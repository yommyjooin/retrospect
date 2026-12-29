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
import unittest
from pathlib import Path

_SCRIPT = Path(__file__).with_name("precheck.py")
_GEN = _SCRIPT.parents[1] / "web/scripts/gen-api-types.mjs"

_FAKE_UV = """#!/bin/sh
[ "$1" = sync ] && exit ${FAKE_UV_SYNC:-0}
cat openapi-source.json
"""
_FAKE_CLI = """
const fs = require('fs');
const [input, , output] = process.argv.slice(2);
fs.writeFileSync(output, '// types of ' + fs.readFileSync(input, 'utf8'));
"""
_FAKE_VITEST = """
import { readFileSync } from 'node:fs';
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
            "PYTHONDONTWRITEBYTECODE": "1",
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

    def check(self) -> tuple[int, str]:
        done = subprocess.run(  # noqa: S603 - 시험 대상 스크립트
            [sys.executable, str(_SCRIPT), "--repo", str(self.repo)],
            env=self.env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(done.stderr, "")
        return done.returncode, done.stdout

    def line(self, output: str, number: int) -> str:
        return next(x for x in output.splitlines() if x.startswith("[") and f"] {number} " in x)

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


class ApiTypesTest(_Case):
    def setUp(self) -> None:
        super().setUp()
        uv = self.bin / "uv"
        uv.write_text(_FAKE_UV, encoding="utf-8")
        uv.chmod(0o755)
        (self.bin / "cat").symlink_to("/bin/cat")
        self.note()
        self.write("web/scripts/gen-api-types.mjs", _GEN.read_text(encoding="utf-8"))
        self.write(
            "web/package-lock.json",
            '{"packages": {"node_modules/openapi-typescript": {"version": "1.0.0"}}}',
        )
        self.write("web/node_modules/openapi-typescript/package.json", '{"version": "1.0.0"}')
        self.write("web/node_modules/openapi-typescript/bin/cli.js", _FAKE_CLI)
        (self.repo / "server/.venv").mkdir(parents=True)
        self.write("server/openapi-source.json", '{"v": 2}\n')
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

    def test_unlisted_new_e2e_fails_and_prints_repeat_command(self) -> None:
        self.write("web/tests/acceptance/b/three.e2e.ts", "x\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("web/tests/acceptance/b/three.e2e.ts", out)
        self.assertIn(
            'gh workflow run e2e-pick.yml -f ref=work -f paths="tests/acceptance/b/three.e2e.ts"'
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

    def test_failing_ci_steps_test_fails(self) -> None:
        self.write(".github/workflows/ci.yml", _CI + "# BROKEN\n")
        self.commit()
        code, out = self.check()
        self.assertEqual(code, 1, out)
        self.assertIn("ci-steps.test.ts 실패", out)

    def test_missing_node_modules_is_not_a_pass(self) -> None:
        shutil.rmtree(self.repo / "web")
        self.write("web/tests/acceptance/b/one.e2e.ts", "x\n")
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
