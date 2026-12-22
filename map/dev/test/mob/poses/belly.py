"""Blender 上將腹部與腋下錯跨兩腿的權重局部轉回脊椎，輸出量化差分。"""
import numpy as np,base64
def patch(sp,body,j):
    names=[b[0] for b in j['bones']]
    V=body.data.vertices
    xyz=np.empty(len(V)*3,dtype='f')
    V.foreach_get('co',xyz)
    x,y,z=xyz.reshape(-1,3).T
    src=np.array(j['skinWeight']).reshape(-1,4)
    ids=np.array(j['skinIndex']).reshape(-1,4)
    w=np.zeros((len(V),len(names)))
    np.add.at(w,(np.arange(len(V))[:,None],ids),src/255)
    old=w.copy()
    def ramp(a,b,v):
        t=np.clip((v-a)/(b-a),0,1)
        return t*t*(3-2*t)
    pig=sp=='boar'
    center=ramp(.19 if pig else .14,.045,abs(x))
    # 腿根採連續遮罩，腹面中心讓胸廓、腹椎、髖分攤。排除整段小腿和尾巴。
    level=ramp(-.38 if pig else -.23,-.22 if pig else -.1,y)*ramp(.22,.04,y)
    zone=ramp(-.43,-.24,z)*ramp(.51,.32,z)
    belly=ramp(-.28,-.11,z)*ramp(.265 if pig else .31,.045,z)
    mask=level*zone*np.maximum(belly,center)
    leg=[i for i,n in enumerate(names) if n.startswith(('front','rear','clavicle'))]
    amount=w[:,leg].sum(axis=1)*mask
    w[:,leg]*=1-mask[:,None]
    front=ramp(.02,.35,z);rear=ramp(.055,-.24,z)
    for n,v in [('spine2',1-front-rear),('chest',front),('hips',rear)]:
        w[:,names.index(n)]+=amount*v
    # 相同位置的 UV 切縫共用分配。兩圈柔化避免製造另一條斷面。
    _,rev=np.unique(np.round(xyz.reshape(-1,3),5),axis=0,return_inverse=True)
    rev=rev.ravel()
    a,b,c=rev[np.array(j['ix']).reshape(-1,3)].T
    u=np.r_[a,b,c,b,c,a];v=np.r_[b,c,a,a,b,c]
    deg=np.maximum(1,np.bincount(u,minlength=rev.max()+1))
    chosen=np.zeros(deg.size)
    np.maximum.at(chosen,rev,amount)
    for _ in range(3):
        group=np.zeros((len(deg),len(names)))
        np.add.at(group,rev,w)
        group/=np.bincount(rev)[:,None]
        avg=np.zeros_like(group)
        np.add.at(avg,u,group[v])
        avg/=deg[:,None]
        chosen=np.maximum(chosen,.6*np.bincount(u,weights=chosen[v],minlength=len(deg))/deg)
        rate=np.minimum(1,3*chosen)[rev,None]*level[:,None]
        w=w*(1-rate)+rate*(.43*group[rev]+.57*avg[rev])
    out=bytearray()
    for i in np.flatnonzero(abs(w-old).sum(axis=1)>.024):
        order=np.argsort(-w[i])[:4]
        vals=w[i,order];vals=np.rint(255*vals/sum(vals)).astype(int);vals[0]+=255-sum(vals)
        for k in ids[i]:body.vertex_groups[int(k)].remove([int(i)])
        for k,value in zip(order,vals):
            if value:body.vertex_groups[int(k)].add([int(i)],value/255,'REPLACE')
        out.extend(int(i).to_bytes(2,'little')+bytes(order.tolist()+vals.tolist()))
    print(sp,len(out)//10,'處局部重分權',flush=True)
    return [len(V),base64.b64encode(out).decode()]
