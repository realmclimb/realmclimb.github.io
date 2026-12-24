# 多人換手首跑例外

原版 369c34354 連跑 10 次，第 3、5、7 次各有一個相同例外，三次均在「A 再換成雙手劍」後、重整同步檢查完成前記錄。每輪 15 項同步檢查均通過。

## 原因與修正

多人註冊表 mp/mobsync.mjs 包含普通鱷魚 168、169，戰鬥區塊 packSize 卻只有狼、野豬、野鹿、岩羊和水豚。巡走轉頭時，mobBodyBlock 在比較距離前先對另一隻野獸呼叫 pairReach，即使鱷魚在遠處也會讀到空值。近距離 bodyGap 也會讀同一張表。

b6ec0c503 補上普通鱷魚的共享碰撞尺寸。以正式 3.4 公尺模型、各動作獨立重設 capMeasure、60 Hz 量測，前段最大 1.16998 公尺（衝咬），後段 0.27720 公尺（岸邊），向上取至 1.17／0.28 公尺。沿用共享半徑 0.6 公尺。未改主角碰撞、傷害、攻擊距離或武器同步。

[回歸測試](../test/croc/bank.mjs) 用正式同步註冊結果，讓狼轉頭掃到 80 公尺外的鱷魚。修前重現 pairReach 讀不到 f，直接測近距 bodyGap 也重現讀不到 b。修後逐隻檢查共享距離為有限值、雙向靠近會擋、重疊時能離開。碰撞、動作、多人同步等 62 項通過。

## 重播

[weapon_mp.py](../test/mp/weapon_mp.py) 每次重開 Chromium、模擬中繼與兩名模擬玩家。低畫質、晴天中午、單頁正式客戶端，沿用原首跑的模型篩選（m/ 只放行 /SW、cloak、index.json），略過配樂與場景繪製，使用本機稀疏資產。每輪連換四次並重整，記錄未截斷的 pageerror 堆疊。修正版另跑三輪，均 16/16，連換共 1158 格，頁面例外 0。

|版本|輪次|秒|連換取樣格數|同步通過|頁面例外|
|---|---:|---:|---:|---:|---:|
|修前|1|136|354|15/15|0|
|修前|2|135|293|15/15|0|
|修前|3|133|380|15/15|1|
|修前|4|127|375|15/15|0|
|修前|5|133|408|15/15|1|
|修前|6|130|385|15/15|0|
|修前|7|137|385|15/15|1|
|修前|8|130|397|15/15|0|
|修前|9|127|377|15/15|0|
|修前|10|127|391|15/15|0|
|修後|1|128|375|15/15|0|
|修後|2|136|396|15/15|0|
|修後|3|125|387|15/15|0|

## 完整堆疊

### 第 3 輪

```text
TypeError: Cannot read properties of undefined (reading 'f')
    at pairReach (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7703:20)
    at mobBodyBlock (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7720:13)
    at mobFree (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:5651:19)
    at stepMobs (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:9023:19)
    at frame (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13773:143)
    at loop (http://127.0.0.1:41103/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13797:72)
```

### 第 5 輪

```text
TypeError: Cannot read properties of undefined (reading 'f')
    at pairReach (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7703:20)
    at mobBodyBlock (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7720:13)
    at mobFree (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:5651:19)
    at stepMobs (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:9023:19)
    at frame (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13773:143)
    at loop (http://127.0.0.1:45289/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13797:72)
```

### 第 7 輪

```text
TypeError: Cannot read properties of undefined (reading 'f')
    at pairReach (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7703:20)
    at mobBodyBlock (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:7720:13)
    at mobFree (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:5651:19)
    at stepMobs (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:9023:19)
    at frame (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13773:143)
    at loop (http://127.0.0.1:42757/map/index.html?go&q=low&mp=1&nopos&wx=clear&gt=12&relay=ws://127.0.0.1:18813/room/realmclimb-08&sbfake=http://127.0.0.1:18813:13797:72)
```
