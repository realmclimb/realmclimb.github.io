"""在擷取目錄以 558145b8 的 B0 和 B0.npz 求低潮角速與滑移的加權約束解。"""

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "lab/boss_motion"))
from geometry import Motion, bank, R, json, np
from scipy.ndimage import gaussian_filter1d as blur
import scipy.sparse as sp, re

b = Motion("B0")
z = np.load("B0.npz")["z"][:121]
idx = [b.names.index(k) for k in b.names if re.match("(front|rear)(Upr|Lwr|Horselink|Foot)|tail1$", k)]
# 用三個局部旋轉自由度近似各接觸點的位移。
n = len(idx) * 3
N = 121
feet = [
    np.flatnonzero([bool(re.match(a + "(Toe|Foot|Horselink).*" + c + "$", k)) for k in b.bones])
    for a in ["front", "rear"]
    for c in "LR"
]
P = np.array([b.points(i) for i in range(N)], float)
H = P[:, :, 1] - bank(P[:, :, 0] + 600, 550 - P[:, :, 2])
links = np.eye(len(b.names))
for _ in range(16):
    for k, p in enumerate(b.parents):
        if p >= 0:
            links[k] = np.maximum(links[k], links[p])
inf = (links[b.si][:, :, idx] * b.sw[:, :, None]).sum(1)


def jac(i, k):
    return (
        np.cross(
            b.world[i, idx, :3, :3].swapaxes(1, 2) / b.scale[i],
            (P[i, k] - b.world[i, idx, :3, 3])[:, None, :],
        )
        * inf[k, :, None, None]
    ).reshape(n, 3)


dg = np.zeros((N, n))
mats = []
for i in range(69, 121):
    k = H[i].argmin()
    J = jac(i, k)
    x, y, z0 = P[i, k]
    f = lambda x, z: bank(np.array([x + 600]), np.array([550 - z]))[0]
    dg[i] = J @ [(f(x + 0.01, z0) - f(x, z0)) * 100, -1, (f(x, z0 + 0.01) - f(x, z0)) * 100]
    for foot in feet:
        k = foot[H[i, foot].argmin()]
        if H[i, k] < 0.14:
            x, y, z0 = P[i, k]
            J = jac(i, k)
            d = J @ [(f(x + 0.01, z0) - f(x, z0)) * 100, -1, (f(x, z0 + 0.01) - f(x, z0)) * 100]
            v = np.zeros((N, n))
            v[i] = (d - dg[i]) * 0.45
            mats.append((v.ravel(), 0))
        ids = foot[(abs(H[i, foot]) < 0.025) & (abs(H[i - 1, foot]) < 0.025)]
        if len(ids) < 3:
            continue
        k = ids[0]
        J0 = np.mean([jac(i - 1, k) for k in ids], axis=0)
        J1 = np.mean([jac(i, k) for k in ids], axis=0)
        diff = (P[i, ids] - P[i - 1, ids]).mean(0)
        for a in [0, 2]:
            v = np.zeros((N, n))
            v[i - 1] = -J0[:, a]
            v[i] = J1[:, a]
            mats.append((v.ravel(), -diff[a]))
D = sp.diags([np.ones(N - 1), -np.ones(N - 1)], [1, 0], shape=(N - 1, N))
E = D.tocsr()[:-1, :-1] @ D
G = sp.csr_matrix((dg.ravel(), np.arange(N * n), np.arange(N + 1) * n), shape=(N, N * n))
A, Y = map(np.array, zip(*mats))
res = blur(z, 0.75) - z
res[:69] = 0
res[119:] = 0
I = sp.eye(n)
fix = np.zeros(N)
fix[:61] = 100
fix[-1] = 100
B = sp.vstack(
    [
        sp.csr_matrix(A) * 3,
        G * 2,
        D @ G * 5,
        E @ G * 1.3,
        sp.kron(D, I) * 0.18,
        sp.kron(E, I) * 0.25,
        sp.kron(sp.diags(fix + 0.30), I),
    ]
).tocsc()
rhs = np.r_[Y * 3, res * 2, D @ res * 5, E @ res * 1.3, np.zeros((3 * N - 3) * n)]
import osqp

key = b
V = sp.kron(D, I).tocsr()
G = sp.eye(n * N).tocsr()
r = R.from_quat(b.rotation()[:121, idx].reshape(-1, 4))
rel = r[: -len(idx)].inv() * r[len(idx) :]
dv = rel.as_rotvec().reshape(N - 1, n)
rot = rel.inv().as_matrix()
left = sp.block_diag(rot, format="csr")
V = sp.hstack([sp.csr_matrix((n * (N - 1), n)), sp.eye(n * (N - 1))]) - sp.hstack(
    [left, sp.csr_matrix((n * (N - 1), n))]
)
M = sp.kron(D.tocsr()[:-1, :-1], I) @ V
jump = np.diff(dv, axis=0)


def planes(A, v, cap):
    vector = v.reshape(-1, 3)
    for _ in range(8):
        unit = vector / np.maximum(1e-6, np.linalg.norm(vector, axis=1)[:, None])
        j = sp.csr_matrix(
            (unit.ravel(), np.arange(v.size), np.arange(0, v.size + 1, 3)), shape=(v.size // 3, v.size)
        )
        yield j @ A, cap - j @ v.ravel()
        vector = (A @ x + v.ravel()).reshape(-1, 3)


x = np.zeros(n * N)
L = G
u = np.full(n * N, 0.145)
l = -u
l[: n * 64] = u[: n * 64] = 0
l[-n:] = u[-n:] = 0
for t, (speed, acc) in enumerate(zip(planes(V, dv, 0.106), planes(M, jump, 0.028))):
    A = sp.vstack([speed[0], acc[0]])
    lim = np.r_[speed[1], acc[1]]
    if t > 0:
        mask = A @ x > lim + 0.00005
        A = A.tocsr()[mask]
        lim = lim[mask]
        if not len(lim):
            break
    L = sp.vstack([L, A])
    u = np.r_[u, lim]
    l = np.r_[l, np.full(len(lim), -np.inf)]
    opt = osqp.OSQP()
    opt.setup(
        P=(B.T @ B).tocsc(),
        q=-B.T @ rhs,
        A=L.tocsc(),
        l=l,
        u=u,
        verbose=False,
        eps_abs=1e-5,
        eps_rel=1e-5,
        max_iter=1500,
    )
    sol = opt.solve()
    x = sol.x
    print(t, sol.info.status, abs(x).max(), flush=True)
    if abs(x).max() > 1:
        raise ValueError
R0 = R.from_quat(key.rotation()[:121, idx].reshape(-1, 4))
old = json.loads(Path("base/map/dev/animation/shore_step.mjs").read_text().split("export default")[1])
dq = (R0.inv() * r * R.from_rotvec(x.reshape(-1, 3))).as_rotvec().reshape(N, -1, 3)
j = {}
for i, k in enumerate(idx):
    v = R.from_rotvec(np.array(old[b.names[k]]).reshape(-1, 3)) * R.from_rotvec(dq[65:, i])
    j[b.names[k]] = np.round(v.as_rotvec(), 7).ravel().tolist()
Path("candidate.json").write_text(json.dumps(j, separators=(",", ":")))
