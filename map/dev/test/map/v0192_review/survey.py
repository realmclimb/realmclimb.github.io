from utils import *
import shapely as S,ctypes
from scipy.spatial import cKDTree
dll=ctypes.CDLL('./dist.so');fn=dll.dist;A=np.ctypeslib.ndpointer(dtype='float64',flags='C_CONTIGUOUS');fn.argtypes=[A,ctypes.c_int,A,ctypes.c_int,A,ctypes.c_double,ctypes.c_double]
def shape(c):
 if c.get('circle'):return S.Point(c['x'],c['y']).buffer(c['r']+.35,quad_segs=128)
 a,b=c['hl']+.35,c['hw']+.35
 return S.Polygon(np.array([[-a,b],[a,b],[a,-b],[-a,-b]])@np.array([[c['c'],c['s']],[-c['s'],c['c']]])+[c['x'],c['y']])
out=open('contact.csv','w');W=csv.writer(out);W.writerow(['asset','box','source_line','center_X','center_Y','feet','surface_m','gap_m','slope','side'])
def scan(n,cc,T,step=.025):
 poly=[shape(c) for c in cc];union=S.union_all(poly);S.prepare(union)
 points=[];ids=[];sides=[]
 for j,(c,po) in enumerate(zip(cc,poly)):
  v=np.array(po.exterior.coords)
  for ii,(a,b) in enumerate(zip(v,v[1:])):
   N=math.ceil(np.linalg.norm(b-a)/step);h=a+(b-a)*((np.arange(N)+.5)/N)[:,None]
   norm=np.array([a[1]-b[1],b[0]-a[0]])/np.linalg.norm(b-a)
   f=h+norm*.0001;ok=~S.contains_xy(union,*f.T)
   if n=='WG':ok&=(abs(h[:,1]-592)>3)
   if n=='VAL':
    ok&=(h[:,1]<1099.95)&(h[:,1]>936)
   if not ok.any():continue
   points.extend(h[ok]);ids.extend([j]*ok.sum());sides.extend([ii]*ok.sum())
 p=np.array(points);x,y=p.T;z=gh(x,y);grad=np.hypot(gh(x+.25,y)-gh(x-.25,y),gh(x,y+.25)-gh(x,y-.25))*2
 if n=='WG':z=top(x)
 if n in ['P16','A47']:z=np.array([cc[i]['top']-2.4-1.078 if n=='P16' else -1.078 for i in ids])
 if n=='CWC':z=np.array([cc[i]['top']-1.8 for i in ids])
 if n=='WGbase':z=np.maximum(z,-.478)
 p=np.c_[p,z];K=cKDTree(p[:,:2]);D=np.full(len(p),2.)
 for t in T:
  a=t.min((0,1));b=t.max((0,1));ix=np.array(K.query_ball_point((a[:2]+b[:2])/2,np.linalg.norm(a[:2]-b[:2])/2+2),int)
  if len(ix)==0:continue
  ix=ix[(z[ix]+1.7>a[2])&(z[ix]+.05<b[2])]
  if not len(ix):continue
  # tile for fast lookup
  keys=np.floor(p[ix,0]/4)*10000+np.floor(p[ix,1]/4);mn=t.min(1);mx=t.max(1)
  for key in np.unique(keys):
   I=ix[keys==key];P=np.ascontiguousarray(p[I]);m=P.min(0)-[2,2,-.05];M=P.max(0)+[2,2,1.7];V=t[((mx>=m)&(mn<=M)).all(1)]
   d=D[I];fn(V,len(V),P,len(P),d,.05,1.7);D[I]=d
 data=np.c_[np.array(ids)+1,[cc[i]['l'] for i in ids],p,D,D-.35,grad,sides]
 for row in data:W.writerow([n,*row.round(5)])
 out.flush();print(n,len(cc),len(p),np.round(np.percentile(D-.35,[0,25,50,75,100]),3),np.sum(D<.27),np.sum(D>.75),flush=True)
scan('HU1',cols(1707),list(obj('HU1'))[::2])
scan('FL5',cols(1872),obj('FL5'))
scan('L6P',cols(1880),obj('L6P'))
scan('L6',cols(1882,1883),sum([list(obj(k)) for k in ['L6G','L6D','L6E']],[]))
scan('P16',cols(8035),obj('P16'))
scan('A47',cols(8029),obj('A47'))
scan('WG',[c for c in cols(1817,1819) if 'bot'in c],obj('WG_ARCH'),.01)
scan('WGbase',cols(1812,1815,1816)+[c for c in cols(1819) if 'bot' not in c],sum([list(obj(k)) for k in ['WG_ARCH','WG_PIER','WG_END']],[]))
scan('CWC',cols(1833),obj('CWC'),.04)
scan('VAL',cols(1885),obj('VAL'),.05)
