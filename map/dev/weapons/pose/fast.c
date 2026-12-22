/* 單臂反向運動學求解器（fast.py 自動編譯）。角度定義與 arm.py 相同，做法與 engine.solve 相同（數值微分＋阻尼最小平方），快兩百倍以上，
   可以每格試很多個起點。條件由 fast.Goal 組成一串數字，種類見 residual()。 */
#include <math.h>
#include <string.h>
#define MAXR 4000
#define DEG (M_PI / 180)
typedef double real;
typedef struct { real k, sho[3], T[9], l1, l2; } Arm;
typedef struct { real R[9], p[3], el[3]; } Hand;      /* R：三欄＝手骨 X、Y（指尖）、Z（拇指側） */
static void cross(const real *a, const real *b, real *o) { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; }
static void rot(const real *T, const real *v, real *o) { for (int i = 0; i < 3; i++) o[i] = T[3 * i] * v[0] + T[3 * i + 1] * v[1] + T[3 * i + 2] * v[2]; }
static void fk(const Arm *A, const real *q, Hand *H) {
  real c[7], s[7], k = A->k; for (int i = 0; i < 7; i++) { c[i] = cos(q[i] * DEG); s[i] = sin(q[i] * DEG); }
  real u[3] = {k * s[1] * c[0], -c[1] * c[0], s[0]}, c0[3] = {-k * s[1] * s[0], c[1] * s[0], c[0]}, x[3], cr[3], h[3], fo[3], t[3], y[3], th[3], pa[3], y2[3], x2[3], v[3];
  cross(u, c0, x); for (int i = 0; i < 3; i++) cr[i] = c0[i] * c[2] + x[i] * k * s[2]; cross(u, cr, h);
  for (int i = 0; i < 3; i++) { fo[i] = u[i] * c[3] + cr[i] * s[3]; t[i] = (cr[i] * c[3] - u[i] * s[3]) * c[4] + h[i] * k * s[4]; }
  for (int i = 0; i < 3; i++) { y[i] = fo[i] * c[5] - t[i] * s[5]; th[i] = t[i] * c[5] + fo[i] * s[5]; }
  cross(th, y, pa); for (int i = 0; i < 3; i++) y2[i] = y[i] * c[6] - k * pa[i] * s[6]; cross(y2, th, x2);
  rot(A->T, u, v); for (int i = 0; i < 3; i++) H->el[i] = A->sho[i] + v[i] * A->l1; rot(A->T, fo, v); for (int i = 0; i < 3; i++) H->p[i] = H->el[i] + v[i] * A->l2;
  const real *col[3] = {x2, y2, th}; for (int j = 0; j < 3; j++) { rot(A->T, col[j], v); for (int i = 0; i < 3; i++) H->R[3 * i + j] = v[i]; }
}
static real inside(const real *p, const real *C, int n, real pad) {      /* 點陷進膠囊多深 */
  real m = 0; for (int j = 0; j < n; j++, C += 7) {
    real ab[3], v[3], l = 1e-12, d = 0; for (int i = 0; i < 3; i++) { ab[i] = C[3 + i] - C[i]; v[i] = p[i] - C[i]; l += ab[i] * ab[i]; d += v[i] * ab[i]; }
    real t = d / l; t = t < 0 ? 0 : t > 1 ? 1 : t; real s = 0; for (int i = 0; i < 3; i++) { real e = v[i] - ab[i] * t; s += e * e; } real k = C[6] + pad - sqrt(s); if (k > m) m = k;
  } return m;
}
static int residual(const Arm *A, const real *C, int nc, int nt, const int *type, const int *cnt, const real *w, const real *pad, const real *D, const real *q, real *r) {
  Hand H; fk(A, q, &H); int n = 0; real v[3], x[3];
  for (int t = 0; t < nt; t++) { int m = cnt[t]; real W = w[t], P = pad[t];
    switch (type[t]) {
      case 0: for (int i = 0; i < m; i++, D += 6) { rot(H.R, D, v); for (int j = 0; j < 3; j++) r[n++] = (v[j] + H.p[j] - D[3 + j]) * W; } break;      /* 手上的點 → 目標位置 */
      case 1: for (int i = 0; i < m; i++, D += 6) { rot(H.R, D, v); for (int j = 0; j < 3; j++) r[n++] = (v[j] - D[3 + j]) * W; } break;      /* 手上的方向 → 目標方向 */
      case 2: for (int j = 0; j < 3; j++) r[n++] = (H.el[j] - D[j]) * W; D += 3; break;      /* 手肘 → 目標位置 */
      case 3: for (int i = 0; i < m; i++, D += 3) { rot(H.R, D, v); for (int j = 0; j < 3; j++) v[j] += H.p[j]; r[n++] = inside(v, C, nc, P) * W; } break;      /* 手上的點不進身體 */
      case 4: for (int i = 0; i < m; i++) { real f = (real)i / (m - 1); for (int j = 0; j < 3; j++) v[j] = H.el[j] * (1 - f) + H.p[j] * f; r[n++] = inside(v, C, nc, P) * W; } break;      /* 前臂不進身體 */
      case 5: for (int i = 0; i < m; i++, D += 3) { rot(H.R, D, v); real y = P - v[1] - H.p[1]; r[n++] = y > 0 ? y * W : 0; } break;      /* 手上的點不低於 P */
      case 6: { const real *G = D; D += 12; real S[9], o[3]; for (int j = 0; j < 3; j++) { real a[3] = {G[j], G[3 + j], G[6 + j]}; rot(H.R, a, v); for (int i = 0; i < 3; i++) S[3 * i + j] = v[i]; } { real a[3] = {G[9], G[10], G[11]}; rot(H.R, a, o); for (int i = 0; i < 3; i++) o[i] += H.p[i]; }      /* 手上的圓盤（半徑 .3）不被世界座標的點切過 */
        for (int i = 0; i < m; i++, D += 3) { for (int j = 0; j < 3; j++) x[j] = D[j] - o[j]; real e[3]; for (int j = 0; j < 3; j++) e[j] = S[j] * x[0] + S[3 + j] * x[1] + S[6 + j] * x[2]; real a = P - fabs(e[2] - .02), b = (.37 - sqrt(e[0] * e[0] + e[1] * e[1])) / .07; r[n++] = a > 0 && b > 0 ? a * (b > 1 ? 1 : b) * W : 0; } break; }
      case 7: { rot(H.R, D, v); D += 3; for (int i = 0; i < m; i++, D += 3) { real s = 0; for (int j = 0; j < 3; j++) { real e = v[j] + H.p[j] - D[j]; s += e * e; } s = P - sqrt(s); r[n++] = s > 0 ? s * W : 0; } break; }      /* 手上的點離這些點至少 P */
      case 8: { const real *I = D; D += 12; for (int i = 0; i < m; i++, D += 3) { rot(H.R, D, v); for (int j = 0; j < 3; j++) v[j] += H.p[j]; rot(I, v, x); for (int j = 0; j < 3; j++) x[j] += I[9 + j]; real a = P - fabs(x[2] - .02), b = (.37 - sqrt(x[0] * x[0] + x[1] * x[1])) / .07; r[n++] = a > 0 && b > 0 ? a * (b > 1 ? 1 : b) * W : 0; } break; }      /* 手上的點不切過世界座標的圓盤（給反矩陣） */
      case 9: { rot(H.R, D, v); real s = v[0] * D[3] + v[1] * D[4] + v[2] * D[5] - P; D += 6; r[n++] = s > 0 ? s * W : 0; break; }      /* 手上的方向與世界方向的內積不超過 P */
      case 10: { real cap[14]; memcpy(cap, A->sho, 24); memcpy(cap + 3, H.el, 24); cap[6] = 0; memcpy(cap + 7, H.el, 24); memcpy(cap + 10, H.p, 24); cap[13] = 0; for (int i = 0; i < m; i++, D += 3) { rot(H.R, D, v); for (int j = 0; j < 3; j++) v[j] += H.p[j]; r[n++] = inside(v, cap, 2, P) * W; } break; }      /* 手上的點不碰自己的手臂 */
      case 12: { int np = (int)*D++; const real *S = D; real G[12 * 7]; D += 7 * m; if (m > 12) m = 12;      /* 手上的幾段圓管（端點 a、b、半徑）不碰世界座標的點雲（身體表面） */
        for (int i = 0; i < m; i++) { for (int e = 0; e < 2; e++) { rot(H.R, S + 7 * i + 3 * e, v); for (int j = 0; j < 3; j++) G[7 * i + 3 * e + j] = v[j] + H.p[j]; } G[7 * i + 6] = S[7 * i + 6]; }
        for (int i = 0; i < np; i++, D += 3) r[n++] = inside(D, G, m, P) * W; break; }
      case 11: { real s = P - H.el[1]; r[n++] = s > 0 ? s * W : 0; break; }      /* 手肘不低於 P */
    } }
  return n;
}
/* 回傳誤差（含偏離 q0 的處罰）；q 進來是起點、出去是解 */
double solve(const double *arm, const double *C, int nc, int nt, const int *type, const int *cnt, const double *w, const double *pad, const double *D, const double *q0, const double *lo, const double *hi, const double *wk, int rounds, double *q) {
  Arm A; memcpy(&A, arm, sizeof A); static real r[MAXR], y[MAXR], J[7][MAXR]; real x[7], z[7], lam = 1e-3, c = 0;
  for (int i = 0; i < 7; i++) { x[i] = q[i] < lo[i] ? lo[i] : q[i] > hi[i] ? hi[i] : q[i]; }
  #define ALL(q, r) (n = residual(&A, C, nc, nt, type, cnt, w, pad, D, q, r), ({ for (int i = 0; i < 7; i++) r[n + i] = (q[i] - q0[i]) * DEG * wk[i]; }), n += 7)
  int n; ALL(x, r); for (int i = 0; i < n; i++) c += r[i] * r[i];
  for (int it = 0; it < rounds; it++) {
    for (int j = 0; j < 7; j++) { real o = x[j]; x[j] += .25; ALL(x, y); x[j] = o; for (int i = 0; i < n; i++) J[j][i] = (y[i] - r[i]) / .25; }
    real M[7][7], g[7]; for (int a = 0; a < 7; a++) { g[a] = 0; for (int i = 0; i < n; i++) g[a] += J[a][i] * r[i]; for (int b = a; b < 7; b++) { real s = 0; for (int i = 0; i < n; i++) s += J[a][i] * J[b][i]; M[a][b] = M[b][a] = s; } }
    int ok = 0, done = 0;
    for (int t = 0; t < 7 && !ok; t++) {
      real B[7][8]; for (int a = 0; a < 7; a++) { for (int b = 0; b < 7; b++) B[a][b] = M[a][b]; B[a][a] += lam * (M[a][a] + 1e-9); B[a][7] = g[a]; }
      for (int a = 0; a < 7; a++) { real p = B[a][a]; if (fabs(p) < 1e-30) p = 1e-30; for (int b = a; b < 8; b++) B[a][b] /= p; for (int i = 0; i < 7; i++) if (i != a) { real f = B[i][a]; if (f) for (int b = a; b < 8; b++) B[i][b] -= f * B[a][b]; } }
      for (int a = 0; a < 7; a++) { z[a] = x[a] - B[a][7]; if (z[a] < lo[a]) z[a] = lo[a]; if (z[a] > hi[a]) z[a] = hi[a]; }
      ALL(z, y); real cy = 0; for (int i = 0; i < n; i++) cy += y[i] * y[i];
      if (cy < c) { done = c - cy < 1e-10; memcpy(x, z, sizeof x); memcpy(r, y, n * sizeof(real)); c = cy; lam /= 4; ok = 1; } else lam *= 6;
    }
    if (!ok || done) break;
  }
  memcpy(q, x, sizeof x); return sqrt(c);
}
void hand(const double *arm, const double *q, double *out) { Arm A; memcpy(&A, arm, sizeof A); Hand H; fk(&A, q, &H); memcpy(out, &H, sizeof H); }
