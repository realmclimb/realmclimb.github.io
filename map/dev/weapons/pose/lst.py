import json,sys
for f in sys.argv[1:]:
  D={}
  for r in json.load(open(f,encoding='utf8')):
    for t in('deep','arm'):
      for k,v in r[t].items():
        b=[q for q in v if q[0]>5]
        if b and k!='披肩':D.setdefault((r['to'],t+k),[]).append((max(b)[0],round(min(q[2] for q in b),1),round(max(q[2] for q in b),1),r['from']))
  print(f.split('/')[-1])
  for k,v in sorted(D.items()):print(' ',*k,'最深',max(v)[0],'格',min(x[1] for x in v),'～',max(x[2] for x in v),len(v),'種起手',[(x[3],x[0]) for x in sorted(v,reverse=True)[:4]])
