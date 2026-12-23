from utils import *
R=list(csv.reader(open('adjust.csv')));data=defaultdict(list)
out=csv.writer(open('exceptions.csv','w',encoding='utf-8-sig'));out.writerow(R[0]);agg=csv.writer(open('boxes.csv','w',encoding='utf-8-sig'));agg.writerow(['asset','box','line','type','count','X','Y','feet','gap_m','slope'])
for r in R[1:]:
 if r[-1]=='front' and (float(r[7])<-.08 or float(r[7])>.40):data[r[0]].append(list(map(float,r[1:-1])));out.writerow(r)
for n,l in data.items():
 a=np.array(l)
 for sg in [-1,1]:
  b=a[a[:,6]*sg>0]
  if not len(b):continue
  e=b[np.argmax(b[:,6]*sg)]
  print(n,sg,len(b),len(set(b[:,0])),e[[0,1,2,3,4,6,7]].round(4), 'segments',sorted(set(map(int,b[:,0])))[:18])
  for i in sorted(set(b[:,0])):
   C=b[b[:,0]==i];r=C[np.argmax(C[:,6]*sg)]
   agg.writerow([n,int(i),int(r[1]),'penetration' if sg==-1 else 'gap',len(C),*r[[2,3,4,6,7]]])
