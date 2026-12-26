"""將盾牆、碎塊、三段 60 Hz 姿勢及兩張貼圖打包為同一份靜態資源。"""
from pathlib import Path
import io, json, struct
import numpy as np
from PIL import Image

root = Path(__file__).parent
body = bytearray()
head = {}

def put(data):
    body.extend(bytes(-len(body) % 4))
    start = len(body)
    body.extend(data)
    return [start, len(data)]

def model(name):
    raw = (root / ('ward_' + name + '.glb')).read_bytes()
    n = struct.unpack_from('<I', raw, 12)[0]
    doc = json.loads(raw[20:20+n])

    def read(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in v
        size = 1 if a['type'] == 'SCALAR' else int(a['type'][-1])
        offset = 28+n+v.get('byteOffset', 0)+a.get('byteOffset', 0)
        kind = {5126:'<f4', 5123:'<u2', 5125:'<u4'}[a['componentType']]
        return np.frombuffer(raw, kind, a['count']*size, offset).reshape(-1, size)

    parts = []
    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        verts, indices, total = [], [], 0
        for prim in doc['meshes'][node['mesh']]['primitives']:
            attrs = prim['attributes']
            xyz = read(attrs['POSITION'])
            norm = read(attrs['NORMAL'])
            uv = read(attrs['TEXCOORD_0'])
            assert abs(xyz).max() < 1.99 and uv.min() >= 0 and uv.max() <= 1
            rows = np.zeros((len(xyz), 14), 'u1')
            rows[:,:6] = np.rint(xyz*16384).astype('<i2').view('u1')
            rows[:,6:9] = np.rint(norm*127).astype('i1').view('u1')
            rows[:,9] = prim['material']
            rows[:,10:] = np.rint(uv*65535).astype('<u2').view('u1')
            verts.append(rows)
            indices.append(read(prim['indices']) + total)
            total += len(xyz)
        parts.append([put(np.concatenate(verts).tobytes()), put(np.concatenate(indices).astype('<u2').tobytes())])
    head[name] = parts
    for a in doc['animations']:
        times = read(a['samplers'][0]['input']).flatten()
        assert np.allclose(times, np.arange(len(times))/60)
        frames = np.zeros((len(times), len(parts), 10))
        frames[:,:,6:] = 1
        for c in a['channels']:
            s = a['samplers'][c['sampler']]
            target = c['target']
            offset = dict(translation=0, rotation=3, scale=7)[target['path']]
            values = read(s['output'])
            assert np.allclose(times, read(s['input']).flatten())
            frames[:,target['node'],offset:offset+values.shape[1]] = values
        assert abs(frames).max() < 4
        head[a['name']] = put(np.rint(frames*8191).astype('<i2').tobytes())

model('wall')
model('shards')
for key in ['ward','ward_mask']:
    out = io.BytesIO()
    Image.open(root/(key+'.png')).convert('RGB').save(out, 'WEBP', quality=93, method=6)
    head[key] = put(out.getvalue())
meta = json.dumps(head,separators=(',',':')).encode()
meta += b' ' * (-len(meta)%4)
(root.parent.parent/'render/ward020.bin').write_bytes(struct.pack('<I',len(meta))+meta+body)
