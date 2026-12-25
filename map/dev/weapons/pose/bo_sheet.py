from bo_check import *
name,dest=sys.argv[2:4];frames=list(map(int,sys.argv[4:]))
for sex in 'mf':
 a=setup(sys.argv[1],sex);m,at=read(a,'../../../c/bo_'+name+'.json')
 cells=[]
 for v in ['右前','左','後','上']:
  for i in frames:
   w=at(i/60);extra,n,d=items(a,w,m,i/60)
   mesh=a.model.build(a.model.fist(w,(1,1)),a.gear(w),extra)
   cells.append(ras.label(ras.shot(mesh,v,250,255,dist=6.1 if name=='hop' else 5.3,at=(0,1.14 if name=='hop' else 1,.06)),sex+' '+str(i)))
 ras.grid(cells,len(frames)).save(dest+'/'+name+'_'+sex+'.jpg',quality=89)
