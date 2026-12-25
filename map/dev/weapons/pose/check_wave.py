"""讀回成品，按顯示格率補插。參數為角色目錄、性別、格率，可選輸出連拍圖。"""
from skill_body import Actor, Audit, E, HERE, Rotation, local, world, picture, ras
from scipy.spatial.transform import Slerp
import sys,json,numpy as np

def read(A):
    J=json.loads((HERE.parents[2]/'c/gs_wave.json').read_text())
    C=J['clips']['GS_WAVE'][A.sex]
    H=np.array(C['hips']).reshape(-1,3)*1e-4
    assert J['fps']==60 and C['dur']==1.45 and len(H)==88
    R=[Slerp(range(88),Rotation.from_quat(np.array(a).reshape(-1,4))) for a in C['rot']]
    rest=local(A,A.W0)[0]
    def frame(t):
        q={b:r(t).as_quat() for b,r in zip(J['parts'],R)}
        i=min(86,int(t))
        return world(A,{**rest,**q},H[i]+(t-i)*(H[i+1]-H[i]))
    return frame

def measure(A,fps):
    frame=read(A)
    audit=Audit(A)
    times=np.minimum(np.arange(int(np.ceil(fps*1.45))+1)*(60/fps),87)
    palm=[];wrist=[];contact=[];upper=[];feet=[];axes=[];tips=[]
    for i,t in enumerate(times):
        W=frame(t)
        for k,(depth,part) in audit.frame(W).items():
            if '上臂' in k:upper.append(depth)
            else:contact.append((i,k,str(part),round(float(depth),2)))
        g=A.gear(W)['trial-sword']
        axes.append(g[:3,2])
        tips.append((g@[0,0,1.4,1])[0])
        p=np.linalg.inv(g)@np.append(E.palm(W['LeftHand'],'L'),1)
        palm.append(np.linalg.norm(p[:2])*1000)
        wrist.extend(abs(q[key]) for q in E.angles(W,A.sex).values() for key in 'de')
        feet.append([(W[s+b]-A.W0[s+b])[:3,3]*1000 for s in ('Left','Right') for b in ('Foot','ToeBase')])
    F=np.array(feet)
    move=np.linalg.norm(np.diff(F[:,:,[0,2]],axis=0),axis=2)
    down=F[:,:,1]<=15
    slip=move[down[:-1]|down[1:]].max()
    turn=np.degrees(np.arccos(np.clip((np.array(axes[1:])*axes[:-1]).sum(1),-1,1))).max()
    hit=next(a+(b-a)*(-x)/(y-x) for a,b,x,y in zip(times,times[1:],tips,tips[1:]) if a>=60 and x<=0<y)
    print(A.sex,fps,len(times),len(contact),*(round(float(z),4) for z in [hit,max(wrist),max(palm),slip,turn,max(upper,default=0)]),contact[:10],flush=True)
    assert not contact and abs(hit-66)<.5 and max(wrist)<=19.5 and max(palm)<=15 and slip<=6 and turn<=50

def sheet(A,path):
    f=read(A)
    cells=[picture(A,f(i),view=view,size=(402,320),dist=9.8 if view[1]>50 else 8.4,at=(0,1,.28),text=f'{A.sex}  {i:02d}')
           for view in [(-24,10),(85,9),(155,12),(0,66)] for i in [0,18,38,60,63,66,71,80,87]]
    ras.grid(cells,9).save(path,quality=93)

# 額外驗證。不把外部原架勢算進片段，但獨立回報它本身的接觸。
def transition(A,hz,duration=1/30):
    frame=read(A)
    audit=Audit(A)
    start,h=local(A,A.W0)
    for entry in [True,False]:
        errors=[]
        gaps=[]
        for j in range(int(np.ceil(hz*duration))+1):
            u=min(j/(hz*duration),1.)
            q,h1=local(A,frame(60*duration*u if entry else 87))
            v=u if entry else 1-u
            mix={b:Slerp([0,1],Rotation.from_quat([start[b],q[b]]))(v).as_quat() for b in start}
            W=world(A,mix,h+v*(h1-h))
            g=A.gear(W)['trial-sword']
            gaps.append(np.linalg.norm((np.linalg.inv(g)@np.append(E.palm(W['LeftHand'],'L'),1))[:2])*1000)
            for k,(depth,part) in audit.frame(W).items():
                if '上臂' not in k:errors.append((j,v,k,str(part),round(float(depth),2)))
        print('進' if entry else '出',hz,'掌距 mm',round(max(gaps),2),'接觸 (格, 片段權重, 部位, 目標, mm)',errors)

if __name__=='__main__':
    src,sex,hz,*out=sys.argv[1:]
    A=Actor(src,'gs',sex)
    from sole_height import ground, measure as soles
    soles(A,json.loads((HERE.parents[2]/"c/gs_wave.json").read_text()),"GS_WAVE",lambda t:(t<=60 or 66<=t<=74 or t>=86,True))
    ground(A)
    if out:sheet(A,out[0])
    if int(hz):
        measure(A,int(hz))
        transition(A,int(hz))
