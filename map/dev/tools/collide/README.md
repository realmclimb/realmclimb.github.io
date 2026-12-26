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
node map/dev/tools/collide/pins.mjs --fresh --write fill_out/pins.json,map/dev/tools/collide/fix.json
node map/dev/tools/collide/pins.mjs --carve
```

第一行寫進 `solid.bin`（換細點和崖面圖層，岩面覆蓋圖不動）。`fix.json` 是驗收後補的少數幾點，由 `pins.mjs --fix 清單.json` 產生。第二行讓路：`walks.json` 每一段重走一次，被細點擋住的就拿掉。之後照平常蓋章、跑測試。

## 只重做一塊（岩塊換過的地方）

1. `build.mjs` 的 `SITES` 給 `box` 和 `keep`；`keep` 範圍裡 `VAL`、`CL` 開頭各表的舊盒子會一起清掉。現有 `VALF`（谷口到高地的山路）、`CLR`（惠斯崖攀繩點）
2. 這個範圍的細點、崖面圖層、岩面格從 `solid.bin` 清掉，`build.mjs VALF,CLR` 重做盒子
3. `pins.mjs --mask --range x0,y0,x1,y1 --out 暫存.bin` 重做岩面格，`fill.mjs --range` 重算細點和崖面圖層，都只把範圍內的併回
4. 岩塊換過，`walks.json`、`starts.json` 裡已經在石頭裡的舊路段、舊起點要拿掉，不然讓路那一步會把該擋的點挖掉

驗收用的走遍檔用 `pins.mjs --rebuild --keep --reach 檔` 產生（帶著細點走）。不加 `--keep` 會先清掉細點，清單會多出被細點擋住、其實到不了的位置，量出來是假的不合格。

## 標準答案（先比對這三塊，再跑全圖）

- 提交：`9c27c47c`（取點規則第三版；之後只改說明文字的提交也適用）
- `reach.bin` 的 sha256：`3efe10153cc192cf0a06be8e420241d25d183cff0e40b79baa4093e8ef7d5b9a`（4,515,277 點；和前兩版不同，不能沿用舊檔）

| 範圍 | `pins.json` 的 sha256 |
|---|---|
| `--range 560,280,640,360`（城裡） | `3624238d0033e34c81f3a40c0c6141094665eb4a71a14aeef276019e4e97efd0` |
| `--range 320,880,360,920`（崖面） | `666652fa75ec6299c09171bc636d8f25fbe1327962bc07f2ba6e049416391b4b` |
| `--range 800,840,840,880`（棧道） | `5a4c57d9bdcefbb50b4285e63e2ee78f63846eaebe2e2aa186785400bdd99d4d` |

雲端 Linux、Node 22.23.5 算的。

## 全圖驗收

先把 `pins.json` 寫進 `solid.bin`（見「合併」）或取已含最終 `solid.bin` 的提交，再執行：

```
node map/dev/tools/collide/accept.mjs --reach fill_out/reach.bin --dir accept_out --jobs 16
```

跑四件事：Astra 崖緣完整 185,472 次，陸地重力與正式水陸切換各一輪；全圖沒看過的起點走、跑、翻滾、跳走、跳跑；全圖邊緣走下來會不會穿過地面（每秒 60、30、20 格）。可以中斷，再執行一次會接著跑。

結果含「按住前進」：按住同一方向 4 秒，在同一處重複後退又沒有新進展（重複循環），或單次往後滑開超過 0.6 公尺，都不合格；只跑這一項用 `node map/dev/tools/collide/back.mjs`。

交回 `accept_out/result.txt` 和 `accept_out/bad.json`。最後一行是「全部通過」才算過；有任何一項不是 0 都不能放寬門檻。
