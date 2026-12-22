"""單手劍命中逐格複驗。環境同 replay.py，第一個參數可指定輸出的 JSON。"""
import json, subprocess,sys
from pathlib import Path
from replay import BASE, HERE, ROOT, main, load

def check(browser, port):
    results=[]
    combos=[]
    for base in [True,False]:
        html = subprocess.check_output(['git','show',BASE+':map/index.html'],cwd=ROOT,text=True) if base else (ROOT/'map/index.html').read_text()
        p=load(browser,port,html,(HERE/'impact.js').read_text(),base)
        p.evaluate('()=>{watchContact();step(30)}')
        series=[]
        for sp in ['wolf','boar','lynx']:
            for kind in ['light','third','heavy','parry','crit','kill']:
                r=p.evaluate('([sp,k])=>goImpact(sp,k)',[sp,kind])
                at=r['at']
                events=[row[1]for row in r['events']if row[0]==at]
                f=r['frames'][at]
                print('原版' if base else '修改',sp,kind,at,f[1:6],f[6],flush=True)
                assert at>=0 and f[6]>0 and f[5] and f[2]>0
                assert all(t in events for t in ['shake','spark','audio','feel'])
                if kind == 'kill':
                    assert f[3]=='none' and f[1]==0
                elif kind == 'parry':
                    assert f[3]=='flex' and '精準格擋' in f[5]
                else:
                    hp0=r['frames'][0][1]
                    assert f[3]=='flex' and abs(float(f[4].rstrip('%')) - 100*f[1]/hp0)<.01
                    assert str(hp0-f[1]) in f[5]
                if not base:
                    assert max(v[9] for v in r['frames'][at+1:]) < 18, (sp,kind)
                    assert not any(row[1]=='slow'for row in r['events'])
                series.append(r)
        results.append(series)
        combo=p.evaluate('()=>{step(90);return checkChain()}')
        print('連段',combo,flush=True)
        combos.append(combo)
        p.close()
    if len(sys.argv)>1:
        Path(sys.argv[1]).write_text(json.dumps(results,ensure_ascii=False))
    for a,b in zip(*results):
        assert a['at']==b['at'] and a['frames'][a['at']][1]==b['frames'][b['at']][1],(a['sp'],a['type'])

    for combo in combos:
        assert [r[0] for r in combo]==[0,1,2]
    assert combos[0]==combos[1], combos

if __name__=='__main__':
    main(check)
