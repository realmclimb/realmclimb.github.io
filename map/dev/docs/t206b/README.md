# T206b　西門、萊特岬與牧場

基準為 claude-wx 的 9e713b8。製作人的 4060 Ti 上，超高出生點從 92.8 到 100 fps 要省 0.78 ms，極致信號柱從 72.5 到 75 要省 0.46 ms。下列是 PC Chromium 軟體 WebGL 同幀量到的提交量。實卡能否達標，仍要在預覽站重跑。

## 提交量與畫面

晴天 1920×1080，沿用 T204 鏡位。先等串流穩定，再於同一 JS 工作固定時間、動畫和水面，用基準、開啟、還原三次繪製逐像素對照。主畫面採用 T204 的 renderer.info 終值，另計陰影通道。NPC 和野獸位置會讓不同次進場的數字略有差別。

|鏡位|主畫面繪製次數|主畫面三角形|陰影三角形|不同 RGB 像素|
|---|---:|---:|---:|---:|
|超高出生點|189 → 158|7,111,075 → 6,890,084|2,142,924 → 1,964,933|0|
|超高碼頭望城|178 → 178|11,386,033 → 11,177,437|2,231,335 → 2,231,335|0|
|超高信號柱|195 → 181|8,404,646 → 7,660,493|4,648,153 → 1,114,820|0|
|極致信號柱|202 → 188|16,104,075 → 15,978,082|4,150,649 → 2,431,609|0|

|鏡位|基準|開啟|
|---|---|---|
|超高出生點|![原出生點](ultra-spawn-before.webp)|![新出生點](ultra-spawn-after.webp)|
|超高碼頭望城|![原碼頭](ultra-inland-before.webp)|![新碼頭](ultra-inland-after.webp)|
|超高信號柱|![原超高](ultra-signal-before.webp)|![新超高](ultra-signal-after.webp)|
|極致信號柱|![原極致](extreme-signal-before.webp)|![新極致](extreme-signal-after.webp)|

圖檔是供檢視的 WebP，差異以原始 PNG 計算。從 map/ 執行 `python3 dev/test/perf/t206b.py /tmp/t206b` 可重跑。

## 成本來源

- 出生點獨立清點到 22 筆野獸蒙皮網格，包括主鏡頭後方的野獸。原本 prepModel 關閉一般視錐剔除，以免使用站姿包圍球錯裁動畫。不同 NPC 有獨立姿勢與骨骼貼圖，直接合批會改寫整套動畫提交。本次在送畫前按當前姿勢剔除，保留動畫、AI、陰影、任務及感知。
- skin_visibility.mjs 依每個頂點的非零權重預建各骨的局部盒，使用渲染器當幀骨矩陣計算聯集。非負且總和為一的蒙皮插值落在聯集的外接盒內。主鏡頭再檢查 T206 城牆遮擋，太陽只檢查自己的視錐。異常權重、形變目標、位移貼圖和自訂著色器保守放行。
- 超高與極致共用近灌木及石楠視錐剔除。兩批靜態深度共用同一次複製，任何一批換位置、換數量或換面向都會失效。裁切範圍超過 T206 原有的 419 萬像素預算時，只留灌木快取。動態投影照常重畫，行走或轉鏡頭使光源矩陣變動時不能套用靜止收益。
- 超高補上建築視錐盒測和天空延後繪製。兩檔超過五萬頂點的精模若整批沒有 LOD 交接，使用既有免 discard 路徑。碼頭面數只降約 1.8%，主要成本仍是民居與樹木，沒有理由降低碼頭近景細節。

## 牧場


以 T206 的 Chromium User Timing 記號對齊 d.frame 前後的牆鐘時間與主執行緒 CPU 時間。在原版極致牧場隔離提交測試，保留角色、更新、上傳和送畫程序，略過實際光柵化。五輪各 240 幀，最慢依序 15.5、96.2、8.4、19.4、29.1 ms。[超過 20 ms 的原始分項](farm-peaks.json)

|第二輪，幀號從 0 起|總 ms|更新|主場景|讀回等待|d.frame 執行緒 CPU|
|---|---:|---:|---:|---:|---:|
|226|41.1|7.4|9.4|20.7|18.8|
|227|96.2|63.0|20.5|6.1|86.9|

這兩幀都是 75 次繪製、11 次浮點上傳、4 次緩衝區更新，沒有小地圖重繪、一般貼圖上傳、新著色器編譯或起始於該幀且超過 1 ms 的 V8 GC。兩幀的耗時分布不同，不能把 46.4 ms 只憑長度歸到同一原因。實卡原始樣本缺少逐幀分項，需保留重現時的 Chrome Performance 記錄。

改後再開 500 µs CPU 取樣與 User Timing，留在同一牧場鏡位跑 8 × 240 幀提交隔離。每輪最慢為 13.9、15.9、14.2、13.8、9.7、11.8、13.1、13.5 ms，未重現 ≥20 ms。兩次測試的系統負載與取樣方式不同，不能據此判定長幀已修復。另做[正常送畫五幀](farm-mesa.json)，每幀 65 次繪製，無新增編譯與一般貼圖上傳。軟體繪圖單幀 7.3～8.0 秒，大部分在讀回等待，無法換算實卡時間。

[逐輪摘要](farm-summary.json) 中的 CPU 隔離採用 T206 探針相同的空繪製方式，站號 7。原始長幀仍待實卡同場標記，這次未針對推測改動更新頻率、AI 或遊戲行為。

## 實卡複測

使用 1920×1080、100% 縮放、同一瀏覽器設定檔與預覽站。依次開 `?go&mp=0&bench=1080&wx=clear&q=ultra` 和 `?go&mp=0&bench=1080&wx=clear&q=extreme`。進場後執行，無需 RAF。

```js
window.tour=await import('./dev/render/tour204.mjs?v=206b')
void tour.run().then(console.table).catch(console.error)
```

若需要分離桌面負載和分頁差異，可在同頁跑 A/B/A。出生點用 0、碼頭 3、信號柱 4。跑前先存好十站結果。

```js
window.first206b=structuredClone(__t204.results)
window.pair206b=[]
void (async i=>{
  const flags=__dbg.scene.userData
  try{
    for(const before of [true,false,true]){
      flags.before206b=before
      await tour.run({from:i,count:1})
      const {id,avgMs,fps,p99Ms,maxMs,triangles,calls}=__t204.results[i]
      pair206b.push({id,before,avgMs,fps,p99Ms,maxMs,triangles,calls})
    }
    console.table(pair206b)
  }finally{delete flags.before206b}
})(0).catch(console.error)
```

牧場單獨重跑時先開 Chrome Performance 錄製。在 Timings 找 `T206 farm #幀號`，核對 Main、GPU、GC。若只在整段巡檢出現，改用 `from:0,count:8` 重走前七站。診斷輪包括額外掛鉤，不與正式 FPS 混用。

```js
void tour.run({from:7,count:1,diagnose:true}).then(()=>{
  window.farm206b=__t204.results[7]
  console.table([...farm206b.rows].sort((a,b)=>b.ms-a.ms).slice(0,10))
}).catch(console.error)
```
