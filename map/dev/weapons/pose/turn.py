"""turn.py 檔.json…：cross.mjs 的逐格輸出，量髖、胸、頭、劍在世界裡單格轉幾度，和劍身轉過正前方的格數。"""
import json,sys,numpy as np
HIT={'1H_Melee_Attack_Chop':15.6,'MH_SPIN':15.6,'1H_Melee_Attack_Stab':13.2,'MH_JUDGE':27}
def R(L):
  m=np.array(L,float).reshape(-1,4,4).transpose(0,2,1)[:,:3,:3];return m/np.linalg.norm(m,axis=1,keepdims=True)
def step(r):d=np.einsum('tij,tik->tjk',r[1:],r[:-1]);return np.degrees(np.arccos(np.clip((np.trace(d,axis1=1,axis2=2)-1)/2,-1,1)))
if __name__=='__main__':
  for f in sys.argv[1:]:
    D=json.load(open(f,encoding='utf8'));n=[x.replace('mixamorig','') for x in D['names']];print(f)
    for r in D['res']:
      F=r['F'];o=[]
      for k in('Hips','Spine2','Head'):s=step(R([x['W'][n.index(k)] for x in F]));o.append(f'{k} {s.max():.0f}@{s.argmax()+1}')
      g=R([x['G'][0] for x in F]);s=step(g);ax=g[:,:,2];a=np.degrees(np.arccos(np.clip((ax[1:]*ax[:-1]).sum(1),-1,1)));o.append(f'劍 {s.max():.0f}@{s.argmax()+1} 劍身 {a.max():.0f}@{a.argmax()+1}')
      if r['to']=='MH_SPIN':
        y=np.unwrap(np.arctan2(ax[:,0],ax[:,2]));y=np.degrees(y);c=[round(i+(0-((y[i]+180)%360-180))/(y[i+1]-y[i]),1) for i in range(len(y)-1) if ((y[i]+180)%360-180)*((y[i+1]+180)%360-180)<0 and abs(((y[i]+180)%360-180))<60];o.append(f'過正前方 {c}')
      print('  ',r['from'],'→',r['to'],*o)
