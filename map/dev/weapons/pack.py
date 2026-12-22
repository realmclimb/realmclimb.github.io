"""將 bake.mjs 各體型結果（gsm.json 等）打包。參數為匯出目錄。"""
from pathlib import Path
import hashlib,json,struct,sys

def pack(src, dest):
    table = {}
    for kind in ['gs','sh','tw','bo','st']:
        for sex in 'mf':
            name = kind+sex
            info = json.loads((src/(name+'.json')).read_text())
            frames = info.pop('frames')
            width = 34+7*len(info['gear'])
            payload = b''.join(struct.pack('<%dh'%width,*[round(x*16000) for x in row]) for row in frames)
            (dest/(name+'.bin')).write_bytes(payload)
            info['v'] = hashlib.sha256(payload).hexdigest()[:10]
            info['grip'] = [[round(v,6) for v in a] for a in info['grip']]
            table[name] = info
    (dest.parent/'animation/weapon_tracks.mjs').write_text('// 由 pack.py 產生，勿手改。\nexport const tracks = '+json.dumps(table,indent=1)+'\n')

if __name__=='__main__':
    pack(Path(sys.argv[1]),Path(__file__).resolve().parent)
