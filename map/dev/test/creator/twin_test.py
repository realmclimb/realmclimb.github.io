"""自己（cc.js）和別人（avatar_parts.mjs＋avatar_runtime.mjs）同一份外觀碼並排畫，看五官、髮色、耳朵有沒有漏。
儲存庫根目錄：python3 map/dev/test/creator/twin_test.py 輸出圖.jpg"""
import base64, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[4]
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
JS = '''async()=>{
 const ui=await import('/map/dev/game/creator_ui.mjs'),{createAvatarRuntime}=await import('/map/mp/avatar_runtime.mjs'),{X,scene,cam,R,mix,shoot}=cards;
 const rt=await createAvatarRuntime({THREE,ccSRGB(){},sun:null},p=>p),cv=document.createElement('canvas'),rows=[],W=420,HH=400;
 const looks=[['f',{hair:10,eye:7,brow:10,makeup:7,ear:50,hairG:true,hairC:{i:8,h:0,s:0,l:0},hairT:{i:15,h:0,s:0,l:0},skin:{i:3,h:0,s:0,l:10}}],['f',{hair:131,face:1,mark:7,mouth:3}],['m',{hair:25,beard:6,face:2,noseH:40,ear:-50}],['m',{hair:22,mark:6,eyeC:{i:3,h:20,s:30,l:0},skin:{i:6,h:0,s:0,l:0},hairG:true}]];
 cv.width=W*2;cv.height=HH*looks.length;const cx=cv.getContext('2d'),out=[];
 for(const [n,[sex,o]] of looks.entries()){
  const S={...ui.BASE(sex),...o},L=ui.toLook(S,mix);await shoot(S,[1.7,.35,.1,.05,W/HH]);
  const px=()=>{R.setSize(W,HH,false);R.render(scene,cam);const g=document.createElement('canvas');g.width=W;g.height=HH;const x=g.getContext('2d');x.drawImage(R.domElement,0,0);return [g,x.getImageData(0,0,W,HH).data]};
  const [a,da]=px();cx.drawImage(a,0,n*HH);const me=X.root(),t0=performance.now(),c=await rt.build(btoa(JSON.stringify(L)),512);
  const by={};c.root.traverse(b=>{if(b.isBone)by[b.name]=b});me.traverse(b=>{const q=b.isBone&&by[b.name];if(q&&!/Shoulder$/.test(b.name)){q.quaternion.copy(b.quaternion);if(/Hips$/.test(b.name))q.position.copy(b.position)}});
  scene.remove(me);scene.add(c.root);const [b,db]=px();cx.drawImage(b,W,n*HH);scene.remove(c.root);scene.add(me);
  let d=0,k=0;for(let i=0;i<da.length;i+=4)if(Math.max(Math.abs(da[i]-36),Math.abs(da[i+2]-79))>6){k++;if(Math.abs(da[i]-db[i])+Math.abs(da[i+1]-db[i+1])+Math.abs(da[i+2]-db[i+2])>90)d++}
  out.push({look:sex+S.hair,differ:+(d/k).toFixed(3),ms:Math.round(performance.now()-t0)})}
 return [out,cv.toDataURL('image/jpeg',.92)]}'''
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT))) as s, sync_playwright() as pw:
    threading.Thread(target=s.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader']); p = b.new_page(viewport=dict(width=700, height=600)); p.set_default_timeout(300000)
    p.on('pageerror', lambda e: print('錯誤', (e.stack or str(e))[:500]))
    p.goto(f'http://127.0.0.1:{s.server_port}/map/dev/creator/cards.html'); p.wait_for_function('window.cards')
    r, im = p.evaluate(JS); Path(sys.argv[1]).write_bytes(base64.b64decode(im.split(',')[1])); b.close()
print(r); bad = [x for x in r if x['differ'] > .08]; print('兩邊不一樣' if bad else '兩邊一樣', bad); sys.exit(bool(bad))
