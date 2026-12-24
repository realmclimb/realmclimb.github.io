from pathlib import Path
import hashlib,json,gzip
data=[]
for i,g in enumerate(json.loads(Path('dev/tools/trestle20/plans.json').read_text())):
 for p in g:
  id=len(data)
  q=Path('m/Trestle%02d.bin'%id).read_bytes()
  data.append([*p['at'],p['under'],p['half'],len(gzip.decompress(q))-16,hashlib.sha256(q).hexdigest()[:10]])
Path('dev/render/trestle_data.mjs').write_text('// X, Y, deck underside, half width, GPU bytes and content version\nexport default [\n'+''.join('  '+json.dumps(q,separators=(',',':'))+',\n' for q in data)+']\n')
