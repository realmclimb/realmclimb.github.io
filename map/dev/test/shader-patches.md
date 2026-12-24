# 著色器貼補防呆測試

在倉庫根目錄執行。需 Node.js、acorn 8、three 0.128.0、Playwright 與支援 WebGL2 的 Chromium。可用 NODE_PATH 指向既有的 node_modules，CHROMIUM 指向瀏覽器執行檔（預設 /usr/bin/chromium）。只對可信任的程式碼執行。

```sh
# 工作樹嚴格檢查。亦可在指令末端加上提交或分支名稱
flock /tmp/rc_browser.lock node map/dev/test/shader-patches.cjs
# 兩個指定提交須在本機可讀，驗證兩次嚴格檢查的完整失敗清單
flock /tmp/rc_browser.lock node map/dev/test/shader-patches.cjs --verify
# 重列位置
node map/dev/test/shader-patches.cjs --list
```

## 477714ed 複審與後續修正

低、中、高、超高、極限各 50 組，合計 250 組。嚴格檢查 206 個位置全命中，耗時 8.35 秒。本輪故障對照耗時 16.85 秒。岸牆另以實例化 MeshDepthMaterial 和 RGBADepthPacking 編譯。地形分開測試未定義 RC_SLOPE、模擬 8 個貼圖單元兩條退路，實際編譯仍用 WebGL2。

在倉庫根目錄執行下列指令。故障僅注入記憶體，正向子行程須回傳 0，故障子行程須回傳 1 且各項診斷符合預期。

```sh
flock /tmp/rc_browser.lock node map/dev/test/shader-patches.cjs --prove
```

| 選項 | 故意破壞的內容與預期結果 |
| --- | --- |
| --break-module | 加入未登記的 new_patch.mjs，列出該檔全部未命中的位置 |
| --break-cross | 呼叫端只傳入片段原文，被匯入函式沒有 GLSL 關鍵字。改找 NEVER_CROSS，抓到 external_patch.mjs:1:39 |
| --break-helper | 地形經兩層函式傳參，再經宣告與賦值兩層別名。將 common 改找 NEVER_PRESENT，抓到 index.html:1057:71 |
| --break-plain | 同一個 s.replace('fragmentShader','片段') 接一般文字時通過，改傳著色器後抓到 surfaces.mjs:597:29 |
| --break-gl | 僅在深度、無斜率、八貼圖路徑插入 badDepth、badSlope、badTexture，五檔逐一確認編譯失敗 |

工作樹用 git ls-files 掃描 map/ 的正式 JS、MJS、CJS，包含未忽略的新檔。指定版本用 git ls-tree。排除測試、開發工具和第三方解碼器，戰鬥原文完整注入頁面時只計一次。以上故障座標是記憶體注入後的位置。掃描依替換前的字串來源判斷，跨相對路徑的靜態匯入追蹤具名、預設與命名空間呼叫，反覆追蹤參數、回傳值和別名直到沒有新標記。頁面支援同一段腳本內的直接具名呼叫，水面另有動態載入接線。其他動態派發仍需人工確認。新增貼補若未被案例跑到會報錯，需補對應材質案例。

## 歷史回歸

以下是前版 47 組案例的原始紀錄。新版 --verify 也核對兩條地形退路，7b211b73 與 fb504ea4 分別耗時 9.42、8.81 秒。


Node.js 24.22.3、Playwright 1.62.1、無頭 Chromium 156。低、中、高、超高、極限各 47 組，逐組檢查頂點、片段編譯與程式連結。雙版本驗證共 16.61 秒。

| 提交 | 命中位置 | 程式成功 | 嚴格檢查 | 耗時 |
| --- | ---: | ---: | --- | ---: |
| 7b211b73 | 205/207 | 235/235 | 兩條失配，結束碼 1 | 8.09 秒 |
| fb504ea4 | 200/207 | 232/235 | 七條失配，結束碼 1 | 7.95 秒 |

兩版在高、超高、極限都會走到下列兩條失配。基準版可以編譯，這兩段效果仍未插入。嚴格檢查沒有豁免。

