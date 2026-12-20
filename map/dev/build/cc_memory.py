"""地圖創角包的暫存管理。外部創角原稿不變，保留 avatar_parts.py 的切行位置。"""

def compact(sc):
    def change(old, new):
        nonlocal sc
        if sc.count(old)!=1 or old.count('\n')!=new.count('\n'):
            raise ValueError('請核對創角包記憶體接點 '+old[:60])
        sc=sc.replace(old,new)

    # paint 自己會複製底色。putImageData 不會移交或修改來源。
    change('base:new Uint8ClampedArray(px)', 'base:px')

    # 新底模只有收耳髮型會改動 B 通道。空遮罩是常數，保留同一 Texture 與 uniform。
    start=sc.index(" const mc=document.createElement('canvas');mc.width=TW;mc.height=TH;const mx=")
    end=sc.index(' cx2.putImageData(id,0,0);',start)
    change(sc[start:end],""" const mc=document.createElement('canvas');mc.width=mc.height=1;const mx=mc.getContext('2d');
 // 無收耳時全圖 B=0。只有需要收耳時才建立原尺寸遮罩。
 mx.fillRect(0,0,1,1);const mtex=new THREE.CanvasTexture(mc);mtex.flipY=false;
""")
    change('map,mtex,mx,md}', 'map,mtex,mx}')
    start=sc.index(' if(F&&F.md){')
    end=sc.index('F.mtex.needsUpdate=true}}',start)+len('F.mtex.needsUpdate=true}}')
    change(sc[start:end],""" if(F){const run=ax&&ax.tex,cv=F.mx.canvas,w=run?F.TW:1,h=run?F.TH:1;if(cv.width!==w||cv.height!==h){F.mtex.dispose();cv.width=w;cv.height=h}
  if(run){const md=F.mx.createImageData(w,h),D=md.data;for(let i=3;i<D.length;i+=4)D[i]=255;for(let j=0;j<run.length;j+=3)for(let i=run[j],end=i+run[j+1];i<end;i++)D[i*4+2]=Math.max(D[i*4+2],run[j+2]);F.mx.putImageData(md,0,0)}
  else F.mx.fillRect(0,0,1,1);F.mtex.needsUpdate=true}}""")

    # 保留原始綁定座標和 UV，換髮時可精確重建。取樣陣列在獨立作用域內，不留擴容過的 JS Array。
    fields='T:Int32Array.from(hT),P:Float32Array.from(hP),N:Float32Array.from(hN)'
    change('scalp:{'+fields+'}', 'scalp,sampleScalp')
    change('window.__prepMs=', 'const scalp=sampleScalp();window.__prepMs=')
    change('const hT=[],hP=[],hN=[];', 'function sampleScalp(){const hT=[],hP=[],hN=[];')
    change('NW[c*3+d])}}}}', 'NW[c*3+d])}}}}return{'+fields+'}}')
    change('hairPush(C,src.geometry);', 'if(!C.scalp.P)C.scalp=C.sampleScalp();hairPush(C,src.geometry);')
    # 換色只用 T 和當前權重。連續選髮型時延後清理，避免每次切換都重算。
    change('window.__hairReady=id}', 'window.__hairReady=id;clearTimeout(C.scalpTimer);C.scalpTimer=setTimeout(()=>{C.scalp.P=C.scalp.N=null;C.scalpWC=null},30000)}')
    return sc
