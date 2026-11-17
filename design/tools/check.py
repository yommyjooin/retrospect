"""디자인 시안 점검·스크린샷.

사용:
  python design/tools/check.py design/current/a4-zones.html [다른.html ...] [--themes fir,night] [--shots DIR]

점검(테마마다): 콘솔 오류, 48px 미만 터치 대상, 13px 미만 글자, WCAG AA 대비 미달.
--shots를 주면 .phone 화면을 DIR/<파일>/<테마>/NN.png로 찍는다(레포 밖 경로를 쓴다).
종료 코드: 문제가 하나라도 있으면 1.
"""
import argparse, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

CHECK_JS = r"""
() => {
 const rgb=s=>{const m=s.match(/[\d.]+/g);return m?m.map(Number):null};
 const lum=c=>{const a=c.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2]};
 const bg=el=>{while(el){const cs=getComputedStyle(el);if(cs.backgroundImage!=='none')return null;const c=rgb(cs.backgroundColor);if(c&&(c.length<4||c[3]>0.9))return c;el=el.parentElement}return [255,255,255]};
 const out={small:[],tiny:[],lowc:[]};
 document.querySelectorAll('.phone').forEach((ph,pi)=>{
  ph.querySelectorAll('a,button,input,textarea,select,[role=button],[onclick]').forEach(e=>{
   const r=e.getBoundingClientRect(); if(!r.width||e.closest('[aria-hidden=true]')||getComputedStyle(e).visibility==='hidden')return;
   if(r.width<47.5||r.height<47.5) out.small.push(`${pi+1}: ${(e.innerText||e.getAttribute('aria-label')||e.tagName).trim().slice(0,20)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  });
  const w=document.createTreeWalker(ph,NodeFilter.SHOW_TEXT);let n;
  while(n=w.nextNode()){
   if(!n.textContent.trim())continue; const el=n.parentElement;
   if(el.closest('svg,[aria-hidden=true],.kb'))continue;
   const cs=getComputedStyle(el); if(cs.visibility==='hidden'||cs.display==='none')continue;
   const fs=parseFloat(cs.fontSize); if(fs<12.5) out.tiny.push(`${pi+1}: ${n.textContent.trim().slice(0,15)} ${fs}px`);
   const b=bg(el), c=rgb(cs.color);
   if(b&&c){const L1=lum(c),L2=lum(b),cr=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
    const big=fs>=24||(fs>=18.66&&parseInt(cs.fontWeight)>=700);
    if(cr<(big?3:4.5)) out.lowc.push(`${pi+1}: ${n.textContent.trim().slice(0,15)} ${cr.toFixed(2)}`);}
  }
 });
 return out;
}
"""
SET_THEME = "th=>document.querySelectorAll('.phone').forEach(e=>{if([...e.classList].some(c=>c.startsWith('theme-'))){[...e.classList].filter(c=>c.startsWith('theme-')).forEach(c=>e.classList.remove(c));e.classList.add('theme-'+th)}})"

def chrome_path():
    for p in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
        if os.path.exists(p): return p
    return None  # playwright 기본 chromium

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="+")
    ap.add_argument("--themes", default="fir,night")
    ap.add_argument("--shots")
    a = ap.parse_args()
    bad = 0
    with sync_playwright() as p:
        kw = {"executable_path": chrome_path()} if chrome_path() else {}
        b = p.chromium.launch(**kw)
        for f in a.files:
            path = Path(f).resolve()
            for th in a.themes.split(","):
                pg = b.new_page(viewport={"width": 1400, "height": 1000})
                errs = []
                pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
                pg.goto(path.as_uri()); pg.wait_for_timeout(1000)
                pg.evaluate(SET_THEME, th); pg.wait_for_timeout(300)
                r = pg.evaluate(CHECK_JS)
                n = len(errs) + len(r["small"]) + len(r["tiny"]) + len(r["lowc"])
                bad += n
                print(f"{path.name} [{th}] 콘솔 {len(errs)} · 48px미만 {len(r['small'])} · 13px미만 {len(r['tiny'])} · 대비미달 {len(r['lowc'])}")
                for k in ("small", "tiny", "lowc"):
                    for x in r[k][:10]: print(f"  - {k}: {x}")
                for e in errs[:5]: print(f"  - console: {e}")
                if a.shots:
                    pg.add_style_tag(content="*{animation-play-state:paused!important}")
                    d = Path(a.shots) / path.stem / th; d.mkdir(parents=True, exist_ok=True)
                    for i, el in enumerate(pg.query_selector_all(".phone")):
                        el.screenshot(path=str(d / f"{i+1:02d}.png"))
                pg.close()
        b.close()
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
