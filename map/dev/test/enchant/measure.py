"""十人同步交戰。開 verify.py --battle，標準輸出為原始 JSON。"""
import sys
from pathlib import Path
from time import time_ns

HERE = Path(__file__).resolve().parent


def instrument(text):
    # 只在本機測試回應插計時點，避免量測程式進入遊戲熱路徑。
    for target, replacement in [
        ('    place(point)', '''    const startPick=performance.now()
    place(point)
    bench.pick+=performance.now()-startPick
    bench.count++'''),
        ('    mesh.count=count','''    const startMesh=performance.now()
    mesh.count=count'''),
        ('    mesh.instanceMatrix.needsUpdate=true','''    mesh.instanceMatrix.needsUpdate=true
    if(ice){
      bench.spikes+=count
      bench.crystal+=performance.now()-startMesh
    }'''),
    ]:
        if text.count(target)!=1:
            raise AssertionError(target)
        text=text.replace(target,replacement)
    return text


def prepare_battle(page, tag, before=False):
    import hashlib
    shader=HERE.parent.parent / 'render/enchant.mjs'
    if before:
        import subprocess
        src=subprocess.check_output(["git","show","f2327bd:map/dev/render/enchant.mjs"],cwd=HERE,text=True)
    else:
        src=shader.read_text()
    code=(HERE/'battle.mjs').read_text().replace("render/enchant.mjs'", f"render/enchant.mjs?audit={tag}'")
    prepared=instrument(src)
    page.route('**/enchant.mjs?audit='+tag, lambda r: r.fulfill(body=prepared,content_type='application/javascript'))
    page.route('**/battle.mjs?audit='+tag, lambda r: r.fulfill(body=code,content_type='application/javascript'))
    renderer=page.evaluate("""async tag=>{
        const {battle}=await import('./dev/test/enchant/battle.mjs?audit='+tag)
        window.b?.dispose()
        __dbg.renderer.render=testDraw
        window.b=battle(__mpHost.THREE,__dbg)
        window.bench={pick:0,count:0,spikes:0,crystal:0}
        window.sampleBattle=(n,draw)=>{
          bench.pick=bench.count=bench.spikes=bench.crystal=0
          return Object.assign(b.step(n,draw),bench)
        }
        return b.renderer
    }""",tag)
    return dict(renderer=renderer,source=hashlib.sha256(src.encode()).hexdigest())


def simulation(page):
    return page.evaluate("""()=>{
        const rows=[]
        for(let k=0;k<12;k++){
          b.begin(['normal','low','off','off','low','normal'][k%6],k%2===0)
          for(let i=0;i<168;i++)rows.push(sampleBattle(i,false))
        }
        return rows
    }""")


def measure(page):
    result = prepare_battle(page, str(time_ns()))
    result['sim'] = simulation(page)
    cdp = page.context.new_cdp_session(page)
    cdp.send('Performance.enable', {'timeDomain': 'threadTicks'})

    def cpu():
        return next(x['value'] for x in cdp.send('Performance.getMetrics')['metrics']
                    if x['name'] == 'ThreadTime')

    rows = []
    points = sorted(set(range(0,168,6)) | {13,14,36,37,66,67,122,123,128,132,137,145})
    for j,mode in enumerate(['off','normal','low','low','normal','off']):
        print('warmup',mode,j,file=sys.stderr,flush=True)
        page.evaluate("""([mode,ice])=>{
          b.begin(mode,ice)
          for(let i=0;i<250;i++)sampleBattle(i,[0,13,17,66,122].includes(i))
          for(const a of b.actors){
            a.mixer.stopAllAction()
            a.avatar.cur=null
            a.wild.setTime(0)
          }
        }""",[mode,j%2==0])
        prev=0
        for i in points:
            page.evaluate("([a,z])=>{for(let k=a;k<z;k++)sampleBattle(k,false)}",[prev,i])
            start=cpu()
            row=page.evaluate("i=>sampleBattle(i,true)",i)
            row['cpu']=(cpu()-start)*1000
            rows.append(row)
            if i in (0,36,66,122,162):
                print(mode,i,row['calls'],round(row['cpu'],2),round(row['total'],2),
                      row['count'],file=sys.stderr,flush=True)
            prev=i+1
    cdp.detach()
    page.evaluate("()=>b.dispose()")
    result['rows']=rows
    return result


def cpu_only(page):
    """成批讀取主執行緒 CPU，排除繪圖驅動、逐幀回讀與傳回資料列的開銷。"""
    cdp=page.context.new_cdp_session(page)
    cdp.send('Performance.enable', {'timeDomain':'threadTicks'})

    def cpu():
        return next(x['value'] for x in cdp.send('Performance.getMetrics')['metrics']
                    if x['name']=='ThreadTime')

    out=[]
    for before in (True,False,False,True):
        result=prepare_battle(page,str(time_ns()),before)
        result.update(before=before,rows=[],batches=[])
        for i in range(15):
            mode=['normal','low','off','off','low','normal'][i%6]
            page.evaluate("([mode,ice])=>{b.begin(mode,ice);window.simRows=[]}",[mode,i%2==0])
            start=cpu()
            page.evaluate("()=>{for(let j=0;j<168;j++)simRows.push(sampleBattle(j,false))}")
            elapsed=(cpu()-start)*1000
            if i<3:
                continue
            result['batches'].append(dict(mode=mode,iceFirst=i%2==0,cpu=elapsed))
            result['rows'].extend(page.evaluate("()=>simRows"))
        print('CPU',before,len(result['rows']),file=sys.stderr,flush=True)
        out.append(result)
    cdp.detach()
    page.evaluate("()=>b.dispose()")
    return out
