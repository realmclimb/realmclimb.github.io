exec(open('plot.py').read().split('fig,axes=')[0]);exec(open('tide.py').read().split('for x,y in')[0])
fig,axes=plt.subplots(1,2,figsize=(13,5.6));fig.subplots_adjust(left=.06,right=.98,bottom=.15,top=.745,wspace=.19)
fig.text(.06,.898,'潮線  /  同一條河的兩套水位',fontsize=20);fig.text(.06,.827,'低潮，沿艾柏河中心線。實線為角色查水，虛線為實際河面三角形。右圖為切換游泳判斷的點位，平面間距 25 cm。',fontsize=11)
ax=axes[0];style(ax);y=np.linspace(813,826,261);x=584-(y-820)*.2;h=4+(y-790)/300;ax.plot(y,np.where(h>=4.1,h,h-(5-h)/3.5),color=red,label='waterAt');ax.plot(y,[sample(X,Y,-1) for X,Y in zip(x,y)],ls='--',c=blue,label='河面三角形');ax.legend(loc='lower right');ax.set(xlabel='地圖 Y（m）',ylabel='水面高度（m）');title(ax,'Y = 820  /  瞬間落差 25.7 cm')
a=np.loadtxt('tide.csv',delimiter=',');x,y,g,z,lo,l,hi,h,b,s=a.T;ax=axes[1];style(ax)
with open('affected.csv','w') as f:
 w=csv.writer(f);w.writerow(['tide','X','Y','feet','old_depth','new_depth','threshold'])
 for label,t,u,c in [('low',lo,l,blue),('high',hi,h,red)]:
  for k in [.3,.5,.6,1.028,1.108]:
   I=((t-z>k)!=(u-z>k))&(s<.65)&(b==0)
   for r in a[I]:j=4 if label=='low' else 6;w.writerow([label,r[0],r[1],r[3],r[j]-r[3],r[j+1]-r[3],k])
   if k==1.108:ax.scatter(x[I],y[I],color=c,s=8,label=label+'  '+str(sum(I)),alpha=.7)
ax.legend();ax.set(xlabel='地圖 X',ylabel='地圖 Y');title(ax,'進入游泳的門檻  /  水深 1.108 m')
fig.savefig('tide.png',dpi=145)
