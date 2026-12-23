import numpy as np,json,os,sys,math,csv
from collections import Counter,defaultdict
from functools import lru_cache
from scipy.ndimage import map_coordinates
q=json.load(open('level.json'));L=json.load(open('list.json'));G=np.fromfile('G.bin','f').reshape(441,481)
def gh(x,y):return map_coordinates(G,[y*.4,x*.4],order=1,mode='nearest')
@lru_cache(None)
def raw(g):return np.fromfile(str(g)+'.geo','f').reshape(-1,3)
def obj(n):
 for name,g,m in L:
  if n==name:
   b=np.array(m).reshape(4,4);u=raw(g)@b[:3,:3]+b[3,:3];u[:,0]+=600;u[:,2]=550-u[:,2];yield u[:,[0,2,1]].copy().reshape(-1,3,3)
def cols(*l):return [c for c in q['cols'] if c['l'] in l]
def top(x):return q['top']+np.maximum(0,abs(x-652)-30)/18*(np.where(x<652,q['bases'][0],q['bases'][1])-q['top'])
def slices(t,walk,band,lo,hi,step=.02):
 # intersect triangles against regular vertical planes, then clip segments against height interval
 X=t[:,:,0];x=np.arange(lo,hi,step)+step/2
 a=np.maximum(0,np.searchsorted(x,X.min(1)));b=np.minimum(len(x),np.searchsorted(x,X.max(1)));r=b-a
 j=np.repeat(np.arange(len(t)),r);k=np.repeat(a-r.cumsum()+r,r)+np.arange(len(j));z=t[j];d=z[:,:,0]-x[k,None];e=d>=0;l=np.roll(e,-1,1)!=e
 B=np.roll(z,-1,1)[l];A=z[l];I=k.repeat(2);P=(A[:,1:]+(B[:,1:]-A[:,1:])*((x[I]-A[:,0])/(B[:,0]-A[:,0]))[:,None]).reshape(-1,2,2)
 h=P[:,:,1]-walk(x[k])[:,None];loH,hiH=band
 u=(loH-h[:,0])/(h[:,1]-h[:,0]+1e-16);v=(hiH-h[:,0])/(h[:,1]-h[:,0]+1e-16)
 a=np.maximum(0,np.minimum(u,v));b=np.minimum(1,np.maximum(u,v));ok=a<=b
 vals=P[:,0,0,None]+(P[:,1,0]-P[:,0,0])[:,None]*np.stack([a,b],1)
 return x,k[ok],vals[ok]
