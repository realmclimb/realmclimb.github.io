"""從遊戲匯出人群簡化模型要用的來源（底模、每種髮型、三把劍、狼皮肩披、握劍與背劍的位置）。
用法：python3 map/dev/build/crowd_export.py 匯出資料夾，再跑 crowd_bake.py 同一個資料夾。
需要 map/m（劍與肩披模型）；依賴同 dev/test/smoke/smoke.py。匯出約 45 MB，烘完即可刪。"""
import base64, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'test/perf'))
from crowd import game
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
JS=r"""async()=>{
 const H=__mpHost,T=H.THREE,{createAvatarRuntime}=await import('./mp/avatar_runtime.mjs')
 const rt=await createAvatarRuntime(H,(p)=>p)
 window.X={rt,b64:a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)}}
 const f32=(a)=>{const o=new Float32Array(a.count*a.itemSize);const k=['getX','getY','getZ','getW'];const n=a.normalized?(a.array instanceof Uint8Array?1/255:a.array instanceof Int8Array?1/127:a.array instanceof Uint16Array?1/65535:a.array instanceof Int16Array?1/32767:1):1;for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)o[i*a.itemSize+j]=a[k[j]](i)*n;return o}
 X.f32=f32
 X.build=async(sex,hair)=>{const c=await rt.build(btoa(JSON.stringify({sex,hair})),512);return c}
}"""
BODY=r"""async sex=>{const c=await X.build(sex,0===0?(sex==='m'?0:0):0),b=c.base,sk=b.sk,g=sk.geometry,A=g.attributes,H=__mpHost,T=H.THREE
 const o={pos:X.b64(X.f32(A.position)),nor:X.b64(X.f32(A.normal)),uv:X.b64(X.f32(A.uv)),si:X.b64(X.f32(A.skinIndex)),sw:X.b64(X.f32(A.skinWeight)),idx:X.b64(Uint32Array.from(g.index.array)),
  bones:sk.skeleton.bones.map(b=>b.name),inv:sk.skeleton.boneInverses.map(m=>m.elements.slice()),bind:sk.bindMatrix.elements.slice(),mw:b.bindMW.elements.slice(),
  H:b.H,ref:b.face.ref,tex:X.b64(new Uint8Array(sk.material.map.image.data.buffer)),
  // 頭皮（髮下）點雲
  scT:X.b64(b.scalp.T),scP:X.b64(b.scalp.P),scN:X.b64(b.scalp.N)}
 // 手指：右手握劍、左手取待機的自然彎度，回傳每根骨頭相對綁定姿勢的矩陣
 const root=T.SkeletonUtils.clone(b.root);let s2;root.traverse(q=>{if(q.isSkinnedMesh)s2=q});root.updateMatrixWorld(true)
 const by={};s2.skeleton.bones.forEach(q=>by[q.name]=q)
 const hc=H.RTC[sex]?.mixamorigRightHand,handc=hc?new T.Quaternion().fromArray(hc):new T.Quaternion(),h=by.mixamorigRightHand
 const hq=h.getWorldQuaternion(new T.Quaternion()).invert(),AX=new T.Vector3(0,0,1).applyQuaternion(handc.clone().invert())
 const rot=(q,ax,ang)=>{const bq=hq.clone().multiply(q.getWorldQuaternion(new T.Quaternion()));return [q,ax.clone().applyQuaternion(bq.invert()).normalize(),ang]},L=[]
 for(const F of ['Index','Middle','Ring','Pinky'])for(let j=1;j<=3;j++)if(by['mixamorigRightHand'+F+j])L.push(rot(by['mixamorigRightHand'+F+j],AX,[1.25,1.45,.95][j-1]))
 for(let j=1;j<=3;j++)if(by['mixamorigRightHandThumb'+j])L.push(rot(by['mixamorigRightHandThumb'+j],new T.Vector3(0,1,0),[.35,.45,.35][j-1]))
 for(const [q,ax,an] of L)q.quaternion.multiply(new T.Quaternion().setFromAxisAngle(ax,an))
 const clip=H.heroActs.Idle.getClip();for(const t of clip.tracks){const [n,p]=t.name.split('.');if(p==='quaternion'&&/LeftHand./.test(n)&&by[n])by[n].quaternion.fromArray(t.values)}
 root.updateMatrixWorld(true);o.fing=s2.skeleton.bones.map((q,i)=>q.matrixWorld.clone().multiply(s2.skeleton.boneInverses[i]).elements.slice())
 rt=null;return o}""".replace("rt=null;","")
HAIR=r"""async([sex,i])=>{const c=await X.build(sex,i),h=c.hairObj,g=h.geometry,A=g.attributes,st=c.style
 const o={id:c.look.hair,pos:X.b64(X.f32(A.position)),nor:X.b64(X.f32(A.normal)),uv:X.b64(X.f32(A.uv)),idx:X.b64(Uint32Array.from(g.index.array)),
  dep:st.dep?X.b64(Float32Array.from(st.dep)):null,gt:st.gt?X.b64(Float32Array.from(st.gt)):null,w:st.weights?X.b64(Float32Array.from(st.weights)):null,acc:A._acc?X.b64(X.f32(A._acc)):null,aux:A._aux?X.b64(X.f32(A._aux)):null,names:Object.keys(A)}
 if(st.det){const im=st.det.image,cv=document.createElement('canvas');cv.width=cv.height=512;const x=cv.getContext('2d');x.drawImage(im,0,0,512,512);o.det=X.b64(x.getImageData(0,0,512,512).data)}
 X.rt.dispose(c);return o}"""
