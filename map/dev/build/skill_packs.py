"""依武器分包，不重採樣。從 map 執行，更新後再用 inject.py。"""
import hashlib,json,re
from pathlib import Path
root=Path(__file__).resolve().parents[2]
def read(name):
    return json.loads((root/'c'/f'{name}.json').read_bytes())
def build():
    base=read('skill020')
    sources={'gs':'wave lunge sky cleave guard','tw':'flurry back','st':'nova thunder bloom chain meteor ice','bo':'bind charge eagle hop pierce quick rain triple'}
    for kind,names in sources.items():
        clips={k:v for k,v in base['clips'].items() if k.startswith(kind.upper()+'_')}
        pack=[dict(base,clips=clips)]
        for n in names.split():
            part=read(kind+'_'+n)
            assert part['parts']==base['parts'] and part['fps']==base['fps']
            pack.append(part)
        yield 'c/cast_'+kind+'.json',json.dumps(pack,separators=(',',':'),ensure_ascii=False).encode()
if __name__=='__main__':
    path=root/'dev/combat/combat.js'
    src=path.read_text()
    for name,data in build():
        (root/name).write_bytes(data)
        src,n=re.subn(re.escape(name)+r'(?:\?v=[a-f0-9]+)?',name+'?v='+hashlib.sha256(data).hexdigest()[:10],src)
        assert n==1
    path.write_text(src)
