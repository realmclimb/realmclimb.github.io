"""同機位比對水門與蘆葦渡。用模型面而非高空陰影替身。"""
from views import View,Scene,Image,np,Path
from check import sys,json
lib,dest,*jobs=sys.argv[1:]
out=Path(dest);out.mkdir(exist_ok=True)
for src,pairs,version in zip(jobs[::3],jobs[1::3],jobs[2::3]):
 s=Scene(src);view=View(s,lib)
 d=json.load(open(pairs));g=s.meta['gate']
 print(version,{k:len(v) if isinstance(v,list)else v for k,v in g.items()})
 for key in ('小屋','BufferGeometry'):
  hits=[(s.rows[i][1],s.rows[j][1])for i,j,k,l,*_ in d['pairs']if k=='小屋' and l==key]
  print(key,len(hits),len(set(hits)))
 print('cap seats',[(i,j,round(h-z,3)) for i,j,k,l,_,_,_,x,y,z,u,v,h,*rest in d['pairs']if k=='WG_PIER'and l=='WG_ARCH'])
 for title,center,width,angle,top in [('gate',[652,592,6],52,0,False),('wharf',[845,658,2],54,0,True)]:
  ids=[i for i,(k,r,lo,hi)in enumerate(s.rows[:s.first]) if k in (['WG_ARCH','WG_PIER'] if title=='gate' else ['小屋']) and np.linalg.norm(((lo+hi)/2-center)[:2])<31]
  view.photo(ids,center,width,angle,top,version+'   '+title,True).save(out/(version+'-'+title+'.jpg'),quality=90)
