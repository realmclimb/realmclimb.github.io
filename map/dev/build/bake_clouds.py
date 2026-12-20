"""用正式 r128 著色器預烘晴陰雙全景。先跑 cumulus.py，THREE 指向 three 套件。"""
import base64
import io
import os
from pathlib import Path
from shutil import which

from PIL import Image
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1] / 'render'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'), args=[
        '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.on('console', lambda m: print(m.text) if m.type == 'error' else None)
    page.add_script_tag(path=str(Path(os.environ['THREE']) / 'build/three.min.js'))
    page.evaluate("""code=>{window.cloud=import(URL.createObjectURL(new Blob([code],{type:'text/javascript'})))}""",
                  (root / 'cloud_banks.mjs').read_text())
    data = page.evaluate("""async src=>{
      const T=THREE, {unpackClouds,march}=await cloud
      const img=new Image(), detail=new Image()
      img.src='data:image/png;base64,'+src[0]
      detail.src='data:image/png;base64,'+src[1]
      await Promise.all([img.decode(),detail.decode()])
      const r=new T.WebGLRenderer({alpha:true,premultipliedAlpha:false})
      r.setSize(4096,1024)
      const scene=new T.Scene(),camera=new T.Camera()
      scene.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
        uniforms:{billow:{value:unpackClouds(T,detail,64,64)},volume:{value:unpackClouds(T,img)},drift:{value:new T.Vector2()}},
        vertexShader:'varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:march+`varying vec2 coord;
        void main(){
          float a=(coord.x-.5)*6.2831853,h=coord.y*1.5707963;
          vec3 d=vec3(cos(h)*cos(a),sin(h),cos(h)*sin(a));
          gl_FragColor=vec4(traceCloud(d,0.,80),traceCloud(d,1.,80));
        }`
      })))
      r.render(scene,camera)
      return r.domElement.toDataURL().split(',')[1]
    }""", [base64.b64encode((root / name).read_bytes()).decode() for name in ['cumulus.png', 'billow.png']])
    image = Image.open(io.BytesIO(base64.b64decode(data)))
    assert image.getextrema()[1][1] > 240
    image.save(root / 'cumulus.webp', lossless=True, method=4)
    browser.close()
