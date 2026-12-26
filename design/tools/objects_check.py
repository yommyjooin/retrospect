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
KINDS = ("season-object", "room-item", "room-skin", "yard-backdrop")
CATEGORIES = ("furniture", "wall", "light", "floor", "window", "small", "animal")
PLACES = ("floor", "wall", "table", "window")
COMMON = {"id", "names", "kind", "size", "colors", "rows", "anchor"}
FIELDS = {
    "season-object": COMMON | {"method", "axis", "zones", "backdrop", "states", "keepsake"},
    "room-item": COMMON | {"category", "place", "slot", "footprint", "glow", "turn", "faces", "swap", "back", "styles"},
    "room-skin": COMMON | {"part"},
    "yard-backdrop": COMMON | {"after"},
}
OPTIONAL = {"glow", "footprint", "slot", "turn", "faces", "swap", "back", "styles"}
PRINTS = ("dots", "stripe", "check")  # 스타일에 얹는 무늬
BACK_GAP = 2  # 앞뒤 그림에서 기준점 아래 길이의 차이(칸)
TURNS = ("back", "flip")  # back: 앞뒤 그림과 좌우 뒤집기로 네 방향, flip: 좌우만. 적지 않으면 돌리지 않는다
PARTS = ("wallpaper", "flooring", "curtain")  # 방 바탕
SLOTS = {"shelf": "furniture", "table": "furniture", "seat": "furniture", "rug": "floor"}  # 기본 가구와 러그가 있던 자리 → 그 자리에 오는 종류
WALL_ROWS = 63  # 벽 높이
FLOOR_CELLS = 90  # 바닥 한 변
WINDOW_SIZE = [26, 39]  # 26x27칸을 벽 기울기로 눕힌 크기
WINDOW_ANCHOR = [13, 20]
FLOOR_MAX = (80, 66)  # 바닥 물건 '크게'
RUG_MAX = (120, 60)  # 러그 자리. 기본 체크 러그가 108x56칸이다
TABLE_MAX = (22, 24)  # 탁자 위 물건. 상 윗면이 폭 31칸이다
# 안쪽 값도 정해진 이름만 쓴다(등급·가격 같은 값이 숨어들지 않게)
ZONE = {"id", "name", "rect"}
PATCH = {"at", "rows"}
KEEPSAKE = {"size", "anchor", "rows"}
GLOW = {"at", "radius", "color"}
CATEGORY_PLACE = {"wall": "wall", "window": "window", "floor": "floor"}  # 종류가 곧 놓는 곳인 것
METHODS = ("hang", "stick", "put")  # 걸기, 꽂기, 담기
STAND = (0, 130, 107, 160)  # 사람이 서는 바닥 [x0, x1) × [y0, y1): 두 줄과 팻말(대표 12-26 "앞에 세워놓고")
YARD_SIZE = [130, 160]  # 앱 마당(130x96칸) 위로 24줄, 아래로 40줄을 더한 크기
YARD_ANCHOR = [65, 104]  # 오브제의 바닥 기준점이 놓이는 칸
YARD_TOP = 34  # 위에서 이 줄까지 마당 머리의 흰 글씨가 놓인다. 바탕 하늘은 대비 4.5 이상이다
MIN_ZONE = 16
HEX = re.compile(r"#[0-9A-F]{6}\Z")
OUTLINE = "#2B1A3A"  # 방 물건의 테두리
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
    if d["kind"] in ("room-skin", "yard-backdrop"):
        return []
    if d["kind"] == "room-item":
        return (keys(d["glow"], GLOW, "glow") if "glow" in d else []) + (keys(d["back"], KEEPSAKE, "back") if "back" in d else [])
    for i, z in enumerate(d["zones"]):
        err += keys(z, ZONE, f"zones[{i}]")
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


def contrast_white(c):
    """흰 글씨와의 대비"""
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lum = sum(k * (x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4) for k, x in zip((0.2126, 0.7152, 0.0722), v))
    return 1.05 / (lum + 0.05)


