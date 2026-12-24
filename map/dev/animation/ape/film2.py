# 修前／修後並排短片。film2.py 輸出.mp4 flat|slope 修前資料夾 修後資料夾 [抽看格,抽看格…]
# 左＝修前、右＝修後；上＝側面、下＝斜前。讀 fr_*.npz（平地）或 sl_*_坡度.npz。1280x720、30 格/秒
import sys,subprocess,time
from look import *
W,H,TOP=640,330,60;F1,F2,F3=[ImageFont.truetype(FT.path,s) for s in(26,18,20)]
O=['idle_look','idle_scratch','walk','run','threat','monkey_bite','monkey_tug','monkey_steal','hit','death'];TI.update(walk='走',run='跑')
VW={'threat':dict(tgt=(0,1.22,.05),dist=12.),'monkey_tug':dict(tgt=(0,1.20,.2),dist=12.),'death':dict(tgt=(-.35,.55,.2),dist=8.0),'monkey_bite':dict(tgt=(0,.80,.3),dist=9.4),'monkey_steal':dict(tgt=(0,.74,.35),dist=8.6)}
out,mode,A,B=sys.argv[1:5];pick=[int(x) for x in sys.argv[5].split(',')] if len(sys.argv)>5 else None
job=[(nm,0) for nm in O] if mode=='flat' else [(nm,s) for nm in('walk','run','death') for s in(15,-15)]
if not pick:p=subprocess.Popen(['nice','-n','10','ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*W}x{2*H+TOP}','-r','30','-i','-','-c:v','libx264','-preset','medium','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',out],stdin=subprocess.PIPE)
tot=0
for q,(nm,sl) in enumerate(job):
    Z=[np.load(d+('/fr_%s.npz'%nm if not sl else '/sl_%s_%d.npz'%(nm,sl))) for d in(A,B)];Z=[(z['M'].astype(float),float(z['v']),bool(z['lp'])) for z in Z];n=len(Z[0][0]);lp=Z[0][2];tan=float(np.tan(rad(sl)));w={**dict(tgt=(0,.76,.22),dist=8.5),**VW.get(nm,{})}
    if sl:w['dist']*=1.28;w['tgt']=(w['tgt'][0],w['tgt'][1]-(.22 if sl<0 else .04),w['tgt'][2])      # 坡地拉遠，頭腳不切掉
    elif nm in('walk','run'):w['dist']=8.8
    cyc={'walk':3,'run':6}.get(nm,1);div=2 if nm[:4]=='idle' else 4;lab2='二分之一慢動作' if div==2 else '四分之一慢動作'
    ids=[('正常速度',i) for i in range(0,n*cyc,2)]+([] if lp else [('正常速度',n-1)]*12);sl_n=n*(2 if nm=='run' else 1)
    ids+=[(lab2,i*2/div) for i in range(int(sl_n*div/2))]+([] if lp else [(lab2,n-1)]*14);last=None
    for lab,x in ids:
        tot+=1
        if pick and tot not in pick:continue
        if (last is None or last[0]!=x):
            im=Image.new('RGB',(2*W,2*H+TOP),(18,24,29))
            for c,(M,v,_) in enumerate(Z):
                i=int(x)%n if lp else min(n-1,int(x));f=x-int(x);Mi=M[i]*(1-f)+M[(i+1)%n if lp else min(n-1,i+1)]*f if f else M[i];zz=v*x/60;P,N=skin(Mi);P=P+np.array([0,tan*zz,zz])
                for r,(y,pt) in enumerate(((90,4),(38,12))):im.paste(render(P,N,UV,TRI,TEX,camera((w['tgt'][0],w['tgt'][1]+tan*(zz+w['tgt'][2]),w['tgt'][2]+zz),y,pt,w['dist'],W,fov=32),W,H,slope=(0,tan)),(c*W,TOP+r*H))
            last=(x,im)
        im=last[1].copy();d=ImageDraw.Draw(im);d.text((16,12),(f'{q+1}. ' if not sl else '')+TI[nm]+('' if not sl else '　上坡 15 度' if sl>0 else '　下坡 15 度'),font=F1,fill='white');d.text((470,18),lab,font=F2,fill=(255,214,120) if lab[0]!='正' else (170,200,210));d.text((680,18),f'{(x%n if lp else min(x,n-1))/60:.2f} 秒',font=F2,fill=(170,200,210));d.text((900,18),'果脊猴　上：側面　下：斜前',font=F2,fill=(140,154,163))
        d.text((14,TOP+6),'修前',font=F3,fill=(150,40,30));d.text((W+14,TOP+6),'修後',font=F3,fill=(20,95,50));d.line([(W,TOP),(W,TOP+2*H)],fill=(18,24,29),width=3)
        if pick:im.save(out+'_%d.jpg'%tot,quality=85)
        else:p.stdin.write(im.tobytes())
    print(nm,sl,tot,flush=True)
if not pick:p.stdin.close();print('編碼',p.wait(),'秒',tot/30)
