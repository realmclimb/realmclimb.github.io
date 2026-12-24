# 碰撞複驗

基準為 `claude/v0192-col` 的 `47d96111`。請在待測版保留本目錄、正式模型、`dev/test/audit` 和 `dev/tools/collide`。從專案根目錄執行，使用 Node.js 24 和 three 0.128.0。若已有可載入的 `three/build/three.js`，可略過安裝。

```sh
cd map
node -p "require('three/build/three.js').REVISION"  # 應為 128
node dev/test/collide_audit/cliff.mjs > /tmp/cliff.csv
node dev/test/collide_audit/cliff.mjs --failed > /tmp/recheck.csv
node dev/test/collide_audit/replay.mjs
node dev/test/collide_audit/replay.mjs 攀繩上木架二
```

若缺 three，可在同一個 shell 使用暫存目錄安裝。

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-save --ignore-scripts three@0.128.0
export NODE_PATH="$deps/node_modules"
```

## 崖緣

- `starts.json` 固定保存 10,344 筆 [X, Y, 腳高]。來源是上輪半公尺實走網格，範圍 X 262～820、Y 820～975，旗標為零、坡度不超過 1.15、腳高距地面不超過 5 公分、站位未阻擋。腳下 3 公尺至腳上 2 公尺內距惠斯崖不到 2 公尺，起點穿入不超過 8 公分。修後不重新篩選，避免漏掉新封住的位置。
- 每點從 +X 往 +Y 依序走 10°、30° 到 350°。每秒 60 格，每格 0.084 公尺，最多 32 格。執行正式 walkSlide 和 step 的重力、落地、陡坡下滑。清空移動居民，排除音畫，預設沿用原審查的陸地重力，不切換游泳。另加 `--swim` 可開啟水陸判斷，仍然使用相同水平步長。
- 量腳上 0.62～1.70 公尺、半徑 0.35 公尺與惠斯崖網格的水平重疊。嚴格大於 8 公分就記下該方向第一個超標格，不取全程最大值。35 公分表示角色中心碰到三角面，為量尺上限。
- `failed-47d96111.csv` 是原審查的 922 筆，涉及 429 個起點。前三欄是起點 X、Y、腳高，接著是角度、格號（從 1 開始）、超標當格 X、Y、腳高、穿入公分。新結果寫入標準輸出，統計寫入標準錯誤。只跑 `--failed` 不會偵測其他方向的新增問題。請勿將輸出導向基準檔。
- `physics.mjs` 只在載入離線工具時公開當前 index.html 的移動函式。若正式重力區段或測試載入器改名，請重新核對擷取範圍。這不是完整客戶端回放。

## 木架與城內

`replay.mjs` 可用地名部分字串篩選，預設跑全部。各案例輸入 44 格，再放開 35 格。每行 JSON 的 peak 為前 44 格最深處，rest 是放開後的位置。walkExitM 與 jumpExitM 分別從同一落點向 24 個方向走或跳走 90 格，取最遠水平位移（公尺）。這只測直線脫困。

基準的攀繩上木架二跳走、民居一跑跳都是 35 公分，落地後 24 方向步行位移皆為零。攀繩下木架為對照。修完應同時看穿入深度與脫困距離。
