# 12-15 模組快取：GitHub Pages 會讓瀏覽器快取 10 分鐘，玩家在更新後可能拿到「新頁面＋舊模組」而出錯（製作人電腦實際發生：未知動作 char）。
# 這支程式掃 index.html 用到的模組（import('…')、fetch 的 JSON），連同它們的靜態 import 一路追下去，依檔案內容算雜湊，
# 寫成 <script type="importmap">（模組網址 → 網址?v=雜湊），JSON 的 fetch 網址直接加 ?v=雜湊。內容沒變的檔案版本號不變，不會白白重新下載。
# 用法：cd map && python3 dev/build/stamp.py   （--check 只檢查是否最新）
import re, sys, hashlib, json, os
from pathlib import Path
MAP = Path(__file__).resolve().parents[2]; IDX = MAP / 'index.html'
s = IDX.read_text(encoding='utf-8')
# 版本章一律是 sha256 前十碼：瀏覽器算得出來，開頁時才能核對拿到的是不是這一版（index.html 的 rcHeal）
h = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()[:10]
# 模型各自蓋章。只改一張圖時，其他資產保留原本的 Cache Storage 鍵。
table=MAP/'dev/render/model_versions.json'
assets={p.relative_to(MAP).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()[:16]
        for folder in ('m','g') for p in sorted((MAP/folder).rglob('*')) if p.suffix.lower() in {'.bin','.json','.jpg','.png','.ktx2','.webp'}}
# 首屏共用的角色、動作和地表也依內容失效，避免只因 HTTP 快取被遠景擠掉就整批重抓。
for asset in ('cc/base_m.json','cc/base_f.json','cc/face.json','c/hero.json','c/hero_swim.json','c/hero_combat.json','c/hero_meshy.json'):
    assets[asset]=hashlib.sha256((MAP/asset).read_bytes()).hexdigest()[:16]
# 進場會讀到的七種野獸與 NPC 動作。開發模式專用片段不列入。
for name in ('npc_all','wolf','boar','lynx','deer','croc','capy','boar_combat','wolf_combat','deer_combat',
             'deer_meshy','wolf_meshy','wolf_support','boar_meshy','boar_support','lynx_meshy','lynx_support',
             'ibex','ibex_combat'):   # 12-21 岩羊改成正常載入
    asset='c/'+name+'.json'
    assets[asset]=hashlib.sha256((MAP/asset).read_bytes()).hexdigest()[:16]
for p in sorted((MAP/'tex').iterdir()):
    if p.suffix in {'.jpg','.png'} and not p.name.startswith('veg_') and p.name!='lily.png':
        assets[p.relative_to(MAP).as_posix()]=hashlib.sha256(p.read_bytes()).hexdigest()[:16]
manifest=json.dumps(assets,indent=1)+'\n'
if '--check' in sys.argv:
    if not table.exists() or table.read_text()!=manifest:
        sys.exit('模型清單需要重新蓋章')
elif not table.exists() or table.read_text()!=manifest:
    table.write_text(manifest)
# 先更新模組內的靜態依賴，最後才計算 importmap。Worker 不會繼承網頁的 importmap。
def revise(rel, replacements, expected=1):
    dest=MAP/rel
    old=new=dest.read_text(encoding='utf-8')
    for pattern,asset in replacements:
        tag=hashlib.sha256((MAP/asset).read_bytes()).hexdigest()[:10]
        new,n=re.subn(pattern,lambda m:m[1]+tag,new)
        if n!=expected:
            sys.exit(f'{rel} 應有 {expected} 處版本位置，找到 {n} 處 {asset}')
    if old!=new:
        if '--check' in sys.argv:
            sys.exit(f'{rel} 資源需要重新蓋章')
        dest.write_text(new,encoding='utf-8')

def tagged(url,path):
    return (r'('+re.escape(url+'?v=')+r')[\w.-]+',path)

revise('dev/render/fx_gs_cleave_ink.mjs',[tagged('./sever_emerald.webp','dev/render/sever_emerald.webp')])
revise('dev/render/fx_gs_ward020.mjs',[tagged('./ward020.bin','dev/render/ward020.bin')])
revise('dev/render/fx_senba.mjs',[tagged('./senba_ink.webp','dev/render/senba_ink.webp')])
revise('dev/render/fx_senba020.mjs',[tagged('./senba_model.bin','dev/render/senba_model.bin'),tagged('./senba_paper.webp','dev/render/senba_paper.webp')])
revise('dev/render/fx_gs_sky020.mjs',[tagged('./sky020.webp','dev/render/sky020.webp'),tagged('./sky020.bin','dev/render/sky020.bin')])
revise('dev/render/fx_ink020.mjs',[tagged('./ink020.webp','dev/render/ink020.webp')])
revise('dev/render/abut_worker.js',[tagged('../../cc/meshopt_decoder.js','cc/meshopt_decoder.js')])
revise('dev/render/abut_stream.mjs',[tagged('./abut_worker.js','dev/render/abut_worker.js')])
revise('dev/render/basis/worker.js',[
    tagged('./basis_transcoder.'+ext,'dev/render/basis/basis_transcoder.'+ext)
    for ext in ('js','wasm')])
