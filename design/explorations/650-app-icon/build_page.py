"""비교 페이지 index.html 생성. gen.py 다음에 `python3 build_page.py`."""
from pathlib import Path
from gen import ART, NAME, OUT

IDEA = {
 'a': ('엽서 한 장', '질문에 답을 적어 남기고 정해진 날 받는 서비스의 모양을 그대로 그린다. 우표 하나와 주소 줄. 시즌이 바뀌어도(트리 → 다음 시즌) 맞는다. 엽서·우표라는 복고 오브제가 이름의 레트로 두 뜻과 이어진다. 바탕은 밤하늘 남색(night).',
       '장점: 서비스를 설명하는 그림이다. 작은 크기에서도 주황 우표 한 덩이가 눈에 들어온다. 약점: 엽서·편지 아이콘은 메일 앱과 비슷하게 읽힐 수 있다. 남색 바탕은 어두운 배경 화면에서 가장자리가 묻힌다.'),
 'b': ('카세트 테이프', '레트로(복고) 쪽을 가장 직접 말한다. 녹음해 두고 나중에 다시 듣는다는 생각이 "남기고 나중에 함께 연다"와 이어진다. 시즌과 상관없다. 바탕은 전나무 초록(fir).',
       '장점: 모양이 겹치는 앱이 적고 윤곽(가로로 긴 상자 + 둥근 구멍 둘)이 독특하다. 약점: 16px에서는 구멍 둘이 점 둘로만 남는다. "음악 앱"으로 읽힐 수 있다. 가로로 긴 모양이라 마스크 안전 영역 안에서 작아진다.'),
 'c': ('도장 R', '글자 기반. Retrospect의 R을 우리 픽셀 모양으로 쓰고 주황 그림자를 한 칸 어긋나게 깔았다(우리 버튼의 딱딱한 그림자와 같은 생각). 바탕은 노랑(gold). 가장 단순하고 가장 작은 크기에서 강하다.',
       '장점: 한눈에 읽히고 16px에서도 형태가 가장 또렷하다. 약점: 서비스 이름이 아직 가칭이다(naming.md). 이름이 마디·소인으로 바뀌면 이 안은 버린다. Apple 지침은 아이콘 안 글자를 피하라고 한다.'),
}


def img(k, name, w, cls=''):
    return f'<img src="{k}-{name}.svg" width="{w}" height="{w}" alt="{NAME[k]} 아이콘 {name}" class="{cls}">'


def tab(k, theme):
    return f'''<div class="tabbar {theme}"><div class="tab">{img(k,'favicon',16)}<span>Retrospect</span><i>×</i></div><div class="tab ghost"><span>다른 탭</span></div></div>'''


def home(k, theme):
    apps = ''
    for i in range(16):
        if i == 5:
            apps += f'<div class="app">{img(k,"180",60,"ours")}<b>Retrospect</b></div>'
        else:
            apps += f'<div class="app"><span class="ph p{i%4}"></span><b class="blank"></b></div>'
    return f'<div class="home {theme}"><div class="grid">{apps}</div></div>'


def section(k):
    t, idea, pros = IDEA[k]
    return f'''
<section id="{k}">
<h2>안 {k.upper()}. {t}</h2>
<p>{idea}</p>
<p class="pc">{pros}</p>
<div class="row">
 <div class="cell"><h3>브라우저 탭 16·32px</h3>
  {tab(k,'light')}{tab(k,'dark')}
  <div class="zoomrow"><div>{img(k,'favicon',16)}<small>16px 그대로</small></div><div>{img(k,'favicon-32',32)}<small>32px 그대로</small></div><div>{img(k,'favicon',128,'zoom')}<small>16px 8배 확대(칸 확인)</small></div></div></div>
 <div class="cell"><h3>iPhone 홈 화면 180px (모서리 마스크, 이름 아래)</h3>
  <div class="homes">{home(k,'light')}{home(k,'dark')}</div>
  <small>밝은 배경 화면과 어두운 배경 화면. 다른 앱은 이름 없는 단색 자리 표시.</small></div>
</div>
<div class="row">
 <div class="cell"><h3>Android 192·512, 마스크 가능 512</h3>
  <div class="masks">
   <figure>{img(k,'192',96,'m circle')}<figcaption>192 원</figcaption></figure>
   <figure>{img(k,'192',96,'m sq')}<figcaption>192 둥근 네모</figcaption></figure>
   <figure><div class="safe">{img(k,'maskable-512',160,'m circle')}<i></i></div><figcaption>마스크 가능 512 + 안전 영역(지름 80% 원)</figcaption></figure>
   <figure><div class="safe">{img(k,'maskable-512',160,'m sq')}<i></i></div><figcaption>같은 그림, 둥근 네모</figcaption></figure>
   <figure>{img(k,'512',160,'plain')}<figcaption>512 any(마스크 없이)</figcaption></figure>
  </div></div>
 <div class="cell"><h3>스토어 1024 (모서리 마스크는 스토어가 입힘)</h3>
  <div class="masks"><figure>{img(k,'1024',256,'m ios')}<figcaption>1024 → 256으로 보기</figcaption></figure></div></div>
</div>
</section>'''


