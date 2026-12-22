"""從 map 目錄執行。預設重拍橋面，--street 改在艾柏城街燈旁拍三個時刻。"""
import argparse
import base64
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread


HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent / "test" / "perf"))
from quality import Local, sync_playwright, scripts, software_gl


def lighttest(page,port,where,sex='m',stage=.29,street=False):
    for url,path in scripts().items():
        page.route(url,lambda route,request,path=path: route.fulfill(path=path,content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
    page.add_init_script("""localStorage.rc_name='旅人';localStorage.rc_cid='t195';localStorage.rc_tut=JSON.stringify({version:1,done:['move','camera','elaine','journal'],ready:[]});let seed=7345;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)""")
    page.goto(f'http://127.0.0.1:{port}/map/index.html?q=extreme&mp=0&go&wx=clear&gt=12',wait_until='domcontentloaded',timeout=120000)
    page.wait_for_function("""()=>{
      const d=window.__dbg
      if(!d||!d.manual||!window.__gameTime)return false
      d.manual(true)
      return d.creaturesReady&&d.sceneryReady&&!document.querySelector('#load')
    }""",polling=300,timeout=240000)
    print('地圖就緒',flush=True)
    # 先在局部原點解姿勢，再放到遊戲中的角色腳下。沿用場景、霧、陰影與後製。
    info=page.evaluate("""async ([sex,t,street])=>{
       const d=__dbg
       if(street) d.teleport(558.31,239.8)
       else d.teleport(642.24,262.74)
       __gameTime.fix(12)
       d.frame(1,1/30)
       const {actor}=await import('./dev/arsenal19/actor.mjs')
       const {createPlayer,moves}=await import('./dev/arsenal19/moves.mjs')
       const model=await actor(THREE,d.renderer,sex),player=createPlayer(THREE,model)
       const row=moves.find(m=>m[0]==='tw-chain')
       player.play(row,t,1/60)
       const stand=new THREE.Group()
       model.hero.traverse(o=>{if(o.isMesh){o.castShadow=true;o.frustumCulled=false}})
       stand.add(model.hero)
       d.scene.add(stand)
       stand.position.copy(d.hero.position)
       const {x,y,z}=stand.position
       const X=x+600,Y=550-z
       d.shot={p:[X+.55,Y-3.12,y+1.28],t:[X,Y+.04,y+.81],fov:34,clean:true}
       d.hero.scale.setScalar(.00001)
       const {left,right}=player.rig.gear
       return {pos:stand.position.toArray(),side:[left,right].map(m=>{
         const n=m.children[0].children[0],v=n.material
         if(v.emissive.getHex()!==0||v.emissiveMap)throw Error('刀身不應自發光')
         return [n.matrixWorld.determinant(),v.map?.image?.width,v.normalMap?.image?.width,v.metalness,v.roughness]
       })}
     }""",[sex,stage,street])
    print(info,flush=True)
    times=[(12,'noon'),(18.5,'dusk')]
    if street:
        times.append((22,'night'))
    for h,label in times:
        page.evaluate('h=>{__gameTime.fix(h);__dbg.frame(2,1/30)}',h)
        result=page.evaluate("""()=>{
          const d=__dbg
          d.frame(1,1/30)
          const pool=d.scene.getObjectByName('街燈與營火地光')
          return [__gameTime.hour,d.quality,d.sun.intensity,d.scene.fog.density,
            pool?.visible ? pool.material.uniforms.lit.value : 0,
            d.renderer.domElement.toDataURL('image/png').split(',')[1]]
        }""")
        print(label,result[:-1],flush=True)
        assert result[0]==h and result[1]=='extreme'
        if h==22:
            assert result[4]>.95, '街燈地光尚未完全亮起'
        (where/(label+'.png')).write_bytes(base64.b64decode(result[-1]))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('out',type=Path,help='截圖目錄')
    parser.add_argument('--street',action='store_true',help='在艾柏城街燈旁加拍夜景')
    args=parser.parse_args()
    args.out.mkdir(exist_ok=True,parents=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        page=browser.new_page(viewport={'width':1320,'height':900})
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        lighttest(page,server.server_port,args.out,street=args.street)
        browser.close()
        server.shutdown()
        if errors:
            raise SystemExit(str(errors))


if __name__=='__main__':
    main()
