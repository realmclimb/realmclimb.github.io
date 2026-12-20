# v0.14 晴天同鏡位比對

基準為 4f8749b。Chromium 軟體 WebGL，960 × 540，中潮，鏡距 6。使用 T204 十站，關閉動態降檔。每站的超高與極致各自只畫一次 3D 場景，同一份顏色、深度、雲影與光場依序跑舊後製、直出、新後製。高檔是另一趟同鏡位，角色、雲與草可能不同。點圖看大圖。每組表格下方為高檔同鏡位。

## 灰霧來源

碼頭看石牆和斜坡，密林看背光樹冠，溪岸看水面和左岸草地。舊版在場景已有陰影的前提下，再從低解析光場加一層冷影，接著補藍色天光、壓低飽和度，極致還有一次偏冷分色。碼頭舊後製比關閉最後後製的同幀畫面平均多 12.1 階藍、少 6.4 階紅。新版的紅綠藍平均為 114、95、81，較接近直出的 111、92、77。

另跑一趟極致，逐次只停用一組舊後製。表中是任一 RGB 通道相差至少 8/255 的像素佔比，取自轉 WebP 前的 PNG。這是影響範圍，各組重疊，不能相加或解讀成畫質分數。

|鏡位|日光及雲影二次調整|分色|深度 AO|天光和反射補光|光暈|光束|
|---|---:|---:|---:|---:|---:|---:|
|[碼頭](inland.json)|73.8%|73.6%|6.5%|31.4%|1.5%|20.2%|
|[密林](grove.json)|60.8%|65.1%|7.8%|12.0%|0.4%|24.6%|
|[溪岸](creek.json)|72.9%|77.1%|4.2%|1.8%|0.8%|0.0%|

- 超高與極致改用深度吻合度抑制背景雲影滲到近景，減少冷染，將深度 AO 最多壓暗 36% 改為 18%，降低零碎深度差的權重。極致以亮度曲線取代第二次冷暖染色，保留反射補光、光束和光暈，調低藍光及近景泛白。未增加取樣或新渲染通道。
- 高檔沒有最後這層後製。比較溪岸倒影、密林灌木和信號柱遠景時，極致仍保留原本較密的草木、遠距精模、雲層與水面反射。三檔各自走測，跨檔的雲影與角色時刻有差異。
- 直出已含地形貼圖、材質濾鏡、原生投影與距離霧。同幀只替換最後後製即可減輕偏灰，因此未改動這些共用設定。沒有對所有天氣或螢幕做主觀驗收。

從 map/ 執行 `AUDIT_MESA=1 python dev/test/perf/clarity.py dev/docs/clarity 4f8749b`。逐項拆解用 `CLARITY_PROBE=1 AUDIT_MESA=1 python dev/test/perf/clarity.py dev/docs/clarity 4f8749b inland grove creek`。舊提交需在本機 Git 歷史中。

## 西門

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![spawn ultra before](spawn-ultra-before.webp)](spawn-ultra-before.webp)|[![spawn ultra raw](spawn-ultra-raw.webp)](spawn-ultra-raw.webp)|[![spawn ultra after](spawn-ultra-after.webp)](spawn-ultra-after.webp)|
|極致|[![spawn extreme before](spawn-extreme-before.webp)](spawn-extreme-before.webp)|[![spawn extreme raw](spawn-extreme-raw.webp)](spawn-extreme-raw.webp)|[![spawn extreme after](spawn-extreme-after.webp)](spawn-extreme-after.webp)|

[![高檔同鏡位](spawn-high.webp)](spawn-high.webp)

## 主街

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![town ultra before](town-ultra-before.webp)](town-ultra-before.webp)|[![town ultra raw](town-ultra-raw.webp)](town-ultra-raw.webp)|[![town ultra after](town-ultra-after.webp)](town-ultra-after.webp)|
|極致|[![town extreme before](town-extreme-before.webp)](town-extreme-before.webp)|[![town extreme raw](town-extreme-raw.webp)](town-extreme-raw.webp)|[![town extreme after](town-extreme-after.webp)](town-extreme-after.webp)|

[![高檔同鏡位](town-high.webp)](town-high.webp)

## 市集

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![market ultra before](market-ultra-before.webp)](market-ultra-before.webp)|[![market ultra raw](market-ultra-raw.webp)](market-ultra-raw.webp)|[![market ultra after](market-ultra-after.webp)](market-ultra-after.webp)|
|極致|[![market extreme before](market-extreme-before.webp)](market-extreme-before.webp)|[![market extreme raw](market-extreme-raw.webp)](market-extreme-raw.webp)|[![market extreme after](market-extreme-after.webp)](market-extreme-after.webp)|