revise('dev/render/reeds.mjs',[tagged('./reed.bin','dev/render/reed.bin'),tagged('./reed.webp','dev/render/reed.webp')])
revise('dev/render/flowers.mjs',[tagged('./flower.bin','dev/render/flower.bin'),tagged('./flower.webp','dev/render/flower.webp')])
revise('dev/render/impostor.mjs',[tagged('./trees.png','dev/render/trees.png')])
revise('dev/render/packed.mjs',[tagged('./basis/worker.js','dev/render/basis/worker.js')])
revise('dev/game/settings_ui.mjs',[tagged('./settings.css','dev/game/settings.css')])
revise('dev/game/creator_ui.mjs',[tagged('./creator.css','dev/game/creator.css')])
revise('dev/game/tutorial.mjs',[tagged('./tutorial.css','dev/game/tutorial.css')])
revise('dev/game/cloak_shapes.mjs',[
    (r"(\b"+sex+r": ')[\w.-]+",'m/wolf_'+sex+'.dat') for sex in ('m','f')])
# 技能圖集由快捷列和技能頁共用，先更新兩個引用，再計算外層樣式版本。
skills=tagged('ui/skills.png','ui/skills.png')
revise('dev/game/adventure.css',[skills],expected=2)
revise('index.html',[skills])
# v0.20 技能視窗：樣式引用兩張圖集，模組再引用樣式。
revise('dev/game/skill_window.css',[skills])
revise('dev/game/skill_window.css',[tagged('ui/skills020.jpg','ui/skills020.jpg')],expected=2)
revise('dev/game/skill_window.mjs',[tagged('./skill_window.css','dev/game/skill_window.css')])
# 實心資料（細點、岩面）
revise('index.html',[tagged('./dev/game/solid.bin','dev/game/solid.bin')])
# 組隊與好友：樣式引用兩張小圖，共用件再引用樣式。
revise('dev/game/social.css',[tagged('ui/weapons5.webp','ui/weapons5.webp'),tagged('ui/orb_ring_s.webp','ui/orb_ring_s.webp')])
revise('dev/game/social_kit.mjs',[tagged('./social.css','dev/game/social.css')])
# 12-18 Claude：adventure.css 原本手寫版本，v0.3 內容已改但版本章沒動（T179 pages 檢查抓到），改為自動蓋章。
revise('index.html',[tagged('./dev/game/adventure.css','dev/game/adventure.css'),tagged('./dev/game/hud2.css','dev/game/hud2.css')])
# 自己站上的 three.js：換檔時三支各自換網址。
revise('index.html',[tagged('vendor/three-0.128.0/'+f,'vendor/three-0.128.0/'+f) for f in ('three.min.js','GLTFLoader.js','SkeletonUtils.js')])
orb=tagged('ui/orb_frame.png','ui/orb_frame.png')
for rel in ('dev/combat/combat.js','index.html'):
    revise(rel,[orb,tagged('./dev/game/skill_window.css','dev/game/skill_window.css')])
# 戰鬥原始碼沿用查詢章。只讓跳轉後的檔案長快取，未蓋章入口始終重新取得。
aliases=MAP/'_redirects'
rules=aliases.read_text(encoding='utf-8')
for rel,tag in [('ui/orb_frame.png', hashlib.sha256((MAP/'ui/orb_frame.png').read_bytes()).hexdigest()[:10]),
                ('dev/fx/presets.json', h(MAP/'dev/fx/presets.json'))]:
    rule=f'/{rel} /{Path(rel).parent.as_posix()}/rcv-{tag}~{Path(rel).name} 302'
    rules,count=re.subn(r'^/'+re.escape(rel)+r' .*$',rule,rules,flags=re.M)
    if count!=1: sys.exit('_redirects 缺少或重複 '+rel)
if aliases.read_text(encoding='utf-8')!=rules:
    if '--check' in sys.argv: sys.exit('_redirects 需要重新蓋章')
    aliases.write_text(rules,encoding='utf-8')

