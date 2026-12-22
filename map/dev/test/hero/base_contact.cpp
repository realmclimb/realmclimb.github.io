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
extern "C" void measure(int nf, int nv, int nt, int nb, float *skin, V *pos,
                        int *si, float *sw, int *group, int *index,
                        float *floor, float *output) {
  vector<V> prev(nv), cur(nv);
  vector<int> vertices, tri[4];
  vector<Face> hand[2];
  for (int i = 0; i < nv; i++)
    if (group[i])
      vertices.push_back(i);
  for (int i = 0; i < 3 * nt; i += 3) {
    int g = group[index[i]];
    if (g > 0 && g <= 3 && group[index[i + 1]] == g && group[index[i + 2]] == g)
      tri[g].push_back(i);
  }
  for (int f = 0; f < nf; f++, skin += nb * 16, output += 3) {
    Box bb[2];
    float x[2] = {}, z[2] = {};
    int count[2] = {};
    for (int i : vertices) {
      V p = pos[i], v = {};
      for (int j = i * 4; j < i * 4 + 4; j++)
        if (sw[j] > 0) {
          float *m = skin + 16 * si[j];
          float w = sw[j];
          v.x += w * (p.x * m[0] + p.y * m[1] + p.z * m[2] + m[3]);
          v.y += w * (p.x * m[4] + p.y * m[5] + p.z * m[6] + m[7]);
          v.z += w * (p.x * m[8] + p.y * m[9] + p.z * m[10] + m[11]);
        }
      cur[i] = v;
      int g = group[i];
      if (g <= 2)
        bb[g - 1].add(v);
      if (g >= 4 && f && v.y - floor[f] <= .02f &&
          prev[i].y - floor[f - 1] <= .02f) {
        x[g - 4] += v.x - prev[i].x;
        z[g - 4] += v.z - prev[i].z;
        count[g - 4]++;
      }
    }
    for (int j = 0; j < 2; j++) {
      output[j] = count[j] >= 4 ? 1000 * hypot(x[j], z[j]) / count[j] : -1;
      hand[j].clear();
      for (int i : tri[j + 1]) {
        Face a;
        for (int k = 0; k < 3; k++)
          a.b.add(a.p[k] = cur[index[i + k]]);
        hand[j].push_back(a);
      }
    }
    for (int i : tri[3]) {
      Face a;
      for (int k = 0; k < 3; k++)
        a.b.add(a.p[k] = cur[index[i + k]]);
      for (int j = 0; j < 2; j++)
        if (bb[j].hit(a.b)) {
          for (const auto &b : hand[j])
            if (b.b.hit(a.b) && (b.hit(a) || a.hit(b))) {
              output[2] = 1;
              break;
            }
        }
      if (output[2])
        break;
    }
    prev.swap(cur);
  }
}
