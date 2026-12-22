// 가시성 베이커: 격자 시점마다 5면(옆 4 + 위)을 소프트웨어로 그려 보이는 물체 비트를 모은다.
// 사용: pvs in.bin out.bin 시작 끝   (in.bin 형식은 pvs.py 참고)
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#define N 160
typedef struct { int obj, first, count, flags; float lo[3], hi[3]; } Mesh; // flags 1=디테일 2=가림막 아님
static int nm, nt, no, nv; static Mesh *M; static float *T, *P;
static float Z[N * N]; static int I[N * N];
static uint8_t *bits; static int stride;

static inline void raster(const float a[3], const float b[3], const float c[3], int id, int test, uint8_t *row) {
  // x,y 화면 좌표, z = 1/깊이 (클수록 가까움)
  float minx = fminf(a[0], fminf(b[0], c[0])), maxx = fmaxf(a[0], fmaxf(b[0], c[0]));
  float miny = fminf(a[1], fminf(b[1], c[1])), maxy = fmaxf(a[1], fmaxf(b[1], c[1]));
  if (maxx < 0 || maxy < 0 || minx >= N || miny >= N) return;
  int x0 = minx < 0 ? 0 : (int)minx, x1 = maxx >= N ? N - 1 : (int)maxx, y0 = miny < 0 ? 0 : (int)miny, y1 = maxy >= N ? N - 1 : (int)maxy;
  float area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  int small = (maxx - minx) < 1.5f && (maxy - miny) < 1.5f;
  if (fabsf(area) < 1e-7f || (small && test)) {
    // 한 픽셀보다 작은 대상도 보이면 보이는 것
    if (!test) return;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) if (a[2] > Z[y * N + x] * .999f) { row[id >> 3] |= 1 << (id & 7); return; }
    return;
  }
  float inv = 1.f / area;
  for (int y = y0; y <= y1; y++) {
    float py = y + .5f;
    for (int x = x0; x <= x1; x++) {
      float px = x + .5f;
      float w0 = ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) * inv; if (w0 < 0) continue;
      float w1 = ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) * inv; if (w1 < 0) continue;
      float w2 = 1 - w0 - w1; if (w2 < 0) continue;
      float z = w0 * a[2] + w1 * b[2] + w2 * c[2]; int k = y * N + x;
      if (test) { if (z > Z[k] * .999f) { row[id >> 3] |= 1 << (id & 7); return; } }
      else if (z > Z[k]) { Z[k] = z; I[k] = id; }
    }
  }
}
static void draw(const Mesh *m, const float *o, int face, int test, uint8_t *row) {
  if (test && (row[m->obj >> 3] >> (m->obj & 7) & 1)) return;
  static const int AX[5][3] = {{0, 1, 2}, {0, 1, 2}, {2, 1, 0}, {2, 1, 0}, {0, 2, 1}};
  static const float SG[5] = {1, -1, 1, -1, 1};
  const int *ax = AX[face]; const float sg = SG[face], nz = .05f;
  { // AABB 시야 판정
    float lo[3], hi[3]; for (int k = 0; k < 3; k++) { lo[k] = m->lo[ax[k]] - o[ax[k]]; hi[k] = m->hi[ax[k]] - o[ax[k]]; }
    float far = sg > 0 ? hi[2] : -lo[2]; if (far < nz) return;
    if (lo[0] > far || hi[0] < -far || lo[1] > far || hi[1] < -far) return;
  }
  for (int t = m->first; t < m->first + m->count; t++) {
    const float *q = T + t * 9; float v[4][3], p[3][3]; int in = 0;
    for (int k = 0; k < 3; k++) { p[k][0] = q[k * 3 + ax[0]] - o[ax[0]]; p[k][1] = q[k * 3 + ax[1]] - o[ax[1]]; p[k][2] = (q[k * 3 + ax[2]] - o[ax[2]]) * sg; if (p[k][2] > nz) in++; }
    if (!in) continue;
    int n = 0;
    if (in == 3) { memcpy(v, p, sizeof p); n = 3; }
    else for (int k = 0; k < 3; k++) {
      float *a = p[k], *b = p[(k + 1) % 3];
      if (a[2] > nz) memcpy(v[n++], a, 12);
      if ((a[2] > nz) != (b[2] > nz)) { float u = (nz - a[2]) / (b[2] - a[2]); v[n][0] = a[0] + (b[0] - a[0]) * u; v[n][1] = a[1] + (b[1] - a[1]) * u; v[n++][2] = nz; }
    }
    for (int k = 0; k < n; k++) { float w = 1.f / v[k][2]; v[k][0] = (v[k][0] * w * .5f + .5f) * N; v[k][1] = (v[k][1] * w * .5f + .5f) * N; v[k][2] = w; }
    for (int k = 2; k < n; k++) raster(v[0], v[k - 1], v[k], m->obj, test, row);
    if (test && (row[m->obj >> 3] >> (m->obj & 7) & 1)) return;
  }
}
static float D[65536]; static int Ord[65536];
static int cmp(const void *a, const void *b) { float x = D[*(int *)a], y = D[*(int *)b]; return x < y ? -1 : x > y; }
// 경계 상자가 지금까지의 깊이에 완전히 가려졌으면 1 (가까운 것부터 그리므로 이후에도 안 보인다)
static int hidden(const Mesh *m, const float *o, int face) {
  static const uint8_t Q[36] = {0,1,3,0,3,2,4,5,7,4,7,6,0,1,5,0,5,4,2,3,7,2,7,6,0,2,6,0,6,4,1,3,7,1,7,5};
  float tri[108]; for (int k = 0; k < 36; k++) for (int x = 0; x < 3; x++) tri[k * 3 + x] = (Q[k] >> (2 - x) & 1) ? m->hi[x] + .02f : m->lo[x] - .02f;
  int in = 1; for (int x = 0; x < 3; x++) if (o[x] < m->lo[x] - .1f || o[x] > m->hi[x] + .1f) in = 0;
  if (in) return 0;
  uint8_t r = 0; float *keep = T; T = tri; Mesh b = *m; b.obj = 0; b.first = 0; b.count = 12; draw(&b, o, face, 1, &r); T = keep; return !r;
}
int main(int c, char **a) {
  FILE *f = fopen(a[1], "rb"); int h[4]; if (fread(h, 4, 4, f) != 4) return 1;
  nm = h[0]; nt = h[1]; no = h[2]; nv = h[3];
  M = malloc(nm * sizeof(Mesh)); T = malloc((size_t)nt * 36); P = malloc(nv * 12);
  if (fread(M, sizeof(Mesh), nm, f) != nm || fread(T, 36, nt, f) != nt || fread(P, 12, nv, f) != nv) return 2;
  fclose(f);
  stride = (no + 7) / 8; int s = atoi(a[3]), e = atoi(a[4]); if (e > nv) e = nv;
  bits = calloc(e - s, stride);
  for (int i = s; i < e; i++) {
    uint8_t *row = bits + (size_t)(i - s) * stride; const float *o = P + i * 3;
    for (int k = 0; k < nm; k++) {
      const Mesh *m = M + k; float d = 0; for (int x = 0; x < 3; x += 2) { float g = fmaxf(0, fmaxf(m->lo[x] - o[x], o[x] - m->hi[x])); d += g * g; }
      D[k] = d; Ord[k] = k;
    }
    qsort(Ord, nm, 4, cmp);
    for (int face = 0; face < 5; face++) {
      memset(Z, 0, sizeof Z); memset(I, 255, sizeof I);
      for (int pass = 0; pass < 2; pass++) { if (pass) for (int k = 0; k < N * N; k++) if (I[k] >= 0) row[I[k] >> 3] |= 1 << (I[k] & 7);
      for (int n = 0; n < nm; n++) {
        const Mesh *m = M + Ord[n]; float d = D[Ord[n]]; if (d > 250 * 250) break;
        if ((m->flags >> 1 & 1) != pass || ((m->flags & 1) && d > 60 * 60)) continue;
        if (pass && (row[m->obj >> 3] >> (m->obj & 7) & 1)) continue;
        if (m->count > 60 && hidden(m, o, face)) continue;
        draw(m, o, face, pass, row);
      } }
    }
  }
  f = fopen(a[2], "wb"); fwrite(bits, stride, e - s, f); fclose(f); return 0;
}
