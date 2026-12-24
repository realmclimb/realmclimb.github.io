"""利用實際的圖示輸出生成 PC 清單、分批順序與現況聯絡表。"""

import csv
import json
import subprocess
from html import escape
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "docs/t189"
OUT.mkdir(parents=True, exist_ok=True)
rows = json.loads(subprocess.check_output(["node", HERE / "catalog.mjs"]))
cols = [
    "批格",
    "遊戲 ID",
    "名稱",
    "位置",
    "狀態",
    "取得或預告",
    "目前圖源",
    "原圖共用",
    "原色或劍線色",
    "重畫共用",
    "外觀建議",
]
lines = []
for r in rows:
    usage = lambda n: "獨立" if n == 1 else f"{n} 項共用"
    lines.append(
        [
            r["art"],
            r["id"],
            r["name"],
            r["place"],
            r["phase"],
            r["source"],
            r["path"],
            usage(r["uses"]),
            r["color"],
            usage(r["alias"]),
            r["note"],
        ]
    )
with (OUT / "items.csv").open("w", newline="", encoding="utf-8-sig") as f:
    csv.writer(f, lineterminator="\n").writerows([cols] + lines)
md = [
    "# I／E 圖示逐項清單",
    "",
    "位置表示持有時的顯示位置。資料預留不代表試玩版已開放。所有 P.* 均為 [item_icons.mjs](../../game/item_icons.mjs) 的 SVG 路徑，文字則由 [shop_ui.mjs](../../game/shop_ui.mjs) 直接排印。共用按形狀計，原色不一定等於調淡後的線色。外觀是美術建議。",
    "",
]
batches = {}
for line, r in zip(lines, rows):
    key = r["art"]
    if key.endswith("01") and key not in batches:
        md.extend(
            [
                "## " + key[0] + " 批",
                "",
                "|" + "|".join(cols) + "|",
                "|" + "---|" * len(cols),
            ]
        )
    md.append("|" + "|".join(line) + "|")
    batches.setdefault(key, []).append(r)
(OUT / "items.md").write_text("\n".join(md) + "\n")
order = [
    "# 原畫分批順序",
    "",
    "由左至右、由上至下。格號、中文名僅供派工，不要畫進圖裡。共用母圖以中性銀灰作底，工具依道具原色調色。",
    "",
]
for key, group in batches.items():
    if key.endswith("01"):
        order.extend(["", "## " + key[0] + " 批", ""])
    name = (
        "戰利品徽章"
        if key == "D15"
        else "天賦晶球" if key == "D16" else "／".join(r["name"] for r in group)
    )
    order.append(f"- **{key}　{name}**　{group[0]['desc']}")
(OUT / "batches.md").write_text("\n".join(order) + "\n")

# 直接排入原始 SVG。以深色底放大，省略數量和選取框，方便比較。
css = """
*{box-sizing:border-box}body{margin:0;background:#101b23;color:#fff4dc;font:20px 'Noto Sans CJK TC',sans-serif}
main{width:1840px;padding:56px 64px 42px;background:radial-gradient(1200px 550px at 90% 0,#263e45,transparent),#101b23}
header,section,footer{display:flex;align-items:center;justify-content:space-between}
header{padding-bottom:25px;border-bottom:1px solid #997c51}
small,em,b,footer{font:600 18px 'Noto Sans CJK TC';color:#d4ae70;letter-spacing:2px}
h1{font:700 52px 'Noto Serif CJK TC';margin:6px 0 0}strong{font-size:34px;color:#f3d393}
section{margin:30px 0 14px}h2{font-size:30px;margin:0}section span,aside{color:#b7c9cc;font-size:21px}
.grid{display:grid;gap:10px}article{border:1px solid #354951;border-radius:10px;background:#192932;height:151px;
position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center}
article.live{background:#21353d;border-color:#476361}article.next{border-color:#9d8052}
em{position:absolute;left:11px;top:9px;font:16px monospace;color:#9ab1b9}
.live em{color:#a4decd}.next em{color:#fed48e}
i{display:grid;place-items:center;height:76px;width:76px;color:#f0e3cb;background:#0e1a22;border-radius:10px;
font:700 36px 'Noto Sans CJK TC'}svg{width:65%;height:65%}p{font-size:22px;margin:5px 0 1px;white-space:nowrap}
code{color:#9fb7bf;font:16px monospace}u{height:30px;width:30px;border-radius:50%;background:radial-gradient(circle at 35% 35%,#fff3c0,#e8b64a 55%,#a8761c)}
footer{margin-top:32px;border-top:1px solid #50606a;padding-top:24px;letter-spacing:0}
"""
reserved = sum(r["phase"] == "資料預留" for r in rows)
html = [
    f"<!doctype html><meta charset=utf-8><style>{css}</style><main><header><div><small>登界　/　REALMCLIMB　　 ·　　 PC</small><h1>背包 I　與　裝備 E　｜　圖示現況</h1></div>",
    f"<div><strong>19 可取得　＋　2 預告</strong><aside>另列 {reserved} 個資料預留 ID，供後續選畫</aside></div></header>",
]


