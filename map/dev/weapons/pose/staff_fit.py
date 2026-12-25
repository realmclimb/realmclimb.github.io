"""以正式底模截面約束雙臂局部旋轉，保留原有下盤與施法的杖身軌跡。"""
from skill_pose import *
from scipy.spatial.transform import Slerp
from scipy.spatial.distance import cdist

def dot(a,b):return (a*b).sum(-1)
def norm(a):return np.linalg.norm(a,axis=-1)
def unit(a):return a/np.maximum(norm(a)[...,None],1e-10)
def apply(m,p):return np.einsum('nij,nj->ni',m,p)
def fit(A,F,src,aim,dual):
    file=lambda k:json.loads((src/f'{k}_{A.sex}.json').read_text())
    B=file('staff');N=file('native2' if dual else 'native')
    refs=np.array(N['list']);refs=refs[refs[:,6]>=15]
    n=len(F)
    names=[side+b for side in ('Left','Right') for b in ('Shoulder','Arm','ForeArm','Hand')]
    localQ=[local(A,w)[0] for w in F]
    base=Rotation.from_quat([q[b] for q in localQ for b in names]).as_matrix()
    C=np.array([w['Spine2'] for w in F])
    indices={};skin={};ref={}
    for side in ('Left','Right'):
        bones=['Spine2']+[b for b in names if b.startswith(side)]
        idx=[B['idx'][b] for b in bones]
        inv=[np.linalg.inv(np.reshape(B['bind'][j]['elements'],(4,4)).T) for j in idx]
        vertices=B['skinOf'][side]
        co=np.zeros((len(vertices),5,4));bands=np.zeros((len(vertices),4))
        for i,v in enumerate(vertices):
            for j,k in v['w']:
                h=idx.index(j)
                co[i,h]=k*(inv[h]@np.array([*v['p'].values(),1]))
            b=(2+(v['x']>=.35)) if v['seg'] else int(v['x']>=.6)
            bands[i,b]=1
        bands/=((np.array([v['r'] for v in vertices])@bands)/B['scale'])
        skin[side]=co.reshape(-1,20).T.copy(),bands,bands[:,2:].any(axis=1)
        for b in bones[1:]:
            ref[b]=Rotation.from_quat(list(B['rest'][b].values())).as_matrix().T
            indices[b]=(np.linalg.inv(A.W0[A.parent[b]])@A.W0[b])[:3,3]
    frames=np.arange(n)
    right,staff,free,lock,ground,line=aim
    def pos(b):return np.array([w[b][:3,3] for w in F])
    capsules=[(pos(b),pos(c),r) for b,c,r in [
        ('LeftUpLeg','LeftLeg',.156),('RightUpLeg','RightLeg',.156),
        ('Hips','Spine1',.174),('Spine1','Spine2',.173),('Neck','Head',.21),('LeftUpLeg','RightUpLeg',.136)]]
    torso=pos('Spine1')
    head=np.array([(w["Head"]@[0,.22,0,1])[:3] for w in F])
    def residual(X,setup=False,save=False):
        M=(base@Rotation.from_rotvec(X.reshape(-1,3)).as_matrix()).reshape(n,8,3,3)
        err=[];palms=[];elbows=[];joints={}
        for off,side,k in [(0,'Left',1),(4,'Right',-1)]:
            r=N['range'][side] if dual else N['range'];pts=[np.zeros((n,3))];rot=[np.broadcast_to(np.eye(3),(n,3,3))]
            twists=[]
            for j,b in enumerate(names[off:off+4]):
                pts.append(pts[-1]+rot[-1]@indices[b])
                mat=M[:,off+j]
                rot.append(rot[-1]@mat)
                joint=Rotation.from_matrix(ref[b]@mat)
                joints[b]=Rotation.from_matrix(mat).as_quat()
                if j==1:err.append(np.maximum(0,np.degrees(joint.magnitude())-r['肩轉']['high']+1)*.53)
                q=joint.as_quat()
                twists.append(k*np.degrees(2*np.arctan2(q[:,1],q[:,3])))
            for name,tw in [('上臂扭',twists[1]),('前腕扭',twists[2]+twists[3])]:
                a=(tw+180)%360-180
                err.append((a-np.clip(a,r[name]['low']+1,r[name]['high']-1))*.53)
            a,f,h=pts[2:];length=norm(f-a)+norm(h-f)
            u=unit(h-f);z=rot[-1][:,:,2];y=rot[-1][:,:,1]
            err.append(np.maximum(0,np.abs(dot(z,u))-np.sin(np.radians(16.8)))*70)
            err.append(np.maximum(0,np.abs(dot(y,unit(np.cross(z,u))))-np.sin(np.radians(16.8)))*70)
            flip=np.array([k,1,1]);hand=(h-a)*flip/length[:,None]
            el=(f-a)*flip/length[:,None];elbows.append(el)
            e=unit(el-unit(hand)*dot(el,unit(hand))[:,None])
            if setup:
                corr=cdist(hand,refs[:,:3])<.1595
                scores=np.where(corr,e@refs[:,3:6].T,-2)
                target=refs[np.argmax(scores,axis=1),3:6].copy()
                mask=(np.max(scores,axis=1)>-1.1)&(dot(unit(f-a),u)<np.cos(np.radians(23)))
                goals[side]=target,mask,refs[np.argmax(scores,axis=1),:3]
            target,mask,refhand=goals[side]
            err.append(np.maximum(0,norm(hand-refhand)-.146)*mask*11)
            err.append(np.maximum(0,.70-dot(e,target))*mask*(4.6 if dual else 14))
            co,bands,seg=skin[side]
            skinpoints=(np.concatenate([np.dstack([m,p]) for m,p in zip(rot,pts)],axis=2)@co).transpose(0,2,1)
            def section(p,l,r):
                d=r-l;v=p-l[:,None]
                return norm(v-d[:,None]*np.clip(np.einsum('ijk,ik->ij',v,d)/dot(d,d)[:,None],0,1)[:,:,None])
            d=np.empty((n,len(seg)))
            d[:,~seg]=section(skinpoints[:,~seg],a,f)
            d[:,seg]=section(skinpoints[:,seg],f,h)
            err.append(np.minimum(0,d@bands-np.array([r[b]['low']+.008 for b in ('袖口','肘上','肘下','前臂')]))*120)
            fore=C[:,:3,3]+apply(C[:,:3,:3],f)
            palm=C[:,:3,3]+apply(C[:,:3,:3],h)
            if not dual:
                chest=torso
                for w in (0.,.5,1.):err.append(np.minimum(0,norm(fore*(1-w)+palm*w-chest)-.217)*40)
            for w in (.25,.5,.75,1.):err.append(np.minimum(0,norm(fore*(1-w)+palm*w-head)-.367)*38)
            if side=='Left': left=(C[:,:3,3]+apply(C[:,:3,:3],f),C[:,:3,3]+apply(C[:,:3,:3],h))
            palms.append(C[:,:3,3]+apply(C[:,:3,:3],h+rot[-1]@(E.PALM*flip)))
        pr=palms[1];pl=palms[0];axis=apply(C[:,:3,:3],apply(rot[-1],A.grip['trial-staff'][1][:3,2][None]))
        if save:return joints
        for u,v,radius in capsules:
            ab=v-u
            pts=pr[:,None]-axis[:,None]*np.arange(-.8,.57,.06)[None,:,None]
            d=pts-u[:,None]
            dist=norm(d-ab[:,None]*np.clip(np.einsum('ijk,ik->ij',d,ab)/dot(ab,ab)[:,None],0,1)[:,:,None])
            err.append(np.minimum(0,dist-radius)*23)
        err.extend([(pr-right)*7,(axis-staff)*3,X*.23])
        shaft=pr[:,None]+axis[:,None]*np.arange(-.56,.825,.045)[None,:,None]
        reach=np.where(np.arange(-.56,.825,.045)>.49,.485,.362 if dual else .43)
        err.append(np.minimum(0,norm(shaft-head[:,None])-reach)*32)
        for p in (pl,pr):err.append(np.minimum(0,norm(p-head)-.405)*42)
        offset=pl-pr
        err.append((offset-axis*dot(axis,offset)[:,None])*lock[:,None]*85)
        err.append((pl-free)*5)
        err.append((pr[:,1]-.5667*axis[:,1]-.001)*ground*165)
        err.append(np.minimum(0,pr[:,1]-.5667*axis[:,1]-.001)*75)
        err.append((pr[:,0]+.805*axis[:,0])*line*85)
        for u,v,radius in capsules:
            ab=v-u
            for p in (pl,pr):
                d=p-u
                err.append(np.minimum(0,norm(d-ab*np.clip(dot(d,ab)/dot(ab,ab),0,1)[:,None])-radius-.042)*24)
        return np.column_stack(err),np.column_stack(elbows)
    goals={};X=np.zeros((n,24))
    for it in range(61):
        err,el=residual(X,it%2==0)
        D=[];K=[]
        for dx in np.eye(24)*.0002:
            v,k=residual(X+dx)
            D.append((v-err)*5000);K.append((k-el)*5000)
        D=np.array(D).transpose(1,0,2);K=np.array(K).transpose(1,0,2)
        H=D@D.transpose(0,2,1)+np.eye(24)*(.24 if it<12 else .04)
        grad=np.einsum('ijk,ik->ij',D,err)
        for b in [0,3]:
            x=el[:,b:b+3];J=K[:,:,b:b+3];delta=np.diff(x,axis=0)
            excess=np.maximum(0,norm(delta)-((N['range']['Right' if b else 'Left'] if dual else N['range'])['肘速']['high']-.015))
            for sel,sign in [(slice(1,None),1),(slice(None,-1),-1)]:
                j=apply(J[sel],unit(delta))*(excess>0)[:,None]
                H[sel]+=j[:,:,None]*j[:,None,:]*(25 if dual else 490)
                grad[sel]+=sign*j*excess[:,None]*(14 if dual else 328)
        w=gaussian_filter1d(X,.85,axis=0,mode='nearest')
        grad+=(X-w)*.24
        step=np.linalg.solve(H,grad[:,:,None])[:,:,0]
        X-=step*np.minimum(.45 if it<30 else .19 if it<50 else .08,.09/np.maximum(norm(step),1e-7))[:,None]
    result=residual(X,save=True)
    return [world(A,{**q,**{b:result[b][i] for b in names}},w['Hips'][:3,3]) for i,(q,w) in enumerate(zip(localQ,F))]
