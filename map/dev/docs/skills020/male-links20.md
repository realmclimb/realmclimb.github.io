# 男角銜接複查 e7ae8b90

本機 60 格，技能切入與切出各取 16 格，無箭頭的基本動作看整段。依原始值判斷單格關節轉角大於 35°，武器軸穿越蒙皮長度大於零。武器相對角色的轉角附列，與關節上限分開。單手劍另列 v0.19.1 同案。

代碼中左為起手，右為接招。atk 普攻、roll 前滾、guard 格擋、heavy 重擊、hold 蓄力中、charge 蓄滿、cancel 普攻接翻滾、combo 三連。格號從該段 0 起算，角度、穿越長度、離柄距離可能出現在不同格。

|武器|測項|關節超過 35°|軸線穿越|兩者聯集|
|---|---:|---:|---:|---:|
|單手劍|155|57|0|57|
|雙手劍|75|32|8|38|
|法杖|65|12|0|12|
|弓|85|5|0|5|
|雙刀|45|9|0|9|

## 超標組合

|武器|動作|關節與格號|單格 °|舊版 °|武器 °|軸線穿越 mm 與格號|
|---|---|---|---:|---:|---:|---|
|單手劍|heavy → flurry|RightForeArm F20|96.149|96.15|148.484|—|
|單手劍|hold → flurry|RightForeArm F44|96.147|96.148|148.501|—|
|單手劍|atk → flurry|RightForeArm F20|96.146|96.148|148.48|—|
|單手劍|guard → flurry|RightForeArm F18|96.146|96.148|148.567|—|
|單手劍|roll → flurry|RightForeArm F21|96.146|96.147|148.479|—|
|單手劍|atk → dash|RightForeArm F24|91.107|91.107|66.269|—|
|單手劍|guard → dash|RightForeArm F22|91.107|91.107|48.08|—|
|單手劍|heavy → dash|RightForeArm F24|91.107|91.107|86.098|—|
|單手劍|hold → dash|RightForeArm F48|91.107|91.107|54.946|—|
|單手劍|roll → dash|RightForeArm F25|91.107|91.107|62.551|—|
|單手劍|atk → cleave|LeftForeArm F26|85.311|85.311|60.767|—|
|單手劍|guard → cleave|LeftForeArm F24|85.311|85.311|53.995|—|
|單手劍|heavy → cleave|LeftForeArm F26|85.311|85.311|67.824|—|
|單手劍|hold → cleave|LeftForeArm F50|85.311|85.311|53.957|—|
|單手劍|roll → cleave|LeftForeArm F27|85.311|85.311|64.685|—|
|單手劍|atk → pierce|RightHand F23|84.033|84.033|64.544|—|
|單手劍|guard → pierce|RightHand F21|84.033|84.033|44.762|—|
|單手劍|heavy → pierce|RightHand F23|84.033|84.033|81.394|—|
|單手劍|hold → pierce|RightHand F47|84.033|84.033|50.792|—|
|單手劍|roll → pierce|RightHand F24|84.033|84.033|65.093|—|
|單手劍|flurry → roll|LeftForeArm F4|72.362|56.143|32.137|—|
|單手劍|flurry → atk|LeftForeArm F7|70.926|40.005|53.001|—|
|單手劍|roll → wall|Hips F15|63.631|63.631|91.791|—|
|單手劍|flurry → hold|LeftForeArm F7|60.428|60.367|38.787|—|
|單手劍|roll → blink|LeftUpLeg F13|54.502|52.533|69.738|—|
|單手劍|blink → roll|RightUpLeg F0|48.691|49.807|50.638|—|
|單手劍|atk → missile|RightForeArm F21|45.761|45.761|43.257|—|
|單手劍|guard → missile|RightForeArm F19|45.761|45.761|43.172|—|
|單手劍|heavy → missile|RightForeArm F21|45.761|45.761|65.899|—|
|單手劍|hold → missile|RightForeArm F45|45.761|45.761|43.175|—|
|單手劍|roll → missile|RightForeArm F22|45.761|45.761|51.254|—|
|單手劍|atk → blade|RightHand F12|45.046|45.046|43.29|—|
|單手劍|atk → fire|RightHand F12|45.046|45.046|42.096|—|
|單手劍|atk → heal|RightHand F12|45.046|45.046|41.853|—|
|單手劍|atk → kick|RightHand F12|45.046|45.046|43.499|—|
|單手劍|atk → quake|RightHand F12|45.046|45.046|39.418|—|
|單手劍|atk → warcry|RightHand F12|45.046|45.046|45.143|—|
|單手劍|atk → wall|RightHand F12|44.8|44.8|60.92|—|
|單手劍|guard → quake|RightLeg F17|44.125|44.125|35.036|—|
|單手劍|heavy → quake|RightLeg F19|44.125|44.125|76.988|—|
|單手劍|hold → quake|RightLeg F43|44.125|44.125|44.848|—|
|單手劍|roll → quake|RightLeg F20|44.125|44.125|52.508|—|
|單手劍|guard → blade|RightForeArm F20|40.358|40.358|43.208|—|
|單手劍|heavy → blade|RightForeArm F22|40.358|40.358|66.174|—|
|單手劍|hold → blade|RightForeArm F46|40.358|40.358|43.209|—|
|單手劍|roll → blade|RightForeArm F23|40.358|40.358|59.123|—|
|單手劍|atk → blink|RightHand F12|37.688|37.689|46.868|—|
|單手劍|roll → warcry|LeftUpLeg F13|36.753|36.892|50.078|—|
|單手劍|cancel|RightHand F12|36.471|36.471|50.584|—|
|單手劍|roll → kick|LeftUpLeg F13|36.366|36.479|37.982|—|
|單手劍|roll → heal|LeftUpLeg F13|36.359|36.47|46.567|—|
|單手劍|roll → fire|LeftUpLeg F13|36.305|36.415|47.675|—|
|單手劍|atk → reap|RightHand F12|35.975|35.976|40.728|—|
|單手劍|guard → kick|RightLeg F19|35.856|35.856|19.242|—|
|單手劍|heavy → kick|RightLeg F21|35.856|35.856|66.141|—|
|單手劍|hold → kick|RightLeg F45|35.856|35.856|30.9|—|
|單手劍|heavy → blink|RightUpLeg F14|35.344|35.553|71.526|—|
|雙手劍|atk → gsLunge|LeftArm F16|32.398|—|23.367|139 F16 LeftUpLeg-LeftUpLeg|
|雙手劍|cancel|LeftForeArm F26|52.538|—|28.108|110 F40 RightLeg-RightLeg|
|雙手劍|roll → gsGuard|LeftUpLeg F13|28.906|—|32.128|99 F16 LeftUpLeg-LeftUpLeg|
|雙手劍|roll → gsLunge|RightUpLeg F15|31.432|—|44.115|79 F16 LeftUpLeg-LeftUpLeg|
|雙手劍|guard → gsGuard|LeftArm F12|21.706|—|30.786|57 F12 LeftUpLeg-LeftUpLeg|
|雙手劍|roll → gsWave|LeftUpLeg F13|29.019|—|33.716|20 F14 LeftLeg-LeftLeg|
|雙手劍|guard → gsWave|LeftArm F12|22.703|—|16.438|18 F12 LeftUpLeg-LeftUpLeg|
|雙手劍|atk → gsSever|LeftForeArm F16|42.725|—|20.51|2 F14 LeftUpLeg-LeftUpLeg|
|雙手劍|gsGuard → guard|LeftArm F3|139.433|—|34.473|—|
|雙手劍|gsSweep → guard|LeftArm F5|96.266|—|30.025|—|
|雙手劍|gsSweep → roll|LeftArm F0|70.678|—|26.718|—|
|雙手劍|gsSweep → heavy|RightArm F5|70.042|—|33.897|—|
|雙手劍|gsSever → heavy|RightArm F4|68.761|—|30.354|—|
|雙手劍|gsSever → hold|RightArm F4|67.511|—|15.185|—|
|雙手劍|gsSweep → hold|LeftArm F0|66.733|—|27.88|—|
|雙手劍|gsSky → guard|LeftArm F0|60.065|—|21.996|—|
|雙手劍|gsSever → guard|LeftArm F0|60.063|—|19.929|—|
|雙手劍|gsWave → heavy|LeftArm F3|58.372|—|33.493|—|
|雙手劍|gsWave → hold|LeftArm F3|58.372|—|19.896|—|
|雙手劍|gsSky → roll|LeftArm F0|57.882|—|26.025|—|
|雙手劍|gsSky → heavy|RightArm F5|57.435|—|29.943|—|
|雙手劍|gsGuard → heavy|LeftArm F15|55.628|—|29.746|—|
|雙手劍|gsLunge → heavy|LeftArm F15|55.532|—|30.521|—|
|雙手劍|gsCrag → heavy|LeftArm F15|55.496|—|30.687|—|
|雙手劍|heavy|LeftArm F15|55.496|—|31.458|—|
|雙手劍|gsSky → hold|LeftArm F0|54.228|—|19.148|—|
|雙手劍|gsCrag → roll|LeftForeArm F14|52.539|—|28.903|—|
|雙手劍|gsLunge → roll|LeftForeArm F14|52.517|—|32.779|—|
|雙手劍|gsGuard → roll|LeftForeArm F14|52.496|—|30.475|—|
|雙手劍|gsSever → roll|LeftForeArm F14|52.486|—|27.12|—|
|雙手劍|gsWave → roll|LeftForeArm F14|52.483|—|30.607|—|
|雙手劍|gsSweep → atk|LeftArm F0|51.271|—|31.361|—|
|雙手劍|charge|RightArm F5|51.132|—|22.496|—|
|雙手劍|gsSky → atk|LeftArm F0|44.747|—|34.047|—|
|雙手劍|heavy → gsLunge|LeftUpLeg F14|39.697|—|54.251|—|
|雙手劍|gsGuard → atk|LeftArm F3|38.975|—|24.568|—|
|雙手劍|atk → gsSweep|LeftArm F14|36.869|—|23.177|—|
|雙手劍|combo|RightForeArm F1|35.864|—|29.43|—|
|法杖|atk → frostBloom|LeftForeArm F15|87.099|—|26.701|—|
|法杖|cancel|LeftForeArm F12|58.321|—|32.59|—|
|法杖|atk → thunder|LeftForeArm F16|54.913|—|24.14|—|
|法杖|thunder → heavy|LeftForeArm F8|48.388|—|33.112|—|
|法杖|hold → frostBloom|LeftHand F37|46.96|—|35.876|—|
|法杖|heavy → thunder|LeftForeArm F13|43.888|—|41.045|—|
|法杖|hold → nova|LeftHand F37|40.778|—|31.418|—|
|法杖|heavy → frostBloom|LeftHand F13|38.923|—|40.955|—|
|法杖|hold → iceSpear|LeftForeArm F37|38.8|—|34.869|—|
|法杖|hold → chainBolt|LeftForeArm F37|38.786|—|28.116|—|
|法杖|hold → thunder|LeftForeArm F37|38.712|—|26.735|—|
|法杖|hold → meteor|LeftForeArm F37|38.642|—|35.708|—|
|弓|atk → bowHop|LeftFoot F20|83.371|—|22.095|—|
|弓|guard → bowHop|LeftFoot F18|83.371|—|20.377|—|
|弓|heavy → bowHop|LeftFoot F20|83.371|—|44.089|—|
|弓|hold → bowHop|LeftFoot F44|83.371|—|42.925|—|
|弓|roll → bowHop|LeftFoot F21|83.371|—|32.21|—|
|雙刀|heavy → twBack|RightUpLeg F13|42.554|—|74.892|—|
|雙刀|heavy|RightArm F15|38.969|—|45.408|—|
|雙刀|twFlurry → heavy|RightArm F15|38.969|—|42.566|—|
|雙刀|twBack → heavy|RightArm F15|38.968|—|42.568|—|
|雙刀|twCross → heavy|RightArm F15|38.968|—|48.927|—|
|雙刀|twFlow → heavy|RightArm F15|38.968|—|42.569|—|
|雙刀|hold → twBack|RightArm F36|37.409|—|46.274|—|
|雙刀|combo|RightArm F23|37.083|—|27.787|—|
|雙刀|roll → twFlurry|Hips F17|35.987|—|63.578|—|

