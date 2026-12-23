exec(open('survey.py').read().split("out=open")[0])
R=list(csv.reader(open('boats.txt')));w=csv.writer(open('boats.csv','w'));w.writerow(['model','tide','id','x','y','feet','gap_m','approach'])
for n in ['P16','A47']:
 for t in ['low','mid','high']:
  a=np.array([r[2:] for r in R if r[0]==n and r[1]==t],float);p=a[:,1:4].copy();p[:,2]-=a[:,4];d=np.full(len(a),4.)
  for g in (obj(n) if n=='P16' else [np.fromfile('boat.geo','d').reshape(-1,3,3)]):fn(g,len(g),p,len(p),d,.05,1.7)
  for j,r in enumerate(a):w.writerow([n if n=='P16' else 'A47n',t,*r[:4].round(5),round(d[j]-.35,5),int(r[-1])])
  ok=a[:,-1]>0
  for u in [1,-1]:
   j=np.argmax(np.where(ok,u*(d-.35),-9));print(n,t,a[j,1:3],round(d[j]-.35,4))
