# 十動作短片：每個動作正常速度一次、四分之一慢動作一次，左側面右斜前。讀 fr_*.npz（final.py 存的每格骨矩陣），30 格/秒
import sys,subprocess
from look import *
W,H,TOP=640,440,56;FT2=ImageFont.truetype(FT.path,26);FT3=ImageFont.truetype(FT.path,18)
O=['idle_look','idle_scratch','walk','run','threat','monkey_bite','monkey_tug','monkey_steal','hit','death'];TI.update(walk='走',run='跑')
VW={'threat':dict(tgt=(0,1.12,.15),dist=9.),'monkey_tug':dict(tgt=(0,1.05,.3),dist=8.8),'death':dict(tgt=(-.35,.60,.2),dist=8.8),'monkey_bite':dict(tgt=(0,.75,.3),dist=8.4),'monkey_steal':dict(tgt=(0,.75,.4),dist=8.)}
out=sys.argv[1];p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{2*W}x{H+TOP}','-r','30','-i','-','-c:v','libx264','-preset','medium','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',out],stdin=subprocess.PIPE)
tot=0
for q,nm in enumerate(O):
    z=np.load('fr_'+nm+'.npz');M=z['M'].astype(float);n=len(M);v=float(z['v']);lp=bool(z['lp']);w={**dict(tgt=(0,.80,.22),dist=7.6),**VW.get(nm,{})};cache={}
    cyc={'walk':2,'run':4,'idle_look':1,'idle_scratch':1}.get(nm,1);end=n*cyc if lp else n
    ids=[('正常速度',i) for i in range(0,end,2)]+([] if lp else [('正常速度',n-1)]*10);sl=n if nm!='run' else n*2;step=.5
    ids+=[('四分之一慢動作',i*step) for i in range(int(sl/step))]+([] if lp else [('四分之一慢動作',n-1)]*12)
    for lab,x in ids:
        i=int(x)%n if lp else min(n-1,int(x));zz=v*x/60;key=round(x*2)
        if key not in cache or lp and v:
            Mi=M[i];f=x-int(x);
            if f>0:Mi=Mi*(1-f)+M[(i+1)%n if lp else min(n-1,i+1)]*f
            P,N=skin(Mi);P=P+np.array([0,0,zz]);fr=[]
            for y,pt in((90,4),(38,12)):fr.append(np.asarray(render(P,N,UV,TRI,TEX,camera((w['tgt'][0],w['tgt'][1],w['tgt'][2]+zz),y,pt,w['dist'],W,fov=32),W,H)))
            cache={k:c for k,c in cache.items() if k>key-3};cache[key]=np.concatenate(fr,1)
        im=Image.new('RGB',(2*W,H+TOP),(18,24,29));im.paste(Image.fromarray(cache[key]),(0,TOP));d=ImageDraw.Draw(im);d.text((16,10),f'{q+1}. {TI[nm]}',font=FT2,fill='white');d.text((420,16),lab,font=FT3,fill=(255,214,120) if lab[0]=='四' else (170,200,210));d.text((640,16),f'{(x%n if lp else min(x,n-1))/60:.2f} 秒',font=FT3,fill=(170,200,210));d.text((1010,16),'果脊猴動作　左側面、右斜前',font=FT3,fill=(140,154,163))
        p.stdin.write(im.tobytes());tot+=1
    print(nm,tot,flush=True)
p.stdin.close();p.wait();print('秒',tot/30)
