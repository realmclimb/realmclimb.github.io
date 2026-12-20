"""只轉換解碼後 RGBA 逐位元相同、且較小的創角 PNG。用法見 T199。"""
import base64
import io
import json
import sys
from pathlib import Path

from PIL import Image


def pack(value):
    if not value.startswith('data:image/png;base64,'):
        return value
    original = base64.b64decode(value.split(',',1)[1])
    with Image.open(io.BytesIO(original)) as src:
        if src.info or src.mode != 'RGBA':
            return value
        buf = io.BytesIO()
        src.save(buf, format='WEBP', lossless=True, exact=True, method=6)
        if len(buf.getvalue()) >= len(original):
            return value
        with Image.open(io.BytesIO(buf.getvalue())) as check:
            if check.size != src.size or check.convert('RGBA').tobytes() != src.tobytes():
                raise ValueError('像素不符，保留原檔')
    return 'data:image/webp;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


if __name__ == '__main__':
    source, dest = map(Path, sys.argv[1:])
    images = json.loads(source.read_text())
    packed = {k:pack(v) for k,v in images.items()}
    dest.write_text(json.dumps(packed,separators=(',',':')))
    print(sum(images[k]!=v for k,v in packed.items()), '張完成無損轉換')
