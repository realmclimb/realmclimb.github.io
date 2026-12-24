# 普通鱷魚第一階段

從 map/ 執行。NODE_PATH 需含 three@0.128.0 與 playwright，另需 Chromium、ffmpeg。輸出目錄用新的空目錄，避免覆蓋舊片。

```sh
node dev/test/croc/check.mjs
python dev/combat/inject.py --check
out=$(mktemp -d)
flock /tmp/rc_browser.lock node dev/test/croc/render.cjs "$out"
flock /tmp/rc_browser.lock node dev/test/croc/render.cjs "$out" film
```

## 驗證範圍

以 60 Hz 抽樣四足蒙皮，支撐期單點單格最大水平位移如下。舊版以 e30c38c2 原片和相同路徑重播。新動作沒有舊片可比。

|情境|原片 mm|新動作 mm|
|---|---:|---:|
|待機|0.07|0|
|步行 0.4315 m/s|18.00|1.69|
|原地轉|15.38|0|
|10% 坡 0.6 m/s|31.38|6.95|

16 組均低於 10 mm，未測到反折。急轉反向的關節單格最大轉角 34.11°。出入水岸坡最低腳底低於地面 1.87 mm。測試只涵蓋指定速度、坡面與更新頻率。

## 模型判讀與接線

測試台用正式模型與極致材質、模擬日夜光和簡化水面。24、15、10.8 m 同框可由低身長尾分辨灰狼、普通鱷魚與沼背獸。夜間遠景鱷魚腹部與地面對比較低。1.64 m 張口可見嘴角拉伸、口腔內緣稜角。現有模型足供普通敵人使用。未在正式地圖或實體顯示卡驗看。

正式頁保留原出生點與遊走，尚未登記戰鬥數值。測試由 mobPose 傳入 wind、strike、recover、stag、dead，片中衝咬位移 4 m 僅供展示。croc_lunge 三段各 0.8、0.35、0.9 秒，croc_snap 各 0.5、0.2、0.7 秒。未接索敵、命中或傷害。