def group(title, sub, n, items, extra=()):
    html.append(
        f'<section><h2>{title}</h2><span>{sub}</span></section><div class="grid" style="grid-template-columns:repeat({n},1fr)">'
    )
    for r in items:
        cls = {"可取得": "live", "三幕預告": "next"}.get(r["phase"], "")
        html.append(
            f"""<article class="{cls}"><em>{r['art']}</em><i>{r['svg'] or escape(r['glyph'])}</i>
        <p>{escape(r['name'].replace('天賦球：',''))}</p><code>{r['id']}</code></article>"""
        )
    for icon, name in extra:
        html.append(f"<article><i>{icon}</i><p>{name}</p><code>UI</code></article>")
    html.append("</div>")


group(
    "01　試玩版與三幕預告",
    "青色格號可取得　 ·　 金色格號為預告　 ·　 UI 保留",
    8,
    rows[:21],
    [("<u></u>", "金幣"), ("飾", "獸飾空槽"), ("披", "披肩空槽")],
)
group(
    "02　資料預留　／　素材、料理與裝備",
    "直接顯示漢字的格子，目前沒有專用圖形",
    7,
    rows[21:63],
)
group("03　資料預留　／　戰利品", "12 個證明共用同一徽章輪廓", 6, rows[63:75])
group(
    "04　資料預留　／　天賦球",
    f"{len(rows[75:])} 顆球共用輪廓，以顏色區分",
    9,
    rows[75:],
    [("✕", "關閉")],
)
html.append(
    "<footer>格號對應重畫批次與格位　 ·　 例 A03 為第一批首排第三格　 ·　 每格下方為遊戲 ID <span>原始線稿與文字放大呈現　 /　 不含能力值</span></footer></main>"
)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page(viewport={"width": 1840, "height": 900})
    page.set_content("".join(html))
    page.evaluate("document.fonts.ready")
    assert page.locator("article").count() == len(rows) + 4
    assert page.evaluate(
        'Array.from(document.querySelectorAll("article")).every(e=>e.scrollWidth<=e.clientWidth)'
    )
    page.locator("main").screenshot(path=OUT / "current.png")
    browser.close()

# 每批可直接複製，重複同一段風格與幾何約束。
prompts = [
    "# 批次提示詞",
    "",
    "每次附 ui/skills.png，選一段整段複製。B5 與 B 擇一，B5 是只畫眼前所需的版本。若要用純色底，把透明背景那一句換成文末的替代句。",
]
style = (OUT / "style.txt").read_text().strip()
for batch in ["A", "B5", "B", "C", "D"]:
    prompts.extend(
        [
            "",
            "## " + batch,
            "",
            "```text",
            style,
            "",
            "Create a single 2048 x 2048 sRGB PNG, an exact 4 x 4 square grid with no gutters, outer padding, or visible dividing lines. Each 512 x 512 cell has a 64 px clear margin on all four sides. Center the object within the inner 384 x 384 area, its longest dimension 348 to 384 px including all glow. Keep the lower right corner clear. Use true transparent RGBA throughout the background, never a checkerboard. Follow the cell list strictly in row-major order, left to right then top to bottom. Labels and coordinates are instructions only.",
        ]
    )
    if batch == "D":
        prompts.append(
            "Use neutral silver-gray shading for D05, D15 and D16 so that the game can recolor each master. Draw exactly one ingot, one medal and one orb in their respective cells."
        )
    if batch == "B5":
        prompts.append(
            "Only fill the first row and the leftmost cell of the second row. Leave all eleven remaining cells completely empty with the same background. Do not enlarge the five objects."
        )
    for key, group in batches.items():
        if key[0] != batch[0] or (batch == "B5" and key > "B05"):
            continue
        prompts.append(key + "  " + group[0]["desc"])
    prompts.append("```")
prompts.extend(
    [
        "",
        "## 純色底替代句",
        "",
        "Use a perfectly flat opaque magenta background (#FF00FF) across every empty pixel, with no texture, gradients, shadows or checkerboard. Keep magenta out of the objects.",
    ]
)
(OUT / "prompts.md").write_text("\n".join(prompts) + "\n")
