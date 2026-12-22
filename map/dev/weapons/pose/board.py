"""把 reel.py --keep 拍的格子拼成一張修前修後對照圖（中文標示，壓到 1 MB 內）。用法：board.py 格子資料夾 輸出.jpg 標題 [說明]"""
import glob, os, sys
from PIL import Image, ImageDraw, ImageFont
D, out, title = sys.argv[1:4]; note = sys.argv[4] if len(sys.argv) > 4 else ''; F = lambda n: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', n)
ROWS = [('戰鬥待機', '待機'), ('走路', '走'), ('跑步', '跑'), ('格擋', '格擋'), ('翻滾', '翻滾'), ('重斬', '技能'), ('穿刺', '突刺')]; SEE = ['左前', '右', '後']; W, H, L, T = 206, 234, 74, 96
s = Image.new('RGB', (L + W * 6 + 16 + W * 0, T + H * len(ROWS)), (24, 26, 32)); d = ImageDraw.Draw(s); d.text((12, 8), title, font=F(28), fill='white'); d.text((12, 46), note, font=F(16), fill=(200, 205, 214))
for k, t in enumerate(('修前', '修後')): d.text((L + k * (W * 3 + 16) + W * 1.5 - 24, 64), t, font=F(24), fill=(255, 150, 140) if k == 0 else (140, 230, 160))
for r, (name, key) in enumerate(ROWS):
    d.text((8, T + r * H + H / 2 - 12), name, font=F(16), fill='white')
    for k, w in enumerate(('修前', '修後')):
        for c, v in enumerate(SEE):
            f = f'{D}/{w}_{key}_{v}.jpg'
            if os.path.exists(f): s.paste(Image.open(f).resize((W, H), Image.LANCZOS), (L + k * (W * 3 + 16) + c * W, T + r * H))
hand = [(n, v) for n in ('待機', '走', '格擋') for v in ('右手', '左手')]; h = 196; w = (s.width - L) // 6; big = Image.new('RGB', (s.width, s.height + 2 * h + 44), (24, 26, 32)); big.paste(s, (0, 0)); d = ImageDraw.Draw(big); d.text((12, s.height + 6), '手部特寫（待機、走、格擋；每組左為右手、右為左手）', font=F(18), fill='white')
for k, t in enumerate(('修前', '修後')):
    y = s.height + 38 + k * h; d.text((10, y + h / 2 - 12), t, font=F(20), fill=(255, 150, 140) if k == 0 else (140, 230, 160))
    for i, (n, v) in enumerate(hand):
        f = f'{D}/{t}_{n}_{v}.jpg'
        if os.path.exists(f): im = Image.open(f); im = im.resize((w, int(im.height * w / im.width))); big.paste(im.crop((0, (im.height - h) // 2, w, (im.height + h) // 2)), (L + i * w, y))
for q in range(90, 50, -4):
    big.save(out, quality=q)
    if os.path.getsize(out) < 990_000: break
print(out, os.path.getsize(out) // 1024, 'KB', big.size)