def yard(d):
    """마당 배경: 빈 칸이 없고, 위쪽은 흰 글씨가 읽히게 어둡고, 사람이 서는 바닥에는 무늬가 없다"""
    err = []
    if any("." in r for r in d["rows"]):
        err.append("빈 칸: 마당 배경은 빈 칸이 없어야 한다")
    if not isinstance(d["after"], dict):
        return err + ["after: 글자와 색의 짝이어야 한다"]
    for ch, c in d["after"].items():
        if ch not in d["colors"] or not HEX.match(str(c)):
            err.append(f"after: '{ch}'={c}는 colors에 있는 글자와 #RRGGBB여야 한다")
    if not err and all(d["colors"][ch] == c for ch, c in d["after"].items()):
        err.append("after: 공개 후에 바뀌는 색이 없다")
    if err:
        return err
    for name, colors in (("공개 전", d["colors"]), ("공개 후", {**d["colors"], **d["after"]})):
        for y, row in enumerate(d["rows"][:YARD_TOP]):
            main = max(sorted(set(row)), key=row.count)
            if contrast_white(colors[main]) < 4.5:
                err.append(f"위쪽이 밝다: {name} {y}번째 줄 {colors[main]}")
                break
    x0, x1, y0, y1 = STAND
    busy = [y for y in range(y0, y1) if len(set(d["rows"][y][x0:x1])) > 1]
    if busy:
        err.append(f"사람이 서는 바닥에 무늬: {busy[:5]}번째 줄")
    return err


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
    if kind == "yard-backdrop" and (d["size"] != YARD_SIZE or d["anchor"] != YARD_ANCHOR):
        err.append(f"마당 배경은 크기 {YARD_SIZE}, 기준점 {YARD_ANCHOR}이다")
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
        err += turn(d, used)
        err += styles(d) if "styles" in d else []
    elif kind == "room-skin":
        if d["part"] == "wallpaper" and h != WALL_ROWS:
            err.append(f"벽지 높이: {h}칸, {WALL_ROWS}칸이어야 한다")
        if d["part"] == "flooring" and (FLOOR_CELLS % w or FLOOR_CELLS % h):
            err.append(f"바닥 크기: {w}x{h}, {FLOOR_CELLS}을 나누는 수여야 한다")
        if tiled and "." in used:
            err.append("빈 칸: 벽지와 바닥은 빈 칸이 없어야 한다")
    elif kind == "yard-backdrop":
        err += [] if err else yard(d)
    else:
        err += season(d, used)
    for ch in sorted(set(colors) - used) if not err else []:
        err.append(f"쓰지 않는 색: '{ch}'")
    return err


