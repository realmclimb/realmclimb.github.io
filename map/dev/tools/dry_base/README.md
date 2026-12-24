# 旱側牆基重建

使用 Blender 4.3、Node.js、NumPy 和 Pillow。在儲存庫根目錄執行下列命令。

```sh
node map/dev/docs/proc_audit/wall/source.cjs > /tmp/dry-source.json
python map/dev/tools/dry_base/bake.py /tmp/dry-source.json /tmp/dry-projection.png
for side in West South East North
do
  blender -b -t 2 --python-exit-code 1 -P map/dev/tools/dry_base/build.py -- "$side"
done
```

ground.json 依舊牆基順序保存中心 X、Y、長度、是否沿 Y、兩側高程。由原版非濕側非塔樓的 quayBase 取得，每段沿遞增軸等距取 25 點，另一軸先負後正偏移 1.36 m。以 soleGround(X−600,550−Y) 取實際三角地面高。地面改版時須重新取樣。

bake.py 將 WL1n 原磚面投影成 16 格圖集。build.py 各面以連續牆列為單位輸出近中遠三級，輪換石面、反轉、切角和明暗。頂排退入城牆，近模細分接地處並沿坡面上苔土色。每次更新模型須同步 model_versions.json、其 URL 版本及 DryStone.jpg 版本，再執行 `node --test map/dev/test/map/dry_base.test.mjs`。

## 超高與極致近模

在儲存庫根目錄用 Blender 4.3 重建。只改排列時可略過烘焙。拆分的原磚必須保持原分級的頂點、面數與接縫。

```sh
blender -b -t 3 --python-exit-code 1 -P map/dev/tools/dry_base/paint_west.py
for side in WestHD West1HD SouthHD South1HD NorthHD EastHD
do
  blender -b -t 3 --python-exit-code 1 -P map/dev/tools/dry_base/build.py -- "$side"
done
blender -b -t 3 --python-exit-code 1 -P map/dev/tools/dry_base/tower.py -- TowerHD
python3 -B map/dev/test/map/west_detail_test.py
node --test map/dev/test/map/dry_base.test.mjs
```

- `detail_ground.json` 的各列是格點 i、j、高度。由完整客戶端的 `__dbg.gridH(2.5*i,2.5*j)` 取得，涵蓋牆中心線兩側 3 公尺、塔心兩側 6 公尺，取樣範圍向外取整。地形變更時連同 ground.json 與 tower_ground.json 重新取樣。
- 高模沿用同一列的原磚邊界和隨機種子。Base、Detail 前半沿負座標側，後半沿正座標側。南面第二列的第一段內側整段埋在土下，無磚可替換。塔基依 dryTowerSites 排序，在同一檔內。
- 所有近模共用 DryWestHD 的色圖與法線。更新幾何或烘焙後同步 model_versions.json 內的 SHA-256 前 16 碼以及 index.html 中兩張圖與清單的網址版本前 10 碼。
- `dryDetail` 控制 5 公尺過渡帶。按每段中心量距，西門南側 10 至 15 公尺，其他牆 7 至 12 公尺，塔心 12 至 17 公尺。原磚退入灰縫芯，新磚按平滑曲線漸入。原近模保留投影，高模只接收陰影。走面與碰撞獨立。
- 測試按匯出檔的索引數計算三角形。所有原近模合計預留 50,000 面，另有最多 100,000 面高模。只讓尚未開始漸入的段落等待額度，避免切掉已可見的模型。
