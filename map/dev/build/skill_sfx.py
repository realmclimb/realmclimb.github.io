"""批次整理新技能音效。需要 ffmpeg，輸入檔名對應 skill_sound020.mjs。
python3 map/dev/build/skill_sfx.py 原音目錄
預設輸出 map/sfx 並更新頁面清單。試聽用 --out 暫存目錄。已存在的檔案須明確加 --replace。
若直接放入已處理的 MP3，執行正常的 stamp.py 即可。"""
import argparse, array, hashlib, json, math, re, statistics, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RATE = 44100
PCM = ['-f', 'f32le', '-ar', str(RATE), '-ac', '2']


def names(root):
    table = (root / 'dev/game/skill_sound020.mjs').read_text(encoding='utf8')
    block = table.split('export const accents = {', 1)[1].split('}', 1)[0]
    return re.findall(r'^  (\w+):', block, re.M)


def catalog(root, html):
    entries = {}
    for key in names(root):
        path = root / 'sfx' / (key + '.mp3')
        if path.is_file():
            entries[key] = hashlib.sha256(path.read_bytes()).hexdigest()[:10]
    line = 'globalThis.rcSkillFiles=' + json.dumps(entries, separators=(',', ':'))
    result, count = re.subn(r'^globalThis\.rcSkillFiles=.*$', line, html, flags=re.M)
    if count != 1:
        raise ValueError('找不到唯一的技能音效清單')
    return result


def ff(args, data=None):
    return subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', '-loglevel', 'error', *args],
                          input=data, stdout=subprocess.PIPE, check=True).stdout


def trim(path):
    raw = ff(['-i', str(path), '-vn', *PCM, '-'])
    wave = array.array('f', raw)
    if sys.byteorder != 'little':
        wave.byteswap()
    peak = max(map(abs, wave), default=0)
    if not math.isfinite(peak) or peak < .0001:
        raise ValueError(f'{path} 沒有可辨識的聲音')
    # 以 1 ms 雙聲道峰值找起音，保留 2 ms 前緣與較低門檻的尾韻。
    step = 2 * round(RATE / 1000)
    levels = [max(map(abs, wave[i:i+step])) for i in range(0, len(wave), step)]
    first = next(i for i, v in enumerate(levels) if v >= peak * .01)
    last = max(i for i, v in enumerate(levels) if v >= peak * .002)
    return raw[max(0, first-2)*step*4:(last+21)*step*4]


def measure(data):
    # 極短音補足 BS.1770 的 400 ms 分析窗，只用於量測。
    result = subprocess.run(['ffmpeg', '-nostdin', '-hide_banner', *PCM, '-i', '-',
                             '-af', 'apad=whole_dur=0.45,loudnorm=print_format=json',
                             '-f', 'null', '-'], input=data, stderr=subprocess.PIPE, check=True)
    report = json.loads(b'{' + result.stderr.rsplit(b'{', 1)[1].split(b'}',1)[0] + b'}')
    values = [float(report[k]) for k in ('input_i', 'input_tp')]
    if not all(map(math.isfinite, values)):
        raise ValueError('無法量測響度')
    return values


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--out', type=Path, default=ROOT / 'sfx')
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    dest = args.out.resolve()
    dest.mkdir(exist_ok=True, parents=True)
    refs = ['swingh_a', 'dash_whoosh', 'skill_heal']
    target = statistics.median(measure(trim(ROOT / 'sfx' / (s+'.mp3')))[0] for s in refs)
    print(f'參考中位 {target:.1f} LUFS，真峰值預留 2 dB')
    files = {}
    keys = set(names(ROOT))
    for src in args.source.iterdir():
        if src.stem not in keys or src.suffix.lower() not in ('.wav','.mp3','.aif','.aiff','.m4a','.flac','.ogg'):
            continue
        dst = dest / (src.stem+'.mp3')
        if dst in files or src.resolve() == dst or (dst.exists() and not args.replace):
            parser.error(f'重複檔名或會覆寫 {dst}')
        files[dst] = src
    if not files:
        parser.error('找不到對應的技能音檔')
    for dst, src in files.items():
        data = trim(src)
        level, peak = measure(data)
        gain = min(target-level, -2-peak)
        tmp = dst.with_suffix('.part.mp3')
        ff([*PCM, '-i', '-', '-af', f'volume={gain}dB,areverse,afade=t=in:d=0.004,areverse',
            '-c:a', 'libmp3lame', '-b:a', '160k', '-map_metadata', '-1', '-n', str(tmp)], data)
        actual, tp = measure(trim(tmp))
        tmp.replace(dst)
        print(f'{dst.name} {level:.1f} → {actual:.1f} LUFS，{tp:.1f} dBTP')
    if dest == ROOT / 'sfx':
        page = ROOT / 'index.html'
        page.write_text(catalog(ROOT, page.read_text(encoding='utf8')), encoding='utf8')


if __name__ == '__main__':
    main()
