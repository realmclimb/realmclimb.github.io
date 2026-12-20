"""從 map/ 執行 python3 dev/test/perf/t196b.py 輸出目錄。只在本機攔截測試頁。"""
import os
import sys
import tempfile
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from t196 import Local, ROOT, run, software_gl, sync_playwright


def probe(root, path, marker, code):
    src = Path(path).read_text()
    assert src.count(marker) == 1
    dest = root / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(src.replace(marker, marker + code))


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        probe(Path(tmp), 'index.html', 'window.__dbg={', """
          get idle196(){
            return !LN&&!LQ.length&&!lazyBusy&&!lazyQueue.length&&!warming?.length&&RC_HQ.ready&&!textureLevels?.stats196.pending
          },
          get census196(){
            const near=Object.entries(LAZY).filter(([,z])=>z.st===2)
            const g=new Set(),m=new Set(),seen=new Set()
            let mips=0
            function count(t){
              if(!t?.isCompressedTexture)return
              for(const level of t.mipmaps){
                const b=level.data.buffer
                if(!seen.has(b)){seen.add(b);mips+=b.byteLength}
              }
            }
            d.scene.traverse(o=>{
              if(o.geometry)g.add(o.geometry)
              if(o.material)for(const a of [].concat(o.material)){
                if(m.has(a))continue
                m.add(a)
                for(const t of Object.values(a))count(t)
              }
            })
            const sceneMips=mips
            textureLevels?.visit196(count)
            return {damageSlots:document.querySelectorAll("#dmgL > .dn").length,sceneMips,mips,registry:Object.keys(MREG),plans:plans.size,headers:headers.size,
              near:near.map(([k])=>k),cold:lazyCold.size,coldBytes:lazyBytes,
              houses:houseModels.size,plants:plantParts.size,materials:m.size,geometry:g.size,
              programs:d.renderer.info.programs.length,...textureLevels?.stats196}
          },""")
        probe(Path(tmp), 'dev/render/quality_textures.mjs', '    bind,', """
    visit196(count){
      for(const e of entries.values())for(const t of e.cache.values())count(t)
    },
    get stats196(){
      let pending=0, cached=0, retry=0
      for(const e of entries.values()){
        pending+=e.pending.size
        cached+=e.cache.size
        retry+=e.retry.size
      }
      return {tracked:entries.size,pending,cached,retry}
    },""")
        os.environ.update(T188_BASE=tmp, WALK=os.getenv('WALK','5'), SOAK196='1')
        with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
            run(browser,server.server_port,out,'extreme')
            browser.close()
