"""從 map/ 執行，檢查原分級資產與基準版本的 Git 物件完全相同。"""
import json
import subprocess
import re

def tree(ref):
    data=subprocess.check_output(['git','ls-tree','-r',ref,'m'],text=True)
    return {r.split('\t')[1]:r.split()[2] for r in data.splitlines()}

base=tree('06c0a1c7')
now=tree('HEAD')
names={n for n in base if re.match(r'm/(low/)?(Dry|TW1|WL1)',n) and 'HD' not in n}
keys=json.loads(subprocess.check_output(['git','show','06c0a1c7:map/m/ktx/index.json']))
names.add('m/ktx/index.json')
names.update('m/ktx/'+key+'.ktx2' for f,key in keys.items() if f.startswith(('TW1','WL1')))
assert all(base[n]==now[n] for n in names)
print(len(names),'個原分級檔案相同')
