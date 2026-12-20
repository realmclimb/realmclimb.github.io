# T188c ｜ 梅朵原暴雨與迷斯林近葉

左右點開可看無損原圖。兩站皆用 PC 1024 × 576、遊戲內相機、中潮，擷取 3D 畫布以免 HUD 擋住地形。沿用 T188b 站位，重新在 0e740b2 拍基準。兩次的相機座標相同，雨滴、雲影和風吹草葉的相位會有差異。

## 梅朵原入口朝北，暴雨

|畫質|0e740b2|T188c|
|---|---|---|
|高|[![high before](before-high-entry.webp)](before-high-entry.webp)|[![high final](final-high-entry.webp)](final-high-entry.webp)|
|超高|[![ultra before](before-ultra-entry.webp)](before-ultra-entry.webp)|[![ultra final](final-ultra-entry.webp)](final-ultra-entry.webp)|
|極致|[![extreme before](before-extreme-entry.webp)](before-extreme-entry.webp)|[![extreme final](final-extreme-entry.webp)](final-extreme-entry.webp)|
|低|[![low before](before-low-entry.webp)](before-low-entry.webp)|[![low final](final-low-entry.webp)](final-low-entry.webp)|
|中|[![mid before](before-mid-entry.webp)](before-mid-entry.webp)|[![mid final](final-mid-entry.webp)](final-mid-entry.webp)|

**白帶是前方山坡的輪廓。** 高畫質沒有超高的後製雨幕，也能重現。依序看下圖的原畫面、關雲帶、關外圍地面、把場景霧密度設為零。前兩次排除都留下白色山坡，最後一次同樣輪廓變成深色岩坡。另一次隱藏主地形時該輪廓消失。雨絲、地霧與深度排序都不需要改。

![原圖與逐層排除](storm-layers.webp)

暴雨把霧密度乘上 2.62。以高畫質為例，250 m 深度的指數霧係數約 0.998，原本幾乎只剩亮霧色。後方 MTN 山群卻用獨立的 `fogK`，山峰比前坡更清楚。`dev/render/look.mjs` 現在沿視線仰角調整谷底到山脊的散射色，近坡留下受光紋理，遠山根部接相同的霧，峰頂逐漸透出。隨降雨強度混合，不改全場霧距，晴天不套雨色。真正的前坡仍會遮住後山。

## 迷斯林，晴天逆光

|畫質|0e740b2|T188c|
|---|---|---|
|高|[![high before](before-high-grove.webp)](before-high-grove.webp)|[![high final](final-high-grove.webp)](final-high-grove.webp)|
|超高|[![ultra before](before-ultra-grove.webp)](before-ultra-grove.webp)|[![ultra final](final-ultra-grove.webp)](final-ultra-grove.webp)|
|極致|[![extreme before](before-extreme-grove.webp)](before-extreme-grove.webp)|[![extreme final](final-extreme-grove.webp)](final-extreme-grove.webp)|
|低|[![low before](before-low-grove.webp)](before-low-grove.webp)|[![low final](final-low-grove.webp)](final-low-grove.webp)|
|中|[![mid before](before-mid-grove.webp)](before-mid-grove.webp)|[![mid final](final-mid-grove.webp)](final-mid-grove.webp)|

**近景發灰的主因是光束和天空補光，分色再抬高黑位。** 極致晴天在 10 m 的普通霧混合權重約 0.033%。另外用舊版極致的同一張色彩、深度與光場，逐次只拿掉最後合成的一項。以下是獨立診斷幀，左側林區取 x ∈ [10,456)、y ∈ [110,359) 的顯示亮度，範圍 0 到 255。各項互相影響，差值不可相加。

|由上而下|平均亮度|第 10 百分位|
|---|---:|---:|
|原圖|74.7|48.8|
|無漫反射補光|58.2|36.0|
|無分色暗部偏移|68.0|41.0|
|無泛光|74.6|48.8|
|無光束|56.7|39.9|

![同一幀逐項拿掉合成效果](woods-layers.webp)

`dev/render/finish.mjs` 讓超高、極致的光束由 7 到 34 m 漸入，取代原來的 1 到 9 m。極致再依接收面亮度控制天空與環境反光，分色在黑色歸零，保留背光層次。未降低泛光，也沒有改動高畫質的分色。

## 原尺寸近葉，左舊右新

原本 `index.html` 的 `cvMat` 在 0.8 到 2.5 m 依螢幕座標挖掉像素，連不透明葉面都會露出背景。改成鏡頭離植株原點 1.22 m 以內才整株平滑收向根部，0.24 m 內完全收起。保留主角讓位和遠距離 LOD 淡出。這是視覺處理，碰撞不變。

高

![高近葉](high-leaf.png)

超高

![超高近葉](ultra-leaf.png)

極致

![極致近葉](extreme-leaf.png)

## 固定鏡位檢查

左坡取 x ∈ [35,166)、y ∈ [84,105) 的平均顯示亮度。林內 P10 的區域同上。葉面取 x ∈ [447,530)、y ∈ [435,509)，用舊版螢幕遮罩小於 0.2 與大於 0.8 的像素分兩組，量平均亮度差的絕對值。值越小表示亮暗越不跟著舊網點排列。這三項是固定場景的回歸警戒，無法代替看圖。

|畫質|暴雨左坡|林內 P10|葉面網點亮度差|
|---|---:|---:|---:|
|低|178.4 → 99.4|30.1 → 30.1|11.2 → 0.5|
|中|167.2 → 99.1|29.8 → 29.9|13.3 → 0.1|
|高|182.8 → 97.7|25.7 → 25.7|13.2 → 0.8|
|超高|154.7 → 102.3|28.2 → 21.4|12.4 → 0.3|
|極致|152.0 → 103.2|48.0 → 20.0|13.1 → 0.1|

在 `map/` 執行。拍圖沿用 smoke 的本機環境，分析另需 Pillow 與 NumPy。第一站 (470,243)，朝向 −22°、距離 7、俯仰 0.19。第二站 (230,690)，朝向 232°、距離 6、俯仰 −0.18。

```sh
AUDIT_MESA=1 LP_NUM_THREADS=3 python3 dev/test/perf/t188c.py /tmp/t188c
python3 dev/test/perf/t188c_check.py /tmp/t188c
python3 dev/test/perf/t188c_check.py dev/docs/t188/c
```

Chromium 軟體 WebGL，每版 10 張實景。等高模載入、避開閃電，定位期間略過繪製，取樣幀走完整 3D 渲染。兩版 WebGL 錯誤及高模失敗皆為 0。文件用無損 WebP，轉檔後逐像素比對 RGB。此測試不量 GPU 幀率或移動時的閃爍，實卡仍請用 [F8 量測](../b/README.md)。
