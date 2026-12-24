"""女角橫掃匯出後的腿根避讓，輸入為剛量化、尚未避讓的片段。"""
import json
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation


def clear_sweep(parts, clip):
    base = Path(__file__).resolve().parents[3] / 'cc/base_f.json'
    bones = {n['name'].split(':')[-1]: n for n in json.loads(base.read_text())['nodes'] if 'name' in n}
    tracks = dict(zip(parts, clip['rot']))

    def turn(axis, angle):
        return Rotation.from_rotvec(axis * (angle / np.linalg.norm(axis)))

    for side, sign in [('Left', 1), ('Right', -1)]:
        names = [side + b for b in ('UpLeg', 'Leg', 'Foot')]
        knee, ankle = [np.array(bones[n]['translation']) for n in names[1:]]
        for f in range(25, 39):
            # 在髖座標解，繞髖踝連線調整膝向，另分一部分給大腿軸向旋轉。
            # 膝、踝分別反向補回，保留腳底位置、朝向與原本的屈膝角度。
            i = slice(4 * f, 4 * f + 4)
            thigh, shin, foot = [Rotation.from_quat(tracks[n][i]) for n in names]
            angle = sign * np.deg2rad(34) * np.cos(np.pi * (f - 31.75) / 15) ** 2
            lower = thigh * shin
            swivel = turn(thigh.apply(knee) + lower.apply(ankle), angle * .65)
            roll = turn(knee, angle * .35)
            fixed = [swivel * thigh * roll, roll.inv() * shin, lower.inv() * swivel.inv() * lower * foot]
            for name, rot in zip(names, fixed):
                tracks[name][i] = np.rint(rot.as_quat() * 1e4).astype(int).tolist()
