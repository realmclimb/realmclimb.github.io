"""在儲存庫根目錄執行 python3 map/dev/test/enchant/verify.py
相依套件同 smoke.py。加 --crowd 會另外測量十人，將 JSON 印到標準輸出。
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit, unquote
from shutil import which

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE.parent / 'perf')]
import smoke
from quality import software_gl


def verify(browser):
    page = browser.new_page(viewport={'width': 720, 'height': 540})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if 'Shader Error' in m.text else None)
    page.on('console', lambda m: print(m.text[:500], file=sys.stderr) if 'WebGL' in m.text or 'THREE.' in m.text else None)
    page.on('console', lambda m: print(m.text[:200], file=sys.stderr) if m.type in ('warning', 'error') and 'WebGL' not in m.text else None)
    page.route('**/*', lambda r: r.abort())
    libs = smoke.scripts()
    for src in libs:
        page.route(src, lambda r: r.fulfill(path=libs[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    # 瀏覽器保留預覽主機名，所有回應均由本機檔案供應，不連線到預覽站。
    def preview(route):
        path = unquote(urlsplit(route.request.url).path)
        path = re.sub(r'^/_rc/[0-9a-f]+/', '/', path)
        path = re.sub(r'/rcv-[0-9a-f]{10}~', '/', path)
        if not path.startswith(('/assets/', '/js/')):
            path = '/map' + path
        if path == '/map/':
            path += 'index.html'
        file = (smoke.ROOT / path.lstrip('/')).resolve()
        if not file.is_relative_to(smoke.ROOT) or not file.is_file():
            if path.endswith(('.js', '.mjs', '.json')):
                print('找不到', path, file=sys.stderr)
            return route.fulfill(status=404)
        route.fulfill(path=file)

    page.route('https://preview.realmclimb.pages.dev/**', preview)
    page.goto('https://preview.realmclimb.pages.dev/?go&mp=0&q=low&enchant=demo',
              wait_until='domcontentloaded', timeout=120000)
    page.wait_for_function("""() => {
        const d=window.__dbg
        if(!d)return false
        d.manual(true)
        return d.CB.sword && d.heroActs?.Idle && d.scene.getObjectByName('weaponEnchant')
    }""", polling=250, timeout=300000)
    page.evaluate("""()=>{
        const d=__dbg
        const draw=d.renderer.render.bind(d.renderer)
        d.renderer.render=()=>{}
        window.testDraw=draw
        window.runFrames=n=>d.frame(n,1/60)
        runFrames(28)
    }""")
    for button, expected in [('點燃', 0), ('結霜', 1), ('解除', None)]:
        page.get_by_role('button', name=button, exact=True).click()
        result = page.evaluate("""()=>{
            runFrames(34)
            const d=__dbg, group=d.scene.getObjectByName('weaponEnchant')
            const m=group.children.find(o=>o.visible && o.material.uniforms?.base)
            if(!m)return null
            // 只畫附魔群組，檢查低畫質 shader 是否能真的送繪。
            const tmp=new __mpHost.THREE.Scene()
            tmp.add(group)
            testDraw(tmp,d.camera)
            d.scene.add(group)
            const gl=d.renderer.getContext()
            if(gl.getError())throw Error('WebGL 繪製失敗')
            return m.material.uniforms.ice.value
        }""")
        if result != expected:
            raise AssertionError((button, result, errors))
        print(button, result, file=sys.stderr)
    if '--crowd' in sys.argv:
        report = page.evaluate("""async()=>{
            const {crowd}=await import('./dev/test/enchant/crowd.mjs')
            const d=__dbg
            d.renderer.render=testDraw
            return crowd(__mpHost.THREE,d.renderer,d.hero,d.CB.sword)
        }""")
        print(json.dumps(report))
    if errors:
        raise AssertionError(errors)


if __name__ == '__main__':
    with sync_playwright() as pw:
        with pw.chromium.launch(executable_path=which('chromium'), **software_gl()) as browser:
            verify(browser)