def turn(d, used):
    """방 물건 돌리기: 방향 값, 뒷모습 그림, 뒤집을 때 바꾸는 색"""
    err = []
    if "turn" in d and (d["turn"] not in TURNS or d["place"] not in ("floor", "table") or d["category"] == "floor"):
        err.append(f"turn: {d['turn']!r}는 {TURNS} 가운데 하나고, 바닥이나 탁자 위의 물건에만 적는다")
    if ("back" in d) != (d.get("turn") == "back"):
        err.append("back: turn이 back인 물건에만, 그리고 꼭 있어야 한다")
    if ("faces" in d) != ("back" in d) or d.get("faces", "left") not in ("left", "right"):
        err.append("faces: 네 방향 물건에만 left나 right를 적는다")
    if "back" in d:
        b = d["back"]
        err += grid(b["rows"], b["size"], d["colors"], "back")
        used |= set("".join(b["rows"]))
        if not any(set(r) - {"."} for r in b["rows"]) or b["rows"] in (d["rows"], [r[::-1] for r in d["rows"]]):
            err.append("back: 뒷모습이 비었거나 앞모습과 같다")
        most = TABLE_MAX if d["place"] == "table" else FLOOR_MAX
        if b["size"][0] > most[0] or b["size"][1] > most[1]:
            err.append(f"back: 크다: {b['size']}, {most[0]}x{most[1]}칸까지다")
        if len(b["anchor"]) != 2 or any(type(v) is not int for v in b["anchor"]) or not (0 <= b["anchor"][0] <= b["size"][0] and 0 <= b["anchor"][1] <= b["size"][1]):
            err.append("back: 기준점은 그림 안의 정수 둘이다")
        elif abs((d["size"][1] - d["anchor"][1]) - (b["size"][1] - b["anchor"][1])) > BACK_GAP:
            err.append(f"back: 돌릴 때 자리가 튄다. 기준점 아래가 앞은 {d['size'][1] - d['anchor'][1]}칸, 뒤는 {b['size'][1] - b['anchor'][1]}칸이다")
    if "swap" in d:
        if not isinstance(d["swap"], list) or not all(isinstance(p, str) for p in d["swap"]):
            return err + ["swap: 글자 둘씩의 배열이어야 한다"]
        letters = "".join(d["swap"])
        if "turn" not in d or not d["swap"] or any(len(p) != 2 or d["colors"].get(p[0]) == d["colors"].get(p[1]) for p in d["swap"]) or len(set(letters)) != len(letters) or set(letters) - set(d["colors"]):
            err.append(f"swap: {d['swap']}는 colors에 있는 글자 둘씩의 짝이고, 한 글자는 한 번만 쓴다. turn이 있어야 한다")
    return err


def styles(d):
    """색과 무늬만 다른 같은 물건: 바뀌는 색 글자만 적는다"""
    err, seen, looks = [], set(), [d["colors"]]
    if not isinstance(d["styles"], list) or not d["styles"]:
        return ["styles: 비지 않은 배열이어야 한다"]
    for i, s in enumerate(d["styles"]):
        where = f"styles[{i}]"
        bad = keys(s, {"id", "name", "colors"}, where, {"print"})
        if bad:
            return err + bad
        if not ID.fullmatch(s["id"]) or s["id"] in seen or not s["name"].strip():
            err.append(f"styles: {s['id']!r}는 영어 소문자 id이고 한 물건 안에서 한 번만 쓴다. 이름도 있어야 한다")
        seen.add(s["id"])
        p = s.get("print")
        if p is not None and (set(p) != {"kind", "colors"} or p["kind"] not in PRINTS or not p["colors"]):
            err.append(f"styles: 무늬: {where}.print는 kind {PRINTS}와 colors를 가진다")
            continue
        for ch, c in [*s["colors"].items(), *(p["colors"].items() if p else [])]:
            if ch not in d["colors"] or not HEX.match(str(c)):
                err.append(f"styles: 색 글자: {where} '{ch}'={c}는 colors에 있는 글자와 #RRGGBB여야 한다")
            elif d["colors"][ch] == OUTLINE:
                err.append(f"styles: 테두리: {where} '{ch}'는 바꾸지 않는다")
        for ch, c in (p["colors"] if p else {}).items():
            if {**d["colors"], **s["colors"]}.get(ch) == c:
                err.append(f"styles: 무늬: {where} '{ch}'의 무늬 색이 바탕색과 같아 보이지 않는다")
        for a, b in d.get("swap", []):
            if (a in s["colors"]) != (b in s["colors"]) or (p and (a in p["colors"]) != (b in p["colors"])):
                err.append(f"styles: 짝: {where} swap {a}{b}의 한쪽만 바꾸면 돌릴 때 색이 옮겨 간다")
        look = {**d["colors"], **s["colors"], "print": p} if p else {**d["colors"], **s["colors"]}
        if look in looks:
            err.append(f"styles: 같은 그림: {s['id']}가 다른 스타일이나 원래 그림과 같다")
        looks.append(look)
    return err


