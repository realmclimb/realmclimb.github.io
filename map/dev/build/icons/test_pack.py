"""合成幾何圖樣，不需要付費服務或正式原畫。"""

import json
import subprocess
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path
from PIL import Image, ImageDraw
import pack


def grid(path, key=False, count=16, size=1024):
    bg = "#ff00ff" if key else "#00000000"
    sheet = Image.new("RGBA", (size, size), bg)
    draw = ImageDraw.Draw(sheet)
    step = size // 4
    for i in range(count):
        x, y = (i % 4) * step, (i // 4) * step
        draw.ellipse(
            (x + step // 6, y + step // 6, x + 5 * step // 6, y + 5 * step // 6),
            (20 + i * 9, 180, 60, 255),
        )
    sheet.save(path)


class TestIcons(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.path = Path(d.name) / "A.png"

    def test_grid(self):
        for size, key in [(1024, False), (2048, True)]:
            grid(self.path, key, size=size)
            for i, t in enumerate(pack.split(self.path, 16)):
                self.assertEqual(t.size, (96, 96))
                self.assertEqual(t.getpixel((48, 48)), (20 + i * 9, 180, 60, 255))
                self.assertEqual(t.getpixel((0, 0))[3], 0)
                self.assertEqual(t.getbbox(), (8, 8, 88, 88))

    def test_reject(self):
        grid(self.path, count=5)
        self.assertEqual(len(pack.split(self.path, 5)), 5)
        with self.assertRaisesRegex(ValueError, "缺圖"):
            pack.split(self.path, 16)
        grid(self.path)
        with self.assertRaisesRegex(ValueError, "留空"):
            pack.split(self.path, 5)
        with Image.open(self.path) as src:
            s = src.copy()
        ImageDraw.Draw(s).rectangle((245, 40, 270, 80), "white")
        s.save(self.path)
        with self.assertRaisesRegex(ValueError, "跨格"):
            pack.split(self.path, 16)
        s.crop((0, 0, 950, 1024)).save(self.path)
        with self.assertRaisesRegex(ValueError, "正方形"):
            pack.split(self.path, 16)

    def test_manifest(self):
        rows = json.loads(subprocess.check_output(["node", pack.HERE / "catalog.mjs"]))
        self.assertEqual(len(set(r["art"] for r in rows)), 64)
        self.assertEqual(len(set(r["key"] for r in rows)), len(rows))
        self.assertEqual(
            {r["id"] for r in rows if r["phase"] == "三幕預告"},
            {"cloak_bear", "cloak_tiger"},
        )
        self.assertEqual(sum(r["phase"] == "可取得" for r in rows), 19)
        self.assertTrue(all(r["art"] < "B06" for r in rows if r["phase"] != "資料預留"))

    def test_cloak_copy(self):
        dev = pack.HERE.parents[1]
        for name in ["docs/t189/items.md", "docs/t189/items.csv"]:
            rows = (dev / name).read_text().splitlines()
            for key in ["cloak_bear", "cloak_tiger"]:
                match = [line for line in rows if key in line]
                self.assertEqual(len(match), 1)
                self.assertIn("三幕預告", match[0])
        for name in ["docs/t189/README.md", "docs/t190/README.md"]:
            self.assertIn("第三幕", (dev / name).read_text())
        self.assertIn("三幕預告", (pack.HERE / "review.py").read_text())

    def test_rollback(self):
        # 初次匯入和覆寫兩種情況都應在末段驗證失敗時回到原狀。
        root = self.path.parent
        page = root / "index.html"
        module = root / "item_icons.mjs"
        atlas = root / "items.png"
        page.write_bytes(b"./dev/game/item_icons.mjs?v=0123456789")
        module.write_bytes(b"// original")
        for existing in (False, True):
            if existing:
                atlas.write_bytes(b"old")
            with patch.object(pack, "MAP", root), patch.object(
                pack.subprocess,
                "run",
                side_effect=[None, None, subprocess.CalledProcessError(1, "stamp")],
            ):
                with self.assertRaises(subprocess.CalledProcessError):
                    pack.install(module, atlas, b"new", b"// updated")
            self.assertEqual(
                page.read_bytes(), b"./dev/game/item_icons.mjs?v=0123456789"
            )
            self.assertEqual(module.read_bytes(), b"// original")
            self.assertEqual(atlas.exists(), existing)
            if existing:
                self.assertEqual(atlas.read_bytes(), b"old")

    def test_tint(self):
        tile = Image.new("RGBA", (96, 96), (155, 155, 155, 128))
        tile.putpixel((0, 0), (0, 0, 0, 0))
        out = pack.tint(tile, "#32ab91")
        self.assertEqual(out.getpixel((48, 48)), (50, 171, 145, 128))
        self.assertEqual(out.getchannel("A").tobytes(), tile.getchannel("A").tobytes())

    def test_round_trip(self):
        atlas = self.path.with_name("atlas.png")
        code = (pack.MAP / "dev/game/item_icons.mjs").read_text()
        grid(self.path)
        sheet = Image.new("RGBA", (960, 960))
        sheet.paste(pack.split(self.path, 16)[0], (0, 0))
        sheet.save(atlas)
        base = {"i:qpot": 0}
        text = pack.connect(code, base, atlas.read_bytes())
        slots, im = pack.previous(text, atlas)
        self.assertEqual(slots, base)
        self.assertEqual(im.tobytes(), sheet.tobytes())
        self.assertEqual(pack.connect(text, slots, atlas.read_bytes()), text)
        with self.assertRaisesRegex(ValueError, "不一致"):
            pack.previous(text + "// 新手動修改", atlas)


if __name__ == "__main__":
    unittest.main()
