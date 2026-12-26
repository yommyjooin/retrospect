"""오브제·방 물건 그림 데이터 점검. 표준 라이브러리만 쓴다.

사용:
  python design/tools/objects_check.py              # design/objects/ 전체
  python design/tools/objects_check.py 파일.json ... # 고른 파일만
  python design/tools/objects_check.py --self-test  # 일부러 틀린 파일을 도구가 잡는지

형식은 design/objects/README.md. 오류가 하나라도 있으면 종료 코드 1.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OBJECTS = ROOT / "objects"
FIXTURES = Path(__file__).resolve().parent / "objects_fixtures"
SHARED = json.loads((OBJECTS / "shared.json").read_text("utf-8"))
KINDS = ("season-object", "room-item", "room-skin")
CATEGORIES = ("furniture", "wall", "light", "floor", "window", "small", "animal")
PLACES = ("floor", "wall", "table", "window")
COMMON = {"id", "names", "kind", "size", "colors", "rows", "anchor"}
FIELDS = {
    "season-object": COMMON | {"method", "axis", "zones", "attach", "states", "keepsake"},
    "room-item": COMMON | {"category", "place", "slot", "footprint", "glow"},
    "room-skin": COMMON | {"part"},
}
OPTIONAL = {"glow", "footprint", "slot"}
PARTS = ("wallpaper", "flooring", "curtain")  # 방 바탕
SLOTS = {"shelf": "furniture", "table": "furniture", "seat": "furniture", "rug": "floor"}  # 기본 가구와 러그가 있던 자리 → 그 자리에 오는 종류
WALL_ROWS = 63  # 벽 높이
FLOOR_CELLS = 90  # 바닥 한 변
WINDOW_SIZE = [26, 39]  # 26x27칸을 벽 기울기로 눕힌 크기
WINDOW_ANCHOR = [13, 20]
FLOOR_MAX = (80, 66)  # 바닥 물건 '크게'
RUG_MAX = (120, 60)  # 러그 자리. 기본 체크 러그가 107x54칸이다
TABLE_MAX = (22, 24)  # 탁자 위 물건. 상 윗면이 폭 31칸이다
# 안쪽 값도 정해진 이름만 쓴다(등급·가격 같은 값이 숨어들지 않게)
ZONE = {"id", "name", "rect"}
PATCH = {"at", "rows"}
STAGE = {"past", "now", "next"}
KEEPSAKE = {"size", "anchor", "rows"}
GLOW = {"at", "radius", "color"}
CATEGORY_PLACE = {"wall": "wall", "window": "window", "floor": "floor"}  # 종류가 곧 놓는 곳인 것
MANY = 10  # 구역 하나에 쌓는 만큼(대표 12-26). 넘치는 답은 오브제 밖에 둔다
MIN_ZONE = 16
HEX = re.compile(r"^#[0-9A-F]{6}$")
ID = re.compile(r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$")
SEASON_SIZE = [64, 72]
SEASON_ANCHOR = [32, 67]
ERASE = "_"  # 덧그림에서 "지운다"는 글자


def keys(value, allowed, where, optional=()):
    """안쪽 값의 이름이 정해진 것과 같은지"""
    err = [f"모르는 값: {where}.{k}" for k in sorted(set(value) - set(allowed) - set(optional))]
    return err + [f"빠진 값: {where}.{k}" for k in sorted(set(allowed) - set(value))]


def inner_keys(d):
    err = []
    if d["kind"] == "room-skin":
        return []
    if d["kind"] == "room-item":
        return keys(d["glow"], GLOW, "glow") if "glow" in d else []
    for i, z in enumerate(d["zones"]):
        err += keys(z, ZONE, f"zones[{i}]")
    for i, st in enumerate(d["attach"]):
        err += keys(st, STAGE, f"attach[{i}]", ("patches",))
        for p in st.get("patches", []):
            err += keys(p, PATCH, f"attach[{i}].patches")
    for name, plist in d["states"].items():
        for p in plist:
            err += keys(p, PATCH, f"states.{name}")
    return err + keys(d["keepsake"], KEEPSAKE, "keepsake")


def grid(rows, size, colors, where, extra=""):
    """줄 수, 줄 길이, 모르는 색 글자"""
    w, h = size
    err = []
    if len(rows) != h:
        err.append(f"줄 수: {where} {len(rows)}줄, 크기는 {h}")
    for y, row in enumerate(rows):
        if len(row) != w:
            err.append(f"줄 길이: {where} {y}번째 줄 {len(row)}칸, 크기는 {w}")
        for ch in sorted(set(row) - set(colors) - set("." + extra)):
            err.append(f"모르는 색: {where} {y}번째 줄 '{ch}'")
    return err


def patch(p, size, colors, where):
    if not p["rows"] or not p["rows"][0]:
        return [f"덧그림이 비었다: {where}"]
    err = grid(p["rows"], [len(p["rows"][0]), len(p["rows"])], colors, where, ERASE)
    x, y = p["at"]
    if x < 0 or y < 0 or x + len(p["rows"][0]) > size[0] or y + len(p["rows"]) > size[1]:
        err.append(f"덧그림이 그림 밖: {where}")
    return err


def ornament_box(method, stage, x, y):
    """장식 하나가 차지하는 칸(테두리 1칸 포함). [x0, y0, x1, y1) """
    m = SHARED["methods"][method]["stages"][stage]
    w, h, stem = len(m["before"][0]), len(m["before"]), m["stem"]
    if method == "hang":  # 붙는 점 = 고리 위 끝
        left = x - w // 2
        return left - 1, y, left + w + 1, y + stem + h + 1
    if method == "stick":  # 붙는 점 = 막대 아래 끝
        return x - 1, y - stem - h - 1, x + w + 1, y
    return x - 1, y - h, x + w + 1, y + 2  # 담기: 붙는 점 = 쪽지 왼쪽 아래 칸


def paper_box(method, stage, x, y):
    """장식에서 고리 끈과 막대를 뺀 쪽지의 칸(테두리 1칸 포함)"""
    x0, y0, x1, y1 = ornament_box(method, stage, x, y)
    stem = SHARED["methods"][method]["stages"][stage]["stem"]
    if method == "hang":
        return x0, y0 + stem - 1, x1, y1
    if method == "stick":
        return x0, y0, x1, y1 - stem + 1
    return x0, y0, x1, y1


def covers(a, b):
    """쪽지 a의 칸이 쪽지 b의 몸(테두리를 뺀 칸)을 덮는가"""
    return a[0] < b[2] - 1 and b[0] + 1 < a[2] and a[1] < b[3] - 1 and b[1] + 1 < a[3]


def check(d, path=None):
    kind = d.get("kind")
    if kind not in KINDS:
        return [f"kind: {kind!r}는 {KINDS} 가운데 하나가 아니다"]
    err = []
    tiled = kind == "room-skin" and d.get("part") in ("wallpaper", "flooring")  # 되풀이하는 그림은 기준점이 없다
    if kind == "room-skin" and d.get("part") not in PARTS:
        return [f"part: {d.get('part')!r}는 {PARTS}에 없다"]
    if tiled and "anchor" in d:
        err.append("모르는 값: anchor (벽지와 바닥에는 기준점이 없다)")
    for k in sorted(FIELDS[kind] - OPTIONAL - ({"anchor"} if tiled else set()) - set(d)):
        err.append(f"빠진 값: {k}")
    for k in sorted(set(d) - FIELDS[kind]):
        err.append(f"모르는 값: {k}")
    if not err:
        err = inner_keys(d)
    if err:
        return err
    if path is not None and path.parent != FIXTURES:
        if path.stem != d["id"]:
            err.append(f"id: {d['id']}가 파일 이름 {path.stem}과 다르다")
        if path.parent.name != kind:
            err.append(f"kind: {kind}인데 {path.parent.name}/ 폴더에 있다")
    if not ID.fullmatch(d["id"]):
        err.append(f"id: {d['id']!r}는 영어 소문자와 -만 쓴다")
    if kind == "season-object" and (d["size"] != SEASON_SIZE or d["anchor"] != SEASON_ANCHOR):
        err.append(f"시즌 오브제는 크기 {SEASON_SIZE}, 기준점 {SEASON_ANCHOR}이다")
    if not d["names"] or not all(n.strip() for n in d["names"]):
        err.append("names: 이름 후보가 없다")
    w, h = size = d["size"]
    colors = d["colors"]
    for ch, c in colors.items():
        if len(ch) != 1 or ch in "._":
            err.append(f"색 글자: '{ch}'는 쓸 수 없다")
        if c.startswith("@"):
            if kind != "season-object" or c[1:] not in SHARED["slots"]:
                err.append(f"색: {ch}={c}는 모르는 시즌 색 자리다")
        elif not HEX.match(c):
            err.append(f"색: {ch}={c}는 #RRGGBB(대문자)가 아니다")
    err += grid(d["rows"], size, colors, "rows")
    if not any(set(r) - {"."} for r in d["rows"]):
        err.append("그림이 비었다")
    ax, ay = d.get("anchor", (0, 0))
    if not (0 <= ax <= w and 0 <= ay <= h):
        err.append(f"기준점이 그림 밖: [{ax}, {ay}], 크기 {w}x{h}")

    used = set("".join(d["rows"]))
    if kind == "room-item":
        if d["category"] not in CATEGORIES:
            err.append(f"category: {d['category']!r}는 {CATEGORIES}에 없다")
        if d["place"] not in PLACES:
            err.append(f"place: {d['place']!r}는 {PLACES}에 없다")
        elif CATEGORY_PLACE.get(d["category"], d["place"]) != d["place"]:
            err.append(f"place: {d['category']}인데 {d['place']}에 놓는다")
        if d["category"] == "floor" and "slot" not in d:
            err.append("slot: 바닥에 까는 것은 rug 자리를 적는다")
        if "slot" in d and (SLOTS.get(str(d["slot"])) != d["category"] or d["place"] != "floor"):
            err.append(f"slot: {d['slot']!r}는 {d['category']}의 자리가 아니다. 자리와 종류: {SLOTS}")
        if d["place"] == "window" and (size != WINDOW_SIZE or d["anchor"] != WINDOW_ANCHOR):
            err.append(f"창밖 풍경은 크기 {WINDOW_SIZE}, 기준점 {WINDOW_ANCHOR}이다")
        most = RUG_MAX if d["category"] == "floor" else FLOOR_MAX
        if d["place"] == "floor" and (w > most[0] or h > most[1]):
            err.append(f"바닥에 크다: {w}x{h}, {most[0]}x{most[1]}칸까지다")
        if d["place"] == "table" and (w > TABLE_MAX[0] or h > TABLE_MAX[1]):
            err.append(f"탁자 위에 크다: {w}x{h}, {TABLE_MAX[0]}x{TABLE_MAX[1]}칸까지다")
        if "footprint" in d and d["place"] != "floor":
            err.append("footprint: 바닥에 두는 물건에만 적는다")
        if "footprint" in d and not (len(d["footprint"]) == 2 and all(0 < v <= 6 for v in d["footprint"])):
            err.append(f"footprint: {d['footprint']}는 방 바닥(6x6) 안의 두 수가 아니다")
        if "glow" in d:
            g = d["glow"]
            if not (0 <= g["at"][0] <= w and 0 <= g["at"][1] <= h and g["radius"] > 0 and HEX.match(g["color"])):
                err.append("glow: 가운데, 반지름, 색 가운데 틀린 값이 있다")
    elif kind == "room-skin":
        if d["part"] == "wallpaper" and h != WALL_ROWS:
            err.append(f"벽지 높이: {h}칸, {WALL_ROWS}칸이어야 한다")
        if d["part"] == "flooring" and (FLOOR_CELLS % w or FLOOR_CELLS % h):
            err.append(f"바닥 크기: {w}x{h}, {FLOOR_CELLS}을 나누는 수여야 한다")
        if tiled and "." in used:
            err.append("빈 칸: 벽지와 바닥은 빈 칸이 없어야 한다")
    else:
        err += season(d, used)
    for ch in sorted(set(colors) - used) if not err else []:
        err.append(f"쓰지 않는 색: '{ch}'")
    return err


def season(d, used):
    err = []
    size, colors, method = d["size"], d["colors"], d["method"]
    if method not in SHARED["methods"]:
        return [f"method: {method!r}는 {tuple(SHARED['methods'])}에 없다"]
    zones = d["zones"]
    if [z["id"] for z in zones] != ["past", "now", "next"]:
        return ["zones: past, now, next 순서로 셋이어야 한다"]
    axis = {"v": 1, "h": 0}.get(d["axis"])
    if axis is None:
        return ["axis: v 또는 h"]
    for z in zones:
        x0, y0, x1, y1 = z["rect"]
        if not (0 <= x0 < x1 <= size[0] and 0 <= y0 < y1 <= size[1]):
            err.append(f"구역이 그림 밖: {z['id']}")
        if z["rect"][axis + 2] - z["rect"][axis] < MIN_ZONE:
            err.append(f"구역이 좁다: {z['id']}는 {MIN_ZONE}칸 이상이어야 한다")
    for i, a in enumerate(zones):
        for b in zones[i + 1:]:
            p, q = a["rect"], b["rect"]
            if p[0] < q[2] and q[0] < p[2] and p[1] < q[3] and q[1] < p[3]:
                err.append(f"구역 겹침: {a['id']}와 {b['id']}")
    if set(d["states"]) != {"empty", "before", "after"}:
        err.append("states: empty, before, after 셋이어야 한다")
    for name, plist in d["states"].items():
        for p in plist:
            err += patch(p, size, colors, f"states.{name}")
            used |= set("".join(p["rows"]))
    stages = d["attach"]
    if len(stages) != 3:
        err.append("attach: 단계가 셋이어야 한다")
    for s, st in enumerate(stages):
        for p in st.get("patches", []):
            err += patch(p, size, colors, f"attach[{s}]")
            used |= set("".join(p["rows"]))
    if err or grid(d["rows"], size, colors, "rows"):
        return err  # 줄이나 덧그림 자리가 틀리면 겹쳐 볼 수 없다
    for s, st in enumerate(stages):
        bodies = {name: layered(d, st, name) for name in ("before", "after")}
        if bodies["before"] == bodies["after"]:
            err.append(f"공개 전과 후가 같다: 단계 {s}")
        papers = [paper_box(method, s, x, y) for z in zones for x, y in st[z["id"]]]
        hit = sum(covers(a, b) for i, a in enumerate(papers) for b in papers[:i])
        if hit and s < 2:  # 단계 2는 작은 표시를 촘촘히 쌓는다
            err.append(f"장식이 서로 덮는다: 단계 {s} {hit}쌍")
        for z in zones:
            pts = st[z["id"]]
            if len({tuple(p) for p in pts}) != len(pts):
                err.append(f"붙는 곳이 같은 자리: {z['id']} 단계 {s}")
            if s == 2 and len(pts) < MANY:
                err.append(f"붙는 곳이 모자란다: {z['id']} {len(pts)}곳, {MANY}곳 이상이어야 한다")
            if not pts:
                err.append(f"붙는 곳이 없다: {z['id']} 단계 {s}")
            r = z["rect"]
            for x, y in pts:
                b = ornament_box(method, s, x, y)
                if b[0] < r[0] or b[1] < r[1] or b[2] > r[2] or b[3] > r[3]:
                    err.append(f"장식이 구역 밖: {z['id']} 단계 {s} [{x}, {y}]")
                    continue
                for name, body in bodies.items():
                    if any(body[v][u] == "." for u, v in supports(method, s, x, y)):
                        err.append(f"장식이 허공: {z['id']} 단계 {s} {name} [{x}, {y}]")
    k = d["keepsake"]
    err += grid(k["rows"], k["size"], colors, "keepsake")
    used |= set("".join(k["rows"]))
    if not any(set(row) - {"."} for row in k["rows"]):
        err.append("기념품 그림이 비었다")
    if not (0 <= k["anchor"][0] <= k["size"][0] and 0 <= k["anchor"][1] <= k["size"][1]):
        err.append("기념품 기준점이 그림 밖")
    return err


def layered(d, stage, state):
    """바탕 → 단계 덧그림 → 상태 덧그림 순서로 겹친 칸"""
    g = [list(r) for r in d["rows"]]
    for p in stage.get("patches", []) + d["states"][state]:
        for j, row in enumerate(p["rows"]):
            for i, ch in enumerate(row):
                if ch != ".":
                    g[p["at"][1] + j][p["at"][0] + i] = "." if ch == ERASE else ch
    return g


def supports(method, stage, x, y):
    """장식을 받치는 칸: 걸기는 고리 점, 꽂기는 막대 끝 바로 위 칸, 담기는 쪽지 아래 줄"""
    if method == "hang":
        return [(x, y)]
    if method == "stick":
        return [(x, y - 1)]
    w = len(SHARED["methods"][method]["stages"][stage]["before"][0])
    return [(x + i, y) for i in range(w)]


def load(path):
    try:
        return json.loads(path.read_text("utf-8")), []
    except json.JSONDecodeError as e:
        return None, [f"JSON을 읽을 수 없다: {e}"]


def run(paths):
    bad, seen = 0, {}
    for path in paths:
        d, err = load(path)
        if d is not None:
            err = check(d, path)
            other = seen.setdefault(d.get("id"), path)
            if other is not path:
                err.append(f"같은 id: {d.get('id')} ({other.name})")
        for e in err:
            print(f"  - {path.name}: {e}")
        bad += len(err)
    print(f"파일 {len(paths)}개, 오류 {bad}")
    return bad


def self_test():
    """틀린 파일마다 기대한 오류가 나오는지 본다. 파일 이름이 bad-로 시작한다."""
    expect = {
        "bad-row-length.json": "줄 길이",
        "bad-zone-overlap.json": "구역 겹침",
        "bad-unknown-color.json": "모르는 색",
        "bad-anchor.json": "기준점이 그림 밖",
        "bad-attach-outside.json": "장식이 구역 밖",
        "bad-attach-air.json": "장식이 허공",
        "bad-stick-top.json": "장식이 구역 밖",
        "bad-after-air.json": "장식이 허공",
        "bad-inner-price.json": "모르는 값",
        "bad-patch-outside.json": "덧그림이 그림 밖",
        "bad-patch-empty.json": "덧그림이 비었다",
        "bad-season-anchor.json": "시즌 오브제는",
        "bad-table-big.json": "탁자 위에 크다",
        "bad-window-size.json": "창밖 풍경은",
        "bad-footprint-place.json": "footprint: 바닥에",
        "bad-floor-big.json": "바닥에 크다",
        "bad-overlap.json": "장식이 서로 덮는다",
        "bad-rug-slot.json": "slot:",
        "bad-rug-big.json": "바닥에 크다",
        "bad-slot.json": "slot:",
        "bad-wallpaper-height.json": "벽지 높이",
        "bad-flooring-size.json": "바닥 크기",
        "bad-flooring-hole.json": "빈 칸",
        "bad-part.json": "part:",
        "bad-tile-anchor.json": "모르는 값: anchor",
        "bad-same-states.json": "공개 전과 후가 같다",
    }
    miss = 0
    for name, word in expect.items():
        d, err = load(FIXTURES / name)
        err = err or check(d, FIXTURES / name)
        # 다른 이유로 걸린 것을 통과로 세지 않는다: 모든 오류가 기대한 종류여야 한다
        ok = bool(err) and all(e.startswith(word) for e in err)
        miss += not ok
        print(f"{'잡음' if ok else '놓침'}: {name} → {err[:2]}")
    first = sorted((OBJECTS / "room-item").glob("*.json"))[0]
    print("같은 id 두 번:")
    copy_bad = run([first, Path(str(first))])
    miss += copy_bad != 1
    return miss


if __name__ == "__main__":
    args = sys.argv[1:]
    if args == ["--self-test"]:
        sys.exit(1 if self_test() else 0)
    files = [Path(a).resolve() for a in args] or sorted(OBJECTS.glob("*/*.json"))
    sys.exit(1 if run(files) else 0)
