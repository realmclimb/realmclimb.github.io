"""python3 map/dev/test/smoke/quality_fog.py，依賴同 smoke.py。"""
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright
from smoke import Local, ROOT, scripts


def check_fog(page):
    page.wait_for_function("""()=>{
      const d=window.__dbg
      if(!d || !window.__gameTime) return false
      d.manual(true)
      d.renderer.render=()=>{}
      return d.sceneryReady && !document.querySelector('#load:not(.out)')
    }""", polling=300, timeout=310000)
    page.evaluate('()=>{__gameTime.fix(12);__dbg.frame(4,.033)}')
    for q,density in [('ultra',.00325),('mid',.00325),('extreme',.0028),('high',.00376),('ultra',.00325),
                      ('low',.005),('extreme',.0028),('mid',.00325)]:
        samples=page.evaluate("""q=>{
          const d=__dbg
          document.querySelector('#qSel [data-q="'+q+'"]').click()
          return [1,2].map(()=>{d.frame(1,.033)
            return [d.quality,d.scene.fog.density,d.sun.intensity,d.renderer.toneMappingExposure]})
        }""",q)
        expected=[q,density,.78 if q=='low' else 1.08,.89 if q=='low' else .93]
        print(q,samples)
        assert samples==[expected]*2,(samples,expected)


def check_cards(page, source):
    # 將正式看板的頂點淡化段直接交給 WebGL，固定實樹交接已結束，讀回覆蓋率。
    block=source.split('pixel=uv;')[1].split('tint=instanceColor;')[0]
    values=page.evaluate(r"""block=>{
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=1
      const gl=canvas.getContext('webgl'), program=gl.createProgram()
      function add(type,code){
        const s=gl.createShader(type)
        gl.shaderSource(s,code);gl.compileShader(s)
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
        gl.attachShader(program,s)
      }
      add(gl.VERTEX_SHADER,`#define FOG_EXP2
        #define CLIFF_HAZE
        uniform vec3 center,eye;
        uniform float fogDensity;
        uniform vec2 treeBand;
        varying float amount;
        float treeFade(mat4 m,float dead){return 1.;}
        void main(){
          vec2 angle=vec2(0.);vec3 blend;float dead=0.;mat4 instanceMatrix=mat4(1.);
          ${block}
          amount=blend.z;gl_PointSize=1.;gl_Position=vec4(0.,0.,0.,1.);
        }`)
      add(gl.FRAGMENT_SHADER,'precision highp float; varying float amount; void main(){gl_FragColor=vec4(vec3(amount),1.);}')
      gl.linkProgram(program)
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
      gl.useProgram(program)
      const loc=k=>gl.getUniformLocation(program,k)
      const sample=(x,y,z,dx,dy,dz,fog=.0028)=>{
        gl.uniform3f(loc('center'),x,y,z);gl.uniform3f(loc('eye'),dx,dy,dz)
        gl.uniform1f(loc('fogDensity'),fog)
        gl.drawArrays(gl.POINTS,0,1)
        const result=new Uint8Array(4)
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,result)
        return result[0]
      }
      gl.uniform2f(loc('treeBand'),300,335)
      const result=[sample(0,20,-200,0,0,500),sample(0,20,-200,0,0,500,.001),
        sample(0,20,-200,500,0,0),sample(0,20,100,0,0,-500),
        sample(0,100,-200,0,0,500),sample(0,20,-200,0,0,328)]
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      return result
    }""",block)
    assert values==[0,255,255,255,255,255],values


def main():
    handler=partial(Local,directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1200,'height':720})
        files=scripts()
        for src in files:
            page.route(src,lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
        page.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=extreme&mp=0&gt=12&wx=clear', wait_until='domcontentloaded')
        check_fog(page)
        check_cards(page,(ROOT/"map/dev/render/impostor.mjs").read_text())
        browser.close()
        server.shutdown()


if __name__=='__main__':
    main()
