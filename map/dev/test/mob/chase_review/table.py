import csv,json,math,collections
def read(f):return [a.get('q',a) for a in map(json.loads,open(f))]
name=dict(house='建築',fence='柵欄',tree='樹',rock='岩石',bush='灌木',bridge='橋',walk='棧道',pile='樁屋')
animal=dict(lynx='夜鉤猱',marsh='沼背獸',wolf='灰狼',deer='野鹿',ibex='岩羊',boar='野豬',croc='鱷魚',bison='野牛',capy='水豚',heron='鷺',porc='豪豬')
def show(x):return ' / '.join(str(round(i,4)) for i in x)
def flag(b):return '退件' if b else '通過'
D={(s['file'],s['sp'],s['k'],s['seed']):s['stats'] for s in read('counts')}
out=csv.writer(open('report/場次.csv','w',encoding='utf-8-sig'))
out.writerow('組別 物種 代碼 場景 種子 秒 獸起點XY高朝向 玩家XY高 停滯判定 超半秒段數 最長秒 最長段達標時秒及獸與玩家XY 穿入判定 超5cm幀 首處幀與座標 空揮判定 空揮 完招 空揮率 靜止空揮 靜止完招 首空揮秒獸與玩家XY 首次起手秒 進招判定 近距逾秒未起手段 選招無候選段含遠程 候選全遭拒段 等待瞄準段 中斷次數 轉身判定 角速度突跳次 最大度每幀 首突跳秒獸與玩家XY 首領中心在灌木起手次 pin超秒幀 其中退出幀 報告索引'.split())
for f,title in [('matrix2','追擊'),('edges','靜止'),('bushout','草叢加測'),('pinsout','回頭'),('passive4','遊走')]:
 for s in read(f):
  sp,k=s['sp'],s['k']
  r=[title,animal[sp],sp,name[k],s.get('seed',917),60,*map(show,s['start'])]
  if f=='passive4':
   slow=s['max']>30
   r.extend([flag(slow) if s["moved"] else "退件（全程未移動）",int(slow),round(s['max']/60,3),show(s['loc']) if slow else '',flag(s['body']),s['body'],show(s['first'][:6]) if s['body'] else '']+['不適用']*14+[flag(s["jerks"]) if s["turn"] else "無轉向",s["jerks"],round(s['turn'],3),'','—','—','—','F'])
  else:
   st=max(s['stall'],default=[])
   a=D.get((f,sp,k,s['seed']))
   slow=s['first'] and s['first']>10
   r.extend([flag(st),len(s['stall']),st[0] if st else 0,show(st[1:6]) if st else '',flag(s['deepN']),s['deepN'],'',flag(s['stationaryHits']<s['stationary']) if s['att'] else '無出招',s['miss'],s['att'],f"{100*s['miss']/s['att']:.2f}%" if s['att'] else '—',s['stationary']-s['stationaryHits'],s['stationary'],show(s['missloc']['loc']) if s['miss'] else '',s['first'],flag(slow or s['breaks'] or st or (a and a['refused'])),len(s['no']),*[len(a[x]) if a else '未插樁' for x in ['empty','refused','turnWait']],s['breaks'],flag(s['jerks']),s['jerks'],s['turn'],show(s['jerkloc'][:5]) if s['jerks'] else '',s['inside'] if sp in ['lynx','marsh'] else '—',s['pin'],s['retreat'],' '.join(['A','E']+(['B'] if sp=='marsh' else [])+(['C'] if sp=='deer' else [])+(['D'] if f=='bushout' else [])+(['G'] if f=='pinsout' else [])+(['H'] if slow else []))])
  out.writerow(r)
