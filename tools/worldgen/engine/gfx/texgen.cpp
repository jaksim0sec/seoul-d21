#include "texgen.h"
#include <cmath>
#include <functional>
#include "../core/math.h"

namespace se {

namespace {

struct Px { float h = 0; vec3 mult{1, 1, 1}; float rough = 1, m = 0, cav = 1; };

inline uint32_t ih(int x, int y, uint32_t s) {
  uint32_t h = (uint32_t)x * 374761393u + (uint32_t)y * 668265263u + s * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  return h ^ (h >> 16);
}
inline float hf(int x, int y, uint32_t s) { return (ih(x, y, s) & 0xFFFFFF) / 16777216.f; }
inline int wrap(int a, int p) { int r = a % p; return r < 0 ? r + p : r; }
inline float sstep(float a, float b, float x) { return smoothstepf(a, b, x); }

// 주기적 값 노이즈 (px, py = 격자 주기)
float vnoise(float x, float y, int px, int py, uint32_t s) {
  int xi = (int)std::floor(x), yi = (int)std::floor(y);
  float fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  int x0 = wrap(xi, px), x1 = wrap(xi + 1, px), y0 = wrap(yi, py), y1 = wrap(yi + 1, py);
  float a = hf(x0, y0, s), b = hf(x1, y0, s), c = hf(x0, y1, s), d = hf(x1, y1, s);
  return lerpf(lerpf(a, b, fx), lerpf(c, d, fx), fy);
}
// u,v ∈ [0,1) 타일 좌표. fu,fv = 기본 주파수(정수)
float fbm(float u, float v, int fu, int fv, int oct, uint32_t s) {
  float sum = 0, amp = 0.5f, norm = 0;
  for (int o = 0; o < oct; ++o) {
    int pu = fu << o, pv = fv << o;
    sum += amp * vnoise(u * pu, v * pv, pu, pv, s + o * 101);
    norm += amp; amp *= 0.5f;
  }
  return sum / norm;
}
// 주기적 셀룰러: F1, F2 (cu, cv = 셀 개수)
void cellular(float u, float v, int cu, int cv, uint32_t s, float& f1, float& f2, int& id) {
  float x = u * cu, y = v * cv;
  int xi = (int)std::floor(x), yi = (int)std::floor(y);
  f1 = f2 = 1e9f; id = 0;
  for (int j = -1; j <= 1; ++j)
    for (int i = -1; i <= 1; ++i) {
      int cx = xi + i, cy = yi + j, wx = wrap(cx, cu), wy = wrap(cy, cv);
      float px = cx + hf(wx, wy, s), py = cy + hf(wx, wy, s + 7);
      float d = std::sqrt((px - x) * (px - x) + (py - y) * (py - y));
      if (d < f1) { f2 = f1; f1 = d; id = wx + wy * 977; } else if (d < f2) f2 = d;
    }
}
inline float segDist(float px, float py, float ax, float ay, float bx, float by) {
  float vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
  float t = clampf((wx * vx + wy * vy) / (vx * vx + vy * vy + 1e-9f), 0, 1);
  float dx = wx - vx * t, dy = wy - vy * t;
  return std::sqrt(dx * dx + dy * dy);
}

// 줄눈 격자 공용: 셀 내 좌표와 줄눈 마스크
struct Grid { int cx, cy; float fx, fy, joint; };
Grid grid(float U, float V, float w, float h, float jw, float rowOffset, int nu, int nv) {
  Grid g;
  int row = (int)std::floor(V / h);
  float uu = U + ((row & 1) ? rowOffset : 0.f);
  g.cx = wrap((int)std::floor(uu / w), nu); g.cy = wrap(row, nv);
  g.fx = uu - std::floor(uu / w) * w; g.fy = V - row * h;
  float ex = std::min(g.fx, w - g.fx), ey = std::min(g.fy, h - g.fy);
  g.joint = 1.f - sstep(jw * 0.35f, jw * 0.65f, std::min(ex, ey));
  return g;
}

// ───────── 간판 글자(가짜 한글 음절 블록): 실제 상호가 아닌 절차적 획 조합 ─────────
struct Glyph { float seg[10][4]; int n = 0; float ring[3] = {-1, 0, 0}; };
Glyph makeGlyph(uint32_t s) {
  Glyph g;
  auto add = [&](float a, float b, float c, float d) { if (g.n < 10) { g.seg[g.n][0] = a; g.seg[g.n][1] = b; g.seg[g.n][2] = c; g.seg[g.n][3] = d; g.n++; } };
  Rng r(s);
  bool vertVowel = r.chance(0.55f), fin = r.chance(0.45f);
  float cx0 = 0.08f, cx1 = vertVowel ? 0.58f : 0.92f, cy0 = fin ? 0.48f : 0.30f, cy1 = 0.92f;
  if (!vertVowel) { cy0 = fin ? 0.62f : 0.50f; }
  // 초성
  int c = r.irange(0, 5);
  float mx = 0.5f * (cx0 + cx1), my = 0.5f * (cy0 + cy1);
  switch (c) {
    case 0: add(cx0, cy1, cx1, cy1); add(cx1, cy1, cx1, cy0); break;                                   // ㄱ
    case 1: add(cx0, cy1, cx0, cy0); add(cx0, cy0, cx1, cy0); break;                                   // ㄴ
    case 2: add(cx0, cy1, cx1, cy1); add(cx0, cy1, cx0, cy0); add(cx0, cy0, cx1, cy0); break;           // ㄷ
    case 3: add(cx0, cy1, cx1, cy1); add(cx0, cy0, cx1, cy0); add(cx0, cy0, cx0, cy1); add(cx1, cy0, cx1, cy1); break;  // ㅁ
    case 4: g.ring[0] = mx; g.ring[1] = my; g.ring[2] = 0.42f * std::min(cx1 - cx0, cy1 - cy0); break;  // ㅇ
    default: add(mx, cy1, cx0, cy0); add(mx, cy1 - 0.08f, cx1, cy0); break;                             // ㅅ
  }
  // 중성
  if (vertVowel) {
    float x = 0.76f; add(x, 0.95f, x, fin ? 0.45f : 0.08f);
    float ty = fin ? 0.70f : 0.52f;
    if (r.chance(0.5f)) add(x, ty, 0.92f, ty); else add(x, ty, 0.62f, ty);
  } else {
    float y = fin ? 0.52f : 0.38f; add(0.08f, y, 0.92f, y);
    if (r.chance(0.5f)) add(0.5f, y, 0.5f, y + 0.1f); else add(0.5f, y, 0.5f, y - 0.1f);
  }
  // 종성
  if (fin) {
    float y0 = 0.08f, y1 = 0.36f;
    if (r.chance(0.5f)) { add(0.15f, y1, 0.85f, y1); add(0.85f, y1, 0.85f, y0); }
    else { add(0.15f, y1, 0.15f, y0); add(0.15f, y0, 0.85f, y0); }
  }
  return g;
}

void pattern(int layer, float u, float v, float tu, float tv, uint32_t seed, Px& o, const void* ctx);

struct SignCtx { std::vector<float> shopStart, shopEnd; std::vector<int> glyphs; std::vector<uint32_t> seeds; };

}  // namespace

const std::vector<PatternInfo>& TexGen::patterns() {
  static const std::vector<PatternInfo> P = {
      {"flat", 1, 1},        {"giwa", 1.2f, 1.32f},  {"brick", 0.8f, 0.536f}, {"tile", 0.69f, 0.39f},
      {"plaster", 2, 2},     {"concrete", 3.6f, 1.8f}, {"asphalt", 2, 2},     {"block", 1.2f, 1.2f},
      {"granite", 2.4f, 2.4f}, {"hwabang", 1.2f, 1.2f}, {"wood", 1, 2},       {"hanji", 0.9f, 2.4f},
      {"metal", 2.4f, 2.4f}, {"urethane", 6, 6},      {"interior", 4.8f, 5.6f}, {"ctxfacade", 4.8f, 6.6f},
      {"ctxglass", 4.5f, 7.8f}, {"sign", 8, 1.2f},    {"soil", 2, 2},         {"forest", 40, 40},
      {"paint", 4, 4},       {"leaf", 2.5f, 2.5f},   {"lattice", 0.6f, 0.6f}, {"wapyeon", 1.2f, 1.2f},
      {"slab", 3, 3},
      {"sign1", 9, 1.2f}, {"sign2", 10, 1.2f}, {"sign3", 8.5f, 1.2f}, {"sign4", 11, 1.2f}, {"sign5", 9.5f, 1.2f}, {"sign6", 10.5f, 1.2f}};
  return P;
}

int TexGen::layerOf(const std::string& name) {
  const auto& P = patterns();
  for (size_t i = 0; i < P.size(); ++i) if (name == P[i].name) return (int)i;
  return -1;
}

namespace {

void pattern(int L, float u, float v, float tu, float tv, uint32_t s, Px& o, const void* ctx) {
  const float U = u * tu, V = v * tv;
  switch (L) {
    case 1: {  // 기와: 용마루 방향 u로 수키와 줄(0.3m), 경사 방향 v로 겹침 단(0.33m)
      float pitch = 0.3f, x = std::fmod(U, pitch) / pitch;
      float t = std::fabs(x - 0.5f) * 2.f;
      float am = 0.022f * (t - 1.f) * (t - 1.f) - 0.022f;            // 암키와 오목
      float su = t < 0.36f ? 0.06f * std::sqrt(1.f - (t / 0.36f) * (t / 0.36f)) : -1.f;  // 수키와 볼록
      int row = wrap((int)std::floor(U / pitch), 4);
      float course = 0.33f, sv = std::fmod(V, course) / course;
      int crs = wrap((int)std::floor(V / course), 4);
      o.h = std::max(am, su) + 0.012f * sv;
      o.cav = (su > 0 ? 1.f : 0.75f + 0.25f * (1 - t)) * (sv < 0.06f ? 0.55f : 1.f) * (t > 0.3f && t < 0.42f ? 0.6f : 1.f);
      float tone = 0.86f + 0.26f * hf(row, crs, s) + (su > 0 ? -0.05f : 0.f);
      float moss = sstep(0.55f, 0.75f, fbm(u, v, 3, 3, 4, s + 9));
      o.mult = vec3(tone) * (vec3(1, 1, 1) * (1 - moss) + vec3(0.85f, 0.95f, 0.75f) * moss);
      o.rough = 0.9f + 0.25f * fbm(u, v, 8, 8, 3, s + 3);
    } break;
    case 2: case 3: {  // 벽돌(0.19×0.057, 줄눈 10mm 오목) / 외장타일(0.225×0.06, 줄눈 5mm)
      bool brick = L == 2;
      float w = brick ? 0.2f : 0.23f, h = brick ? 0.067f : 0.065f, jw = brick ? 0.010f : 0.005f;
      int nu = (int)std::lround(tu / w), nv = (int)std::lround(tv / h);
      Grid g = grid(U, V, w, h, jw, w * 0.5f, nu, nv);
      float r0 = hf(g.cx, g.cy, s), r1 = hf(g.cx, g.cy, s + 5), r2 = hf(g.cx, g.cy, s + 9);
      // 장별 소성 편차 + 그을린 마구리(과소성 벽돌 8%) + 백화
      float face = brick ? (0.80f + 0.36f * r0) * (r1 < 0.08f ? 0.72f : 1.f) : (0.92f + 0.12f * r0);
      float fine = fbm(u, v, nu * 2, nv * 2, 2, s + 11), sand = hf((int)(u * 2048), (int)(v * 2048), s + 13);
      // 모서리 둥글림(아리스) + 이빠짐: 벽돌 가장자리에서 높이가 떨어진다
      float ex = std::min(g.fx, w - g.fx) - jw * 0.5f, ey = std::min(g.fy, h - g.fy) - jw * 0.5f;
      float edge = std::max(0.f, std::min(ex, ey));
      float bevel = sstep(0.f, brick ? 0.006f : 0.002f, edge);
      float chipN = fbm(u, v, nu * 3, nv * 3, 2, s + 17);
      float chip = brick ? (1.f - sstep(0.f, 0.012f, edge)) * sstep(0.62f, 0.7f, chipN) : 0.f;
      float tilt = brick ? (r2 - 0.5f) * 0.0025f : 0.f;   // 장마다 미세한 면 기울기·돌출 편차
      float efflo = brick ? sstep(0.72f, 0.9f, fbm(u, v, 3, 5, 4, s + 19)) * (1.f - g.joint) * 0.25f : 0.f;
      vec3 tint(face * (brick ? 1.0f + 0.06f * (r1 - 0.5f) : 1.f), face, face * (brick ? 1.0f - 0.08f * (r1 - 0.5f) : 1.f));
      o.mult = tint * (0.94f + 0.12f * fine) * (0.93f + 0.14f * sand) * (1.f - 0.25f * chip) + vec3(efflo);
      o.m = std::max(g.joint, chip * 0.6f);
      float jd = brick ? 0.009f : 0.003f;
      o.h = (1 - g.joint) * (bevel * (0.0015f + tilt * (g.fx / w - 0.5f) * 2.f + (r2 - 0.5f) * 0.0015f) + fine * (brick ? 0.0012f : 0.0003f) + sand * 0.0004f)
            - g.joint * jd - chip * 0.004f;
      o.cav = (1.f - 0.5f * g.joint) * (0.85f + 0.15f * bevel) * (1.f - 0.3f * chip);
      o.rough = brick ? 0.95f + 0.1f * sand : (0.6f + 0.3f * r0);   // 타일은 유약 광택 편차
    } break;
    case 4: {  // 회벽/도장
      float n = fbm(u, v, 6, 6, 5, s), n2 = fbm(u, v, 40, 40, 2, s + 2);
      o.mult = vec3(0.93f + 0.12f * n + 0.04f * (n2 - 0.5f));
      o.h = 0.0015f * n + 0.0006f * n2;
      o.rough = 0.95f + 0.1f * n2;
    } break;
    case 5: {  // 노출 콘크리트: 거푸집 1.8×0.9 이음 + 폼타이 구멍
      Grid g = grid(U, V, 1.8f, 0.9f, 0.008f, 0, 2, 2);
      float tone = 0.9f + 0.16f * hf(g.cx, g.cy, s);
      float n = fbm(u, v, 4, 2, 5, s + 1);
      o.mult = vec3(tone * (0.9f + 0.2f * n));
      float hole = 1e9f;
      for (float hx : {0.3f, 0.9f, 1.5f}) for (float hy : {0.225f, 0.675f}) hole = std::min(hole, std::hypot(g.fx - hx, g.fy - hy));
      float hm = 1.f - sstep(0.010f, 0.014f, hole);
      o.h = -0.003f * g.joint - 0.01f * hm + 0.001f * n;
      o.cav = 1.f - 0.3f * g.joint - 0.6f * hm;
    } break;
    case 6: {  // 아스팔트: 골재(셀룰러 ~11mm) + 바인더 + 마모 노출 + 굴곡 균열(도메인 워프) + 실링재(2차색)
      int nc = std::max(8, (int)std::lround(tu / 0.011f));
      float f1, f2; int id; cellular(u, v, nc, nc, s + 21, f1, f2, id);
      float stone = 1.f - sstep(0.3f, 0.48f, f1);
      float sb = hf(id, 3, s);
      float tone = 0.6f + 0.95f * sb * sb;
      float wear = fbm(u, v, 4, 4, 4, s + 30);
      float exposed = sstep(0.35f, 0.75f, wear);
      float a = lerpf(0.55f, tone, stone * (0.4f + 0.6f * exposed));
      float wu = u + 0.035f * (fbm(u, v, 6, 6, 3, s + 40) - 0.5f), wv = v + 0.035f * (fbm(u, v, 6, 6, 3, s + 41) - 0.5f);
      float c1, c2; int cid; cellular(wu, wv, 4, 4, s + 8, c1, c2, cid);
      float crack = (1.f - sstep(0.006f, 0.014f, c2 - c1)) * sstep(0.62f, 0.72f, fbm(u, v, 2, 2, 4, s + 6));
      float patch = fbm(u, v, 2, 2, 3, s + 4);
      float pm = 1.f - 0.1f * sstep(0.6f, 0.72f, patch) + 0.05f * sstep(0.3f, 0.2f, patch);
      o.mult = vec3(a * pm * (0.92f + 0.16f * fbm(u, v, 16, 16, 2, s + 50)) * 1.42f);
      o.m = crack;
      o.h = 0.0022f * stone * (0.5f + 0.5f * sb) - 0.004f * crack;
      o.cav = (1.f - 0.35f * (1.f - stone)) * (1.f - 0.4f * crack);
      o.rough = 0.92f + 0.12f * (1.f - stone) - 0.12f * exposed * stone;
    } break;
    case 7: {  // 보도블럭 0.3 격자, 블록별 색조
      Grid g = grid(U, V, 0.3f, 0.3f, 0.006f, 0, 4, 4);
      float r = hf(g.cx, g.cy, s);
      vec3 tone = r < 0.18f ? vec3(1.25f, 0.95f, 0.9f) : vec3(0.88f + 0.22f * r);
      float n = fbm(u, v, 12, 12, 3, s + 3);
      float edge = std::min(std::min(g.fx, 0.3f - g.fx), std::min(g.fy, 0.3f - g.fy));
      o.mult = tone * (0.92f + 0.14f * n);
      o.m = g.joint;
      o.h = -0.004f * (1.f - sstep(0.0f, 0.012f, edge)) + 0.0008f * n;
      o.cav = 1.f - 0.4f * g.joint;
    } break;
    case 8: {  // 화강석 판석 0.6, 반점
      Grid g = grid(U, V, 0.6f, 0.6f, 0.004f, 0, 4, 4);
      int px = (int)(u * 512), py = (int)(v * 512);
      float sp = hf(px, py, s + 2), tone = 0.9f + 0.18f * hf(g.cx, g.cy, s);
      float speck = sp > 0.93f ? 0.55f : (sp < 0.12f ? 1.35f : 1.f);
      o.mult = vec3(tone * speck * (0.95f + 0.1f * fbm(u, v, 8, 8, 3, s)));
      o.m = g.joint; o.h = -0.002f * g.joint; o.cav = 1.f - 0.35f * g.joint;
      o.rough = 0.85f + 0.3f * sp;
    } break;
    case 9: {  // 화방벽 사괴석: 0.3 석재 + 넓은 회 줄눈(2차색)
      Grid g = grid(U, V, 0.3f, 0.3f, 0.034f, 0.15f, 4, 4);
      float r = hf(g.cx, g.cy, s), n = fbm(u, v, 16, 16, 3, s + 5);
      float ex = std::min(g.fx, 0.3f - g.fx), ey = std::min(g.fy, 0.3f - g.fy);
      float dome = sstep(0.0f, 0.06f, std::min(ex, ey));
      o.mult = vec3(0.8f + 0.35f * r) * (0.9f + 0.2f * n);
      o.m = g.joint;
      o.h = 0.012f * dome * (1 - g.joint) + 0.002f * n;
      o.cav = 1.f - 0.35f * g.joint;
    } break;
    case 10: {  // 목재: 판재 폭 편차 + 나이테(곧은결/무늬결 혼합) + 옹이 + 관공(cav) + 손때 광택
      float bw = 0.16f;
      int board = (int)std::floor(U / bw);
      float rb = hf(wrap(board, 64), 1, s), rb2 = hf(wrap(board, 64), 2, s);
      float warp = fbm(u, v, 3, 1, 3, s + board) * 5.f;
      float ringF = lerpf(55.f, 120.f, rb);
      float cathedral = rb2 < 0.35f ? std::sin((V * 2.2f + board) * 3.1f) * 0.05f : 0.f;   // 무늬결
      float x = U * ringF + warp * 2.5f + cathedral * ringF + std::sin(V * 9.f + rb * 6.f) * 0.6f;
      float ring = std::fabs(std::sin(x * 3.14159f));
      ring = std::pow(ring, 3.f);                                      // 춘재/추재: 짙은 띠는 가늘게
      float pores = hf((int)(u * 1024), (int)(v * 256), s + 5);
      // 옹이
      float kx = (board + 0.5f) * bw, ky = (std::floor(V / 0.9f) + 0.3f + 0.4f * rb2) * 0.9f;
      float kd = std::hypot((U - kx) / 0.6f, (V - ky) / 1.3f);
      float knot = rb < 0.3f ? 1.f - sstep(0.012f, 0.03f, kd) : 0.f;
      float n = fbm(u, v, 24, 4, 3, s + 2);
      float boardTone = 0.84f + 0.3f * rb;
      o.mult = vec3(boardTone * (0.78f + 0.3f * (1.f - ring) + 0.1f * (n - 0.5f)) * (1.f - 0.45f * knot) * (0.95f + 0.1f * pores));
      o.mult = o.mult * vec3(1.0f + 0.05f * (rb2 - 0.5f), 1.f, 1.0f - 0.06f * (rb2 - 0.5f));
      float seam = 1.f - sstep(0.001f, 0.003f, std::min(std::fmod(U, bw), bw - std::fmod(U, bw)));
      o.h = 0.0007f * (1.f - ring) - 0.0006f * pores * ring - 0.002f * seam - 0.001f * knot;
      o.cav = (1.f - 0.25f * ring * pores) * (1.f - 0.5f * seam);
      o.rough = 0.82f + 0.25f * ring - 0.15f * knot;
    } break;
    case 11: {  // 띠살: 세로살 0.09m 간격 + 3개 띠(가로살 3줄씩), 창호지 섬유
      float sw = 0.018f;
      float xs = std::fmod(U, 0.09f), dv = std::min(xs, 0.09f - xs);
      float salV = 1.f - sstep(sw * 0.4f, sw * 0.6f, dv);
      float salH = 0;
      for (float b : {0.75f, 1.5f, 2.2f})
        for (int k = -1; k <= 1; ++k) salH = std::max(salH, 1.f - sstep(sw * 0.4f, sw * 0.6f, std::fabs(V - (b + k * 0.05f))));
      float sal = std::max(salV, salH);
      float fib = fbm(u, v, 30, 80, 2, s);
      o.mult = vec3(0.95f + 0.1f * fib);
      o.m = sal; o.h = 0.008f * sal; o.cav = 1.f - 0.25f * sal;
    } break;
    case 12: {  // 금속 판넬 1.2 + 헤어라인
      Grid g = grid(U, V, 1.2f, 1.2f, 0.01f, 0, 2, 2);
      float brush = fbm(u, v, 2, 160, 2, s);
      o.mult = vec3((0.94f + 0.1f * hf(g.cx, g.cy, s)) * (0.95f + 0.1f * brush));
      o.h = -0.004f * g.joint; o.cav = 1.f - 0.4f * g.joint;
      o.rough = 0.8f + 0.4f * brush;
    } break;
    case 13: {  // 옥상 우레탄: 덧칠 얼룩 + 롤러 자국 + 마모
      float p = fbm(u, v, 3, 3, 4, s), roll = fbm(u, v, 40, 4, 2, s + 1), wear = fbm(u, v, 8, 8, 3, s + 2);
      o.mult = vec3(0.82f + 0.3f * p + 0.06f * (roll - 0.5f));
      if (wear > 0.68f) o.mult = o.mult * vec3(1.6f, 1.15f, 1.2f);  // 바닥 노출
      o.rough = 0.8f + 0.5f * wear;
      o.h = 0.0008f * roll;
    } break;
    case 14: {  // 창 너머 실내: 셀별 커튼/블라인드/빈 방 (2차색 = 커튼)
      int cx = wrap((int)std::floor(U / 1.2f), 4), cy = wrap((int)std::floor(V / 1.4f), 4);
      float fx = std::fmod(U, 1.2f) / 1.2f, fy = std::fmod(V, 1.4f) / 1.4f;
      float r = hf(cx, cy, s);
      float m = 0;
      if (r < 0.32f) m = (fx < 0.22f || fx > 0.78f) ? 1.f : 0.f;                       // 양쪽 커튼
      else if (r < 0.50f) m = (std::fmod(fy * 22.f, 1.f) < 0.55f) ? 0.45f : 0.f;        // 블라인드
      else if (r < 0.7f) m = 1.f;                                                        // 닫힌 커튼
      o.m = m;
      o.mult = vec3(0.82f + 0.4f * hf(cx, cy, s + 3));
      o.rough = 1.f;
    } break;
    case 15: {  // 원경 입면: 1.6m 베이 × 3.3m 층, 창(2차색 = 유리)
      float fx = std::fmod(U, 1.6f), fy = std::fmod(V, 3.3f);
      int cx = wrap((int)std::floor(U / 1.6f), 3), cy = wrap((int)std::floor(V / 3.3f), 2);
      float win = sstep(0.18f, 0.2f, fx) * (1 - sstep(1.4f, 1.42f, fx)) * sstep(0.88f, 0.9f, fy) * (1 - sstep(2.5f, 2.52f, fy));
      float mull = 1.f - sstep(0.02f, 0.03f, std::fabs(fx - 0.8f));
      float slab = 1.f - sstep(0.1f, 0.14f, std::min(fy, 3.3f - fy));
      o.m = win * (1 - mull);
      o.mult = vec3(win > 0.5f ? 0.6f + 1.0f * hf(cx, cy, s) : 0.95f + 0.1f * fbm(u, v, 4, 4, 3, s)) * (1 - 0.15f * slab);
      o.h = -0.01f * win + 0.004f * slab;
      o.cav = 1.f - 0.3f * win;
    } break;
    case 16: {  // 원경 커튼월: 1.5m 멀리언, 3.9m 층마다 스팬드럴 (2차색 = 프레임/스팬드럴)
      float fx = std::fmod(U, 1.5f), fy = std::fmod(V, 3.9f);
      int cx = wrap((int)std::floor(U / 1.5f), 3), cy = wrap((int)std::floor(V / 3.9f), 2);
      float mull = 1.f - sstep(0.025f, 0.035f, std::min(fx, 1.5f - fx));
      float span = sstep(2.95f, 3.0f, fy);
      o.m = std::max(mull, span);
      o.mult = vec3(0.88f + 0.24f * hf(cx, cy, s));
      o.rough = 0.7f + 0.9f * hf(cx, cy, s + 1);
      o.h = 0.004f * mull;
    } break;
    case 17: {  // 간판: 점포별 가짜 한글 음절 (2차색 = 글자색)
      const SignCtx& sc = *(const SignCtx*)ctx;
      o.mult = vec3(0.96f + 0.08f * fbm(u, v, 8, 2, 2, s));
      o.rough = 0.8f;
      const float gy0 = 0.30f, gy1 = 0.88f, gh = gy1 - gy0, gw = gh * 0.9f, gap = gh * 0.12f;
      if (V < gy0 - 0.05f || V > gy1 + 0.05f) break;
      for (size_t k = 0; k < sc.shopStart.size(); ++k) {
        if (U < sc.shopStart[k] || U >= sc.shopEnd[k]) continue;
        int n = sc.glyphs[k];
        float total = n * gw + (n - 1) * gap, x0 = 0.5f * (sc.shopStart[k] + sc.shopEnd[k]) - total * 0.5f;
        int gi = (int)std::floor((U - x0) / (gw + gap));
        if (gi < 0 || gi >= n) break;
        float lx = (U - x0 - gi * (gw + gap)) / gw, ly = (V - gy0) / gh;
        if (lx > 1.f) break;
        Glyph g = makeGlyph(sc.seeds[k] * 2246822519u + (uint32_t)gi * 3266489917u);
        float d = 1e9f;
        for (int q = 0; q < g.n; ++q) d = std::min(d, segDist(lx, ly, g.seg[q][0], g.seg[q][1], g.seg[q][2], g.seg[q][3]));
        if (g.ring[0] >= 0) d = std::min(d, std::fabs(std::hypot(lx - g.ring[0], ly - g.ring[1]) - g.ring[2]));
        float st = 0.075f;
        o.m = 1.f - sstep(st * 0.8f, st * 1.15f, d);
        o.h = 0.003f * o.m;
        break;
      }
    } break;
    case 18: {  // 마사토
      int px = (int)(u * 512), py = (int)(v * 512);
      float g = hf(px, py, s), n = fbm(u, v, 6, 6, 4, s + 1);
      float f1, f2; int id; cellular(u, v, 40, 40, s + 3, f1, f2, id);
      float peb = 1.f - sstep(0.18f, 0.25f, f1);
      o.mult = vec3(0.85f + 0.3f * g * 0.6f + 0.2f * n) * (peb > 0.5f ? 1.15f + 0.2f * hf(id, 0, s) : 1.f);
      o.h = 0.004f * peb + 0.001f * g;
    } break;
    case 19: case 21: {  // 숲 수관 / 잎 덩어리
      int cells = L == 19 ? 12 : 6;
      float f1, f2; int id; cellular(u, v, cells, cells, s, f1, f2, id);
      float bump = 1.f - f1;
      float r = hf(id, 1, s);
      vec3 tint = L == 19 ? (r < 0.25f ? vec3(1.5f, 1.15f, 0.6f) : (r < 0.4f ? vec3(1.4f, 0.8f, 0.5f) : vec3(0.9f + 0.3f * r)))
                          : vec3(0.75f + 0.5f * r, 0.75f + 0.45f * r, 0.8f);
      o.mult = tint * (0.55f + 0.6f * bump);
      o.h = (L == 19 ? 0.8f : 0.05f) * bump;
      o.cav = 0.6f + 0.4f * bump;
    } break;
    case 20: {  // 노면 도료 마모 (2차색 = 아스팔트 드러남)
      float w = fbm(u, v, 6, 6, 4, s);
      int px = (int)(u * 512), py = (int)(v * 512);
      o.m = sstep(0.6f, 0.68f, w) + (hf(px, py, s) > 0.9f ? 0.6f : 0.f);
      o.m = std::min(o.m, 1.f);
      o.mult = vec3(0.92f + 0.12f * w);
    } break;
    case 22: {  // 정격자 살창: 살(2차색) 폭 14mm, 간격 60mm
      float gx = std::fmod(U, 0.06f), gy = std::fmod(V, 0.06f);
      float dx = std::min(gx, 0.06f - gx), dy = std::min(gy, 0.06f - gy);
      float bar = 1.f - sstep(0.005f, 0.008f, std::min(dx, dy));
      o.m = bar; o.h = 0.006f * bar; o.cav = 1.f - 0.35f * bar;
      o.mult = vec3(0.9f + 0.2f * fbm(u, v, 6, 6, 2, s));
    } break;
    case 23: {  // 와편 담장: 기와 단면을 가로로 켜켜이 (켜 높이 0.05, 회 줄눈 2차색)
      float row = std::floor(V / 0.05f), fy = std::fmod(V, 0.05f) / 0.05f;
      float joint = 1.f - sstep(0.12f, 0.22f, std::min(fy, 1.f - fy) * 2.f);
      int seg = (int)std::floor((U + hf((int)row, 0, s) * 0.3f) / 0.3f);
      float tone = 0.82f + 0.3f * hf(seg & 3, wrap((int)row, 24), s);
      o.m = joint; o.h = 0.006f * (1.f - joint) * std::sin(fy * 3.14159f);
      o.cav = 1.f - 0.4f * joint;
      o.mult = vec3(tone);
    } break;
    case 24: {  // 현장타설 바닥 콘크리트: 빗자루 결 + 3m 컷팅 줄눈 + 잔골재 + 보수 덧바름 + 물때
      Grid g = grid(U, V, 1.5f, 3.0f, 0.007f, 0.f, 2, 1);
      float broom = fbm(u, v, 3, 220, 2, s + 3);
      float sandp = hf((int)(u * 1536), (int)(v * 1536), s + 7);
      float stain = fbm(u, v, 3, 3, 4, s + 11);
      float patchN = fbm(u, v, 2, 2, 3, s + 13);
      float patch = sstep(0.62f, 0.66f, patchN);
      float tone = 0.9f + 0.18f * hf(g.cx, g.cy, s);
      o.mult = vec3(tone * (0.9f + 0.12f * broom + 0.08f * (sandp - 0.5f)) * (1.f - 0.18f * sstep(0.55f, 0.8f, stain)) * (1.f + 0.12f * patch));
      o.m = g.joint;
      o.h = 0.0006f * broom + 0.0003f * sandp - 0.005f * g.joint + 0.0015f * patch;
      o.cav = (1.f - 0.5f * g.joint) * (1.f - 0.1f * (1.f - patch) * sstep(0.6f, 0.64f, patchN + 0.03f));
      o.rough = 0.92f + 0.1f * sandp - 0.1f * patch;
    } break;
    default: break;
  }
}

}  // namespace

void TexGen::generate(int layer, int N, uint32_t seed, uint8_t* A, uint8_t* Nrm) {
  const auto& P = patterns();
  float tu = P[(size_t)layer].tileU, tv = P[(size_t)layer].tileV;
  SignCtx sc;
  const std::string pname = P[(size_t)layer].name;
  const int kind = pname.rfind("sign", 0) == 0 ? 17 : layer;   // sign1..6 = 같은 생성기, 다른 시드·폭 → 상호 반복 제거
  if (kind == 17) {
    Rng r(seed * 2654435761u + (uint32_t)layer * 40503u + 17u);   // 레이어마다 다른 상호 묶음
    float u = 0;
    while (u < tu - 0.01f) {
      float w = r.range(1.8f, 4.2f);
      if (tu - (u + w) < 2.2f) w = tu - u;
      sc.shopStart.push_back(u); sc.shopEnd.push_back(u + w);
      sc.glyphs.push_back(std::max(2, std::min(5, (int)((w - 0.6f) / 0.62f)) - r.irange(0, 1)));
      sc.seeds.push_back(r.next());
      u += w;
    }
  }
  std::vector<Px> px((size_t)N * N);
  for (int j = 0; j < N; ++j)
    for (int i = 0; i < N; ++i) {
      Px p;
      pattern(kind, (i + 0.5f) / N, (j + 0.5f) / N, tu, tv, seed + layer * 7919u, p, &sc);
      px[(size_t)j * N + i] = p;
    }
  const float du = tu / N, dv = tv / N;
  auto H = [&](int i, int j) { return px[(size_t)wrap(j, N) * N + wrap(i, N)].h; };
  for (int j = 0; j < N; ++j)
    for (int i = 0; i < N; ++i) {
      const Px& p = px[(size_t)j * N + i];
      float dhdu = (H(i + 1, j) - H(i - 1, j)) / (2 * du), dhdv = (H(i, j + 1) - H(i, j - 1)) / (2 * dv);
      vec3 n = normalize(vec3(-dhdu, -dhdv, 1.f));
      uint8_t* a = A + ((size_t)j * N + i) * 4;
      uint8_t* q = Nrm + ((size_t)j * N + i) * 4;
      auto b = [](float x) { return (uint8_t)std::lround(clampf(x, 0.f, 1.f) * 255.f); };
      a[0] = b(p.mult.x * 0.5f); a[1] = b(p.mult.y * 0.5f); a[2] = b(p.mult.z * 0.5f); a[3] = b(p.rough * 0.5f);
      q[0] = b(n.x * 0.5f + 0.5f); q[1] = b(n.y * 0.5f + 0.5f); q[2] = b(p.cav); q[3] = b(p.m);
    }
}

}  // namespace se
