"""檢查 t196.py 的原始輸出。使用方式見 dev/docs/t196/README.md。"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops


def read(folder, name):
    return json.loads((root / folder / name).read_text())


def rgb(folder, name):
    with Image.open(root / folder / name) as im:
        return im.convert('RGB')


root = Path(sys.argv[1])
for i in range(4):
    name = f'face{i}.png'
    diff = ImageChops.difference(rgb('stock', name), rgb('final', name))
    assert diff.getbbox() is None, (i, diff.getbbox())
before = read('stock-face', 'faces.json')
after = read('final-face', 'faces.json')
assert len(before) == len(after) == 5
for a, b in zip(before, after):
    assert a.pop('w') == 2048
    assert b.pop('w') == (2048 if a['id'] == 201 else 1)
    assert a == b, (a, b)
print('四組定鏡 RGB、五組換髮資料一致')
for tier in ('high', 'ultra', 'extreme'):
    for version in ('stock', 'final'):
        sample = read(version, tier + '.json')[0]
        hero = sample['hero']
        assert hero['mask'] == (1 if version == 'final' else 2048)
        if version == 'final':
            assert hero['md'] == hero['scalp'] == 0
        h, g = sample['heap'], sample['gpu']['sum']
        print(tier, version, 'JS、外部、GPU 合計 (MB)',
              *(round(n / 1e6, 2) for n in (h['usedSize'], h['backingStorageSize'], sum(g.values()))))
