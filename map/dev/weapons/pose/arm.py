"""用人體關節角度描述一條手臂（度）。擺姿勢只動這些角度，所以不會擺出脫臼。
前擺 φ：上臂往前（負＝往後）；外展 a：上臂離開身體；內旋 r：上臂繞自己往內轉；肘彎 b：0＝伸直；
旋前 p：0＝握手的方向（手臂垂下時拇指朝前），正＝拇指轉向身體；
尺偏 d：手腕往小指側折（刀尖往下）；掌屈 e：往掌心折。k：左手 +1、右手 -1。"""
import numpy as np
R, D = np.radians, np.degrees
nz = lambda v: v / np.linalg.norm(v)
KEYS = ('φ', 'a', 'r', 'b', 'p', 'd', 'e')
# 骨頭裡「手肘彎曲軸」的方向（左臂；右臂 Z 變號），由遊戲原片段量出，標準差 0.001～0.04
HINGE = {'m': ((.8, 0, -.6), (.8825, 0, -.4703)), 'f': ((.9314, 0, -.364), (.908, 0, -.419))}
BINDP = -27.0      # 綁定姿勢時手掌相對肘軸的旋前角
LIMIT = {'φ': (-60, 100), 'a': (-25, 75), 'r': (-50, 90), 'b': (0, 145), 'p': (-85, 85), 'd': (-20, 38), 'e': (-60, 60)}


def spin(v, axis, deg):
    a = R(deg); return v * np.cos(a) + np.cross(axis, v) * np.sin(a) + axis * (axis @ v) * (1 - np.cos(a))


def hinge(sex, k, i): h = np.array(HINGE[sex][i], float); h[2] *= k; return nz(h)


def basis(y, h, local):
    """求旋轉矩陣：Y 軸＝y，且局部方向 local 對到世界方向 h"""
    A = np.column_stack((local, (0, 1, 0), np.cross(local, (0, 1, 0)))); B = np.column_stack((h, y, np.cross(h, y))); return B @ A.T


def build(q, k, sex, sho, torso, l1, l2, share=.5):
    """角度 → 上臂、前臂、手掌的 4×4（角色座標）。torso：軀幹朝向的 3×3（只取轉身，手臂照重力垂下）"""
    f, a, r, b, p, d, e = [R(q[x]) for x in KEYS]
    c, s = np.cos, np.sin
    u = np.array((k * s(a) * c(f), -c(a) * c(f), s(f))); cr = np.array((-k * s(a) * s(f), c(a) * s(f), c(f)))
    m = np.cross(u, cr) * k                       # 往身體內側
    cr = cr * c(r) + m * s(r); h = np.cross(u, cr)
    fo = u * c(b) + cr * s(b); t0 = cr * c(b) - u * s(b); med = h * k
    tw = lambda x: t0 * c(x) + med * s(x)
    t = tw(p); y = fo * c(d) - t * s(d); th = t * c(d) + fo * s(d); palm = -k * np.cross(th, y); y2 = y * c(e) + palm * s(e)
    T = lambda rot, pos: np.vstack((np.column_stack((torso @ rot, pos)), (0, 0, 0, 1)))
    tau = R(share * (q['p'] - BINDP)); hf = np.cross(fo, tw(tau))
    el = sho + torso @ u * l1; wr = el + torso @ fo * l2
    return T(basis(u, h, hinge(sex, k, 0)), sho), T(basis(fo, hf, hinge(sex, k, 1)), el), T(np.column_stack((np.cross(y2, th), y2, th)), wr)


def read(A, F, H, k, sex, torso):
    """4×4 → 角度"""
    un = lambda m: torso.T @ (m[:3, :3] / np.linalg.norm(m[:3, :3], axis=0))
    u = nz(torso.T @ (F[:3, 3] - A[:3, 3])); fo = nz(torso.T @ (H[:3, 3] - F[:3, 3])); h = un(A) @ hinge(sex, k, 0); h = nz(h - u * (u @ h))
    f = np.arcsin(np.clip(u[2], -1, 1)); a = np.arctan2(u[0] * k, -u[1]); c, s = np.cos, np.sin
    cr0 = np.array((-k * s(a) * s(f), c(a) * s(f), c(f))); m = np.cross(u, cr0) * k; cr = np.cross(h, u)
    r = np.arctan2(cr @ m, cr @ cr0); b = np.arctan2(fo @ cr, fo @ u); hb = nz(np.cross(u, cr)); t0 = nz(cr * c(b) - u * s(b)); med = hb * k
    X = un(H); th, y2 = X[:, 2], X[:, 1]; d = np.arcsin(np.clip(th @ fo, -1, 1)); t = nz(th - fo * (th @ fo)); p = np.arctan2(t @ med, t @ t0)
    y = fo * c(d) - t * s(d); palm = -k * np.cross(th, y); e = np.arctan2(y2 @ palm, y2 @ y)
    return dict(zip(KEYS, (float(D(x)) for x in (f, a, r, b, p, d, e))))


def yaw(m):
    """軀幹轉身角：取胸骨座標的左右軸在水平面的方向"""
    x = m[:3, 0].copy(); x[1] = 0; x = nz(x); return np.column_stack((x, (0, 1, 0), np.cross(x, (0, 1, 0))))
