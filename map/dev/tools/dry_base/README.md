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