- 水面在 `dev/render/surfaces.mjs:50` 找 `float a=mix(.42`，基準頁 `index.html:1327` 是 `float a=min(.97`。
- 岩面在 `dev/render/surfaces.mjs:326` 找 `c=mix(c,rk,vAw.y);`，基準頁 `index.html:1109` 是 `c=mix(c,rk,rkW);`。

fb504ea4 另有 `surfaces.mjs` 第 295、320、321、325、327 行失配。第 295 行沒插入宣告，三檔地形的片段著色器都出現 edge83、path83、veins83、grain83 未宣告，連結失敗。低、中兩檔均成功。雙版本驗證只核對這兩份歷史結果，日常檢查請用第一條指令。

## 盤點

以 7b211b73 的 map/ 為根。22 個正式檔案共 207 個呼叫位置、209 條比對。同列重複行號代表不同位置，錯誤會附欄號。daynight.mjs 第 78 行迴圈按第 58 至 60 行三個目標分列。dev/combat/combat.js 第 1444 行已注入 index.html 第 5099 行，只算一次。

| 檔案 | 條數 | 行號 |
| --- | ---: | --- |
| `index.html` | 48 | 1057、1057、1060、1064、1120、1120、1121、1121、1177、1178、1410、1609、1609、1610、1610、1920、1921、1935、2602、2622、2625、2641、2641、2642、2642、3030、3030、3031、3031、3031、5099、7547、7547、7548、7548、7555、7556、7565、7566、7567、7904、7904、7905、7905、8013、8018、8712、8891 |
| `dev/render/look.mjs` | 29 | 31、35、36、40、41、43、46、48、54、57、64、68、70、74、75、75、80、82、124、156、170、183、193、194、199、213、225、242、446 |
| `dev/render/surfaces.mjs` | 38 | 50、80、108、137、144、155、165、198、295、320、321、322、323、324、325、326、327、329、391、403、404、405、406、444、466、474、531、546、555、561、567、573、579、583、585、586、594、612 |
| `dev/render/river_mirror.mjs` | 11 | 131、132、140、148、149、155、156、189、190、194、195 |
| `dev/render/meadow.mjs` | 6 | 212、213、214、215、217、217 |
| `dev/render/ivy.mjs` | 6 | 82、83、84、85、87、87 |
| `dev/render/leaves.mjs` | 9 | 145、146、151、152、154、155、155、164、164 |
| `dev/render/landscape.mjs` | 2 | 115、115 |
| `dev/render/impostor.mjs` | 2 | 97、104 |
| `dev/render/waterfall.mjs` | 1 | 211 |
| `dev/render/daynight.mjs` | 7 | 58、59、60、96、97、109、110 |
| `dev/render/detail.mjs` | 3 | 45、54、58 |
| `dev/render/cliff.mjs` | 6 | 222、224、247、257、272、279 |
| `dev/render/character_look.mjs` | 2 | 91、97 |
| `dev/render/weather_fx.mjs` | 9 | 353、366、370、371、375、382、392、394、399 |
| `dev/game/cloak_shapes.mjs` | 1 | 152 |
| `dev/game/cloak_wear.mjs` | 2 | 163、175 |
| `dev/game/cosmetic_wear.mjs` | 2 | 62、64 |
| `cc/cc.js` | 12 | 165、165、166、166、334、334、335、336、337、359、389、390 |
| `cc/f1/f1sway.js` | 5 | 106、108、113、148、148 |
| `mp/avatar_parts.mjs` | 6 | 258、258、259、260、261、283 |
| `mp/avatar_runtime.mjs` | 2 | 106、113 |

## 涵蓋範圍

測試從正式頁面和模組抽出回呼，依序執行 replace、replaceAll 和 split/join，並以 three r128 實際展開完整著色器。look 的霧、地平線、手動編碼、三向貼圖會套到多種材質，只有目標材質須命中。任何整輪未命中的位置也會失敗。

以代表材質、替代貼圖和骨架測試光影 C 的各檔程式，額外觸發保留的 uPP 樹冠分支。沒有載入模型、繪製全場景或測量實體顯示卡。調整頁面回呼順序時，需同步核對材質案例。
