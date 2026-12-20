"""PC 本機，從 map/ 執行 python3 dev/test/perf/t206_probe.py 輸出目錄 [creek|signal] [--submit-only]。"""
import argparse
from t204 import (ThreadingHTTPServer,partial,Local,ROOT,sync_playwright,threading,
                  which,software_gl,prepare,POSE,READY,Path,json)

def probe(out,site,submit_only):
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        p,errors=prepare(browser,server.server_port,1920,'&bench=1080')
        sites=p.evaluate("async()=> (await import('./dev/render/tour204.mjs?v=206')).sites")
        i=next(j for j,v in enumerate(sites) if v[0]==site)
        p.evaluate(POSE,['extreme',sites[i][2:],'clear'])
        p.wait_for_function(READY,timeout=300000,polling=250)
        p.wait_for_function('()=>{advance(2);const g=d.stream204(true);return g.entered&&RC_HQ.ready&&!g.busy&&!g.queued&&!__gate().LN&&!__gate().LQ}',polling=100,timeout=120000)
        if submit_only:
            # 保留 CPU 排程、上傳與渲染器計數，只限此測試分頁，結果不可換算顯卡 FPS。
            p.evaluate("""()=>{const gl=d.renderer.getContext()
              for(const key of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','blitFramebuffer','clear'])
                gl[key]=()=>{}
            }""")
        else:
            p.evaluate('()=>d.frame(1,0)')
            p.wait_for_timeout(2000)
        mode='submit' if submit_only else 'full'
        for j in range(3 if submit_only and site=='creek' else 1):
            result=p.evaluate("""async ([from,submit])=>{
              const t=await import('./dev/render/tour204.mjs?v=206')
              await t.run({from,count:1,diagnose:true,frames:submit?240:5,warm:submit?12:2,budget:450000})
              return __t204.results[from]
            }""",[i,submit_only])
            assert not errors,errors[0][:300]
            result['submitOnly']=submit_only
            if submit_only:result.pop('fps')
            (out/f'{site}-{mode}-{j}.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
        browser.close()

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('out',type=Path)
    args.add_argument('site',choices=['creek','signal'],nargs='?',default='creek')
    args.add_argument('--submit-only',action='store_true')
    opts=args.parse_args()
    opts.out.mkdir(parents=True,exist_ok=True)
    probe(opts.out,opts.site,opts.submit_only)
