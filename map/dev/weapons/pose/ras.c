/* 輕量出圖：三角面 z 緩衝＋頂點色＋一盞主光。ras.py 會自動編譯，不需要顯示卡也不佔 Blender。 */
#include <math.h>
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
void ras(int n, const float *p /* 螢幕 x y 深度 */, const float *c /* 已打光的顏色 */, const int *t, int w, int h, float *z, float *img) {
  for (int i = 0; i < n; i++, t += 3) {
    const float *a = p + 3 * t[0], *b = p + 3 * t[1], *d = p + 3 * t[2], *ca = c + 3 * t[0], *cb = c + 3 * t[1], *cd = c + 3 * t[2];
    float A = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]); if (fabsf(A) < 1e-9f) continue;
    int x0 = MAX(0, (int)floorf(MIN(a[0], MIN(b[0], d[0])))), x1 = MIN(w - 1, (int)ceilf(MAX(a[0], MAX(b[0], d[0]))));
    int y0 = MAX(0, (int)floorf(MIN(a[1], MIN(b[1], d[1])))), y1 = MIN(h - 1, (int)ceilf(MAX(a[1], MAX(b[1], d[1]))));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      float X = x + .5f, Y = y + .5f, u = ((b[0] - X) * (d[1] - Y) - (b[1] - Y) * (d[0] - X)) / A, v = ((d[0] - X) * (a[1] - Y) - (d[1] - Y) * (a[0] - X)) / A, s = 1 - u - v;
      if (u < -1e-4f || v < -1e-4f || s < -1e-4f) continue;
      float D = u * a[2] + v * b[2] + s * d[2]; int k = y * w + x; if (D >= z[k]) continue; z[k] = D;
      for (int j = 0; j < 3; j++) img[3 * k + j] = u * ca[j] + v * cb[j] + s * cd[j];
    }
  }
}
