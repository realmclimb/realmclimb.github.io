"""將單張 4×4 原畫切成透明圖集。預設僅預覽，加 --apply 才接入遊戲。"""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageColor, ImageOps

HERE = Path(__file__).resolve().parent
MAP = HERE.parents[2]
SIDE, SIZE = 10, 96
BEGIN = "// T189 圖集開始"
END = "// T189 圖集結束"
JS = """
// 有原畫的項目使用圖集，其餘沿用原本圖示或文字。保留 SVG 讓快捷列沿用既有尺寸。
function paintedIcon(key) {
  const n = iconSlots[key]
  if (n === undefined) return ''
  return `<svg class="rcIco" aria-hidden="true" style="overflow:hidden;width:90%;height:90%;pointer-events:none" viewBox="${n%10*96} ${Math.floor(n/10)*96} 96 96"><image href="${iconSheet}" width="960" height="960"/></svg>`
}

export function itemIcon(id, it) {
  return it ? paintedIcon('i:'+id) || oldItemIcon(id, it) : ''
}
export function weaponIcon(kind = 'sword', color) {
  return paintedIcon('w:'+kind) || oldWeaponIcon(kind, color)
}
"""


def isolate(tile):
    # 透明稿保留原來的半透明邊。純色稿從色鍵估計覆蓋率，還原被洋紅混入的邊緣。
    a = np.asarray(tile, dtype=np.float32)
    rgb, alpha = a[:, :, :3], a[:, :, 3]
    margin = max(2, tile.width // 40)
    edge = np.ones(alpha.shape, dtype=bool)
    edge[margin:-margin, margin:-margin] = False
    if alpha[edge].max() > 8:
        key = np.array([255, 0, 255], dtype=np.float32)
        distance = np.abs(rgb - key).max(axis=2)
        if distance[edge].max() > 32 or alpha.min() < 250:
            raise ValueError("格線附近有內容、背景不純或物件跨格")
        coverage = np.clip((distance - 32) / 150, 0, 1)
        keyed = np.minimum(rgb[:, :, 0], rgb[:, :, 2]) - rgb[:, :, 1] > 48
        coverage[~keyed] = 1
        rgb[:] = np.clip(
            key + (rgb - key) / np.maximum(coverage[:, :, None], 0.01), 0, 255
        )
        alpha[:] = 255 * coverage
    alpha[alpha <= 8] = 0
    a[alpha == 0] = 0
    mask = Image.fromarray((alpha > 48).astype("uint8"))
    box = mask.getbbox()
    if not box:
        return None
    left, top, right, bottom = box
    span = max(right - left, bottom - top)
    if span < tile.width * 0.35 or (alpha > 48).mean() < 0.025:
        raise ValueError("主體太小或有殘留雜點")
    if min(left, top, tile.width - right, tile.height - bottom) < tile.width * 0.045:
        raise ValueError("主體太靠格線，請檢查裁切")
    raw = Image.fromarray(a.astype("uint8"))
    sprite = ImageOps.contain(
        raw.crop(raw.getbbox()), (80, 80), Image.Resampling.LANCZOS
    )
    result = Image.new("RGBA", (SIZE, SIZE))
    result.paste(sprite, ((SIZE - sprite.width) // 2, (SIZE - sprite.height) // 2))
    return result


def split(path, count):
    with Image.open(path) as src:
        if (
            src.format != "PNG"
            or src.width != src.height
            or not 1024 <= src.width <= 4096
            or src.width % 4
        ):
            raise ValueError("須為 1024～4096 正方形 PNG，邊長須為 4 的倍數")
        step = src.width // 4
        sheet = src.convert("RGBA")
    cells = []
    for i in range(16):
        x, y = i % 4 * step, i // 4 * step
        try:
            cell = isolate(sheet.crop((x, y, x + step, y + step)))
            if i < count and cell is None:
                raise ValueError("缺圖")
            if i >= count and cell is not None:
                raise ValueError("精簡批次的後段須留空")
        except ValueError as exc:
            raise ValueError(f"第 {i//4+1} 列第 {i%4+1} 格：{exc}") from exc
        if cell is not None:
            cells.append(cell)
    return cells


def tint(tile, color):
    # 共用的銀灰原畫以亮度著色，暗部維持深色，最高光留白。
    gray = ImageOps.grayscale(tile)
    out = ImageOps.colorize(gray, "#151623", "white", mid=color, midpoint=155)
    out.putalpha(tile.getchannel("A"))
    return out


def position(n):
    return n % SIDE * SIZE, n // SIDE * SIZE


def digest(blob):
    return hashlib.sha256(blob).hexdigest()[:10]


def previous(code, path):
    if BEGIN not in code:
        if path.exists():
            raise ValueError("已有不同來源的圖集，不覆寫")
        return {}, Image.new("RGBA", (SIDE * SIZE,) * 2)
    blob = path.read_bytes()
    if (
        code.count(BEGIN) != 1
        or not code.rstrip().endswith(END)
        or "ui/items.png?v=" + digest(blob) not in code
    ):
        raise ValueError("舊圖集與程式不一致，請先還原同一版")
    slots = json.loads(re.search(r"^const iconSlots = (.+)$", code, re.M)[1])
    if sorted(slots.values()) != list(range(len(slots))):
        raise ValueError("舊圖集位置不連續")
    image = Image.open(io.BytesIO(blob)).convert("RGBA")
    if image.size != (SIDE * SIZE,) * 2:
        raise ValueError("舊圖集尺寸不符")
    return slots, image


def connect(code, slots, blob):
    base = code.split(BEGIN)[0]
    if BEGIN not in code:
        for name in ["ItemIcon", "WeaponIcon"]:
            anchor = "export function " + name[0].lower() + name[1:] + "("
            if base.count(anchor) != 1:
                raise ValueError("圖示介面已更動，請更新工具")
            base = base.replace(anchor, "function old" + name + "(")
    return (
        base.rstrip()
        + "\n\n"
        + BEGIN
        + "\nconst iconSlots = "
        + json.dumps(slots, sort_keys=True)
        + "\nconst iconSheet = 'ui/items.png?v="
        + digest(blob)
        + "'\n"
        + JS
        + END
        + "\n"
    )


def write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
    os.chmod(f.name, 0o644)
    os.replace(f.name, path)


def install(module, atlas, blob, code):
    # 只換 item_icons 的章，避免順手寫入別人尚在編輯的模組或戰鬥區塊。
    page = MAP / "index.html"
    stamp = [sys.executable, HERE.parent / "stamp.py", "--check"]
    subprocess.run(stamp, check=True)
    html, n = re.subn(
        rb"(\./dev/game/item_icons\.mjs\?v=)[0-9a-f]{10}",
        lambda m: m[1] + hashlib.md5(code).hexdigest()[:10].encode(),
        page.read_bytes(),
    )
    if n != 1:
        raise ValueError("找不到唯一的圖示模組版本章")
    backups = {p: p.read_bytes() if p.exists() else None for p in (atlas, module, page)}
    try:
        for path, data in [(atlas, blob), (module, code), (page, html)]:
            write(path, data)
        subprocess.run(["node", "--check", module], check=True)
        subprocess.run(stamp, check=True)
    except BaseException:
        for path, old in backups.items():
            if old is None:
                path.unlink(missing_ok=True)
            else:
                write(path, old)
        raise


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("image", type=Path)
    ap.add_argument("--batch", choices=["A", "B", "B5", "C", "D"], help="預設讀檔名")
    ap.add_argument("--out", type=Path, help="預覽輸出目錄，預設與稿件同層")
    ap.add_argument("--apply", action="store_true", help="驗證成功後套用至目前工作樹")
    args = ap.parse_args()
    batch = args.batch or args.image.stem.upper()
    if batch not in ("A", "B", "B5", "C", "D"):
        ap.error("請用 A.png、B.png、B5.png、C.png、D.png 或指定 --batch")
    tiles = split(args.image, 5 if batch == "B5" else 16)
    rows = json.loads(subprocess.check_output(["node", HERE / "catalog.mjs"]))
    module, atlas = MAP / "dev/game/item_icons.mjs", MAP / "ui/items.png"
    code = module.read_text(encoding="utf-8")
    slots, sheet = previous(code, atlas)
    out = (args.out or args.image.parent / (batch + "-review")).resolve()
    if (
        out == atlas.parent
        or args.image.resolve() == atlas
        or (
            out == args.image.resolve().parent
            and re.fullmatch(r"(?:[A-D]\d\d|atlas|preview)\.png", args.image.name, re.I)
        )
    ):
        ap.error("請將原稿與預覽放在 ui 以外的專用目錄")
    out.mkdir(exist_ok=True, parents=True)
    for i, tile in enumerate(tiles):
        key = batch[0] + f"{i+1:02}"
        group = [r for r in rows if r["art"] == key]
        if not group:
            raise ValueError("沒有對應 ID " + key)
        tile.save(out / (key + ".png"))
        for row in group:
            n = slots.setdefault(row["key"], len(slots))
            if n >= SIDE**2:
                raise ValueError("圖集已滿")
            # 不加遮罩地覆寫整格，避免重畫後殘留前一版邊緣。
            sheet.paste(
                tint(tile, row["color"]) if len(group) > 1 else tile, position(n)
            )
    stream = io.BytesIO()
    sheet.save(stream, format="PNG", optimize=True)
    blob = stream.getvalue()
    output = connect(code, slots, blob).encode()
    (out / "atlas.png").write_bytes(blob)
    (out / "slots.json").write_text(json.dumps(slots, indent=2) + "\n")
    preview = Image.new("RGB", sheet.size, "#162332")
    preview.paste(sheet, mask=sheet.getchannel("A"))
    preview.save(out / "preview.png")
    if args.apply:
        install(module, atlas, blob, output)
    print(
        f"{batch} 已切 {len(tiles)} 格，累計 {len(slots)} 個對應，圖集 {len(blob)} bytes。",
        out,
        "已套用" if args.apply else "僅預覽",
    )


if __name__ == "__main__":
    main()
