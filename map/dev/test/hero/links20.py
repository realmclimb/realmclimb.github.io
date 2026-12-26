"""本機 Chromium 跑男女銜接。python links20.py /tmp/links [st gs ...]"""
import json
import os
import sys
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit, unquote

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
URL = 'http://127.0.0.1:9876/'
SAMPLE = json.loads((HERE.parent / 'smoke/weapon_save.json').read_text())


def local(route):
    u = urlsplit(route.request.url)
    name = unquote(u.path).lstrip('/')
    if not route.request.url.startswith(URL) or '..' in name or name.startswith(('map/bgm/', 'map/sfx/')):
        return route.abort()
    f = ROOT / name
    if not f.is_file():
        return route.fulfill(status=404, body='')
    if name != 'map/index.html':
        return route.fulfill(path=f, **({'content_type': 'text/javascript'} if name.endswith('.mjs') else {}))
    text = f.read_text()
    for prefix in ['https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/',
                   'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/',
                   'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/utils/']:
        text = text.replace(prefix, 'vendor/three-0.128.0/')
    text = text.replace('window.__dbg={', 'window.__dbg={skillTry:id=>trySkill(id),')
    text = text.replace('cbUpdate(dt,gdt);', 'cbUpdate(dt,gdt);if(window.lightRun)return;')
    assert text.count('const D={maxHp:100') == 1
    text = text.replace('const D={maxHp:100', 'const D=window.__D={maxHp:100')
    route.fulfill(content_type='text/html', body=text)


def check_guard(sex, rows):
    # 鐵壁迎擊會放開左手。收招後不管接什麼，雙臂不能停住、左手要回到柄上、命中格劍尖和平常出招一致。
    if len(rows) != 3 * 3 * 11:
        raise AssertionError((sex, 'guard', len(rows)))
    # 120 毫米約等於這時劍尖 3 毫秒走的距離，不到 144 格的半格
    bad = [r for r in rows if r[3] >= 6 or r[4] > 120 or r[5] > 10 or r[6] > 10]
    if bad:
        raise AssertionError((sex, 'guard', bad))


def check_links(sex, kind, rows):
    # 任何動作雙臂不可連續 6 格以上完全不動
    frozen = {r[0]: r for r in rows if r[1] >= 0 and r[13] >= 6}
    if frozen:
        raise AssertionError((sex, kind, 'frozen', frozen))
    # 跟武器軸穿越長度的表用相同時間窗；不把收招後半段算成切入。
    if sex == 'm':
        # 男角每一組切入後 16 格（無箭頭的基本動作看整段）任一關節單格不超過 35 度。
        first = {'atk':12,'roll':13,'heavy':12,'hold':36,'guard':10}
        for key in dict.fromkeys(r[0] for r in rows):
            at = first.get(key.split('>')[0],0) if '>' in key else 0
            window = [r for r in rows if r[0]==key and r[1]>=0 and ('>' not in key or at<=r[1]<at+16)]
            if not window or any(r[2]>35 for r in window):
                raise AssertionError((sex,kind,key,[r for r in window if r[2]>35]))
    cases = {}
    if kind == 'st':
        for skill in ['iceSpear','thunder','frostBloom','chainBolt','meteor','nova']:
            cases['heavy>'+skill] = 12
            cases['hold>'+skill] = 36
            cases[skill+'>roll'] = 0
    if kind == 'sw':
        for move, start in [('atk',12),('roll',13),('heavy',12),('hold',36),('guard',10)]:
            cases[move+'>blade'] = start
            cases[move+'>heal'] = start
    if kind == 'gs' and sex == 'm':
        cases = {'atk>gsLunge':12, 'atk>gsSever':12, 'heavy>gsLunge':12,
                 'roll>gsGuard':13, 'roll>gsWave':13, 'roll>gsLunge':13,
                 'guard>gsGuard':10, 'guard>gsWave':10}
        cancel = [r for r in rows if r[0]=='cancel' and r[1]>=0]
        if len(cancel)<42 or any(r[11] for r in cancel):
            raise AssertionError(('cancel',len(cancel),[r for r in cancel if r[11]]))
    if kind == 'gs' and sex == 'f':
        cases = {'gsWave>roll':0, 'guard>gsWave':10}
    for key, first in cases.items():
        window = [r for r in rows if r[0]==key and first<=r[1]<first+16]
        if len(window)!=16 or any(r[11] for r in window):
            raise AssertionError((sex, kind, key, len(window), [r for r in window if r[11]]))


def collect(browser, sex, kinds, out):
    page = browser.new_page(viewport={'width': 720, 'height': 480}, service_workers='block')
    page.route('**/*', local)
    page.add_init_script("""window.RC_QA=true;window.RC_SK020='all';
      Object.defineProperty(window,'__dbg',{configurable:true,set(d){
        Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true})
        if(d?.renderer)d.renderer.render=()=>{}
      }})""")
    page.goto(URL+'map/privacy.html')
    ev = page.evaluate
    ev("""([save,sex])=>{for(const [k,v] of Object.entries(save))
          localStorage[k]=typeof v==='string'?v:JSON.stringify(v)
          localStorage.rc_look=btoa(JSON.stringify({sex}))}""", [SAMPLE, sex])
    page.goto(URL+'map/index.html?go&q=low&mp=0&nopos&weapons=1&wx=clear&gt=12', wait_until='domcontentloaded')
    page.wait_for_function("""()=>window.__inv?.arms&&window.__cast20&&window.__dbg?.heroRoot
        &&window.__ok&&!document.getElementById('load')""",timeout=240000)
    ev("""()=>{__inv.INV.ownsKind=()=>true;__dbg.teleport(558,250);__dbg.manual(true)
        window.lightRun=true;__dbg.CB.engagedT=500;__dbg.frame(60,1/60)}""")
    for kind in kinds:
        ev("""async k=>{
          const L=__inv.arms,d=__dbg,C=d.CB
          if(L.on)L.toggle();L.put(1,'');if(L.kind()!==k)L.put(0,k)
          __mpHost.weaponTrial.choose(k);L.put(1,k==='gs'?'tw':'gs')
          C.gcd=0;C.skCd={};C.mp=C.st=999;C.engagedT=50;C.target=null;d.P.head=0
          const timer=setInterval(()=>d.frame(1,1/60),40)
          try{await new Promise(end=>setTimeout(end,3500))}finally{clearInterval(timer)}
        }""",kind)
        page.wait_for_timeout(500)
        ev('()=>{__dbg.CB.engagedT=50;__dbg.frame(55,1/60)}')
        r = ev((HERE/'links20.js').read_text(),kind)
        (out/f'{sex}{kind}.json').write_text(json.dumps(r))
        failed = [i for i in r['states'] if i[-1]=='failed']
        print(sex,kind,len(r['rec']),failed)
        check_links(sex,kind,r['rec'])
        if kind == 'gs':
            g = ev((HERE/'links20_guard.js').read_text(),{'hzs':[30,60,144],'speeds':[1,1.15,1.3]})
            (out/f'{sex}gs_guard.json').write_text(json.dumps(g))
            print(sex,'guard',len(g),'停格',max(i[3] for i in g),'劍尖',max(i[4] for i in g),'左掌',max(max(i[5:7]) for i in g))
            check_guard(sex,g)
        if failed:
            raise RuntimeError(failed)
    page.close()


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader','--mute-audio'])
        for sex in os.environ.get('SEX', 'mf'):
            collect(browser,sex,sys.argv[2:] or ['sw','tw','bo','st','gs'],out)
        browser.close()
