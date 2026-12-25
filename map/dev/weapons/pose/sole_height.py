"""以正式 GS_CRAG 首格為左右腳的固定地面參照。單位 mm，不能以被測片段的最低點歸零。"""
from skill_pose import *
from scipy.spatial.transform import Slerp

def reader(A,j,name):
    clip=j['clips'][name][A.sex]
    h=np.array(clip['hips']).reshape(-1,3)*.0001
    keys=np.arange(len(h))
    rotations=[Slerp(keys,Rotation.from_quat(np.reshape(q,(-1,4)))) for q in clip['rot']]
    rest=local(A,A.W0)[0]
    def at(t):
        i=min(int(t),len(h)-2)
        return world(A,{**rest,**{b:r(t).as_quat() for b,r in zip(j['parts'],rotations)}},h[i]+(t-i)*(h[i+1]-h[i]))
    return at

def sole_fn(A):
    p,_,_,si,sw,B,inv=A.model.skin[0]
    groups=[]
    for side in ['Left','Right']:
        indices=[i for i,b in enumerate(B) if b.startswith(side) and ('Foot' in b or 'Toe' in b)]
        mask=np.isin(si[np.arange(len(p)),sw.argmax(1)],indices)
        groups.append((np.c_[p[mask],np.ones(sum(mask))],si[mask],sw[mask]/sw[mask].sum(1)[:,None]))
    def height(W):
        m=np.array([W[b][1]@i for b,i in zip(B,inv)])
        return 1000*np.array([np.einsum('vki,vi,vk->v',m[j],x,w).min() for x,j,w in groups])
    return height

def floor(A):
    return reader(A,json.loads((HERE.parents[2]/'c/skill020.json').read_text()),'GS_CRAG')(0)

def ground(A):
    height=sole_fn(A)
    delta=np.mean(height(floor(A))-height(A.W0))*.001
    for m in A.W0.values(): m[1,3]+=delta
    return delta

def measure(A,j,name,plant):
    at=reader(A,j,name)
    height=sole_fn(A)
    ref=height(floor(A))
    end=len(j['clips'][name][A.sex]['hips'])//3-1
    for fps in (60,120,144):
        ts=np.minimum(np.arange(int(np.ceil(end*fps/60))+1)*60/fps,end)
        errors=np.array([height(at(t))-ref for t in ts])
        down=np.array([plant(t) for t in ts],bool)
        peak=np.max(abs(errors)*down,axis=0)
        print(name,A.sex,fps,'著地最大絕對誤差 mm',peak.round(3),'全程最低',errors.min(0).round(3),flush=True)
        assert max(peak)<=5 and errors.min()>=-5