d=lambda s,t=np.float32:np.frombuffer(base64.b64decode(s),t)
with game() as a:
    a.evaluate(JS)
    for sex in 'mf':
        o=a.evaluate(BODY,sex)
        np.savez_compressed(OUT / f'body_{sex}.npz',**{k:d(o[k]) for k in('pos','nor','uv','si','sw','scP','scN')},idx=d(o['idx'],np.uint32),tex=d(o['tex'],np.uint8),scT=d(o['scT'],np.int32),
          bones=o['bones'],inv=o['inv'],bind=o['bind'],mw=o['mw'],ref=o['ref'],H=json.dumps(o['H']),fing=o['fing'])
        print(sex,len(o['bones']),o['H'],o['ref'],len(d(o['idx'],np.uint32))//3)
        if sex=='m':print(o['bones'])
        for i in range(11 if sex=='m' else 11):
            try:h=a.evaluate(HAIR,[sex,i if not(sex=='m' and i==10) else 11])
            except Exception as e:print('fail',sex,i,str(e)[:300]);continue
            np.savez_compressed(OUT / f"hair_{sex}{h['id']}.npz",**{k:d(h[k]) for k in('pos','nor','uv','dep','gt','w','acc','aux') if h.get(k)},idx=d(h['idx'],np.uint32),det=d(h['det'],np.uint8) if h.get('det') else np.zeros(0))
            print(sex,h['id'],len(d(h['idx'],np.uint32))//3,h['names'],bool(h.get('acc')))
    # 劍（三把）與狼皮肩披
    SW=r"""async()=>{const H=__mpHost,T=H.THREE,out={sw:[],mat:{}}
     const {ALL_SWORDS}=await import('./dev/game/sword_styles.mjs')
     const dec=(im,w,h)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d');x.drawImage(im,0,0,w,h);return X.b64(x.getImageData(0,0,w,h).data)}
     for(const s of ALL_SWORDS){const m=await H.swordMeshFor({...s,tint:0xffffff});m.updateMatrix();const A=m.geometry.attributes
      out.sw.push({name:m.name,pos:X.b64(X.f32(A.position)),nor:X.b64(X.f32(A.normal)),uv:X.b64(X.f32(A.uv)),idx:X.b64(Uint32Array.from(m.geometry.index.array)),m:m.matrix.elements.slice(),tex:dec(m.material.map.image,512,512)})}
     for(const [key,sex,hair] of [['m','m',0],['f','f',0],['f8','f',8]]){const c=await X.build(sex,hair),root=c.root;root.scale.setScalar(1);root.updateMatrixWorld(true)
      const R=H.RTC[sex],handc=R&&R.mixamorigRightHand?new T.Quaternion().fromArray(R.mixamorigRightHand):new T.Quaternion()
      const h=root.getObjectByName('mixamorigRightHand'),sw=new T.Group();sw.rotation.set(Math.PI/2,0,0)
      const ws=h.getWorldScale(new T.Vector3());sw.scale.set(1/ws.x,1/ws.y,1/ws.z);sw.position.set(0,.08/ws.y,.02/ws.z)
      const qi=handc.clone().invert();sw.quaternion.premultiply(qi);sw.position.applyQuaternion(qi);h.add(sw);root.updateMatrixWorld(true)
      const o={hand:sw.matrixWorld.elements.slice()};const rig=H.swordRig(root,sw,null,null,{sex,hair,head:1});rig.pose(0);root.updateMatrixWorld(true);o.back=sw.matrixWorld.elements.slice();out.mat[key]=o
      if(!hair&&window.__cloak){__cloak.apply(root,sex,true,null);let k=null;for(let t=0;t<100&&!k;t++){await new Promise(r=>setTimeout(r,200));root.traverse(q=>{if(q.name==='cloak_wolf')k=q})}
       if(k){const A=k.geometry.attributes;out['cloak_'+sex]={pos:X.b64(X.f32(A.position)),nor:X.b64(X.f32(A.normal)),uv:X.b64(X.f32(A.uv)),si:X.b64(X.f32(A.skinIndex)),sw:X.b64(X.f32(A.skinWeight)),idx:X.b64(Uint32Array.from(k.geometry.index.array)),bind:k.bindMatrix.elements.slice(),bones:k.skeleton.bones.map(b=>b.name),tex:dec(k.material.map.image,512,512)}}}
      X.rt.dispose(c)}
     return out}"""
    try:
        o=a.evaluate(SW)
        for s in o['sw']+[dict(o[k],name=k) for k in ('cloak_m','cloak_f') if k in o]:
            z={k:d(s[k]) for k in('pos','nor','uv','si','sw') if k in s}
            np.savez_compressed(OUT / f"part_{s['name']}.npz",**z,idx=d(s['idx'],np.uint32),tex=d(s['tex'],np.uint8),m=s.get('m',0),bind=s.get('bind',0),bones=s.get('bones',[]));print(s['name'],len(z['pos'])//3)
        json.dump(o['mat'],open(OUT / 'sword_mat.json','w'))
    except Exception as e:print('SWFAIL',str(e)[:900])
    print('DONE')
