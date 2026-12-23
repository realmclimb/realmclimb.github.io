"""軌跡量測：在遊戲裡以 60 Hz 跑一段固定操作，記下每格兩手、刀尖、腳底的位置（角色座標），列出突跳。
用法：trace.py '輸出_*.json' gs,gsb,tw 體型 [--full 連整副骨架與武器一起存，給碰撞檢查用] [--before=提交]。不繪圖，載入約 3～5 分鐘。
突跳＝刀尖或手的速度在一格內變化過大（加速度尖峰），正常揮砍的加速是連續好幾格的。"""
import json, sys
import numpy as np
from shots import OPT, game, serve, sync_playwright, wear
JS = """full=>{const d=__dbg,C=d.CB,T=THREE,W=d.heroRoot,out=[];let tag='';const bones={};W.traverse(o=>{if(o.isBone)bones[o.name.replace('mixamorig','')]=o});
 const inv=new T.Matrix4(),M=new T.Matrix4(),v=new T.Vector3(),at=(o,x=0,y=0,z=0)=>v.set(x,y,z).applyMatrix4(o.matrixWorld).applyMatrix4(inv).toArray().map(a=>+a.toFixed(4));
 const tick=()=>{d.frame(1,1/60);d.hero.updateMatrixWorld(true);inv.copy(d.hero.matrixWorld).invert();const g=[];W.traverse(o=>{if(o.name.startsWith('trial-'))g.push(o)});out.push({tag,n:d.heroCur,p:C.blade.p,L:at(bones.LeftHand),R:at(bones.RightHand),eL:at(bones.LeftForeArm),eR:at(bones.RightForeArm),fL:at(bones.LeftFoot),fR:at(bones.RightFoot),tip:g.map(o=>at(o,0,0,o.name==='trial-sword'?1.38:.5)),base:g.map(o=>at(o)),y:d.hero.position.y,...(full?{W:Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,M.multiplyMatrices(inv,b.matrixWorld).toArray().map(a=>+a.toFixed(5))])),G:Object.fromEntries(g.map(o=>[o.name,M.multiplyMatrices(inv,o.matrixWorld).toArray().map(a=>+a.toFixed(5))]))}:{})})};
 const run=(t,n)=>{tag=t;for(let i=0;i<n;i++)tick()},until=(t,f,n=300)=>{tag=t;while(!f()&&n--)tick()},go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA'])d.keys[k]=!!o[k]};
 d.teleport(250,385);go({});for(let i=0;i<1200&&(C.blade.p||C.atk);i++)d.frame(1,1/60);for(let i=0;i<40;i++)d.frame(1,1/60);
 run('收起',20);d.cbPress('atk');until('拔出',()=>C.atk);until('第一刀',()=>!C.atk);until('回到站姿',()=>C.engagedT<=0,900);run('站',60);
 go({KeyW:1});run('站→走',70);go({KeyW:1,ShiftLeft:1});run('走→跑',90);go({KeyW:1});run('跑→走',60);go({KeyW:1,ShiftLeft:1});run('走→跑2',70);go({});run('跑→停',60);
 go({KeyW:1,ShiftLeft:1});run('站→跑',14);go({});run('起跑就停',50);go({KeyW:1,ShiftLeft:1});run('站→跑2',70);
 go({});d.cbPress('atk');until('急停出招',()=>C.atk);for(let i=0;i<3;i++){until('連擊'+(i+1),()=>C.atk?.code===i,40);until('連擊'+(i+1),()=>!C.atk||C.atk.done&&C.atk.t>.3,60);if(i<2)d.cbPress('atk')}until('連擊收',()=>!C.atk);run('戰鬥待機',40);
 d.cbPress('block');run('格擋',30);d.cbPress('unblock');run('放下格擋',30);d.cbPress('heavy');run('蓄力',40);d.cbPress('heavyUp');until('重擊',()=>!C.atk&&!C.charge,120);run('重擊收',30);
 go({KeyW:1});run('起步',2);d.cbPress('dodge');go({});run('翻滾',50);go({KeyS:1});run('戰鬥走',2);go({KeyW:1});run('戰鬥走',50);go({});until('收刀',()=>C.blade.p===0,1200);run('收好',20);return out}"""


def report(F, top=14):
    """每段的最高速度與最大的一格突跳"""
    P = {k: np.array([f[k] for f in F]) for k in ('L', 'R')}; n = min(len(f['tip']) for f in F)
    for i in range(n): P[f'尖{i}'] = np.array([f['tip'][i] for f in F])
    tags = [f['tag'] for f in F]; peak = {}; J = []
    for k, x in P.items():
        v = np.diff(x, axis=0) * 60; a = np.linalg.norm(np.diff(v, axis=0), axis=1); s = np.linalg.norm(v, axis=1)
        for i, t in enumerate(tags[1:]): peak.setdefault(t, {}); peak[t][k] = max(peak[t].get(k, 0), s[i])
        for i in range(1, len(a) - 1):
            j = a[i] - .5 * (a[i - 1] + a[i + 1])      # 單獨一格的尖峰
            J.append((j / (1 if k in 'LR' else 3), k, i + 1, tags[i + 1], F[i + 1]['n'], s[i], s[i + 1]))
    for t in dict.fromkeys(tags): print(t, {k: round(float(v), 1) for k, v in peak.get(t, {}).items()})
    print('最大的單格突跳（公尺／秒）：'); [print('  ', k, f'第 {i} 格', t, n, f'{a:.1f}→{b:.1f}', '跳', round(float(j * (1 if k in 'LR' else 3)), 1)) for j, k, i, t, n, a, b in sorted(J, reverse=True)[:top]]


if __name__ == '__main__':
    if len(sys.argv) > 3:
        http = serve()
        with sync_playwright() as pw: 
            b, a, errs = game(pw, http, sys.argv[3], OPT('before'), False, OPT('extra', ''))
            for kind in sys.argv[2].split(','):      # gsb＝雙手劍單手扛肩
                wear(a, kind[:2]); kind[:2] == 'gs' and a.evaluate("on=>{const q=[...document.querySelectorAll('#weaponTrial button')].at(-1);if(q&&q.textContent.includes('扛肩')!==on)q.click()}", kind == 'gsb')
                r = a.evaluate(JS, '--full' in sys.argv); json.dump(r, open(sys.argv[1].replace('*', kind), 'w')); print('==', kind, len(r), '格', errs, flush=True); report(r)
            b.close()
        http.shutdown()
    else: report(json.load(open(sys.argv[1])))
