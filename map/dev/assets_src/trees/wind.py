"""只重烘遠樹圖集裡風歪枯樹那四列（第 8–11 列），蘋果樹與垂層杉原封不動。只載模型本身，不開整個遊戲。
用法：python3 dev/assets_src/trees/wind.py [輸出圖] [--probe 只量外框]（需要 map/m 的 S1Wn）
模型歪向一邊，所以取景中心要偏：CX、MID、SPAN 必須和 render/impostor.mjs 的 dead 分支相同。"""
import base64, io, json, os, sys, threading
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from shutil import which
from PIL import Image
from playwright.sync_api import sync_playwright
MAP = Path(__file__).resolve().parents[3]
M = Path(os.environ.get('MDIR', MAP / 'm'))
CX, MID, SPAN = -.16, .5, 1.44
LOAD = """async()=>{const T=THREE;await MeshoptDecoder.ready;const L=new T.GLTFLoader();L.setMeshoptDecoder(MeshoptDecoder);const gl=await L.loadAsync('/m/S1Wn.json');let ms;gl.scene.updateMatrixWorld(true);gl.scene.traverse(o=>{if(o.isMesh&&!ms)ms=o});
 // 樹根、縮放規則照 index.html 的 s1Geo：最低點 0、離地 10～20% 的樹幹中心為原點、高 1
 const A=ms.geometry.attributes,n=A.position.count,v=new T.Vector3(),p=new Float32Array(n*3),q=new Float32Array(n*3),uv=new Float32Array(n*2),nm=new T.Matrix3().getNormalMatrix(ms.matrixWorld),k=a=>!a.normalized?1:a.array instanceof Int16Array?1/32767:a.array instanceof Uint16Array?1/65535:a.array instanceof Int8Array?1/127:1/255,kp=k(A.position),kn=k(A.normal),ku=k(A.uv);
 for(let i=0;i<n;i++){v.fromBufferAttribute(A.position,i).multiplyScalar(kp).applyMatrix4(ms.matrixWorld).toArray(p,i*3);v.fromBufferAttribute(A.normal,i).multiplyScalar(kn).applyMatrix3(nm).normalize().toArray(q,i*3);uv[i*2]=A.uv.getX(i)*ku;uv[i*2+1]=A.uv.getY(i)*ku}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3));g.setAttribute('normal',new T.BufferAttribute(q,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(ms.geometry.index);g.computeBoundingBox();const b=g.boundingBox,H=b.max.y-b.min.y;let x=0,z=0,c=0;
 for(let i=0;i<n;i++){const y=p[i*3+1];if(y>b.min.y+.1*H&&y<b.min.y+.2*H){x+=p[i*3];z+=p[i*3+2];c++}}g.translate(-x/c,-b.min.y,-z/c);g.scale(1/H,1/H,1/H);window.G=g;window.MT=ms.material}"""
BAKE = """([CX,MID,SPAN,probe])=>{const T=THREE,g=window.G,src={material:window.MT};g.computeBoundingBox();const b=g.boundingBox,p=g.attributes.position;let R=0;
 for(let i=0;i<p.count;i++)R=Math.max(R,Math.hypot(p.getX(i)-CX,p.getY(i)-MID,p.getZ(i)));const info={min:b.min.toArray(),max:b.max.toArray(),R};if(probe)return{info};
 const scene=new T.Scene(),l=new T.DirectionalLight(0xfff0d6,.9);l.position.set(-.45,.75,.35).normalize();scene.add(l,new T.HemisphereLight(0xdfeeff,0x5a4a34,.6));
 const cv=document.createElement('canvas');cv.width=1008;cv.height=336;const x=cv.getContext('2d');x.imageSmoothingQuality='high';const r=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});r.setSize(252,252);
 const m=src.material,tx=m.map;tx.encoding=T.LinearEncoding;tx.needsUpdate=true;const mat=new T.MeshLambertMaterial({map:tx}),mesh=new T.Mesh(g,mat);scene.add(mesh);const o=new T.Vector3(CX,MID,0),c=new T.OrthographicCamera(-SPAN/2,SPAN/2,SPAN/2,-SPAN/2,.1,8);
 for(let j=0;j<4;j++)for(let i=0;i<12;i++){const a=i*Math.PI/6,q=(j-1)*Math.PI/6;c.position.set(Math.sin(a)*Math.cos(q),Math.sin(q),Math.cos(a)*Math.cos(q)).multiplyScalar(3).add(o);c.lookAt(o);r.render(scene,c);x.drawImage(r.domElement,i*84,j*84,84,84)}
 const d=x.getImageData(0,0,1008,336).data;let over=0;for(let y=0;y<336;y++)for(let X=0;X<1008;X++)if((X%84===0||X%84===83||y%84===0||y%84===83)&&d[(y*1008+X)*4+3]>100)over++;
 return{info,over,png:cv.toDataURL()}}"""
probe = '--probe' in sys.argv
out = Path(next((a for a in sys.argv[1:] if not a.startswith('--')), MAP / 'dev/render/trees.png'))
V = MAP / 'vendor/three-0.128.0'
class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, p):
        p = p.split('?')[0]; return str(M / p[3:] if p.startswith('/m/') else V / p[1:])
    def do_GET(self):
        if self.path == '/':
            self.send_response(200); self.send_header('Content-Type', 'text/html'); self.end_headers(); self.wfile.write(b'ok'); return
        super().do_GET()
h = ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=h.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--enable-unsafe-swiftshader']); a = b.new_page(viewport={'width': 320, 'height': 200}); a.goto(f'http://127.0.0.1:{h.server_port}/')
    for f in (V / 'three.min.js', V / 'GLTFLoader.js', MAP / 'cc/meshopt_decoder.js'): a.add_script_tag(path=str(f))
    a.evaluate(LOAD); r = a.evaluate(BAKE, [CX, MID, SPAN, probe]); b.close()
print(json.dumps({k: v for k, v in r.items() if k != 'png'}))
if not probe:
    if r['over']: sys.exit('樹超出格子')
    base = Image.open(MAP / 'dev/render/trees.png').convert('RGBA'); strip = Image.open(io.BytesIO(base64.b64decode(r['png'].split(',')[1]))).convert('RGBA')
    base.paste(Image.new('RGBA', (1024, 1024 - 672)), (0, 672)); base.paste(strip, (0, 672)); base.save(out)
