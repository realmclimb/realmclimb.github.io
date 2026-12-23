from utils import *
def profile(t,walk,band,lo,hi,step=.02):
 x,k,v=slices(t,walk,band,lo,hi,step)
 out=[]
 for s in [-1,1]:
  mn=np.full(len(x),np.inf);mx=-mn;z=s*v;i=z.max(1)>0
  np.minimum.at(mn,k[i],np.maximum(z[i].min(1),0));np.maximum.at(mx,k[i],z[i].max(1));out.append((mn,mx))
 return x,out
F=open('walk.csv','w');wr=csv.writer(F);wr.writerow(['asset','instance','side','X','Y','model_offset_m','logic_offset_m','model_minus_logic_m','type'])
def log(n,i,s,X,Y,d,h,typ):
 for x,y,v in zip(X,Y,d):wr.writerow([n,i,s,*np.round([x,y,v,h,v-h],5),typ])
t=np.concatenate(list(obj('WG_ARCH')));t[:,:,1]-=592
x,p=profile(t,top,(.08,1.7),604,700,.01)
for s,(a,b) in zip([-1,1],p):
 for d,h,k in [(a,1.52,'inside'),(b,3.05,'outside')]:
  log('WG',1,s,x,0*x+592+s*(h+(-.35 if k=='inside' else .35)),d,h,k)
  print(s,k,np.percentile(d[np.isfinite(d)],[0,5,50,95,100]),x[~np.isfinite(d)].size,x[d<1.44][:5],x[(d>1.92)&(d<2.5)][:6])
np.savez('wg',x=x,a=p[0][0],b=p[0][1],c=p[1][0],d=p[1][1])
for n in ['CWC','DK2']:
 rows=[];j=0;O=iter(obj(n))
 for i,c in enumerate(q['CWSEG' if n=='CWC' else 'BWSEG']):
  if n=='CWC':X,Y,ang,l,sl,H=[c[k] for k in ('X','Y','ang','l','d','top')];W=1.35;N=1
  else:
   dx=c['bx']-c['ax'];dy=c['by']-c['ay'];l=np.hypot(dx,dy);X,Y=c['ax']+dx/2,c['ay']+dy/2;ang=np.arctan2(dy,dx);sl=(c['tb']-c['ta'])/l;H=(c['tb']+c['ta'])/2;W=c['width']/2+.2;N=max(1,int(l/(4*c['width']/2.43)+.5))
  C,S=np.cos(ang),np.sin(ang)
  for r in range(N):
   j+=1;t=next(O);t[:,:,:2]=(t[:,:,:2]-[X,Y])@np.array([[C,-S],[S,C]])
   for band,hw,ty in [((-.08,.08),W,'walk')]+([((-1.7,-.31),1.3,'wall')] if n=='CWC' else []):
    x,p=profile(t,lambda x:H+x*sl,band,l*(r/N-.5),l*((r+1)/N-.5))
    for s,(a,b) in zip([-1,1],p):
     log(n,j,s,X+C*x-s*S*hw,Y+S*x+s*C*hw,b,hw,ty);rows.append((ty,j,s,np.min(b),np.max(b),hw,np.median(b)))
 print(n,j)
 for ty in ['walk','wall']:
  a=np.array([r[1:] for r in rows if r[0]==ty]);
  if len(a):print(ty,'min median max residual',np.min(a[:,2]-a[:,4]),np.median(a[:,5]-a[:,4]),np.max(a[:,3]-a[:,4]),'inf',sum(~np.isfinite(a[:,2])))
