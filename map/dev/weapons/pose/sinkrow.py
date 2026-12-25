import json,sys
for f in sys.argv[1:]:
  print(f)
  for r in json.load(open(f,encoding='utf8')):
    o=[]
    for t in('deep','arm'):
      for k,v in r[t].items():
        x=[(i,d) for d,c,i in v if d>5]
        if x and k!='披肩':o.append(f"{k} {min(i for i,_ in x)}～{max(i for i,_ in x)} 最深 {max(d for _,d in x)}@{max(x,key=lambda a:a[1])[0]}")
    print('  ',r['from']+'→'+r['to'],'劍手轉',r['gear'][0],r['hand'][0],'｜'.join(o))
