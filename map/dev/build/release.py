"""發布前在最終網站目錄執行，完整步驟見 RELEASE.md。"""
import hashlib, json, re, sys, time
from pathlib import Path

META = re.compile(r'(<meta name="rc-build" content=")[^"]*')
SERIAL = re.compile(r'(<meta name="rc-published" content=")([0-9]+)"')


def main(args):
    site = Path(next((a for a in args if not a.startswith('--')), Path(__file__).resolve().parents[2]))
    page, out = site / 'index.html', site / 'version.json'
    html = page.read_text(encoding='utf-8')
    if len(META.findall(html)) != 1 or len(SERIAL.findall(html)) != 1:
        sys.exit('找不到唯一的 rc-build 和 rc-published')
    old = int(SERIAL.search(html)[2])
    def stamp(text, ms):
        return SERIAL.sub(lambda m: f'{m[1]}{ms}"', text)
    build = hashlib.sha256(META.sub(r'\1', stamp(html, 0)).encode()).hexdigest()[:12]
    want = META.sub(lambda m: m[1] + build, html)
    check = '--check' in args
    ms = old
    if not check and (not old or html != want):
        ms = time.time_ns() // 1_000_000
        if ms <= old:
            sys.exit('發布時間未遞增，請確認建置機時鐘')
    want = stamp(want, ms)
    ver = json.dumps({'version': re.search(r'id="rcVer"[^>]*>([^<]+)<', html)[1],
                      'build': build, 'published': ms}, ensure_ascii=False) + '\n'
    if check:
        ok = 0 < ms < 2**53 and html == want and out.exists() and out.read_text(encoding='utf-8') == ver
        print('發布章相符' if ok else f'發布章缺漏或過期，停止部署。請執行 python3 map/dev/build/release.py {site}')
        return 0 if ok else 1
    page.write_text(want, encoding='utf-8')
    out.write_text(ver, encoding='utf-8')
    print('版本碼', build, ms)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