s=IDX.read_text(encoding='utf-8')
# 首批擺設共用一份小描述包。保留原文與逐檔雜湊，版本不符的項目仍讀單檔。
names=set()
for group in ('ACT_MODELS','TOWN_MODELS'):
    block=re.search(r'const '+group+r'=\[(.*?)\]',s,re.S).group(1)
    names.update(re.findall(r"'(\w+)'",block))
bundle=MAP/'dev/render/entry_models.json'
entries={}
for name in sorted(names):
    path='m/'+name+'.json'
    entries[assets[path]]=(MAP/path).read_bytes().decode('utf-8')
payload=json.dumps(entries,indent=1)+'\n'
if not bundle.exists() or bundle.read_text()!=payload:
    if '--check' in sys.argv:
        sys.exit('進場模型描述需要重新蓋章')
    bundle.write_text(payload)
# 固定首批清單來自實際模型的 buffer、貼圖對照及畫質選擇。距離觸發的精模另由遊戲佇列驗收。
def startup_groups():
    packed=json.loads((MAP/'m/ktx/index.json').read_text())
    half=json.loads((MAP/'m/low/index.json').read_text())
    houses=json.loads((MAP/'m/hq/index.json').read_text())
    plants={kind+level for kind in ('FR','TA','FE','SB','HT') for level in ('c','n','','f')}
    fixed=names|plants|{'PL1'}|{k+l for k in ('BR1','DK1','WL1','TW1') for l in ('n','','f')}
    group_files={}
    for quality in ('low','mid','high','ultra','extreme'):
        high=quality in ('high','ultra','extreme')
        files={p for p in assets if p.startswith(('c/','cc/face','cc/base_','tex/'))}
        def include(folder,name):
            path=folder+name+'.json'
            doc=json.loads((MAP/path).read_text())
            if folder!='m/' or name not in names:
                files.add(path)
            for buf in doc.get('buffers',[]):
                if 'uri' not in buf: continue
                files.add(folder+buf['uri'])
            for i,img in enumerate(doc.get('images',[])):
                if 'uri' not in img: continue
                key=img['uri']
                if quality=='low':
                    key=half.get(path,{}).get(str(i),key)
                code=packed.get(folder[2:]+key) if high and folder.startswith('m/') else None
                files.add('m/ktx/'+code+'.ktx2' if code else folder+key)
        for name in fixed:
            include('m/',name)
        for name in houses:
            if name=='TA': continue  # 主程式保留舊版中距樹幹
            if high or quality=='mid' and name in ('A21A','A21B','A21C'):
                include('m/hq/',name)
        if quality in ('ultra','extreme'):
            suffix='_u.json' if quality=='ultra' else '_x.json'
            for p in assets:
                if p.startswith('m/hqx/') and p.endswith(suffix):
                    include('m/hqx/',Path(p).stem)
        for name in ('wolf','boar','deer','lynx','croc','capy','tree_dead'):
            include('g/',name)
        for name in set(re.findall(r"\['(\w+)',",s.split('const NPCS=[',1)[1].split('];',1)[0])):
            if 'g/npc_'+name+'.json' in assets:
                include('g/','npc_'+name)
        group_files[quality]=files
    return group_files
# 進場顯示原檔 MB，清單必須跟資產同一版。雜湊清單格式保持不變。
sizes=MAP/'dev/render/arrival_sizes.json'
keys=list(assets)
groups=startup_groups()
weights={k:(MAP/k).stat().st_size for k in keys}
# 以檔案編號儲存清單，避免五份重複路徑。
ids={path:i for i,path in enumerate(keys)}
lengths=json.dumps({'sizes':weights,'tiers':{q:sorted(ids[k] for k in v) for q,v in groups.items()}},separators=(',',':'))+'\n'
if not sizes.exists() or sizes.read_text()!=lengths:
    if '--check' in sys.argv:
        sys.exit('進場容量清單需要重新蓋章')
    sizes.write_text(lengths)
# 每款髮型的 JSON 和 BIN 使用同一個版本。與 cc/hair_pair.mjs 的 FNV-1a 一致。
pair = MAP/'cc/hair_pair.mjs'
tags = {}
for path in sorted((MAP/'cc/h').glob('h*.json'), key=lambda p: int(p.stem[1:])):
    tag = 2166136261
    for ext in ('.json', '.bin'):
        for byte in path.with_suffix(ext).read_bytes():
            tag = ((tag ^ byte) * 16777619) & 0xffffffff
    tags[int(path.stem[1:])] = f'{tag:08x}'
src = pair.read_text(encoding='utf-8')
result,n = re.subn(r"const versions = \{.*\}", lambda _: 'const versions = '+json.dumps(tags,separators=(',',':')), src)
if n != 1: sys.exit('找不到唯一的髮型版本章')
if result != src:
    if '--check' in sys.argv: sys.exit('髮型版本需要重新蓋章')
    pair.write_text(result, encoding='utf-8')