[![高檔同鏡位](market-high.webp)](market-high.webp)

## 碼頭望城

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![inland ultra before](inland-ultra-before.webp)](inland-ultra-before.webp)|[![inland ultra raw](inland-ultra-raw.webp)](inland-ultra-raw.webp)|[![inland ultra after](inland-ultra-after.webp)](inland-ultra-after.webp)|
|極致|[![inland extreme before](inland-extreme-before.webp)](inland-extreme-before.webp)|[![inland extreme raw](inland-extreme-raw.webp)](inland-extreme-raw.webp)|[![inland extreme after](inland-extreme-after.webp)](inland-extreme-after.webp)|

[![高檔同鏡位](inland-high.webp)](inland-high.webp)

## 信號柱

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![signal ultra before](signal-ultra-before.webp)](signal-ultra-before.webp)|[![signal ultra raw](signal-ultra-raw.webp)](signal-ultra-raw.webp)|[![signal ultra after](signal-ultra-after.webp)](signal-ultra-after.webp)|
|極致|[![signal extreme before](signal-extreme-before.webp)](signal-extreme-before.webp)|[![signal extreme raw](signal-extreme-raw.webp)](signal-extreme-raw.webp)|[![signal extreme after](signal-extreme-after.webp)](signal-extreme-after.webp)|

[![高檔同鏡位](signal-high.webp)](signal-high.webp)

## 密林

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![grove ultra before](grove-ultra-before.webp)](grove-ultra-before.webp)|[![grove ultra raw](grove-ultra-raw.webp)](grove-ultra-raw.webp)|[![grove ultra after](grove-ultra-after.webp)](grove-ultra-after.webp)|
|極致|[![grove extreme before](grove-extreme-before.webp)](grove-extreme-before.webp)|[![grove extreme raw](grove-extreme-raw.webp)](grove-extreme-raw.webp)|[![grove extreme after](grove-extreme-after.webp)](grove-extreme-after.webp)|

[![高檔同鏡位](grove-high.webp)](grove-high.webp)

## 薩洛坡

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![salo ultra before](salo-ultra-before.webp)](salo-ultra-before.webp)|[![salo ultra raw](salo-ultra-raw.webp)](salo-ultra-raw.webp)|[![salo ultra after](salo-ultra-after.webp)](salo-ultra-after.webp)|
|極致|[![salo extreme before](salo-extreme-before.webp)](salo-extreme-before.webp)|[![salo extreme raw](salo-extreme-raw.webp)](salo-extreme-raw.webp)|[![salo extreme after](salo-extreme-after.webp)](salo-extreme-after.webp)|

[![高檔同鏡位](salo-high.webp)](salo-high.webp)

## 牧場

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![farm ultra before](farm-ultra-before.webp)](farm-ultra-before.webp)|[![farm ultra raw](farm-ultra-raw.webp)](farm-ultra-raw.webp)|[![farm ultra after](farm-ultra-after.webp)](farm-ultra-after.webp)|
|極致|[![farm extreme before](farm-extreme-before.webp)](farm-extreme-before.webp)|[![farm extreme raw](farm-extreme-raw.webp)](farm-extreme-raw.webp)|[![farm extreme after](farm-extreme-after.webp)](farm-extreme-after.webp)|

[![高檔同鏡位](farm-high.webp)](farm-high.webp)

## 溪岸

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![creek ultra before](creek-ultra-before.webp)](creek-ultra-before.webp)|[![creek ultra raw](creek-ultra-raw.webp)](creek-ultra-raw.webp)|[![creek ultra after](creek-ultra-after.webp)](creek-ultra-after.webp)|
|極致|[![creek extreme before](creek-extreme-before.webp)](creek-extreme-before.webp)|[![creek extreme raw](creek-extreme-raw.webp)](creek-extreme-raw.webp)|[![creek extreme after](creek-extreme-after.webp)](creek-extreme-after.webp)|

[![高檔同鏡位](creek-high.webp)](creek-high.webp)

## 環道

|畫質|舊版|關閉最後後製|新版|
|---|---|---|---|
|超高|[![road ultra before](road-ultra-before.webp)](road-ultra-before.webp)|[![road ultra raw](road-ultra-raw.webp)](road-ultra-raw.webp)|[![road ultra after](road-ultra-after.webp)](road-ultra-after.webp)|
|極致|[![road extreme before](road-extreme-before.webp)](road-extreme-before.webp)|[![road extreme raw](road-extreme-raw.webp)](road-extreme-raw.webp)|[![road extreme after](road-extreme-after.webp)](road-extreme-after.webp)|

[![高檔同鏡位](road-high.webp)](road-high.webp)

