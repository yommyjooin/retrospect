"""#650 앱 아이콘 시안 생성기. `python3 gen.py` → 같은 폴더에 SVG 21개와 index.html을 쓴다.
격자 16칸 기준. 그림은 12칸 안쪽. 색은 design/current/a4-base.css 토큰 값. PNG는 만들지 않는다(레포에 넣지 않는다)."""
from pathlib import Path
OUT = Path(__file__).parent
PAL = {'k':'#141414','w':'#FFFDF6','g':'#F5C842','o':'#FF8A1F','n':'#16224A','G':'#1E4D36'}
# 그림: 문자 = 색, '.' = 비움
ART = {
 'a': ['kkkkkkkkkkkk','kwwwwwwwoook','kwwwwwwwoook','kwwwwwwwoook','kwwwwwwwwwwk',
       'kwkkkkkkkwwk','kwwwwwwwwwwk','kwkkkkkwwwwk','kkkkkkkkkkkk'],
 'b': ['kkkkkkkkkkkk','kwwwwwwwwwwk','kwoooooooowk','kwoooooooowk','kwwkkkkkkwwk',
       'kwkwkkkkwkwk','kwwkkkkkkwwk','kwwwwwwwwwwk','kkwkkkkkkwkk','kkkkkkkkkkkk'],
 'c': ['kkkkkkk.','kkkkkkkk','kk....kk','kk....kk','kkkkkkkk','kkkkkkk.','kk..kk..','kk...kk.','kk....kk','kk....kk'],
}
BG = {'a':'n','b':'G','c':'g'}
NAME = {'a':'엽서','b':'카세트','c':'도장 R'}


def cells(key):
    rows = ART[key]
    out = []
    if key == 'c':  # 한 칸 어긋난 주황 그림자(우리 버튼의 딱딱한 그림자와 같은 생각)
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch == 'k':
                    out.append((x + 1, y + 1, 'o'))
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch == 'k':
                    out.append((x, y, 'k'))
        return out, len(rows[0]) + 1, len(rows) + 1
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch != '.':
                out.append((x, y, ch))
    return out, len(rows[0]), len(rows)


def svg(key, size, cell, notch=False):
    """size px 한 변, 칸 하나 cell px(정수), 그림은 가운데. notch: 모서리 한 칸 깎기(파비콘)."""
    cs, W, H = cells(key)
    ox = round((size - W * cell) / 2)
    oy = round((size - H * cell) / 2)
    bg = PAL[BG[key]]
    p = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}" shape-rendering="crispEdges" role="img" aria-label="Retrospect">']
    if notch:
        u = cell
        p.append(f'<path fill="{bg}" d="M{u} 0H{size-u}V{u}H{size}V{size-u}H{size-u}V{size}H{u}V{size-u}H0V{u}H{u}Z"/>')
    else:
        p.append(f'<rect width="{size}" height="{size}" fill="{bg}"/>')
    for x, y, ch in cs:
        p.append(f'<rect x="{ox+x*cell}" y="{oy+y*cell}" width="{cell}" height="{cell}" fill="{PAL[ch]}"/>')
    p.append('</svg>')
    return ''.join(p)


# 이름, 한 변, 칸, 모서리 깎기
SPEC = [('favicon', 16, 1, True), ('favicon-32', 32, 2, True), ('180', 180, 11, False), ('192', 192, 12, False),
        ('512', 512, 32, False), ('maskable-512', 512, 24, False), ('1024', 1024, 64, False)]

if __name__ == '__main__':
    for k in ART:
        for name, size, cell, notch in SPEC:
            (OUT / f'{k}-{name}.svg').write_text(svg(k, size, cell, notch))