mods, seen = [], set()
def walk(p):
    p = p.resolve()
    if p in seen or not p.exists(): return
    seen.add(p); mods.append(p)
    for m in re.finditer(r"""(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s*['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]\s*\)""", p.read_text(encoding='utf-8', errors='replace')):
        walk(p.parent / (m.group(1) or m.group(2)))
for m in re.finditer(r"import\(\s*'(\.{1,2}/[^']+?\.m?js)'\s*\)", s): walk(MAP / m.group(1))
imap = {}
for p in mods:
    rel = os.path.relpath(p, MAP).replace(os.sep, '/')
    key = rel if rel.startswith('..') else './' + rel
    imap[key] = key + '?v=' + h(p)
block = '<script type="importmap">' + json.dumps({'imports': imap}, ensure_ascii=False, separators=(',', ':')) + '</script>'
# JSON：fetch('./dev/…json') → 加版本
def jv(m):
    rel = m.group(1); p = MAP / rel
    return m.group(0).split("'")[0] + "'" + rel + ('?v=' + h(p) if p.exists() else '') + "'"
s2 = re.sub(r"fetch\((?:rcVersioned\()?'(\./dev/[^'?]+?\.json)(?:\?v=[0-9a-f]+)?'", jv, s)
# 地形資料、數學工具、橋面整平與地表混色一起失效。任務與模型版本獨立。
def section(a,b):
    start=s.index(a)
    return s[start:s.index(b,start)]
terrain = ''.join([
    section('const SS=(a,b,x)=>','const msg=t=>'),
    section('const CLIFF=[','function mkTex('),
    section('function regW(','const TERRAIN_KEY='),
    section('function buildTerrain(){'," const g=new THREE.BufferGeometry();g.setAttribute('position'"),
    section('function planBridge(','function bridge('),
    section('function autoBridges(','function cyl('),
    section('const HOME0=','\n'),
])
signature=hashlib.sha256(terrain.encode()).hexdigest()[:16]
s2,count=re.subn(r"const TERRAIN_KEY='[a-f0-9]+'",f"const TERRAIN_KEY='{signature}'",s2)
if count!=1:sys.exit('找不到唯一的地形版本章')
# 模板裡只有一份對照表，由兩個網域選擇版本章位置。配樂只改動換檔的那首。
s2 = re.sub(r'<script type="importmap">.*?</script>',lambda _:block,s2,count=1,flags=re.S)
# 地圖創角包。
s2 = re.sub(r"(cc/cc\.js\?v=)[0-9a-f]+",lambda m:m[1]+h(MAP/"cc/cc.js"),s2,count=1)
music={p.relative_to(MAP).as_posix():hashlib.sha256(p.read_bytes()).hexdigest()[:16] for p in sorted((MAP/'bgm').glob('*.mp3'))}
s2 = re.sub(r'const rcMusicVersions=.*',lambda _: 'const rcMusicVersions='+json.dumps(music,separators=(',',':')),s2)
sys.path.insert(0, str(MAP / "dev/build"))
from skill_sfx import catalog
s2 = catalog(MAP, s2)
# 其餘寫在頁面裡的 ?v= 十碼章（樣式、字體、小圖）統一重算，不再手改。
def stamped(text):
    def one(m):
        p = MAP / m[1]
        return m[1] + '?v=' + h(p) if p.is_file() else m[0]
    return re.sub(r"([\w./-]+\.\w+)\?v=[a-f0-9]{10}\b", one, text)
s2 = stamped(s2)
# 這一頁的版本（rc-build、version.json）不在這裡產生：每條分支各蓋一次，合併時必定衝突。正式建置才由 release.py 統一產生。
# 戰鬥區塊的來源檔也要同步（注入後兩邊才一致）
CB = MAP / 'dev/combat/combat.js'; cb = CB.read_text(encoding='utf-8'); cb2 = stamped(re.sub(r"fetch\((?:rcVersioned\()?'(\./dev/[^'?]+?\.json)(?:\?v=[0-9a-f]+)?'", jv, cb))
if '--check' in sys.argv:
    import subprocess
    subprocess.run([sys.executable, str(MAP / 'dev/build/release.py'), str(MAP), '--check'], check=True)
    ok = s2 == s and cb2 == cb; print('最新' if ok else '需要重新蓋章'); sys.exit(0 if ok else 1)
IDX.write_text(s2, encoding='utf-8'); CB.write_text(cb2, encoding='utf-8'); print('模組', len(imap), '個已蓋版本章')
