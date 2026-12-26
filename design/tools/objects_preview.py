"""오브제·방 물건 미리보기: 그림 데이터를 HTML 한 장에 그린다.

사용:
  python design/tools/objects_preview.py -o /tmp/objects.html                 # 전체
  python design/tools/objects_preview.py -o /tmp/b1.html --ids cake,chair-red # 고른 것만, 이 순서로
  python design/tools/objects_preview.py -o /tmp/blind.html --blind           # 이름과 설명 없이 번호만(알아보기 검사)
  --title, --intro 로 제목과 첫 문장을 정한다. --ids에서 'a|b'처럼 쓰면 그 뒤가 새 방이 된다.

  --sizes chair-red,puppy 로 고른 물건을 방 안 크기로 나란히 세운다.

크기는 셋이다: 기념품(칸 하나 = 1px, 2px), 기본(칸 하나 = 3px), 390 폭 방 안(칸 하나 = 2px).
방 바탕은 web의 방 그림을 node로 읽는다(objects_room.mjs, node 22.18 이상). 결과 HTML은 커밋하지 않는다.
"""
import argparse, html, json, subprocess
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
OBJECTS = TOOLS.parent / "objects"
CATEGORY = {"furniture": "가구", "wall": "벽 장식", "light": "조명", "floor": "바닥", "window": "창밖 풍경", "small": "작은 소품", "animal": "동물 친구"}
PLACE = {"floor": "바닥에 놓기", "wall": "벽에 걸기", "table": "탁자 위에 놓기", "window": "창에 두기"}

PART = {"wallpaper": "벽지", "flooring": "바닥", "curtain": "커튼", "shelf": "책장 자리", "seat": "방석 자리", "table": "상 자리"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", required=True)
    ap.add_argument("--ids")
    ap.add_argument("--blind", action="store_true")
    ap.add_argument("--sizes", default="", help="방 안 크기로 나란히 세울 물건")
    ap.add_argument("--title", default="오브제 공방 미리보기")
    ap.add_argument("--intro", default="")
    a = ap.parse_args()
    found = {p.stem: json.loads(p.read_text("utf-8")) for p in sorted(OBJECTS.glob("*/*.json"), key=lambda p: (p.parent.name != "season-object", p.stem))}
    ids, breaks = list(found), []
    if a.ids:
        ids = []
        for part in a.ids.split("|"):
            ids += part.split(",")
            breaks.append(len(ids))
    items = [found[i] for i in ids]
    if a.blind:
        items = [{**d, "id": f"n{i + 1}", "names": [""], "zones": [{**z, "name": ""} for z in d["zones"]]} if "zones" in d else {**d, "id": f"n{i + 1}", "names": [""]} for i, d in enumerate(items)]
    room = subprocess.run(["node", "--no-warnings", str(TOOLS / "objects_room.mjs")], check=True, capture_output=True, text=True).stdout.strip()
    data = {"items": items, "breaks": breaks, "shared": json.loads((OBJECTS / "shared.json").read_text("utf-8")), "blind": a.blind, "part": PART, "sizes": [found[i] for i in a.sizes.split(",") if i], "category": CATEGORY, "place": PLACE}
    page = (TOOLS / "objects_preview.html").read_text("utf-8")
    for key, value in {
        "__TITLE__": html.escape(a.title),
        "__INTRO__": html.escape(a.intro),
        "__ROOM__": room,
        "__DATA__": json.dumps(data, ensure_ascii=False).replace("</", "<\\/"),
    }.items():
        page = page.replace(key, value)
    Path(a.out).write_text(page, "utf-8")
    print(f"그림 {len(items)}개 → {a.out}")


if __name__ == "__main__":
    main()
