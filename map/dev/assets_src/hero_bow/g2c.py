# GLB 動作 → three.js 動作片段 JSON（取代找不到的舊 g2c.py；輸出格式同 hero_meshy/raw/*.json）
# 用法：python3 -I g2c.py 來源.glb 輸出.json [片段名 ...]
#   不給片段名＝全部轉出。片段名用 GLB 裡的名字（例：Archery_Shot_1），輸出鍵加 H_ 前綴。
# 規則（跟 seg.py 的輸入約定一致）：
# - 骨名去掉冒號（mixamorig:Hips → mixamorigHips），three.js 的軌道名不能有冒號
# - 每骨留「位置」與「旋轉」軌（.position / .quaternion），縮放軌全部 ≈1，丟掉
# - 時間與數值照 GLB 原樣（float32），不重取樣、不改單位（Meshy 1 m 尺度，遊戲尺度要 ×1.7）
# - 只接受 LINEAR 內插；遇到 STEP、CUBICSPLINE 直接報錯，不默默換算
# - 每段給獨立 uuid（meshy-H_名字），blendMode 2500（NormalAnimationBlendMode）
# 只用標準函式庫＋numpy；GLB 是外部檔，請用 python3 -I 執行。
import json, struct, sys
import numpy as np

COMP = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
PATH = {'translation': ('position', 'vector', 3), 'rotation': ('quaternion', 'quaternion', 4)}


def read_glb(path):
    data = open(path, 'rb').read()
    magic, version, length = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67 or version != 2:
        raise SystemExit(f'{path} 不是 glTF 2.0 GLB')
    off, doc, binc = 12, None, None
    while off < length:
        clen, ctype = struct.unpack_from('<II', data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == 0x4E4F534A: doc = json.loads(chunk)
        elif ctype == 0x004E4942: binc = chunk
        off += 8 + clen
    if doc is None or binc is None:
        raise SystemExit(f'{path} 缺 JSON 或 BIN 區塊')
    return doc, binc


def accessor(doc, binc, i):
    a = doc['accessors'][i]
    if a.get('sparse'):
        raise SystemExit(f'accessor {i} 是 sparse，未支援')
    bv = doc['bufferViews'][a['bufferView']]
    if bv.get('buffer', 0) != 0:
        raise SystemExit('只支援單一 GLB 內嵌 buffer')
    dt, n = np.dtype(COMP[a['componentType']]), NCOMP[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride') or dt.itemsize * n
    rows = [np.frombuffer(binc, dt, n, start + r * stride) for r in range(a['count'])] if stride != dt.itemsize * n \
        else [np.frombuffer(binc, dt, a['count'] * n, start).reshape(a['count'], n)]
    out = np.vstack(rows).astype(np.float64)
    if a.get('normalized'):
        raise SystemExit(f'accessor {i} 是 normalized 整數，動作軌不該出現')
    return out


def convert(doc, binc, names=None):
    nodes = doc['nodes']
    anims = {a['name']: a for a in doc.get('animations', [])}
    if names:
        missing = [n for n in names if n not in anims]
        if missing:
            raise SystemExit('GLB 裡沒有片段：' + '、'.join(missing) + '\n現有：' + '、'.join(anims))
    out = {}
    for name in names or list(anims):
        a = anims[name]
        tracks, tmax = [], 0.0
        for ch in a['channels']:
            path = ch['target']['path']
            if path == 'scale':
                continue
            if path not in PATH:
                raise SystemExit(f'{name}：不支援的軌道 {path}')
            s = a['samplers'][ch['sampler']]
            if s.get('interpolation', 'LINEAR') != 'LINEAR':
                raise SystemExit(f'{name}：只支援 LINEAR 內插，遇到 {s["interpolation"]}')
            times = accessor(doc, binc, s['input'])[:, 0]
            vals = accessor(doc, binc, s['output'])
            prop, typ, n = PATH[path]
            if vals.shape != (len(times), n):
                raise SystemExit(f'{name}：軌道格數不符 {vals.shape} vs {len(times)}')
            bone = nodes[ch['target']['node']]['name'].replace(':', '')
            tmax = max(tmax, float(times[-1]))
            tracks.append({'name': f'{bone}.{prop}', 'type': typ,
                           'times': [float(t) for t in times], 'values': [float(v) for v in vals.ravel()]})
        key = 'H_' + name
        out[key] = {'name': key, 'duration': tmax, 'tracks': tracks, 'uuid': 'meshy-' + key, 'blendMode': 2500}
    return out


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit(__doc__ or '用法：python3 -I g2c.py 來源.glb 輸出.json [片段名 ...]')
    doc, binc = read_glb(sys.argv[1])
    clips = convert(doc, binc, sys.argv[3:])
    json.dump(clips, open(sys.argv[2], 'w'), separators=(',', ':'))
    print(len(clips), '段：', '、'.join(f'{k} {v["duration"]:.3f}s' for k, v in clips.items()))
