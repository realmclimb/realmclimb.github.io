from utils import *
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.patches import Circle
from matplotlib import font_manager as fm
from matplotlib.ticker import MaxNLocator
import matplotlib as mpl
f='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc';mpl.rcParams['font.family']=fm.FontProperties(fname=f).get_name();mpl.rcParams['axes.unicode_minus']=False
bg='#f6f4ef';navy='#142d40';aqua='#008371';red='#d43f2c';blue='#2567ac'
plt.rcParams.update({'text.color':navy,'axes.labelcolor':navy,'axes.edgecolor':'#c9c9c5','xtick.color':navy,'ytick.color':navy,'font.size':10,'figure.facecolor':bg})
def style(ax):
 ax.grid(True,alpha=.14);ax.ticklabel_format(useOffset=False);ax.set_axisbelow(True)
def title(ax,s):ax.set_title(s,loc='left',fontsize=13,pad=10)
fig,axes=plt.subplots(2,2,figsize=(13,8.8));fig.subplots_adjust(left=.06,right=.979,bottom=.08,top=.864,hspace=.35,wspace=.17)
fig.text(.06,.946,'水門石欄  /  真實三角面與角色碰撞',size=21);fig.text(.06,.901,'a7deb216a     •     橘紅為舊版，藍為本版。圓形取半徑 0.35 m，站立時以碰撞盒邊界外推。',size=12)
a=np.load('wg.npz');x=a['x']
for ax in axes.flat:style(ax)
t=np.concatenate(list(obj('WG_ARCH')))
for ax,X,side in [(axes[0,0],652,1),(axes[0,1],610,-1)]:
 u=t.copy();u[:,:,1]=(u[:,:,1]-592)*side;u[:,:,2]-=top(u[:,:,0]);d=u[:,:,0]-X;edges=(d>=0)!=np.roll((d>=0),-1,1);p=u[edges];b=np.roll(u,-1,1)[edges];v=(p+(b-p)*((X-p[:,0])/(b[:,0]-p[:,0]))[:,None]).reshape(-1,2,3)
 for pts in v:ax.plot(pts[:,1],pts[:,2],color=navy,lw=1.8)
 for pos,col in [(2.32,red),(1.52,blue)]:
  ax.axvline(pos,color=col,ls='--');ax.add_patch(Circle((pos-.35,.48),.35,facecolor=col+'22',edgecolor=col,lw=2));ax.text(pos-.35,1.11,'%.2f m'%pos,ha='center',color=col)
 ax.axvline(3.05,color=blue,ls='--');ax.set(xlim=(.55,3.35),ylim=(-.24,1.28),xlabel='距橋中線（m）',ylabel='相對走面高度（m）');ax.set_aspect('equal')
 title(ax,('橋心' if X==652 else '西引道')+'   X = '+str(X)+'    /   '+('Y +' if side==1 else 'Y -'))
for ax,keys,cut,label in [(axes[1,0],['a','c'],1.52,'內面'),(axes[1,1],['b','d'],3.05,'外面')]:
 for key,color in zip(keys,[aqua,'#d79128']):ax.plot(x,a[key],lw=.7,c=color,label='Y−' if key==keys[0] else 'Y+')
 ax.axhline(cut,c=blue,lw=2,ls='--',label='碰撞盒');ax.legend(loc='upper center',ncol=3);ax.set(xlabel='地圖 X（m）',ylabel='距橋中線（m）',xlim=(604,700),ylim=(1.42,1.85) if cut<2 else (2.4,3.26));title(ax,label+'   /   橋面以上 8–170 cm，沿 X 每 1 cm 取樣')
fig.savefig('gate.png',dpi=150)
fig,ax=plt.subplots(2,3,figsize=(14,9));fig.subplots_adjust(left=.055,right=.982,bottom=.065,top=.865,hspace=.32,wspace=.22)
fig.text(.055,.945,'碰撞位置  /  角色中心到三角面的水平淨距',fontsize=21);fig.text(.055,.902,'紅色侵入 > 8 cm      •      藍色空擋 > 40 cm      •      綠色在門檻內      •      灰色未納入局部可接近統計。座標單位為公尺。',fontsize=12)
R=list(csv.reader(open('adjust.csv')))[1:];D=defaultdict(list)
for r in R:D[r[0]].append([float(r[3]),float(r[4]),float(r[7]),int(r[-1]=='front')])
for axes,n,xx,yy,r,lab in zip(ax.flat,['FL5','L6','VAL','P16','A47','CWC'],[735,925,925,645.4,647.5,657.47],[465,1090,1016,205.6,241.7,803.29],[14,33,92,3.4,4.3,6],['白石拱','石門與門框','谷壁','城碼頭舢舨','郵船','水道西端']):
 style(axes);title(axes,n+'   /   '+lab);u=np.array(D[n]);x,y,h,k=u.T
 for mask,col in [(k==0,'#cccccc'),(k==1,aqua),((k==1)&(h<-.08),red),((k==1)&(h>.4),blue)]:
  axes.scatter(x[mask],y[mask],s=3 if n=='VAL' else 6,c=col,linewidth=0)
 axes.set(xlim=(xx-r,xx+r),ylim=(yy-r,yy+r));axes.set_aspect('equal');axes.xaxis.set_major_locator(MaxNLocator(5))
fig.savefig('sites.png',dpi=145)
