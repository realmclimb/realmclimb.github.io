"""從 map/ 執行 python3 dev/test/perf/t188e.py 輸出目錄。基準以 T188_BASE 指向舊版 map/。"""
import base64
import json
import math
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from t188d import prepare, READY, ROOT, Local, software_gl, sync_playwright, PLANTS, POSE

SITES = dict(spawn=[470,243,math.degrees(math.atan2(113.4,-17.8)),.28], grove=[230,690,232,-.18])
DRAW = """()=>{
 const r=d.renderer, gl=r.getContext(), original=r.renderBufferDirect
 const faces={scene:0,shadow:0,post:0}
 r.renderBufferDirect=function(c,s,...args){
   const old=r.info.render.triangles
   original.call(this,c,s,...args)
   faces[!s?'shadow':s===d.scene?'scene':'post']+=r.info.render.triangles-old
 }
 try{
   d.frame(1,0)
   const image=r.domElement.toDataURL()
   return [{q:d.quality,camera:d.camera.position.toArray(),faces,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
      grass:d.scene.children.find(m=>m.isInstancedMesh&&m.material.userData.sh?.uniforms?.grassBand)?.count,
      steps:d.scene.getObjectByName('雲帶').userData.steps,error:gl.getError(),failed:RC_HQ.failed},image]
 }finally{r.renderBufferDirect=original}
}"""


def run(browser,port,out):
    p,errors=prepare(browser,port,1920)
    for q in ['high','ultra','extreme']:
        for site,pose in SITES.items():
            p.evaluate(POSE,[q,pose,'clear'])
            if site=='spawn':
                p.evaluate('()=>{d.cam.dist=7;advance(36)}')
            p.wait_for_function(READY,timeout=300000,polling=300)
            plants=p.evaluate(PLANTS)
            print(q,site,plants,flush=True)
            info,img=p.evaluate(DRAW)
            print(info,errors,flush=True)
            assert info['q']==q and (info['width'],info['height'])==(1920,1080) and not errors and not info['error'] and not info['failed']
            assert info['steps']==dict(high=0,ultra=32,extreme=56)[q]
            stem=out/f'{q}-{site}'
            stem.with_suffix('.png').write_bytes(base64.b64decode(img.split(',')[1]))
            stem.with_suffix('.json').write_text(json.dumps(dict(**info,**plants),indent=2))
            if site=='grove' and q!='high':
                sweep=[]
                for i in range(24):
                    if i:
                        p.evaluate('i=>{d.cam.yaw=startYaw+i*Math.PI/12;advance(8)}',i)
                    parts=p.evaluate(PLANTS)
                    sweep.append(sum(v['triangles'] for v in parts.values()))
                stem.with_suffix('.sweep.json').write_text(json.dumps(sweep))
                if not os.getenv('T188_BASE'):
                    limit=dict(ultra=18_000_000,extreme=25_000_000)[q]
                    assert info['faces']['scene']<=limit, info
                    # 掃描只統計樹和地被。不把這個數字當成其他角度的完整幀。
                    assert max(sweep)<=limit, sweep
    assert not errors, errors
    p.close()


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        b=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        run(b,server.server_port,out)
        b.close()
