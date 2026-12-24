# 三座旱側塔基

[碰撞交接](collision.csv) ｜ [機位](cameras.csv) ｜ [Blender 建模](../../../tools/dry_base/tower.py) ｜ [測試](../../../test/map/dry_base.test.mjs)

完整客戶端 `map/index.html?go&mp=0&q=extreme`，修前 `119586e3`，修後 `1770fa09`。Chromium 軟體 WebGL，晴天 12 時和 22 時，880 × 540。以內建 `__dbg.shot` 固定機位，直接擷取遊戲畫布。保留門柱、草與花的遮擋。部分無關道具載入逾時，未驗實體顯示卡。

## 碰撞與面數

|中心|最大半寬（公尺）|比原碰撞內縮（公分）|近|中|遠|
|---|---:|---:|---:|---:|---:|
|490,257|4.4129|0.71|2,852|980|148|
|490,233|4.4137|0.63|2,468|860|140|
|552,172|4.3884|3.16|488|206|82|
|合計|||5,808|2,046|370|

原本三盒共 36 面，淨增 5,772／2,010／334 面。每座依相機至塔基中心距離 40、115 公尺切換，每級一個網格。九個網格共用旱側石基材質與圖集。未改地表、走面、塔身、碼頭岸牆和碰撞。差額依各級最外緣計算，倒角與磚縫局部更內縮。原塔腳碰撞半寬 4.42 公尺，頂高 7.6 公尺，建議保留。

## 重建

在專案根目錄執行 `blender -b -t 2 --python-exit-code 1 -P map/dev/tools/dry_base/tower.py`。同目錄的 `tower_ground.json` 依塔位記錄每邊 65 個樣點，沿半寬 4.44 公尺從西南角逆時針，依 2.5 公尺地表網格的三角形插值。排距沿用牆基 59 公分，角磚兩翼交錯。南門塔地表高，僅東南角露出薄邊。

## 日夜對照

各列點圖開原尺寸。西門兩塔共用遠景，最遠一組超過 115 公尺。

### 西門北塔（490,257）

|機位|日修前|日修後|夜修前|夜修後|
|---|---|---|---|---|
|貼近 257T|[![貼近](old12257T.jpg)](old12257T.jpg)|[![貼近](new12257T.jpg)](new12257T.jpg)|[![貼近](old22257T.jpg)](old22257T.jpg)|[![貼近](new22257T.jpg)](new22257T.jpg)|
|俯看 257C|[![俯看](old12257C.jpg)](old12257C.jpg)|[![俯看](new12257C.jpg)](new12257C.jpg)|[![俯看](old22257C.jpg)](old22257C.jpg)|[![俯看](new22257C.jpg)](new22257C.jpg)|
|近看 257N|[![近看](old12257N.jpg)](old12257N.jpg)|[![近看](new12257N.jpg)](new12257N.jpg)|[![近看](old22257N.jpg)](old22257N.jpg)|[![近看](new22257N.jpg)](new22257N.jpg)|
|中景 257M|[![中景](old12257M.jpg)](old12257M.jpg)|[![中景](new12257M.jpg)](new12257M.jpg)|[![中景](old22257M.jpg)](old22257M.jpg)|[![中景](new22257M.jpg)](new22257M.jpg)|

### 西門南塔（490,233）

|機位|日修前|日修後|夜修前|夜修後|
|---|---|---|---|---|
|貼近 233T|[![貼近](old12233T.jpg)](old12233T.jpg)|[![貼近](new12233T.jpg)](new12233T.jpg)|[![貼近](old22233T.jpg)](old22233T.jpg)|[![貼近](new22233T.jpg)](new22233T.jpg)|
|俯看 233C|[![俯看](old12233C.jpg)](old12233C.jpg)|[![俯看](new12233C.jpg)](new12233C.jpg)|[![俯看](old22233C.jpg)](old22233C.jpg)|[![俯看](new22233C.jpg)](new22233C.jpg)|
|近看 233N|[![近看](old12233N.jpg)](old12233N.jpg)|[![近看](new12233N.jpg)](new12233N.jpg)|[![近看](old22233N.jpg)](old22233N.jpg)|[![近看](new22233N.jpg)](new22233N.jpg)|
|中景 233M|[![中景](old12233M.jpg)](old12233M.jpg)|[![中景](new12233M.jpg)](new12233M.jpg)|[![中景](old22233M.jpg)](old22233M.jpg)|[![中景](new22233M.jpg)](new22233M.jpg)|

### 南門東塔（552,172）

|機位|日修前|日修後|夜修前|夜修後|
|---|---|---|---|---|
|貼近 172T|[![貼近](old12172T.jpg)](old12172T.jpg)|[![貼近](new12172T.jpg)](new12172T.jpg)|[![貼近](old22172T.jpg)](old22172T.jpg)|[![貼近](new22172T.jpg)](new22172T.jpg)|
|俯看 172C|[![俯看](old12172C.jpg)](old12172C.jpg)|[![俯看](new12172C.jpg)](new12172C.jpg)|[![俯看](old22172C.jpg)](old22172C.jpg)|[![俯看](new22172C.jpg)](new22172C.jpg)|
|近看 172N|[![近看](old12172N.jpg)](old12172N.jpg)|[![近看](new12172N.jpg)](new12172N.jpg)|[![近看](old22172N.jpg)](old22172N.jpg)|[![近看](new22172N.jpg)](new22172N.jpg)|
|中景 172M|[![中景](old12172M.jpg)](old12172M.jpg)|[![中景](new12172M.jpg)](new12172M.jpg)|[![中景](old22172M.jpg)](old22172M.jpg)|[![中景](new22172M.jpg)](new22172M.jpg)|

### 西門全景

|機位|日修前|日修後|夜修前|夜修後|
|---|---|---|---|---|
|遠景 westF|[![遠景](old12westF.jpg)](old12westF.jpg)|[![遠景](new12westF.jpg)](new12westF.jpg)|[![遠景](old22westF.jpg)](old22westF.jpg)|[![遠景](new22westF.jpg)](new22westF.jpg)|
|遠模 westL|[![遠模](old12westL.jpg)](old12westL.jpg)|[![遠模](new12westL.jpg)](new12westL.jpg)|[![遠模](old22westL.jpg)](old22westL.jpg)|[![遠模](new22westL.jpg)](new22westL.jpg)|

### 南門全景

|機位|日修前|日修後|夜修前|夜修後|
|---|---|---|---|---|
|遠景 southF|[![遠景](old12southF.jpg)](old12southF.jpg)|[![遠景](new12southF.jpg)](new12southF.jpg)|[![遠景](old22southF.jpg)](old22southF.jpg)|[![遠景](new22southF.jpg)](new22southF.jpg)|
|遠模 southL|[![遠模](old12southL.jpg)](old12southL.jpg)|[![遠模](new12southL.jpg)](new12southL.jpg)|[![遠模](old22southL.jpg)](old22southL.jpg)|[![遠模](new22southL.jpg)](new22southL.jpg)|
