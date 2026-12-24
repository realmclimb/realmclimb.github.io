"""命中那一格的時間花在哪個函式。給已經開好遊戲、站好、擺好怪的 Playwright 頁面用（Chromium）：
    from hit_profile import profile; print(profile(page, 'gsSweep', rounds=6))
每輪放一次招，逐格推進並分開計「程式」與「繪製」，只在最慢的那幾格附近取樣。between＝兩輪之間要跑的 JS（把怪擺回來、補血、清冷卻）。
結果：每格毫秒、最慢格，以及最慢格裡含子項與自身最花時間的函式；還有那一格新編了幾支著色器、新建了幾份網格與貼圖"""
import json


def profile(page, skill, rounds=6, frames=48, between='()=>{const C=__dbg.CB;C.skCd={};C.gcd=0;C.mp=99}', top=25):
    cdp = page.context.new_cdp_session(page); cdp.send('Profiler.enable'); cdp.send('Profiler.setSamplingInterval', {'interval': 100}); rows, worst = [], []
    step = "()=>{const d=__dbg,I=d.renderer.info,p=I.programs.length,g=I.memory.geometries,x=I.memory.textures,h=d.MOBS.reduce((a,m)=>a+(m.cb?.hp||0),0),t=performance.now();d.frame(1,1/60);return{ms:performance.now()-t,hit:d.MOBS.reduce((a,m)=>a+(m.cb?.hp||0),0)<h,t:d.CB.cast?.t??-1,新著色器:I.programs.length-p,新網格:I.memory.geometries-g,新貼圖:I.memory.textures-x}}"
    for n in range(rounds):
        page.evaluate(between); page.evaluate('id=>{for(let i=0;i<120&&__dbg.CB.cast;i++)__dbg.frame(1,1/60);return __dbg.trySkill(id)}', skill)
        for f in range(1, frames + 1):
            cdp.send('Profiler.start'); r = page.evaluate(step); P = cdp.send('Profiler.stop')['profile']; rows.append((n, f, r)); worst.append((r['ms'], n, f, r, P))
    worst.sort(key=lambda w: -w[0]); out = {'每格中位': round(sorted(w[0] for w in worst)[len(worst) // 2], 1), '命中格': [(n, f, round(r['ms'], 1)) for n, f, r in rows if r['hit']], '最慢': []}
    for ms, n, f, r, P in worst[:4]:
        N = {x['id']: x for x in P['nodes']}; up = {c: x['id'] for x in P['nodes'] for c in x.get('children', [])}; own, all_ = {}, {}
        for s, dt in zip(P['samples'], P['timeDeltas']):
            name = lambda i: f"{N[i]['callFrame']['functionName'] or '匿名'}:{N[i]['callFrame']['url'].split('/')[-1].split('?')[0]}:{N[i]['callFrame']['lineNumber'] + 1}"; own[name(s)] = own.get(name(s), 0) + dt / 1000; seen, i = set(), s
            while i:
                if name(i) not in seen: seen.add(name(i)); all_[name(i)] = all_.get(name(i), 0) + dt / 1000
                i = up.get(i)
        best = lambda D: {k: round(v, 2) for k, v in sorted(D.items(), key=lambda x: -x[1])[:top]}; out['最慢'].append({'輪': n, '格': f, **{k: round(v, 3) if isinstance(v, float) else v for k, v in r.items()}, '自身': best(own), '含子項': best(all_)})
    return json.dumps(out, ensure_ascii=False, indent=1)