def season(d, used):
    err = []
    size, colors, method = d["size"], d["colors"], d["method"]
    if method not in METHODS:
        return [f"method: {method!r}는 {METHODS}에 없다"]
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
    if d["backdrop"] not in {p.stem for p in (OBJECTS / "yard-backdrop").glob("*.json")}:
        err.append(f"backdrop: 마당 배경 {d['backdrop']!r}가 없다")
    if err or grid(d["rows"], size, colors, "rows"):
        return err  # 줄이나 덧그림 자리가 틀리면 겹쳐 볼 수 없다
    if layered(d, "before") == layered(d, "after"):
        err.append("공개 전과 후가 같다")
    k = d["keepsake"]
    err += grid(k["rows"], k["size"], colors, "keepsake")
    used |= set("".join(k["rows"]))
    if not any(set(row) - {"."} for row in k["rows"]):
        err.append("기념품 그림이 비었다")
    if not (0 <= k["anchor"][0] <= k["size"][0] and 0 <= k["anchor"][1] <= k["size"][1]):
        err.append("기념품 기준점이 그림 밖")
    return err


def layered(d, state):
    """바탕에 상태 덧그림을 겹친 칸"""
    g = [list(r) for r in d["rows"]]
    for p in d["states"][state]:
        for j, row in enumerate(p["rows"]):
            for i, ch in enumerate(row):
                if ch != ".":
                    g[p["at"][1] + j][p["at"][0] + i] = "." if ch == ERASE else ch
    return g


def load(path):
    try:
        d = json.loads(path.read_text("utf-8"))
    except (OSError, ValueError) as e:
        return None, [f"JSON을 읽을 수 없다: {e}"]
    return (d, []) if isinstance(d, dict) else (None, ["JSON을 읽을 수 없다: 바깥이 객체가 아니다"])


def safe_check(d, path):
    """값의 모양이 틀려도 멈추지 않고 다음 파일로 간다"""
    try:
        return check(d, path)
    except (TypeError, ValueError, KeyError, IndexError, AttributeError) as e:
        return [f"값의 모양이 틀렸다: {type(e).__name__}: {e}"]


def run(paths):
    bad, seen = 0, {}
    for path in paths:
        d, err = load(path)
        if d is not None:
            err = safe_check(d, path)
            other = seen.setdefault(str(d.get("id")), path)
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
        "bad-inner-price.json": "모르는 값",
        "bad-patch-outside.json": "덧그림이 그림 밖",
        "bad-patch-empty.json": "덧그림이 비었다",
        "bad-season-anchor.json": "시즌 오브제는",
        "bad-table-big.json": "탁자 위에 크다",
        "bad-window-size.json": "창밖 풍경은",
        "bad-footprint-place.json": "footprint: 바닥에",
        "bad-floor-big.json": "바닥에 크다",
        "bad-rug-slot.json": "slot:",
        "bad-rug-big.json": "바닥에 크다",
        "bad-slot.json": "slot:",
        "bad-turn-name.json": "turn:",
        "bad-turn-wall.json": "turn:",
        "bad-back-missing.json": "back:",
        "bad-back-row.json": "줄 길이: back",
        "bad-back-same.json": "back:",
        "bad-back-price.json": "모르는 값: back.price",
        "bad-swap.json": "swap:",
        "bad-swap-shape.json": "swap:",
        "bad-back-jump.json": "back: 돌릴 때",
        "bad-faces.json": "faces:",
        "bad-style-letter.json": "styles: 색 글자",
        "bad-style-same.json": "styles: 같은 그림",
        "bad-style-print.json": "styles: 무늬",
        "bad-style-swap.json": "styles: 짝",
        "bad-style-price.json": "모르는 값: styles",
        "bad-backdrop-name.json": "backdrop:",
        "bad-backdrop-path.json": "backdrop:",
        "bad-value-shape.json": "값의 모양이 틀렸다",
        "bad-yard-same.json": "after: 공개 후에",
        "bad-yard-hole.json": "빈 칸",
        "bad-yard-light-top.json": "위쪽이 밝다",
        "bad-yard-after.json": "after:",
        "bad-yard-stand.json": "사람이 서는 바닥에 무늬",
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
        err = err or safe_check(d, FIXTURES / name)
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