## 雙手劍副手離軸

主手在整毫米精度下未見離軸。副手包含鬆開重新抓握過程，以下列出全部非零記錄，未把離軸當作脫柄判定。

|銜接|最大 mm|格號|
|---|---:|---:|
|hold → gsLunge|373|38|
|heavy → gsLunge|256|14|
|hold → gsWave|242|40|
|heavy → gsWave|227|15|
|atk → gsLunge|209|15|
|gsWave → roll|195|4|
|gsLunge → roll|192|3|
|gsLunge → guard|190|3|
|atk → gsWave|177|15|
|heavy → gsGuard|161|14|
|gsLunge → atk|154|3|
|guard → gsWave|149|13|
|guard → gsGuard|143|12|
|roll → gsGuard|135|16|
|gsWave → guard|133|3|
|roll → gsLunge|133|17|
|gsWave → atk|132|3|
|hold → gsGuard|119|38|
|atk → gsGuard|113|17|
|roll → gsWave|112|16|
|guard → gsLunge|106|12|
|gsWave → heavy|75|0|
|gsWave → hold|75|0|
|gsGuard → guard|57|0|
|gsGuard → roll|49|0|
|gsGuard → hold|47|0|
|gsGuard → heavy|43|0|
|gsGuard → atk|38|0|
|gsLunge → hold|34|0|
|gsLunge → heavy|29|0|
|gsSweep → guard|27|4|
|atk → gsSky|3|13|
|guard → gsSky|3|10|
|atk → gsSever|2|12|
|heavy → gsSever|2|12|
|roll → gsSky|2|15|
|heavy → gsSky|2|14|
|combo|1|8|
|heavy|1|1|
|charge|1|1|
|guard|1|3|
|cancel|1|0|
|atk → gsSweep|1|12|
|gsSweep → atk|1|0|
|gsSweep → roll|1|14|
|heavy → gsSweep|1|12|
|gsSweep → heavy|1|5|
|hold → gsSweep|1|48|
|gsSweep → hold|1|5|
|atk → gsCrag|1|22|
|gsCrag → atk|1|5|
|roll → gsCrag|1|18|
|gsCrag → roll|1|14|
|heavy → gsCrag|1|12|
|gsCrag → heavy|1|2|
|hold → gsCrag|1|40|
|gsCrag → hold|1|2|
|guard → gsCrag|1|22|
|gsCrag → guard|1|3|
|gsSever → atk|1|8|
|roll → gsSever|1|14|
|gsSever → roll|1|14|
|gsSever → heavy|1|7|
|gsSever → hold|1|10|
|guard → gsSever|1|12|
|gsSever → guard|1|3|
|gsSky → atk|1|0|
|gsSky → roll|1|14|
|gsSky → heavy|1|8|
|hold → gsSky|1|36|
|gsSky → hold|1|11|
|gsSky → guard|1|3|
