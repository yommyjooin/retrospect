"""오브제·방 물건 미리보기: 그림 데이터를 HTML 한 장에 그린다.

사용:
  python design/tools/objects_preview.py -o /tmp/objects.html                 # 전체
  python design/tools/objects_preview.py -o /tmp/b1.html --ids cake,chair-red # 고른 것만, 이 순서로
  python design/tools/objects_preview.py -o /tmp/blind.html --blind           # 이름과 설명 없이 번호만(알아보기 검사)
  --title, --intro 로 제목과 첫 문장을 정한다. --ids에서 'a|b'처럼 쓰면 그 뒤가 새 방이 된다.

  --scene "이름:no-rug,no-table,play-tent@2.4,3.4" 로 기본 가구를 치우거나 물건을 원하는 자리에 놓은 방을 더 그린다. 여러 번 쓸 수 있다.
    no-<자리>: rug, table, seat, shelf, curtain을 치운다. @i,j: 방 바닥 칸(뒤 구석이 0,0, 앞 구석이 6,6). @가 없고 slot이 있으면 그 자리에 놓는다.
    물건/스타일: sofa/cherry처럼 쓰면 그 스타일로 그린다.
    @i,j~2: 방향. 0 앞, 1 앞을 뒤집음, 2 뒤, 3 뒤를 뒤집음. 1씩 더하면 90도씩 돈다.

  --sizes chair-red,puppy 로 고른 물건을 방 안 크기로 나란히 세운다.

크기: 기념품은 칸 하나 = 1px·2px, 시즌 오브제는 2px·4px, 마당은 6px, 방 물건은 3px, 390 폭 방 안은 2px.
마당은 시즌 오브제마다 하나씩, 그 오브제의 배경과 함께 그린다. 배경만 따로 그리지 않는다.
방 바탕은 web의 방 그림을 node로 읽는다(objects_room.mjs, node 22.18 이상). 결과 HTML은 커밋하지 않는다.
"""
import argparse, html, json, re, subprocess
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
OBJECTS = TOOLS.parent / "objects"
CATEGORY = {"furniture": "가구", "wall": "벽 장식", "light": "조명", "floor": "바닥", "window": "창밖 풍경", "small": "작은 소품", "animal": "동물 친구"}
PLACE = {"floor": "바닥에 놓기", "wall": "벽에 걸기", "table": "탁자 위에 놓기", "window": "창에 두기"}

PART = {"wallpaper": "벽지", "flooring": "바닥", "curtain": "커튼", "shelf": "책장 자리", "seat": "방석 자리", "table": "상 자리", "rug": "러그 자리"}
CLEAR = ("rug", "table", "seat", "shelf", "curtain")

TURN = {"back": "네 방향", "flip": "좌우만"}


PRINT = {"dots": lambda x, y: (x % 6 < 2 and y % 6 < 2) or ((x + 3) % 6 < 2 and (y + 3) % 6 < 2), "stripe": lambda x, y: x % 6 < 2, "check": lambda x, y: (x % 6 < 2) != (y % 6 < 2)}


def styled(d, sid):
    """스타일을 입힌 물건. 무늬는 새 색 글자로 바꿔 그림에 그려 넣는다"""
    s = next((s for s in d.get("styles", []) if s["id"] == sid), None)
    if s is None:
        raise SystemExit(f"{d['id']}에 없는 스타일: {sid}. {[s['id'] for s in d.get('styles', [])]}")
    d = {**d, "names": [f"{d['names'][0]} ({s['name']})"], "colors": {**d["colors"], **s["colors"]}}
    if "print" in s:
        new = {ch: chr(0xE000 + i) for i, ch in enumerate(s["print"]["colors"])}
        on = PRINT[s["print"]["kind"]]
        bake = lambda rows: ["".join(new[c] if c in new and on(x, y) else c for x, c in enumerate(r)) for y, r in enumerate(rows)]
        d["colors"].update({new[ch]: c for ch, c in s["print"]["colors"].items()})
        d["rows"] = bake(d["rows"])
        d["swap"] = d.get("swap", []) + [new[a] + new[b] for a, b in d.get("swap", []) if a in new and b in new]
        if "back" in d:
            d["back"] = {**d["back"], "rows": bake(d["back"]["rows"])}
    return d


def scene(text, found):
    """'이름:no-rug,cake@2,3'을 치울 자리와 물건으로 나눈다"""
    label, _, body = text.partition(":")
    clear, items = [], []
    for name, style, i, j, view in re.findall(r"([A-Za-z0-9-]+)(?:/([a-z0-9-]+))?(?:@([\d.]+),([\d.]+)(?:~([0-3]))?)?", body):
        if name.startswith("no-"):
            if name[3:] not in CLEAR:
                raise SystemExit(f"치울 수 없는 자리: {name}. {CLEAR} 가운데 하나다")
            clear.append(name[3:])
        elif name not in found:
            raise SystemExit(f"{label}: 없는 물건: {name}")
        elif int(view or 0) > {"back": 3, "flip": 1}.get(found[name].get("turn"), 0):
            raise SystemExit(f"{label}: {name}은 그 방향으로 돌리지 않는다: ~{view}")
        else:
            items.append({"d": styled(found[name], style) if style else found[name], **({"at": [float(i), float(j)], "view": int(view or 0)} if i else {})})
    no_table = "table" in clear and not any(e["d"].get("slot") == "table" and "at" not in e for e in items)
    if no_table and any(e["d"].get("place") == "table" for e in items):
        raise SystemExit(f"{label}: 상을 치운 방에는 탁자 위 물건을 놓을 수 없다")
    return {"label": label, "clear": clear, "items": items}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", required=True)
    ap.add_argument("--ids")
    ap.add_argument("--blind", action="store_true")
    ap.add_argument("--sizes", default="", help="방 안 크기로 나란히 세울 물건")
    ap.add_argument("--scene", action="append", default=[], help="가구를 치우거나 자유롭게 놓은 방")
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
    faces = subprocess.run(["node", "--no-warnings", str(TOOLS / "objects_faces.mjs")], check=True, capture_output=True, text=True).stdout
    yards = [(d, found[d["backdrop"]]) for d in items if d["kind"] == "season-object"]
    data = {"items": items, "people": json.loads(faces), "yards": yards, "breaks": breaks, "shared": json.loads((OBJECTS / "shared.json").read_text("utf-8")), "blind": a.blind, "scenes": [scene(t, found) for t in a.scene], "part": PART, "sizes": [found[i] for i in a.sizes.split(",") if i], "turn": TURN, "category": CATEGORY, "place": PLACE}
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
