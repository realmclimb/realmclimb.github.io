from utils import *
exec(open('survey.py').read().split("out=open")[0])
rows=list(csv.reader(open('contact.csv')));valid=np.loadtxt('valid.csv',delimiter=',')
out=open('details.csv','w');writer=csv.writer(out);writer.writerow(rows[0][:5]+['feet','surface_m','gap_m','slope','side','outside_blocked','inside_blocked','approach_blocked','step','dx','dy','status'])
N=np.array([i[0] for i in rows[1:]]);orig=np.array([i[1:] for i in rows[1:]],float)
for n in dict.fromkeys(N):
 M=N==n;a=orig[M];v=valid[M];i,l,x,y,h,d,g,s,b=a.T;z,oc,sl,ws,ic,ap,dz,dx,dy=v.T
 D=d.copy();p=np.c_[x,y,z];K=cKDTree(p[:,:2])
 if n in ['CWC','P16','A47','WGbase','FL5','L6','VAL','HU1','L6P']:
  D[:]=4.
  for k in {'WGbase':['WG_ARCH','WG_PIER','WG_END'],'L6':['L6G','L6D','L6E']}.get(n,[n]):
   for t in obj(k):
    mn=t.min(1);mx=t.max(1);A=mn.min(0);B=mx.max(0);ix=np.array(K.query_ball_point((A[:2]+B[:2])/2,np.linalg.norm(A[:2]-B[:2])/2+4),int)
    ix=ix[(z[ix]+1.7>A[2])&(z[ix]+.05<B[2])]
    if len(ix)==0:continue
    keys=np.floor(p[ix,0]/5)*10000+np.floor(p[ix,1]/5)
    for j in np.unique(keys):
     I=ix[keys==j];P=np.ascontiguousarray(p[I]);m=P.min(0)-[4,4,-.05];U=P.max(0)+[4,4,1.7];V=t[((mx>=m)&(mn<=U)).all(1)];d0=D[I];fn(V,len(V),P,len(P),d0,.05,1.7);D[I]=d0
 g=D-.35;ok=(oc==0)&(ic>0)&(ap==0)&(dz<.4)&(sl<1.15)
 if n=='WG':ok&=(gh(x,y)>z-.4)
 if n=='VAL':ok&=(dx*(925-x)+dy*(1030-y)>0)
 for sg in [-1,1]:
  mask=(g*sg>(.08 if sg<0 else .40))&ok
  if mask.any():
   j=np.argmax(np.where(mask,g*sg,-1));print(n,sg,mask.sum(),len(set(i[mask])),np.round([x[j],y[j],z[j],g[j],dx[j],dy[j]],4),flush=True)
 for j,r in enumerate(np.c_[i,l,x,y,z,D,g,sl,b,oc,ic,ap,dz,dx,dy]):
  writer.writerow([n,*r.round(5),'front' if ok[j] else 'other'])
 out.flush()
