// Blender 匯出時用的雙手約束。與 arm.build
// 相同的角度順序，在肩線的水平座標求解。
#include <algorithm>
#include <cmath>
#include <cstring>
using namespace std;
struct V {
  double x, y, z;
  V operator+(V a) const { return {x + a.x, y + a.y, z + a.z}; }
  V operator-(V a) const { return {x - a.x, y - a.y, z - a.z}; }
  V operator*(double t) const { return {x * t, y * t, z * t}; }
  double dot(V a) const { return x * a.x + y * a.y + z * a.z; }
  V cross(V a) const {
    return {y * a.z - z * a.y, z * a.x - x * a.z, x * a.y - y * a.x};
  }
};
V get(double *x) { return {x[0], x[1], x[2]}; }
struct Hand {
  V elbow, wrist, p, axis, y;
};
constexpr double rad = M_PI / 180;
Hand build(double *q, double k, double *arm) {
  double c[7], s[7];
  for (int i = 0; i < 7; i++) {
    c[i] = cos(q[i] * rad);
    s[i] = sin(q[i] * rad);
  }
  V u{k * s[1] * c[0], -c[1] * c[0], s[0]},
      v{-k * s[1] * s[0], c[1] * s[0], c[0]};
  v = v * c[2] + u.cross(v) * (k * s[2]);
  V f = u * c[3] + v * s[3],
    t = (v * c[3] - u * s[3]) * c[4] + u.cross(v) * (k * s[4]);
  V y = f * c[5] - t * s[5], a = t * c[5] + f * s[5];
  y = y * c[6] - a.cross(y) * (k * s[6]);
  V e = get(arm) + u * arm[3], w = e + f * arm[4];
  return {e, w, w + y.cross(a) * (.046 * k) + y * .084 - a * .017, a, y};
}
double sep(V p, V a, V b) {
  V ab = b - a, d = p - a;
  d = d - ab * clamp(d.dot(ab) / (1e-12 + ab.dot(ab)), 0., 1.);
  return sqrt(d.dot(d));
}
constexpr int N = 14;
struct Err {
  double a[96], cost = 0;
  int n = 0;
  void push(double x) {
    a[n++] = x;
    cost += x * x;
  }
  void vec(V x, double s) {
    push(x.x * s);
    push(x.y * s);
    push(x.z * s);
  }
};
extern "C" double pairSolve(double *w, double *x, double *bounds, int rounds) {
  double start[N];
  memcpy(start, x, sizeof(start));
  auto err = [&](double *q, Err &r) {
    Hand l = build(q, 1, w), h = build(q + 7, -1, w + 5);
    r.vec(l.p - h.p + h.axis * w[16], w[17]);
    r.vec(l.axis - h.axis, w[18]);
    r.vec(h.p - get(w + 10), 4);
    r.vec(h.axis - get(w + 13), w[70]);
    r.vec(h.elbow - get(w + 5) - V{-.11, -.085, -.125}, w[19] * 2.8);
    for (auto &hand : {l, h}) {
      for (double t : {0., .4, .8, 1.}) {
        auto p = hand.elbow * (1 - t) + hand.wrist * t;
        double overlap = 0;
        for (int j = 0; j < 2; j++) {
          auto c = w + 21 + 7 * j;
          overlap = max(overlap, .174 - sep(p, get(c), get(c + 3)));
        }
        r.push(overlap * 10);
      }
    }
    for (int i = 0; i < N; i++)
      r.push((q[i] - start[i]) * rad * w[20]);
    for (double d : {-.31, -.28, -.255, -.21, .12, .18, .29, .42, .6, .8, 1.,
                     1.2, 1.4, 1.51, 1.61}) {
      V p = h.p + h.axis * d;
      if (d > 1.5)
        p = h.p + h.axis * .17 + h.y * (d > 1.6 ? .167 : -.167);
      double depth = 0;
      for (int i = 0; i < 7; i++) {
        auto t = w + 21 + 7 * i;
        depth = max(depth, t[6] - sep(p, get(t), get(t + 3)));
      }
      r.push(depth * 24);
      if (d > 0)
        r.push(max(0., .078 - min(sep(p, h.elbow, h.wrist),
                                  sep(p, l.elbow, l.wrist))) *
               11);
    }
    r.push(max(0., .135 - h.p.y - 1.4 * h.axis.y) * 10);
  };
  Err r;
  err(x, r);
  double damp = .002;
  for (int iter = 0; iter < rounds; iter++) {
    double J[N][96], A[N][N + 1] = {};
    for (int i = 0; i < N; i++) {
      double save = x[i];
      x[i] += .025;
      Err t;
      err(x, t);
      x[i] = save;
      for (int k = 0; k < r.n; k++)
        J[i][k] = (t.a[k] - r.a[k]) / .025;
      for (int j = 0; j <= i; j++) {
        for (int k = 0; k < r.n; k++)
          A[i][j] += J[i][k] * J[j][k];
        A[j][i] = A[i][j];
      }
      for (int k = 0; k < r.n; k++)
        A[i][N] -= r.a[k] * J[i][k];
    }
    bool accepted = false;
    for (int step = 0; step < 8; step++) {
      // 碰到角度上限時固定該軸，其餘關節重新分攤。
      double B[N][N + 1], dx[N] = {};
      bool fixed[N] = {};
      for (int pass = 0; pass < 5; pass++) {
        memcpy(B, A, sizeof(B));
        for (int i = 0; i < N; i++) {
          B[i][i] += damp * (1e-6 + A[i][i]);
          if (fixed[i]) {
            for (int j = 0; j < N; j++)
              B[i][j] = 0;
            B[i][i] = 1;
            B[i][N] = dx[i];
          }
        }
        for (int i = 0; i < N; i++)
          for (int j = i + 1; j < N; j++) {
            double f = B[j][i] / B[i][i];
            for (int k = i + 1; k <= N; k++)
              B[j][k] -= f * B[i][k];
          }
        for (int i = N - 1; i >= 0; i--) {
          dx[i] = B[i][N];
          for (int j = i + 1; j < N; j++)
            dx[i] -= B[i][j] * dx[j];
          dx[i] /= B[i][i];
        }
        bool ok = true;
        for (int i = 0; i < N; i++) {
          double c =
              clamp(dx[i], bounds[i * 2] - x[i], bounds[i * 2 + 1] - x[i]);
          if (c != dx[i]) {
            fixed[i] = true;
            ok = false;
            dx[i] = c;
          }
        }
        if (ok)
          break;
      }
      double y[N];
      for (int i = 0; i < N; i++)
        y[i] = x[i] + dx[i];
      Err t;
      err(y, t);
      if (t.cost < r.cost) {
        memcpy(x, y, sizeof(y));
        accepted = r.cost - t.cost > 1e-10;
        r = t;
        damp = max(1e-6, damp * .4);
        break;
      }
      damp *= 5;
    }
    if (!accepted)
      break;
  }
  return r.cost;
}
