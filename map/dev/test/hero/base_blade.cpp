// 離線驗收。主權重區分軀幹與手掌，先排包圍盒，再查雙向邊穿面。
#include <algorithm>
#include <cmath>
#include <vector>
using namespace std;
struct V {
  float x, y, z;
  V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
  float dot(V b) const { return x * b.x + y * b.y + z * b.z; }
  V cross(V b) const {
    return {y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x};
  }
};
struct Box {
  V l = {1e5, 1e5, 1e5}, h = {-1e5, -1e5, -1e5};
  void add(V p) {
    l = {min(l.x, p.x), min(l.y, p.y), min(l.z, p.z)};
    h = {max(h.x, p.x), max(h.y, p.y), max(h.z, p.z)};
  }
  bool hit(const Box &b) const {
    return h.x >= b.l.x && l.x <= b.h.x && h.y >= b.l.y && l.y <= b.h.y &&
           h.z >= b.l.z && l.z <= b.h.z;
  }
};
struct Face {
  V p[3];
  Box b;
  bool hit(const Face &t) const {
    V u = p[1] - p[0], v = p[2] - p[0], n = u.cross(v);
    for (int j = 0; j < 3; j++) {
      V r = t.p[j] - p[0], d = t.p[(j + 1) % 3] - t.p[j];
      float det = n.dot(d);
      if (fabs(det) < 1e-10f)
        continue;
      float f = -r.dot(n) / det;
      if (f <= 0 || f >= 1)
        continue;
      V a = d.cross(r);
      float h = v.dot(a) / det, k = -u.dot(a) / det;
      if (h >= 0 && k >= 0 && h + k <= 1)
        return true;
    }
    return false;
  }
};
struct Node {
  Box b;
  int l, r, n, i;
};
struct BV {
  int *tri, *groups, nv, nt;
  vector<V> cur;
  vector<int> ix;
  vector<Face> faces;
  vector<Node> a;
  int build(int lo, int hi) {
    int i = a.size();
    a.push_back({});
    auto &node = a[i];
    node.n = hi - lo;
    node.i = lo;
    if (hi - lo > 6) {
      Box b;
      for (int k = lo; k < hi; k++)
        b.add(cur[tri[3 * ix[k]]]);
      V d = b.h - b.l;
      int j = d.x > d.y ? 0 : 1;
      if (d.z > ((float *)&d)[j])
        j = 2;
      int m = (lo + hi) / 2;
      nth_element(ix.begin() + lo, ix.begin() + m, ix.begin() + hi,
                  [&](int x, int y) {
                    return ((float *)&cur[tri[3 * x]])[j] <
                           ((float *)&cur[tri[3 * y]])[j];
                  });
      node.l = build(lo, m);
      node.r = build(m, hi);
    }
    return i;
  }
  void refit() {
    if (a.empty()) {
      for (int k = 0; k < nt; k++)
        ix.push_back(k);
      a.reserve(2 * nt + 1);
      build(0, nt);
    }
    for (int k = a.size() - 1; k >= 0; k--) {
      auto &nd = a[k];
      Box b;
      if (nd.n > 6) {
        for (int t : {nd.l, nd.r}) {
          b.add(a[t].b.l);
          b.add(a[t].b.h);
        }
      } else
        for (int t = nd.i; t < nd.i + nd.n; t++) {
          Face &f = faces[t];
          Box bb;
          for (int j = 0; j < 3; j++)
            bb.add(f.p[j] = cur[tri[3 * ix[t] + j]]);
          f.b = bb;
          b.add(bb.l);
          b.add(bb.h);
        }
      nd.b = b;
    }
  }
  void test(int i, BV &v, int j, int *out) {
    auto &x = a[i];
    auto &y = v.a[j];
    if (!x.b.hit(y.b))
      return;
    if (x.n > 6 && x.n >= y.n) {
      test(x.l, v, j, out);
      test(x.r, v, j, out);
    } else if (y.n > 6) {
      test(i, v, y.l, out);
      test(i, v, y.r, out);
    } else
      for (int s = x.i; s < x.i + x.n; s++) {
        if (!faces[s].b.hit(y.b))
          continue;
        for (int u = y.i; u < y.i + y.n; u++) {
          auto &f = faces[s];
          auto &g = v.faces[u];
          if (f.b.hit(g.b) && (f.hit(g) || g.hit(f)))
            out[groups[ix[s]] * 32 + v.groups[v.ix[u]]]++;
        }
      }
  }
};
extern "C" void run(int nf, int nv, int nt, int nb, float *skin, V *pos,
                    int *si, float *sw, int *group, int *index, int nv2,
                    int nt2, int *g2, int *t2, int *out) {
  BV x, y;
  for (int i : {0, 1}) {
    BV &b = i ? y : x;
    b.nv = i ? nv2 : nv2 * -1 + nv;
    b.nt = i ? nt2 : nt;
    b.groups = i ? g2 : group;
    b.tri = i ? t2 : index;
    b.cur.resize(b.nv);
    b.faces.resize(b.nt);
  }
  for (int f = 0; f < nf; f++, skin += 16 * nb, out += 1024) {
    for (int i = 0; i < nv; i++) {
      V p = pos[i], v = {};
      for (int j = i * 4; j < i * 4 + 4; j++)
        if (sw[j] > 0) {
          float *m = skin + 16 * si[j], w = sw[j];
          v.x += w * (p.x * m[0] + p.y * m[1] + p.z * m[2] + m[3]);
          v.y += w * (p.x * m[4] + p.y * m[5] + p.z * m[6] + m[7]);
          v.z += w * (p.x * m[8] + p.y * m[9] + p.z * m[10] + m[11]);
        }
      if (i < x.nv)
        x.cur[i] = v;
      else
        y.cur[i - x.nv] = v;
    }
    x.refit();
    y.refit();
    x.test(0, y, 0, out);
  }
}
