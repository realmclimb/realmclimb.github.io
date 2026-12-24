# 碰撞細點：全圖重算

`map/dev/game/solid.bin` 存三樣東西：崖壁的岩面覆蓋圖、崖面懸空處的高度圖層，和各款模型、各處的細點。改了模型、擺放或碰撞規則才要重算。

## 需要

- 整個分支（含 `map/m`、`map/g` 的模型）。Windows 請這樣取，不要讓 git 改換行：`git clone -c core.autocrlf=false <網址>`
- Node 22（兩台要比對雜湊時，用同一個主版本）
- three.js r128，在分支最上層執行一次：`npm install --no-save --no-package-lock three@0.128.0`
- 記憶體：每支約 1 GB，另留 2 GB

## 全圖重算

在分支最上層執行，Windows 和 Linux 指令相同：

```
node map/dev/tools/collide/fill.mjs --dir fill_out
```

- `--jobs 16`：幾支一起跑。不給就用核心數減 4；記憶體不夠會自動減少
- `--range 480,160,640,320`：只算這個範圍（x0,y0,x1,y1，40 的倍數）
- `--dir`：輸出資料夾。每塊寫一個檔，中斷後執行同一個指令就接著做
- `--reach 檔`：指定走遍全圖的位置檔。不給就現場重建（單支約 4 分鐘），存成 `fill_out/reach.bin`
- 模型不在 `map/m` 時，用環境變數 `MODELS` 指定資料夾

進度看 `fill_out/progress.txt`。前四輪每款模型依序補第 1～4 棟，最後一輪每一塊都跑、只補缺。同一輪的工作互不影響，所以結果和順序、幾支一起跑無關。

## 輸出

`fill_out/pins.json`，要交回的只有這個檔。畫面最後一行印出它的雜湊（sha256）。

## 合併

```
node map/dev/tools/collide/pins.mjs --fresh --write fill_out/pins.json
node map/dev/tools/collide/pins.mjs --carve
```

第一行寫進 `solid.bin`（換細點和崖面圖層，岩面覆蓋圖不動）。第二行讓路：`walks.json` 每一段重走一次，被細點擋住的就拿掉。之後照平常蓋章、跑測試。

## 標準答案（先比對這兩塊，再跑全圖）

- 提交：`adf9e414`（取點規則定版；之後只改說明文字的提交也適用）
- `reach.bin` 的 sha256：`962dbb733b797144d1d177f2fa42de24e3338ba851345dae2c07f5971a02692d`

| 範圍 | `pins.json` 的 sha256 |
|---|---|
| `--range 560,280,640,360`（城裡） | `ace27ecaf0163e147267f39915cf4d9f949de23c77a89572ee986807ff9484fb` |
| `--range 320,880,360,920`（崖面） | `35b75651b891490b9b87c6404b64efe1ac49299a8db1869ce14e15b823784f0c` |

雲端 Linux、Node 22.23.5 算的。前一版規則在 Windows、Node 26.15.1 與雲端的結果逐位元相同。
