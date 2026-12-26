"""正式建置最後一步：替要上線的那一份網站產生版本碼。功能分支不要跑，也不要手改 version.json。
用法：python3 map/dev/build/release.py [網站目錄，預設 map]   加 --check 只檢查是否相符。
取整頁 index.html 的雜湊（版本欄留空）寫進 rc-build 和 version.json；玩家頁面拿這兩個比對，不同就提示有新版。
沒跑過的頁面版本碼是 dev，不會提示，也不會報錯。"""
import hashlib, json, re, sys
from pathlib import Path

META = re.compile(r'(<meta name="rc-build" content=")[^"]*')


def main(args):
    site = Path(next((a for a in args if not a.startswith('--')), Path(__file__).resolve().parents[2]))
    page, out = site / 'index.html', site / 'version.json'
    html = page.read_text(encoding='utf-8')
    if len(META.findall(html)) != 1:
        sys.exit('找不到唯一的 rc-build')
    build = hashlib.sha256(META.sub(r'\1', html).encode()).hexdigest()[:12]
    want = META.sub(lambda m: m[1] + build, html)
    ver = json.dumps({'version': re.search(r'id="rcVer"[^>]*>([^<]+)<', html)[1], 'build': build}, ensure_ascii=False) + '\n'
    if '--check' in args:
        ok = html == want and out.exists() and out.read_text(encoding='utf-8') == ver
        print('版本碼相符' if ok else '版本碼要重新產生')
        return 0 if ok else 1
    page.write_text(want, encoding='utf-8')
    out.write_text(ver, encoding='utf-8')
    print('版本碼', build)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
