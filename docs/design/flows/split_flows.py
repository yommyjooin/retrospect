"""flows.md 한 파일을 절마다 나눈다(2026-12-10, PM).

쓰는 법:
    python3 docs/design/flows/split_flows.py <한 파일짜리 flows.md> [--check]

- 입력은 옛 한 파일(`## ` 머리로 절이 나뉜 것)이다.
- 결과로 `docs/design/flows/NN-*.md`(절마다 한 파일)와 지도 파일 `docs/design/flows.md`를 덮어쓴다.
- 절 내용은 한 글자도 바꾸지 않는다. `--check`는 나눈 파일을 다시 이어 붙여 입력과 같은지만 본다.

옛 한 파일을 고친 브랜치를 합칠 때:
1. 브랜치에 "나누기 바로 앞 커밋"(이 파일을 더한 커밋의 부모)을 먼저 합친다. 이때는 한 파일 상태로 flows.md 충돌을 푼다.
2. 그 flows.md를 이 스크립트로 나눈다.
3. origin/main을 합친다.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "docs/design/flows"
INDEX = ROOT / "docs/design/flows.md"

# 절 머리(앞부분) → 파일 이름. 절 번호는 그대로 둔다("flows.md N절"이라는 참조가 계속 맞도록).
NAMES: list[tuple[str, str]] = [
    ("## v2 → v3 바뀐 것", "changes-v3.md"),
    ("## 읽는 법", "how-to-read.md"),
    ("## 0. ", "00-common-states.md"),
    ("## 1. ", "01-entry.md"),
    ("## 2. ", "02-yard-before.md"),
    ("## 3. ", "03-answer.md"),
    ("## 4. ", "04-login.md"),
    ("## 5. ", "05-questions.md"),
    ("## 6. ", "06-reveal.md"),
    ("## 7. ", "07-after-reveal.md"),
    ("## 8. ", "08-keepsake.md"),
    ("## 9. ", "09-past-season.md"),
    ("## 10. ", "10-season-manage.md"),
    ("## 11. ", "11-azit-diary.md"),
    ("## 12. ", "12-more.md"),
    ("## 13. ", "13-notifications.md"),
    ("## 14. ", "14-season-list.md"),
    ("## 15. ", "15-data-model-gaps.md"),
    ("## 16. ", "16-owner-decisions.md"),
    ("## 17. ", "17-conflicts.md"),
    ("## 18. ", "18-terms.md"),
    ("## 부록", "appendix-decisions.md"),
]


def split(text: str) -> tuple[str, list[tuple[str, str, str]]]:
    parts = re.split(r"(?m)^(?=## )", text)
    preamble, sections = parts[0], parts[1:]
    out: list[tuple[str, str, str]] = []
    for sec in sections:
        head = sec.splitlines()[0]
        name = next((n for prefix, n in NAMES if head.startswith(prefix)), None)
        if name is None:
            raise SystemExit(f"모르는 절 머리: {head!r} — NAMES에 더해 주세요")
        out.append((head, name, sec))
    names = [n for _, n, _ in out]
    if len(names) != len(set(names)):
        raise SystemExit("같은 파일 이름으로 가는 절이 둘 이상입니다")
    return preamble, out


def index_text(preamble: str, sections: list[tuple[str, str, str]]) -> str:
    rows = "\n".join(
        f"| {head[3:].strip()} | [`flows/{name}`](flows/{name}) | {sec.count(chr(10))} |"
        for head, name, sec in sections
    )
    return (
        preamble.rstrip("\n")
        + "\n\n## 이 파일은 지도다 (2026-12-10 나눔)\n\n"
        + "명세가 560KB로 커져서 읽을 때마다 토큰이 많이 들었다. 그래서 절마다 `docs/design/flows/` 아래 파일 하나로 나눴다.\n\n"
        + "- 절 번호와 내용은 그대로다. \"flows.md N절\"이라는 참조는 아래 표에서 같은 번호의 파일을 연다.\n"
        + "- **필요한 절 파일만 읽는다.** 전체를 읽지 않는다.\n"
        + "- 고치는 사람은 planner다(AGENTS.md 폴더 주인). 새 절은 새 파일로 만들고 이 표에 한 줄 더한다.\n"
        + "- 대표 결정 원문은 `docs/design/mobile-a4.md`, 남은 ❓는 16절, 부딪침은 17절이다.\n"
        + "- 옛 한 파일을 고친 브랜치를 합칠 때는 `flows/split_flows.py` 머리 설명을 본다.\n\n"
        + "| 절 | 파일 | 줄 수 |\n|---|---|---|\n"
        + rows
        + "\n"
    )


def main() -> None:
    src = Path(sys.argv[1])
    text = src.read_text(encoding="utf-8")
    preamble, sections = split(text)
    if "--check" in sys.argv:
        joined = preamble + "".join(sec for _, _, sec in sections)
        print("같음" if joined == text else "다름")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    for _, name, sec in sections:
        (OUT / name).write_text(sec, encoding="utf-8")
    INDEX.write_text(index_text(preamble, sections), encoding="utf-8")
    print(f"{len(sections)}개 절을 나눴다 → {OUT}")


if __name__ == "__main__":
    main()