def compare():
    rows = ''
    for theme in ('light', 'dark'):
        cells = ''
        for k in ART:
            cells += f'<div class="cmp"><b>{k.upper()} {NAME[k]}</b><div class="sizes">{img(k,"favicon",16)}{img(k,"favicon-32",32)}{img(k,"180",60,"ours")}</div></div>'
        rows += f'<div class="cmprow {theme}">{cells}</div>'
    return rows


CSS = '''
body{margin:0;background:#FFFDF6;color:#141414;font:400 16px/1.6 "Gothic A1","Noto Sans KR",system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:24px 20px 80px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:22px;margin:40px 0 4px;border-top:2px solid #141414;padding-top:20px}h3{font-size:14px;margin:0 0 8px}
p{margin:6px 0;max-width:80ch}.pc{color:#4A4F57}small,figcaption{font-size:13px;color:#565C66;display:block}
img{image-rendering:pixelated;display:block}
.row{display:flex;flex-wrap:wrap;gap:24px;margin-top:16px}.cell{flex:1 1 380px}
.tabbar{display:flex;gap:2px;padding:8px 8px 0;border-radius:10px 10px 0 0;width:360px;margin-bottom:10px}
.tabbar.light{background:#DEE1E6}.tabbar.dark{background:#202124;color:#E8EAED}
.tab{display:flex;align-items:center;gap:8px;height:34px;padding:0 10px;border-radius:8px 8px 0 0;font:400 13px/1 system-ui;width:170px}
.light .tab{background:#fff;color:#202124}.dark .tab{background:#35363A}.tab.ghost{background:transparent!important;opacity:.7}
.tab i{margin-left:auto;font-style:normal}.zoomrow{display:flex;gap:24px;align-items:flex-end;margin-top:8px}
.homes{display:flex;gap:16px;flex-wrap:wrap}
.home{width:250px;border-radius:28px;padding:28px 14px 20px;box-sizing:border-box}
.home.light{background:linear-gradient(160deg,#F3E7C9,#CBD9EE)}.home.dark{background:linear-gradient(160deg,#10131C,#1D2433)}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px 6px}
.app{display:flex;flex-direction:column;align-items:center;gap:4px}
.app img,.ph{width:50px;height:50px;border-radius:22.37%}.ph{display:block}
.ph.p0{background:#7A8FB5}.ph.p1{background:#B58A7A}.ph.p2{background:#7AB58E}.ph.p3{background:#9A7AB5}
.app b{font:400 13px/1 system-ui;height:13px}.light .app b{color:#141414}.dark .app b{color:#fff}
.app b.blank{width:34px;height:7px;border-radius:3px;margin:3px 0;background:rgba(0,0,0,.18)}.dark .app b.blank{background:rgba(255,255,255,.25)}
.masks{display:flex;gap:20px;flex-wrap:wrap;align-items:flex-end}figure{margin:0}
.m.circle{border-radius:50%}.m.sq{border-radius:28%}.m.ios{border-radius:22.37%}img.plain{border-radius:0}
.safe{position:relative;width:160px;height:160px}.safe i{position:absolute;inset:16px;border:2px dashed #FF2D55;border-radius:50%;pointer-events:none}
.cmp{padding:10px 14px}.cmprow{display:flex;gap:28px;padding:10px}.cmprow.light{background:#fff;border:1px solid #D9D4C7}.cmprow.dark{background:#17181B;color:#fff}
.sizes{display:flex;gap:14px;align-items:center;margin-top:6px}
.rec{background:#FFF4CF;border:2px solid #141414;padding:12px 18px;margin-top:36px}
.hard{background:#F1EEE4;padding:10px 16px;margin:12px 0}
'''


def page(rec_html):
    body = f'''<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>#650 앱 아이콘 3안</title><style>{CSS}</style></head><body><main>
<h1>#650 앱 아이콘 시안 3안</h1>
<p>2026-12-21 designer. 격자 16칸, 그림은 12칸 안쪽, 칸 하나는 정수 px. 색은 a4 토큰(night #16224A, fir #1E4D36, gold #F5C842, orange #FF8A1F, paper #FFFDF6, ink #141414)만 쓴다. 점수·진행·달성 표시는 없다. 서비스 이름은 가칭이라 그대로 "Retrospect"를 이름표로 썼다.</p>
<h2>한눈에 비교: 16·32·180px, 밝은 바탕과 어두운 바탕</h2>
{compare()}
{section('a')}{section('b')}{section('c')}
{rec_html}
</main></body></html>'''
    (OUT / 'index.html').write_text(body)


if __name__ == '__main__':
    rec = (OUT / 'rec.html').read_text() if (OUT / 'rec.html').exists() else '<div class="rec">추천 자리</div>'
    page(rec)
