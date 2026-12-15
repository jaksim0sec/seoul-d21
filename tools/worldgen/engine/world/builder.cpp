#include <cstdlib>
#include "builder.h"
#include "facade.h"
#include "props.h"
#include <cmath>
#include "../gfx/gl.h"

namespace se {

static inline float sq(float x) { return x * x; }

// ───────────────────────── MaterialTable ─────────────────────────
bool MaterialTable::load(const Json& j) {
  defs_.clear(); index_.clear();
  for (auto& m : j["materials"].elements()) {
    MaterialDef d;
    d.id = m["id"].str();
    d.albedo = {m["albedo"][0].f(), m["albedo"][1].f(), m["albedo"][2].f()};
    d.rough = m["rough"].f(0.8f); d.metal = m["metal"].f(0);
    d.tex = m["tex"];
    index_[d.id] = (int)defs_.size();
    defs_.push_back(d);
  }
  return !defs_.empty();
}
int MaterialTable::operator()(const std::string& id) const {
  auto it = index_.find(id);
  if (it == index_.end()) { SE_LOG("[mat] unknown material '%s'", id.c_str()); return 0; }
  return it->second;
}

// ───────────────────────── LotFrame ─────────────────────────
LotFrame::LotFrame(const Lot& lot) : r(lot.r), f(lot.front) {
  bool ns = (f == Face::N || f == Face::S);
  W = ns ? r.w() : r.d();
  D = ns ? r.d() : r.w();
}
vec3 LotFrame::P(float u, float y, float w) const {
  switch (f) {
    case Face::S: return {r.x0 + u, y, r.z1 - w};
    case Face::N: return {r.x1 - u, y, r.z0 + w};
    case Face::E: return {r.x1 - w, y, r.z0 + u};
    default:      return {r.x0 + w, y, r.z1 - u};
  }
}
Rect LotFrame::rectLocal(float u0, float w0, float u1, float w1) const {
  vec3 a = P(u0, 0, w0), b = P(u1, 0, w1);
  return {std::min(a.x, b.x), std::min(a.z, b.z), std::max(a.x, b.x), std::max(a.z, b.z)};
}
static int worldFace(vec3 n) {
  if (n.x > 0.5f) return 0; if (n.x < -0.5f) return 1;
  if (n.z > 0.5f) return 4; return 5;
}
void LotFrame::box(MeshBuilder& mb, float u0, float w0, float u1, float w1, float y0, float y1,
                   int front, int back, int left, int right, int top, int bottom) const {
  Rect q = rectLocal(u0, w0, u1, w1);
  vec3 o = P(0, 0, 0), du = P(1, 0, 0) - o, dw = P(0, 0, 1) - o;
  int m[6] = {-1, -1, top, bottom, -1, -1};
  m[worldFace(-dw)] = front; m[worldFace(dw)] = back;
  m[worldFace(-du)] = left;  m[worldFace(du)] = right;
  mb.box({q.x0, y0, q.z0}, {q.x1, y1, q.z1}, m);
}

static void quadOut(MeshBuilder& mb, vec3 a, vec3 b, vec3 c, vec3 d, vec3 out, int mat) {
  vec3 n = cross(b - a, c - a);
  if (dot(n, out) < 0) mb.quad(d, c, b, a, mat); else mb.quad(a, b, c, d, mat);
}

static Rect inset(const Rect& r, float k) { return {r.x0 + k, r.z0 + k, r.x1 - k, r.z1 - k}; }

// ───────────────────────── 한옥 날개 지붕 ─────────────────────────
// 지붕곡(오목 단면) + 앙곡(추녀 끝 들림) + 팔작(하부 우진각 + 상부 맞배, 경계에 합각벽)
void CityBuilder::hanokWingRoof(MeshBuilder& mb, const WingRoof& w, int giwa, int mortar, int gableMat) {
  const int rafter = w.rafterMat >= 0 ? w.rafterMat : M("hanok_wood");
  const bool ax = w.alongX;
  float s0w = ax ? w.wing.x0 : w.wing.z0, s1w = ax ? w.wing.x1 : w.wing.z1;
  float t0w = ax ? w.wing.z0 : w.wing.x0, t1w = ax ? w.wing.z1 : w.wing.x1;
  float tc = 0.5f * (t0w + t1w), hw = 0.5f * (t1w - t0w) + w.overhang;
  float S0 = s0w - (w.open0 ? w.ext0 : w.overhang), S1 = s1w + (w.open1 ? w.ext1 : w.overhang);
  float c = w.concavity, R = w.rise;
  float eaveY = w.wallTop - R * std::pow(w.overhang / hw, c) + 0.04f;
  float eg = std::min(hw * w.gableStart, (S1 - S0 - 0.6f) * 0.5f);
  float sA = w.open0 ? S0 : S0 + eg, sB = w.open1 ? S1 : S1 - eg;

  auto H = [&](float s, float t, int region) {
    float at = std::fabs(t - tc), x = 1.f - at / hw, e0 = s - S0, e1 = S1 - s;
    if (region == 0) x = std::min(x, e0 / hw);
    if (region == 2) x = std::min(x, e1 / hw);
    x = std::max(x, 0.f);
    float y = eaveY + R * std::pow(x, c);
    float p0 = w.open0 ? 0.f : sq(std::max(0.f, 1.f - e0 / (1.6f * hw)));
    float p1 = w.open1 ? 0.f : sq(std::max(0.f, 1.f - e1 / (1.6f * hw)));
    return y + w.lift * sq(std::min(at / hw, 1.f)) * std::max(p0, p1);
  };
  auto WP = [&](float s, float t, float y) { return ax ? vec3(s, y, t) : vec3(t, y, s); };

  const int nt = 16;
  auto region = [&](float sa, float sb, int ns, int reg) {
    if (sb - sa < 1e-3f) return;
    auto hTop = [&](float x, float z) { return ax ? H(x, z, reg) : H(z, x, reg); };
    auto hBot = [&](float x, float z) { return (ax ? H(x, z, reg) : H(z, x, reg)) - w.slab; };
    float x0 = ax ? sa : tc - hw, x1 = ax ? sb : tc + hw, z0 = ax ? tc - hw : sa, z1 = ax ? tc + hw : sb;
    int nx = ax ? ns : nt, nz = ax ? nt : ns;
    mb.heightGrid(x0, z0, x1, z1, nx, nz, hTop, giwa, false, !ax);  // UV u = 용마루 방향 → 기와골 정렬
    mb.heightGrid(x0, z0, x1, z1, nx, nz, hBot, rafter, true, ax);  // 서까래 결 = 경사 방향
    // 측면 처마 단면(평고대)
    for (int side = -1; side <= 1; side += 2) {
      float t = tc + side * hw;
      vec3 out = ax ? vec3(0, 0, (float)side) : vec3((float)side, 0, 0);
      for (int i = 0; i < ns; ++i) {
        float a = sa + (sb - sa) * i / ns, b = sa + (sb - sa) * (i + 1) / ns;
        float ya = H(a, t, reg), yb = H(b, t, reg);
        quadOut(mb, WP(a, t, ya), WP(b, t, yb), WP(b, t, yb - w.slab), WP(a, t, ya - w.slab), out, giwa);
      }
    }
  };
  if (!w.open0) region(S0, sA, 6, 0);
  region(sA, sB, std::max(4, (int)((sB - sA) / 0.8f)), 1);
  if (!w.open1) region(sB, S1, 6, 2);

  // 끝단 처마 단면 + 합각벽
  for (int end = 0; end < 2; ++end) {
    bool open = end == 0 ? w.open0 : w.open1;
    float sEdge = end == 0 ? S0 : S1, sGable = end == 0 ? sA : sB;
    int regEnd = open ? 1 : (end == 0 ? 0 : 2);
    vec3 out = ax ? vec3(end == 0 ? -1.f : 1.f, 0, 0) : vec3(0, 0, end == 0 ? -1.f : 1.f);
    for (int j = 0; j < nt; ++j) {
      float ta = tc - hw + 2 * hw * j / nt, tb = tc - hw + 2 * hw * (j + 1) / nt;
      float ya = H(sEdge, ta, regEnd), yb = H(sEdge, tb, regEnd);
      quadOut(mb, WP(sEdge, ta, ya), WP(sEdge, tb, yb), WP(sEdge, tb, yb - w.slab), WP(sEdge, ta, ya - w.slab), out, giwa);
      if (!open) {
        float la = H(sGable, ta, regEnd), lb = H(sGable, tb, regEnd);
        float ua = H(sGable, ta, 1), ub = H(sGable, tb, 1);
        if (ua - la > 1e-3f || ub - lb > 1e-3f)
          quadOut(mb, WP(sGable, ta, la), WP(sGable, tb, lb), WP(sGable, tb, ub), WP(sGable, ta, ua), out, gableMat);
      }
    }
  }
  // ── 수키와 실기하: 기와골 텍스처(0.3m 피치, U=s)와 정렬된 반원 줄. 우진각 구간은 추녀선에서 잘림. 처마 끝 캡 = 수막새
  if (detail_) {
    std::vector<vec2> suk; for(int k=0;k<=8;++k){float a=kPi*k/8; suk.push_back({.074f*std::cos(a),.074f*std::sin(a)});}
    const float pitch = 0.3f;
    for (int side = -1; side <= 1; side += 2) {
      float sStart = std::ceil((S0 - 0.15f) / pitch) * pitch + 0.15f;
      for (float s = sStart; s < S1 - 0.05f; s += pitch) {
        int reg = (!w.open0 && s < sA) ? 0 : ((!w.open1 && s > sB) ? 2 : 1);
        float e = reg == 0 ? s - S0 : (reg == 2 ? S1 - s : 1e9f);
        float at0 = std::max(0.2f, hw - e + 0.12f);   // 추녀선 바깥만
        if (at0 > hw - 0.25f) continue;
        std::vector<vec3> path;
        const int NS = 5;
        for (int k = 0; k <= NS; ++k) {
          float at = at0 + (hw + 0.02f - at0) * k / NS;
          float t = tc + side * at;
          path.push_back(WP(s, t, H(s, t, reg) + 0.006f));
        }
        size_t begin=detail_->v.size();
        detail_->sweep(suk, false, path, false, vec3(0, 1, 0), giwa, false);
        // Continuous normal and UV field over the curved ceramic, not face-wise projection.
        for(size_t vi=begin;vi<detail_->v.size();++vi){auto& v=detail_->v[vi];float ss=ax?v.px:v.pz,tt=ax?v.pz:v.px;
          float u=clampf((ss-s)/.074f,-1.f,1.f),up=std::sqrt(std::max(0.f,1.f-u*u));
          float slope=(H(s,tt+.01f,reg)-H(s,tt-.01f,reg))/.02f;
          vec3 n=normalize(ax?vec3(u,up,-up*slope):vec3(-up*slope,up,u));v.nx=n.x;v.ny=n.y;v.nz=n.z;v.u=ss;v.v=tt;
        }
        vec3 e1=path.back(), dvec=normalize(path.back()-path[path.size()-2]);
        std::vector<vec2> plug; for(int q=0;q<=12;++q){float a=kPi*q/12;plug.push_back({.072f*std::cos(a),.072f*std::sin(a)});}
        detail_->sweep(plug,true,{e1-dvec*.008f,e1+dvec*.024f},false,vec3(0,1,0),giwa,true);
      }
    }
    // 물받이 + 선홈통 (개보수 한옥)
    if (w.gutter) {
      const std::vector<vec2> gut{{0.07f, 0.04f}, {0.07f, -0.04f}, {0.035f, -0.075f}, {-0.035f, -0.075f}, {-0.07f, -0.04f}, {-0.07f, 0.04f}};
      int mG = M("metal_panel");
      for (int side = -1; side <= 1; side += 2) {
        std::vector<vec3> gp;
        float t = tc + side * (hw + 0.06f);
        float sa = S0 + 0.3f, sb = S1 - 0.3f;
        for (int k = 0; k <= 12; ++k) { float s = sa + (sb - sa) * k / 12; int reg = (!w.open0 && s < sA) ? 0 : ((!w.open1 && s > sB) ? 2 : 1); gp.push_back(WP(s, t, H(s, tc + side * hw, reg) - 0.12f)); }
        detail_->sweep(gut, false, gp, false, vec3(0, 1, 0), mG, true);
        // 선홈통: 물받이 끝 → 벽선으로 꺾여 → 수직 하강 → 바닥에서 바깥으로
        vec3 top = gp.back();
        float tw = tc + side * (hw - w.overhang + 0.08f);
        vec3 wallTopPt = WP(sb, tw, top.y - 0.45f), wallBot = WP(sb, tw, 0.35f), outBot = WP(sb, tw + side * 0.18f, 0.06f);
        detail_->beam(top, wallTopPt, 0.075f, 0.075f, mG);
        detail_->beam(wallTopPt, wallBot, 0.075f, 0.075f, mG);
        detail_->beam(wallBot, outBot, 0.075f, 0.075f, mG);
      }
    }
  }
  // 마루 단면: 회반죽 몸체(양성) + 둥근 기와 갓 — 프로파일 스윕
  const std::vector<vec2> ridgeBody{{0.18f, -0.14f}, {0.18f, 0.3f}, {0.13f, 0.37f}, {-0.13f, 0.37f}, {-0.18f, 0.3f}, {-0.18f, -0.14f}};
  const std::vector<vec2> ridgeCap{{0.21f, 0.34f}, {0.21f, 0.38f}, {0.1f, 0.45f}, {-0.1f, 0.45f}, {-0.21f, 0.38f}, {-0.21f, 0.34f}};
  const std::vector<vec2> hipBody{{0.11f, -0.05f}, {0.11f, 0.1f}, {0.07f, 0.15f}, {-0.07f, 0.15f}, {-0.11f, 0.1f}, {-0.11f, -0.05f}};
  const std::vector<vec2> hipCap{{0.135f, 0.12f}, {0.135f, 0.16f}, {0.06f, 0.2f}, {-0.06f, 0.2f}, {-0.135f, 0.16f}, {-0.135f, 0.12f}};
  for (int end = 0; end < 2; ++end) {
    if (end == 0 ? w.open0 : w.open1) continue;
    int reg = end == 0 ? 0 : 2;
    float sg = end == 0 ? sA + 0.12f : sB - 0.12f;
    for (int side = -1; side <= 1; side += 2) {
      std::vector<vec3> hip, gab;
      for (int k = 0; k <= 8; ++k) {
        float e = eg * k / 8.f;
        float s = end == 0 ? S0 + e : S1 - e;
        float t = tc + side * (hw - e);
        hip.push_back(WP(s, t, H(s, t, reg) + 0.02f));
      }
      for (int k = 0; k <= 8; ++k) {
        float at = (hw - eg) * (1.f - k / 8.f);
        float t = tc + side * at;
        gab.push_back(WP(sg, t, H(sg, t, 1) + 0.02f));
      }
      mb.sweep(hipBody, true, hip, false, vec3(0, 1, 0), giwa, true);
      mb.sweep(hipCap, true, hip, false, vec3(0, 1, 0), giwa, true);
      mb.sweep(hipBody, true, gab, false, vec3(0, 1, 0), giwa, true);
      mb.sweep(hipCap, true, gab, false, vec3(0, 1, 0), giwa, true);
    }
  }
  // 용마루 + 양끝 망와
  float ridgeY = eaveY + R;
  std::vector<vec3> rp{WP(sA, tc, ridgeY), WP(sB, tc, ridgeY)};
  for(int layer=0;layer<4;++layer){float y=-.06f+layer*.105f,r=.18f-layer*.012f;mb.sweep({{r,y},{r,y+.07f},{r-.025f,y+.095f},{-r+.025f,y+.095f},{-r,y+.07f},{-r,y}},true,rp,false,vec3(0,1,0),giwa,true);}
  mb.sweep(ridgeCap, true, rp, false, vec3(0, 1, 0), giwa, true);
  for (int end = 0; end < 2; ++end) {
    float se = end == 0 ? sA : sB, dir = end == 0 ? -1.f : 1.f;
    // 망와: 마루 끝에 서는 큰 반원판 (마루 방향으로 얇게)
    vec3 c = WP(se + dir * 0.03f, tc, ridgeY + 0.2f);
    vec3 along = ax ? vec3(1, 0, 0) : vec3(0, 0, 1);
    std::vector<vec2> mw{{0.32f, 0.f}, {0.30f, 0.2f}, {0.22f, 0.38f}, {0.f, 0.5f}, {-0.22f, 0.38f}, {-0.30f, 0.2f}, {-0.32f, 0.f}};
    mb.sweep(mw, true, {c - along * 0.05f, c + along * 0.05f}, false, vec3(0, 1, 0), giwa, true);
  }
  // 서까래: 벽선 → 처마 끝, 0.33m 간격 (처마 밑 리듬) — 디테일 메시
  if (detail_) {
    for (int side = -1; side <= 1; side += 2) {
      float tIn = tc + side * (hw - w.overhang - 0.05f), tOut = tc + side * (hw - 0.02f);
      for (float s = S0 + 0.25f; s < S1 - 0.2f; s += 0.33f) {
        int reg = (!w.open0 && s < sA) ? 0 : ((!w.open1 && s > sB) ? 2 : 1);
        vec3 a = WP(s, tIn, H(s, tIn, reg) - w.slab - 0.032f), b = WP(s, tOut, H(s, tc + side * (hw - 0.01f), reg) - w.slab - 0.032f);
        std::vector<vec2> rc; for (int q = 0; q < 10; ++q) { float an = 2.f * kPi * q / 10; rc.push_back({0.052f * std::cos(an), 0.052f * std::sin(an)}); }
        detail_->sweep(rc, true, {a, b}, false, vec3(0, 1, 0), rafter, true);
      }
    }
  }
}

// ───────────────────────── 도시한옥 ─────────────────────────
// a의 f면 중 b가 덮는 비율 (맞닿지 않으면 0)
static float coverage(const Rect& a, Face f, const Rect& b, float tol = 0.08f) {
  auto ov = [](float a0, float a1, float b0, float b1) { return std::max(0.f, std::min(a1, b1) - std::max(a0, b0)); };
  switch (f) {
    case Face::N: return std::fabs(a.z0 - b.z1) < tol ? ov(a.x0, a.x1, b.x0, b.x1) / a.w() : 0.f;
    case Face::S: return std::fabs(a.z1 - b.z0) < tol ? ov(a.x0, a.x1, b.x0, b.x1) / a.w() : 0.f;
    case Face::W: return std::fabs(a.x0 - b.x1) < tol ? ov(a.z0, a.z1, b.z0, b.z1) / a.d() : 0.f;
    default:      return std::fabs(a.x1 - b.x0) < tol ? ov(a.z0, a.z1, b.z0, b.z1) / a.d() : 0.f;
  }
}
static bool touches(const Rect& a, Face f, const Rect& b, float tol = 0.08f) {
  // a의 f면이 b의 반대면과 맞닿고 충분히 겹치는가
  auto ov = [](float a0, float a1, float b0, float b1) { return std::min(a1, b1) - std::max(a0, b0); };
  switch (f) {
    case Face::N: return std::fabs(a.z0 - b.z1) < tol && ov(a.x0, a.x1, b.x0, b.x1) > 0.4f;
    case Face::S: return std::fabs(a.z1 - b.z0) < tol && ov(a.x0, a.x1, b.x0, b.x1) > 0.4f;
    case Face::W: return std::fabs(a.x0 - b.x1) < tol && ov(a.z0, a.z1, b.z0, b.z1) > 0.4f;
    default:      return std::fabs(a.x1 - b.x0) < tol && ov(a.z0, a.z1, b.z0, b.z1) > 0.4f;
  }
}

void CityBuilder::hanok(Lot& lotIn, MeshBuilder& mb) {
  const Json& t = T["types"]["hanok_urban"];
  const Json& dt = t["detail"];
  Rng rng(lotIn.seed);
  // 골목 전면선 편차: 집마다 0~0.9m 물러앉음 → 벽선·처마선이 한 줄로 늘어서지 않게
  Lot lot = lotIn;
  if (lot.params["scale"].f(1.f) <= 1.01f && rng.chance(0.55f)) {
    float sb = rng.range(0.15f, 0.9f);
    switch (lot.front) { case Face::S: lot.r.z1 -= sb; break; case Face::N: lot.r.z0 += sb; break; case Face::E: lot.r.x1 -= sb; break; default: lot.r.x0 += sb; }
  }
  LotFrame F(lot);
  // 집마다 다른 비례 (복붙 방지) + 궁 스케일 + 개조 상태
  const float ks = lot.params["scale"].f(1.f);
  const bool cafe = lot.params["cafe"].boolean(), noFence = lot.params["noFence"].boolean(), abandoned = lot.params["abandoned"].boolean();
  const bool twoStory = lot.params["twoStory"].boolean();
  const bool fresh = cafe || twoStory;   // 신축/개보수 → 새 목재·와편담
  const float varWall = rng.range(0.9f, 1.1f), varOver = rng.range(0.8f, 1.15f), varPlinth = rng.range(0.65f, 1.3f);
  float area = lot.r.area() / (ks * ks);
  char plan = area < t["plan"]["L"][1].f() ? 'L' : (area < t["plan"]["U"][1].f() ? 'U' : 'O');
  if (cafe && plan == 'O') plan = 'U';
  const bool planI = lot.params["plan"].str() == "I";   // 일자형(궁 전각)
  float d = rng.range(t["wingDepth"][0].f(), t["wingDepth"][1].f()) * ks;
  if (F.W - 2 * d < 2.6f) { if (plan != 'L') plan = 'L'; }
  if (F.W - d < 2.4f) d = std::max(2.4f, F.W - 2.4f);
  if (F.D - d < 3.0f) d = std::max(2.4f, F.D - 3.0f);
  bool leftL = rng.chance(0.5f);
  bool gutterHouse = rng.chance(0.4f);

  struct Wing { float u0, w0, u1, w1; int role; Rect wr; };
  std::vector<Wing> wings;
  if (planI) { d = std::min(F.D * 0.55f, 7.5f * ks); wings.push_back({0, F.D - d - 1.0f, F.W, F.D - 1.0f, 0, {}}); plan = 'I'; }
  else wings.push_back({0, F.D - d, F.W, F.D, 0, {}});
  if (planI) {}
  else if (plan == 'L') { if (leftL) wings.push_back({0, 0, d, F.D - d, 1, {}}); else wings.push_back({F.W - d, 0, F.W, F.D - d, 1, {}}); }
  else { wings.push_back({0, 0, d, F.D - d, 1, {}}); wings.push_back({F.W - d, 0, F.W, F.D - d, 1, {}}); }
  if (plan == 'O') wings.push_back({d, 0, F.W - d, d, 2, {}});
  if (planI) wings.resize(1);
  for (auto& wg : wings) wg.wr = F.rectLocal(wg.u0, wg.w0, wg.u1, wg.w1);

  const float plinthH = t["plinth"]["height"].f(0.45f) * varPlinth * ks, wallTop = plinthH + t["wallHeight"].f(2.45f) * varWall * ks;
  const Json& rf = t["roof"];
  float rise = rng.range(rf["rise"][0].f(), rf["rise"][1].f()) * ks * rng.range(0.92f, 1.08f);
  int mGiwa = M(rf["material"].str()), mMortar = M(rf["ridgeMaterial"].str()), mWall = M(t["wallMaterial"].str());
  int mStone = M(t["plinth"]["material"].str()), mFence = M(fresh ? "fence_tile" : t["fence"]["material"].str());
  int mWood = M(fresh ? "hanok_wood_new" : t["frameMaterial"].str()), mCh = M(fresh ? "hanok_wood_new" : dt["courtyardDoor"]["frame"].str()), mHanji = M(dt["courtyardDoor"]["paper"].str());
  int mHwa = M(dt["hwabang"]["material"].str());

  float cu0 = planI ? 0.f : ((plan == 'L' && !leftL) ? 0.f : d), cu1 = planI ? F.W : ((plan == 'L' && leftL) ? F.W : F.W - d);
  float cw0 = plan == 'O' ? d : 0.f, cw1 = planI ? F.D - d - 1.0f : F.D - d;
  Rect court = F.rectLocal(cu0, cw0, cu1, cw1);
  FacadeKit K(mb, *detail_); K.utilities = false;

  for (auto& wg : wings) {
    const Rect& wr = wg.wr;
    mb.box({wr.x0 - 0.18f, 0.f, wr.z0 - 0.18f}, {wr.x1 + 0.18f, plinthH - 0.12f, wr.z1 + 0.18f}, mStone, mStone);
    K.plinthCap(Rect{wr.x0 - 0.18f, wr.z0 - 0.18f, wr.x1 + 0.18f, wr.z1 + 0.18f}, plinthH, 0.025f, mStone);
    mb.box({wr.x0 - 0.15f, plinthH - 0.12f, wr.z0 - 0.15f}, {wr.x1 + 0.15f, plinthH, wr.z1 + 0.15f}, -1, mStone);
    mb.box({wr.x0, plinthH, wr.z0}, {wr.x1, wallTop + 0.12f, wr.z1}, -1, -1);
    WingRoof roof;
    roof.wing = wr; roof.alongX = wr.w() >= wr.d();
    roof.overhang = rf["overhang"].f(0.85f) * varOver * ks * (fresh ? 1.15f : 1.f); roof.rise = rise; roof.concavity = rf["concavity"].f(1.45f);
    roof.lift = rf["cornerLift"].f(0.3f); roof.gableStart = rf["gableStart"].f(0.6f);
    roof.slab = rf["slabThickness"].f(0.22f); roof.ridgeH = rf["ridgeHeight"].f(0.3f); roof.wallTop = wallTop;
    roof.open0 = roof.open1 = false; roof.ext0 = roof.ext1 = d * 0.5f;
    if (wg.role != 0) {
      float s0 = roof.alongX ? wr.x0 : wr.z0, s1 = roof.alongX ? wr.x1 : wr.z1;
      auto sOf = [&](vec3 p) { return roof.alongX ? p.x : p.z; };
      if (wg.role == 1) {
        float js = sOf(F.P(0.5f * (wg.u0 + wg.u1), 0, F.D));
        if (std::fabs(js - s0) < std::fabs(js - s1)) roof.open0 = true; else roof.open1 = true;
      } else roof.open0 = roof.open1 = true;
    }
    roof.gutter = gutterHouse && wg.role==0; roof.rafterMat = mWood;
    hanokWingRoof(mb, roof, mGiwa, mMortar, mFence);

    // ── 세분화: 벽 패널(실제 개구부) · 원기둥(민흘림)+주두 · 창방 단면 · 화방벽 · 광창 · 분합문
    const float bay = dt["bay"].f(2.4f) * ks * rng.range(0.92f, 1.1f);
    const float bh = dt["beam"]["height"].f(0.26f), bp = dt["beam"]["protrude"].f(0.07f);
    for (int fi = 0; fi < 4; ++fi) {
      Face fc = (Face)fi;
      float cov = 0;
      for (auto& o : wings) if (&o != &wg) cov += coverage(wr, fc, o.wr);
      if (cov > 0.85f) continue;  // 직교 날개에 묻힌 면
      bool courtSide = touches(wr, fc, court);
      WallFace wf = wallFace(wr, fc);
      int wid = K.wall(wf, plinthH, wallTop + 0.12f, mWall);
      int n = std::max(1, (int)std::lround(wf.width / bay));
      // 창방: 하부 모접기 단면
      std::vector<vec3> bpath{K.at(wf, -0.06f, wallTop - bh * 0.5f, 0), K.at(wf, wf.width + 0.06f, wallTop - bh * 0.5f, 0)};
      mb.sweep({{0.f, -bh * 0.5f}, {bp - 0.025f, -bh * 0.5f}, {bp, -bh * 0.5f + 0.025f}, {bp, bh * 0.5f}, {0.f, bh * 0.5f}}, false,
               bpath, false, vec3(0, 1, 0), mWood, true, wf.n);
      // 원기둥(민흘림) + 주두(굽 있는 각뿔대)
      for (int k = 0; k < n; ++k) {
        float u = wf.width * k / n;
        vec3 base = K.at(wf, u, plinthH, 0.0f);
        float hcol = wallTop - bh - plinthH;
        mb.frustum(base, 0.125f, 0.108f, hcol, 12, mWood, -1);
        detail_->frustum(base + vec3(0, hcol - 0.1f, 0), 0.16f, 0.2f, 0.1f, 4, mWood, mWood, kPi * 0.25f);
        detail_->frustum(base - vec3(0, 0.0f, 0), 0.2f, 0.17f, 0.06f, 8, mStone, mStone);  // 주초
        // 익공: 기둥 머리에서 바깥으로 내민 쇠서형 부재
        std::vector<vec3> ip{K.at(wf, u, wallTop - bh * 0.5f, 0.0f), K.at(wf, u, wallTop - bh * 0.5f, 0.24f)};
        detail_->sweep({{0.045f, -0.07f}, {0.045f, 0.07f}, {-0.045f, 0.07f}, {-0.045f, -0.07f}}, true, ip, false, vec3(0, 1, 0), mWood, true);
        detail_->sweep({{0.045f, -0.13f}, {0.045f, -0.07f}, {-0.045f, -0.07f}, {-0.045f, -0.13f}}, true,
                       {K.at(wf, u, wallTop - bh * 0.5f, 0.0f), K.at(wf, u, wallTop - bh * 0.5f, 0.15f)}, false, vec3(0, 1, 0), mWood, true);
      }
      // 심벽 인방: 상인방(창방 아래) + 하인방
      K.box(wf, -0.02f, wf.width + 0.02f, wallTop - bh - 0.14f, wallTop - bh, 0, 0.045f, mWood);
      if (courtSide) K.box(wf, -0.02f, wf.width + 0.02f, plinthH, plinthH + 0.1f, 0, 0.05f, mWood);
      for (int k = 0; k < n; ++k) {
        float a = wf.width * k / n + 0.16f, b = wf.width * (k + 1) / n - 0.16f;
        if (b - a < 0.6f) continue;
        if (courtSide) {
          FacadeKit::Win w; w.glass = mHanji; w.frame = mCh; w.fw = 0.075f; w.fd = 0.055f; w.depth = 0.09f;
          w.split = (b - a) > 1.8f ? 4 : 2; w.transom = true; w.door = true; w.trim = mCh;
          K.opening(wid, a + 0.02f, b - 0.02f, plinthH + 0.04f, plinthH + dt["courtyardDoor"]["h"].f(1.95f), w);
        } else {
          K.box(wf, a - 0.12f, b + 0.12f, plinthH, plinthH + dt["hwabang"]["height"].f(1.15f), 0, dt["hwabang"]["protrude"].f(0.04f), mHwa);
          std::vector<vec3> cap{K.at(wf, a - 0.12f, plinthH + dt["hwabang"]["height"].f(1.15f), 0), K.at(wf, b + 0.12f, plinthH + dt["hwabang"]["height"].f(1.15f), 0)};
          mb.sweep({{0.075f, -0.04f}, {0.075f, -0.01f}, {0.0f, 0.03f}, {-0.02f, 0.03f}}, false, cap, false, vec3(0, 1, 0), mStone, true, wf.n);
          // 중인방 + 샛기둥 (흰 회벽을 나무 격자로 분할)
          float yMid = plinthH + dt["hwabang"]["height"].f(1.15f) + 0.03f;
          K.box(wf, a - 0.12f, b + 0.12f, yMid, yMid + 0.11f, 0, 0.045f, mWood);
          if (b - a > 1.4f) K.box(wf, 0.5f * (a + b) - 0.05f + (b - a) * 0.3f, 0.5f * (a + b) + 0.05f + (b - a) * 0.3f, yMid + 0.11f, wallTop - bh - 0.14f, 0, 0.04f, mWood);
          float ww = std::min(dt["highWindow"]["w"].f(0.75f), (b - a) * 0.6f), wh = dt["highWindow"]["h"].f(0.5f);
          float y0 = plinthH + dt["highWindow"]["sillFromPlinth"].f(1.6f), c = 0.5f * (a + b);
          FacadeKit::Win w; w.glass = M("salchang"); w.frame = mCh; w.fw = 0.05f; w.fd = 0.045f; w.depth = 0.13f; w.split = 1;
          w.trim = mCh; w.trimW = 0.05f; w.trimD = 0.025f;
          K.opening(wid, c - ww * 0.5f, c + ww * 0.5f, y0, y0 + wh, w);
        }
      }
      // 마당쪽 툇마루 (안채): 마루판 + 귀틀 단면 + 동바리
      if (courtSide && wg.role == 0) {
        K.box(wf, 0.1f, wf.width - 0.1f, plinthH - 0.06f, plinthH, 0, 0.78f, mCh);
        std::vector<vec3> ep{K.at(wf, 0.1f, plinthH - 0.03f, 0.78f), K.at(wf, wf.width - 0.1f, plinthH - 0.03f, 0.78f)};
        mb.sweep({{0.03f, -0.1f}, {0.03f, 0.02f}, {0.0f, 0.035f}, {-0.05f, 0.035f}}, false, ep, false, vec3(0, 1, 0), mWood, true, wf.n);
        // 디딤돌
        K.box(wf, wf.width * 0.5f - 0.45f, wf.width * 0.5f + 0.45f, 0.0f, 0.24f, 0.85f, 1.35f, mStone, false);
      }
    }
  }
  // ── 2층 신한옥: 안채 위에 2층 몸채 + 윗지붕 → 아래 지붕이 치마처럼 둘러 겹침
  if (twoStory) {
    const Rect& bw = wings[0].wr;
    bool ax = bw.w() >= bw.d();
    float shrink = 0.9f * ks;
    Rect up = ax ? Rect{bw.x0 + shrink, bw.z0 + 0.1f, bw.x1 - shrink, bw.z1 - 0.1f} : Rect{bw.x0 + 0.1f, bw.z0 + shrink, bw.x1 - 0.1f, bw.z1 - shrink};
    float y1 = wallTop + rise * 0.55f, y2 = y1 + 2.45f;
    mb.box({up.x0, wallTop, up.z0}, {up.x1, y2 + 0.1f, up.z1}, -1, -1);
    for (int fi = 0; fi < 4; ++fi) {
      WallFace wf = wallFace(up, (Face)fi);
      int wid = K.wall(wf, wallTop, y2 + 0.1f, mWall);
      int n = std::max(1, (int)std::lround(wf.width / 2.2f));
      K.box(wf, -0.03f, wf.width + 0.03f, y1 - 0.05f, y1 + 0.12f, 0, 0.08f, mWood);      // 2층 바닥 귀틀
      K.box(wf, -0.03f, wf.width + 0.03f, y2 - 0.25f, y2, 0, 0.07f, mWood);              // 창방
      for (int k = 0; k <= n; ++k) mb.frustum(K.at(wf, wf.width * k / n, y1 + 0.12f, 0), 0.11f, 0.1f, y2 - y1 - 0.37f, 10, mWood, -1);
      for (int k = 0; k < n; ++k) {
        float a = wf.width * k / n + 0.2f, b = wf.width * (k + 1) / n - 0.2f, c = 0.5f * (a + b);
        K.box(wf, a - 0.1f, b + 0.1f, y1 + 0.95f, y1 + 1.05f, 0, 0.04f, mWood);
        FacadeKit::Win w; w.glass = M("salchang"); w.frame = mWood; w.depth = 0.12f; w.fw = 0.06f; w.split = 1;
        float ww = std::min(0.9f, (b - a) * 0.55f);
        if (wf.width > 2.0f) K.opening(wid, c - ww * 0.5f, c + ww * 0.5f, y1 + 1.1f, y1 + 1.85f, w);
      }
    }
    WingRoof r2;
    r2.wing = up; r2.alongX = up.w() >= up.d(); r2.open0 = r2.open1 = false;
    r2.overhang = 1.05f * ks; r2.rise = rise * 1.05f; r2.concavity = rf["concavity"].f(1.45f); r2.lift = rf["cornerLift"].f(0.32f) * 1.2f;
    r2.gableStart = rf["gableStart"].f(0.6f); r2.slab = rf["slabThickness"].f(0.22f); r2.ridgeH = 0.3f; r2.wallTop = y2; r2.rafterMat = mWood;
    hanokWingRoof(mb, r2, mGiwa, mMortar, mFence);
  }
  // 마당
  F.box(mb, cu0, cw0, cu1, cw1, 0.f, 0.06f, M(t["courtyardMaterial"].str()), M(t["courtyardMaterial"].str()));
  // 담장 + 대문
  float fh = t["fence"]["height"].f(2.1f) * rng.range(0.85f, 1.15f), ft = t["fence"]["thickness"].f(0.3f);
  auto fence = [&](float u0, float w0, float u1, float w1) {
    if (u1 - u0 < 0.05f || w1 - w0 < 0.05f) return;
    F.box(mb, u0, w0, u1, w1, 0.f, 0.35f, mStone, mStone);
    F.box(mb, u0 + 0.02f, w0 + 0.02f, u1 - 0.02f, w1 - 0.02f, 0.35f, fh, mFence, mFence);
    // 담장 기와 지붕: 양쪽 경사 단면 + 회 마루 + 막새 끝 와구토
    vec3 pa, pb;
    if (u1 - u0 >= w1 - w0) { float wc = 0.5f * (w0 + w1); pa = F.P(u0 - 0.1f, fh, wc); pb = F.P(u1 + 0.1f, fh, wc); }
    else { float uc = 0.5f * (u0 + u1); pa = F.P(uc, fh, w0 - 0.1f); pb = F.P(uc, fh, w1 + 0.1f); }
    mb.sweep({{0.36f, -0.05f}, {0.36f, 0.0f}, {0.1f, 0.2f}, {-0.1f, 0.2f}, {-0.36f, 0.0f}, {-0.36f, -0.05f}}, true, {pa, pb}, false, vec3(0, 1, 0), mGiwa, true);
    mb.sweep({{0.1f, 0.17f}, {0.1f, 0.3f}, {-0.1f, 0.3f}, {-0.1f, 0.17f}}, true, {pa, pb}, false, vec3(0, 1, 0), mGiwa, true);
    vec3 dir = normalize(pb - pa), sd = normalize(cross(dir, vec3(0, 1, 0)));
    for (float q=.12f;q<length(pb-pa)-.1f;q+=.24f) for(int sg:{-1,1}) {
      vec3 a=pa+dir*q+sd*(sg*.10f)+vec3(0,.20f,0),b=pa+dir*q+sd*(sg*.372f)+vec3(0,.015f,0);
      std::vector<vec2> prof;for(int k=0;k<=8;++k){float t=kPi*k/8;prof.push_back({.061f*std::cos(t),.062f*std::sin(t)});}
      detail_->sweep(prof,false,{a,b},false,vec3(0,1,0),mGiwa,true);
    }
  };
  const Json& gt = dt["gate"];
  float gate = gt["width"].f(1.5f), gH = gt["height"].f(2.25f), ps = gt["postSize"].f(0.24f);
  int mGate = M(rng.chance(0.3f) ? "door_steel" : gt["material"].str());   // 30%는 철대문으로 교체됨
  if (noFence) {
  } else if (cafe) {
    // 2016 카페 개조: 담장 철거 → 철골 프레임 유리 전면 + 캐노피 + 목재 데크 + 간판
    float a = cu0, b = cu1;
    F.box(mb, a, 0, b, 0.12f, 0, 0.35f, M("concrete_raw"), M("concrete_raw"));
    F.box(mb, a, 0.05f, b, 0.08f, 0.35f, 2.55f, M("glass_store"), M("glass_store"));
    int n = std::max(2, (int)((b - a) / 1.1f));
    for (int k = 0; k <= n; ++k) { float u = a + (b - a) * k / n; F.box(*detail_, u - 0.03f, 0.0f, u + 0.03f, 0.14f, 0.35f, 2.6f, M("frame_dark"), M("frame_dark")); }
    F.box(mb, a - 0.1f, -1.0f, b + 0.1f, 0.15f, 2.6f, 2.72f, M("frame_dark"), M("frame_dark"));
    F.box(mb, a, cw0 + 0.2f, b, cw1 - 0.3f, 0.0f, 0.18f, M("changho_wood"), M("changho_wood"));
    size_t sv = mb.v.size();
    F.box(mb, a + (b - a) * 0.3f, -0.12f, a + (b - a) * 0.7f, 0.0f, 2.75f, 3.15f, M("sign_black"), M("sign_black"));
    mb.remapV(sv, 2.75f - 0.4f, rng.range(0.f, 8.f));
    for (int k = 0; k < 3; ++k) props::pot(*detail_, M, F.P(a + 0.4f + k * 0.7f, 0.0f, -0.45f), rng);
  } else if (plan != 'O') {
    float gc = 0.5f * (cu0 + cu1);
    fence(cu0, 0, gc - gate * 0.5f - ps, ft);
    fence(gc + gate * 0.5f + ps, 0, cu1, ft);
    if (plan == 'L') { if (leftL) fence(F.W - ft, ft, F.W, F.D - d); else fence(0, ft, ft, F.D - d); }
    // 평대문: 문설주 + 두 짝 판문 + 기와 지붕
    F.box(mb, gc - gate * 0.5f - ps, 0, gc - gate * 0.5f, ft, 0, gH, mWood, mWood);
    F.box(mb, gc + gate * 0.5f, 0, gc + gate * 0.5f + ps, ft, 0, gH, mWood, mWood);
    F.box(mb, gc - gate * 0.5f, ft * 0.35f, gc - 0.01f, ft * 0.65f, 0.05f, gH - 0.2f, mGate, mGate);
    F.box(mb, gc + 0.01f, ft * 0.35f, gc + gate * 0.5f, ft * 0.65f, 0.05f, gH - 0.2f, mGate, mGate);
    for (float du : {-0.14f, 0.14f}) F.box(*detail_, gc + du - 0.05f, ft * 0.3f, gc + du + 0.05f, ft * 0.35f, 1.05f, 1.15f, M("frame_dark"), M("frame_dark"));  // 문고리
    F.box(mb, gc - gate * 0.5f - ps, -0.05f, gc + gate * 0.5f + ps, ft + 0.05f, gH - 0.22f, gH, mWood, mWood);
    float ro = gt["roofOverhang"].f(0.45f);
    F.box(mb, gc - gate * 0.5f - ps - ro, -ro, gc + gate * 0.5f + ps + ro, ft + ro, gH, gH + 0.18f, mGiwa, mGiwa);
    F.box(mb, gc - gate * 0.5f - ps - ro * 0.6f, -0.12f, gc + gate * 0.5f + ps + ro * 0.6f, ft + 0.12f, gH + 0.18f, gH + 0.42f, mMortar, mGiwa);
  } else {
    // ㅁ자: 문간채 가운데 대문
    float gc = F.W * 0.5f;
    F.box(mb, gc - gate * 0.5f, -0.06f, gc + gate * 0.5f, 0.02f, plinthH, plinthH + 2.0f, mGate, mGate);
    F.box(mb, gc - gate * 0.5f - ps, -0.08f, gc - gate * 0.5f, 0.02f, plinthH, wallTop - 0.26f, mWood, mWood);
    F.box(mb, gc + gate * 0.5f, -0.08f, gc + gate * 0.5f + ps, 0.02f, plinthH, wallTop - 0.26f, mWood, mWood);
  }
  // 부착물: 골목면 가스 계량기, 대문 옆 화분 무리
  {
    WallFace ff = wallFace(lot.r, lot.front);
    if (plan != 'L' || rng.chance(0.5f)) props::gasRiser(K, M, ff, rng.chance(0.5f) ? 0.35f : ff.width - 0.35f, {0.0f}, rng.chance(0.5f) ? 1.f : -1.f);
    int np = rng.chance(0.55f) ? rng.irange(1, 4) : 0;
    float gu = ff.width * (rng.chance(0.5f) ? 0.18f : 0.82f);
    for (int k = 0; k < np; ++k) props::pot(*detail_, M, K.at(ff, gu + (k - np * 0.5f) * 0.62f, 0.0f, 0.38f), rng);
  }
  lotIn.params = Json::object();
  lotIn.params.set("cafe", cafe);
  lotIn.params.set("abandoned", abandoned); lotIn.params.set("twoStory", twoStory);
  lotIn.params.set("gutter", gutterHouse);
  lotIn.params.set("plan", plan == 'L' ? "ㄱ" : (plan == 'U' ? "ㄷ" : (plan == 'I' ? "一" : "ㅁ")));
  lotIn.params.set("wingDepth", d);
  lotIn.params.set("roofRise", rise);
  lotIn.params.set("height", wallTop + rise);
}

// ───────────────────────── 옥상/파라펫 ─────────────────────────
void CityBuilder::parapet(MeshBuilder& mb, const Rect& r, float y, float h, int wallMat, int roofMat) {
  const float t = 0.2f;
  mb.box({r.x0, y - 0.02f, r.z0}, {r.x1, y + 0.02f, r.z1}, -1, roofMat);
  mb.box({r.x0, y, r.z0}, {r.x1, y + h, r.z0 + t}, wallMat, wallMat);
  mb.box({r.x0, y, r.z1 - t}, {r.x1, y + h, r.z1}, wallMat, wallMat);
  mb.box({r.x0, y, r.z0 + t}, {r.x0 + t, y + h, r.z1 - t}, wallMat, wallMat);
  mb.box({r.x1 - t, y, r.z0 + t}, {r.x1, y + h, r.z1 - t}, wallMat, wallMat);
}

void CityBuilder::rooftopClutter(MeshBuilder& mb, const Rect& roof, float y, const Json& rule, Rng& rng) {
  if (rule.isNull()) return;
  float rw = roof.w() - 0.8f, rd = roof.d() - 0.8f;
  if (rw < 3 || rd < 3) return;
  bool stairLeft = true;
  if (rng.chance(rule["stairHouseProb"].f(0))) {
    float sx = rule["stairHouse"][0].f(2.6f), sh = rule["stairHouse"][1].f(3.0f), sz = rule["stairHouse"][2].f(2.6f);
    sx = std::min(sx, rw * 0.5f); sz = std::min(sz, rd * 0.5f);
    stairLeft = rng.chance(0.5f);
    float x = stairLeft ? roof.x0 + 0.4f : roof.x1 - 0.4f - sx;
    float z = rng.chance(0.5f) ? roof.z0 + 0.4f : roof.z1 - 0.4f - sz;
    Rect sr{x, z, x + sx, z + sz};
    mb.box({x, y, z}, {x + sx, y + sh, z + sz}, M("paint_concrete"), M("rooftop_green"));
    // 옥탑 출입문
    FacadeKit K(mb, *detail_);
    WallFace wf = wallFace(sr, rng.chance(0.5f) ? Face::S : Face::E);
    K.box(wf, wf.width * 0.5f - 0.45f, wf.width * 0.5f + 0.45f, y, y + 2.0f, 0, 0.05f, M("door_steel"));
  }
  // 옥상 가건물(샌드위치 패널) — 계단실 반대편 절반
  if (rule["shedProb"].f(0.3f) > 0 && rng.chance(rule["shedProb"].f(0.3f)) && rw > 6.f && rd > 4.5f) {
    float sw = std::min(rng.range(3.0f, 4.6f), rw * 0.45f), sd2 = std::min(rng.range(2.8f, 3.6f), rd - 1.0f);
    float x0 = stairLeft ? roof.x1 - 0.5f - sw : roof.x0 + 0.5f;
    float z0 = roof.z0 + 0.5f + rng.range(0.f, std::max(0.f, rd - sd2 - 0.6f));
    props::shed(mb, M, Rect{x0, z0, x0 + sw, z0 + sd2}, y, rng);
    return;  // 가건물이 있으면 물탱크 생략 (겹침 방지)
  }
  if (rng.chance(rule["waterTankProb"].f(0))) {
    float r = rng.range(0.6f, 0.95f), h = rng.range(1.2f, 1.8f);
    float x = rng.range(roof.x0 + 1.2f, roof.x1 - 1.2f), z = rng.range(roof.z0 + 1.2f, roof.z1 - 1.2f);
    mb.box({x - r * 0.8f, y, z - r * 0.8f}, {x + r * 0.8f, y + 0.5f, z + r * 0.8f}, M("metal_panel"), M("metal_panel"));
    mb.cylinder({x, y + 0.5f, z}, r, h, 16, M("water_tank"), M("water_tank"));
  }
}

// 층별 창호 배치(공용): 한 벽면(등록된 wallId), 한 층
void CityBuilder::punchedRow(FacadeKit& K, int wid, float y0, float fh, const Json& win,
                             const FacadeKit::Win& style, Rng& rng, float acProb, int acBody, int acBracket) {
  const WallFace& wf = K.face(wid);
  float pitch = win["pitch"].f(3.0f);
  int n = (int)(wf.width / pitch);
  if (n < 1) { if (wf.width < 1.6f) return; n = 1; }
  float ww = rng.range(win["w"][0].f(1.2f), win["w"][1].f(1.6f));
  ww = std::min(ww, wf.width / n - 0.6f);
  if (ww < 0.5f) return;
  float wh = std::min(win["h"].f(1.3f), fh - 0.9f), sill = win["sill"].f(0.9f);
  for (int k = 0; k < n; ++k) {
    float c = wf.width * (k + 0.5f) / n;
    K.opening(wid, c - ww * 0.5f, c + ww * 0.5f, y0 + sill, y0 + sill + wh, style);
    if (acProb > 0 && rng.chance(acProb) && y0 > 2.0f) K.acUnit(wf, c + (rng.chance(0.5f) ? -1.f : 1.f) * (ww * 0.5f + 0.55f), y0 + 0.25f, acBody, acBracket);
  }
}

// ───────────────────────── 다세대 ─────────────────────────
void CityBuilder::villa(Lot& lot, MeshBuilder& mb) {
  const Json& t = T["types"]["villa_dasedae"];
  const Json& fz = t["facade"];
  Rng rng(lot.seed);
  LotFrame F(lot);
  int floors = rng.irange(t["floors"][0].i(4), t["floors"][1].i(5));
  if (lot.r.area() < 130.f) floors = std::min(floors, 4);
  float fh = t["floorHeight"].f(2.85f), ins = rng.range(t["inset"][0].f(), t["inset"][1].f());
  bool piloti = rng.chance(t["piloti"]["prob"].f(0.4f));
  const Json& wm = t["wallMaterials"];
  int mWall = M(wm[(size_t)rng.irange(0, (int)wm.size() - 1)].str()), mRoof = M(t["roofMaterial"].str());
  int mConc = M(t["piloti"]["material"].str());
  const Json& bands = fz["slabBand"]["materials"];
  int mBand = M(bands[(size_t)rng.irange(0, (int)bands.size() - 1)].str());
  const Json& frames = fz["frames"];
  FacadeKit::Win style;
  style.glass = M(fz["glass"].str()); style.frame = M(frames[(size_t)rng.irange(0, (int)frames.size() - 1)].str());
  style.split = 2; style.sill = mBand; style.depth = 0.15f;
  if (rng.chance(0.4f)) { style.trim = M("granite_panel"); style.trimW = 0.07f; style.trimD = 0.03f; }  // 석재 창 둘레
  int mGrille = M(fz["grilleMaterial"].str()), mAC = M("ac_unit"), mRail = M("railing");
  bool balconies = rng.chance(fz["balconyProb"].f(0.4f));
  bool enclosed = balconies && rng.chance(0.55f);   // 베란다 확장 샷시 (90-00년대 개조)
  Rect base = F.rectLocal(ins, 0.4f, F.W - ins, F.D - ins);
  const Json& sb = t["sunlightSetback"];
  float thr = sb["threshold"].f(10.f), ratio = sb["ratio"].f(0.5f);
  FacadeKit K(mb, *detail_);

  struct FloorR { Rect r; float y0; };
  std::vector<FloorR> fl;
  float y = 0;
  int startFloor = 0;
  if (piloti) {
    float ph = t["piloti"]["height"].f(2.6f), c = 0.42f;
    float xs[2] = {base.x0 + c * 0.5f, base.x1 - c * 0.5f}, zs[2] = {base.z0 + c * 0.5f, base.z1 - c * 0.5f};
    for (float x : xs) for (float z : zs) mb.frustum({x, 0, z}, c * 0.72f, c * 0.72f, ph, 8, mConc, -1, kPi / 8.f);  // 모접기 각기둥
    Rect core = F.rectLocal(F.W * 0.5f - 1.4f, F.D - ins - 4.2f, F.W * 0.5f + 1.4f, F.D - ins);
    mb.box({core.x0, 0, core.z0}, {core.x1, ph, core.z1}, -1, -1);
    for (int fi = 0; fi < 4; ++fi) {
      int cw = K.wall(wallFace(core, (Face)fi), 0, ph, mWall);
      if ((Face)fi == lot.front) {
        FacadeKit::Win ds; ds.glass = M(fz["entrance"]["material"].str()); ds.frame = M("frame_dark"); ds.door = true; ds.depth = 0.2f; ds.split = 1;
        K.opening(cw, K.face(cw).width * 0.5f - 0.55f, K.face(cw).width * 0.5f + 0.55f, 0, 2.1f, ds);
      }
    }
    y = ph; startFloor = 1;
  } else {
    K.slabBand(base, 0.15f, 0.03f, mConc);  // 걸레받이(지대석)
  }
  Rect prev{0, 0, 0, 0}; float groupY0 = y; bool open = false;
  for (int k = startFloor; k < floors; ++k) {
    float yTop = y + fh;
    Rect fr = base;
    if (sb["enabled"].boolean() && yTop > thr) fr.z0 = std::max(fr.z0, lot.r.z0 + ratio * yTop);  // 정북 일조권 사선
    if (fr.d() < 3.5f) break;
    if (open && (std::fabs(fr.z0 - prev.z0) > 1e-3f)) {
      mb.box({prev.x0, groupY0, prev.z0}, {prev.x1, y, prev.z1}, -1, mRoof, piloti && groupY0 < 3.f ? mConc : -1);
      mb.box({prev.x0, y, prev.z0}, {prev.x1, y + 1.0f, prev.z0 + 0.05f}, mRail, mRail);
      K.coping(Rect{prev.x0, prev.z0, prev.x1, fr.z0}, y + 0.05f, mBand);
      groupY0 = y;
    }
    fl.push_back({fr, y});
    prev = fr; open = true; y = yTop;
  }
  if (open) mb.box({prev.x0, groupY0, prev.z0}, {prev.x1, y, prev.z1}, -1, mRoof, piloti && groupY0 < 3.f ? mConc : -1);
  float ph = t["parapet"].f(0.9f);
  parapet(mb, prev, y, ph, mWall, mRoof);
  K.coping(prev, y + ph, mBand);

  for (size_t i = 0; i < fl.size(); ++i) {
    const FloorR& f = fl[i];
    int level = (int)i + startFloor;
    K.slabBand(f.r, f.y0 + fh, fz["slabBand"]["d"].f(0.05f), mBand);
    for (int fi = 0; fi < 4; ++fi) {
      Face fc = (Face)fi;
      WallFace wf = wallFace(f.r, fc);
      int wid = K.wall(wf, f.y0, f.y0 + fh, mWall);
      FacadeKit::Win st = style;
      if (level < fz["grilleFloors"].i(2)) st.grille = mGrille;
      bool front = fc == lot.front;
      if (front && wf.width > 6.f && level > 0) {
        const Json& lv = fz["living"];
        float lw = lv["w"].f(2.4f), c = wf.width * 0.38f;
        FacadeKit::Win ls = st; ls.split = 3; ls.grille = -1; ls.depth = 0.2f;
        float ly0 = f.y0 + lv["sill"].f(0.55f), ly1 = ly0 + lv["h"].f(1.7f);
        if (balconies) { ls.door = true; ly0 = f.y0 + 0.05f; ly1 = f.y0 + 2.2f; }
        K.opening(wid, c - lw * 0.5f, c + lw * 0.5f, ly0, ly1, ls);
        if (balconies) {
          if (enclosed) props::enclosedBalcony(K, M, wf, c - lw * 0.5f - 0.5f, c + lw * 0.5f + 0.5f, f.y0 + 0.02f, fz["balconyDepth"].f(0.9f) + 0.1f, mWall, mBand, style.frame);
          else K.balcony(wf, c - lw * 0.5f - 0.4f, c + lw * 0.5f + 0.4f, f.y0 + 0.02f, fz["balconyDepth"].f(0.9f), mBand, mRail);
        }
        float c2 = wf.width * 0.80f, w2 = std::min(1.3f, wf.width * 0.2f);
        K.opening(wid, c2 - w2 * 0.5f, c2 + w2 * 0.5f, f.y0 + 0.95f, f.y0 + 2.15f, st);
        if (rng.chance(fz["acProb"].f(0.3f))) K.acUnit(wf, c2, f.y0 + 0.2f, mAC, mRail);
      } else if (front && level == 0) {
        const Json& en = fz["entrance"];
        float c = wf.width * 0.5f, ew = en["w"].f(1.4f);
        FacadeKit::Win ds; ds.glass = M(en["material"].str()); ds.frame = M("frame_dark"); ds.split = 2; ds.door = true; ds.depth = 0.3f;
        ds.trim = M("granite_panel"); ds.trimW = 0.12f; ds.trimD = 0.04f;
        K.opening(wid, c - ew * 0.5f, c + ew * 0.5f, f.y0, f.y0 + en["h"].f(2.2f), ds);
        // 캐노피: 모접기 슬래브 단면
        std::vector<vec3> cp{K.at(wf, c - ew * 0.5f - 0.5f, f.y0 + 2.5f, 0), K.at(wf, c + ew * 0.5f + 0.5f, f.y0 + 2.5f, 0)};
        mb.sweep({{en["canopy"].f(1.0f), -0.1f}, {en["canopy"].f(1.0f), 0.04f}, {en["canopy"].f(1.0f) - 0.03f, 0.07f}, {0.f, 0.07f}, {0.f, -0.1f}},
                 true, cp, false, vec3(0, 1, 0), mBand, true, wf.n);
      } else {
        punchedRow(K, wid, f.y0, fh, fz["window"], st, rng, fz["acProb"].f(0.3f) * 0.6f, mAC, mRail);
      }
    }
  }
  // 부착물: 도시가스 라이저 + 층별 계량기, 모서리 우수관
  {
    std::vector<float> fy; for (auto& f : fl) fy.push_back(f.y0);
    // 일조권으로 북측 상층이 깎이므로 배관은 남측 끝/남측 면에만
    bool ns = lot.front == Face::N || lot.front == Face::S;
    WallFace sf = wallFace(base, ns ? Face::E : Face::S);
    if (ns) props::gasRiser(K, M, sf, 0.45f, fy, 1.f);
    else props::gasRiser(K, M, sf, sf.width - 0.45f, fy, -1.f);
    WallFace south = wallFace(base, Face::S);
    props::downspout(*detail_, M, K, south, 0.22f, y + ph - 0.25f);
    props::downspout(*detail_, M, K, south, south.width - 0.22f, y + ph - 0.25f);
  }
  rooftopClutter(mb, prev, y, t["rooftop"], rng);
  lot.params = Json::object();
  lot.params.set("enclosedBalcony", enclosed);
  lot.params.set("floors", floors); lot.params.set("piloti", piloti);
  lot.params.set("height", y); lot.params.set("wall", M.all()[(size_t)mWall].id);
  lot.params.set("balconies", balconies);
}

// 커튼월: 멀리언 핀 + 층별 스팬드럴
void CityBuilder::curtainWall(FacadeKit& K, const Rect& r, float y0, float y1, float fh, float pitch, int mullion, int spandrel) {
  for (int fi = 0; fi < 4; ++fi) {
    WallFace wf = wallFace(r, (Face)fi);
    int n = std::max(1, (int)(wf.width / pitch));
    for (int k = 0; k <= n; ++k) {
      float u = wf.width * k / n;
      K.box(wf, u - 0.04f, u + 0.04f, y0, y1, 0, (k % 4 == 0) ? 0.32f : 0.12f, mullion);
    }
    for (float y = y0 + fh; y < y1 - 0.5f; y += fh) K.box(wf, -0.02f, wf.width + 0.02f, y - 0.45f, y + 0.45f, 0, 0.05f, spandrel);
  }
}

// ───────────────────────── 근생 / 중층 ─────────────────────────
void CityBuilder::lowrise(Lot& lot, MeshBuilder& mb, const Json& t, const char* typeName) {
  Rng rng(lot.seed);
  LotFrame F(lot);
  const Json& fz = t["facade"];
  int floors = rng.irange(t["floors"][0].i(2), t["floors"][1].i(4));
  float gh = t["groundFloorHeight"].f(4.0f), fh = t["floorHeight"].f(3.3f);
  float ins = rng.range(t["inset"][0].f(), t["inset"][1].f());
  const Json& wm = t["wallMaterials"];
  std::string wallId = wm[(size_t)rng.irange(0, (int)wm.size() - 1)].str();
  int mWall = M(wallId), mRoof = M(t["roofMaterial"].str());
  bool glassy = wallId == "curtain_glass";
  int mGround = glassy ? M("granite_panel") : mWall;
  float H = gh + fh * (floors - 1);
  float fw0 = ins, bu0 = std::max(ins, 0.15f), bu1 = F.W - bu0;
  bool setTop = floors >= 7 && rng.chance(0.45f);
  float Hlow = setTop ? gh + fh * (floors - 3) : H;
  F.box(mb, bu0, fw0, bu1, F.D - ins, 0, gh, -1, -1);
  if (Hlow > gh) F.box(mb, bu0, fw0, bu1, F.D - ins, gh, Hlow, glassy ? mWall : -1, mRoof);
  else F.box(mb, bu0, fw0, bu1, F.D - ins, 0, gh, -1, mRoof);
  Rect body = F.rectLocal(bu0, fw0, bu1, F.D - ins), roofR = body, top = body;
  FacadeKit K(mb, *detail_);
  int mBandMat = M("concrete_raw");
  if (setTop) {
    F.box(mb, bu0 + 1.8f, fw0 + 2.2f, bu1 - 1.8f, F.D - ins - 1.0f, Hlow, H, glassy ? mWall : -1, mRoof);
    parapet(mb, roofR, Hlow, 1.0f, mWall, mRoof);
    K.coping(roofR, Hlow + 1.0f, mBandMat);
    top = roofR = F.rectLocal(bu0 + 1.8f, fw0 + 2.2f, bu1 - 1.8f, F.D - ins - 1.0f);
  }
  float pp = t["parapet"].f(0.8f);
  parapet(mb, roofR, H, pp, mWall, mRoof);
  K.coping(roofR, H + pp, mBandMat);

  int mGlassW = M(fz["glass"].str()), mFrame = M(fz["frame"].str()), mAC = M("ac_unit"), mRail = M("railing");
  const Json& sc = fz["signColors"];
  auto signMat = [&]() { return M(sc[(size_t)rng.irange(0, (int)sc.size() - 1)].str()); };
  float sh = t["signBand"]["height"].f(1.1f), sd = t["signBand"]["depth"].f(0.25f);
  const Json& st = fz["store"];
  float pier = st["pierWidth"].f(0.45f), shutter = st["shutterBox"].f(0.3f);
  bool ribbon = rng.chance(fz["upper"]["ribbonProb"].f(0.5f));
  FacadeKit::Win uw; uw.glass = mGlassW; uw.frame = mFrame; uw.split = 2; uw.sill = M("granite_panel"); uw.depth = 0.17f;

  if (!glassy) for (int k = 1; k < floors; ++k) {
    float y0 = gh + fh * (k - 1);
    if (y0 > Hlow - 0.5f) break;
    K.slabBand(body, y0, fz["slabBand"]["d"].f(0.04f), mBandMat);
  }
  for (int fi = 0; fi < 4; ++fi) {
    Face fc = (Face)fi;
    bool front = fc == lot.front;
    WallFace wf = wallFace(body, fc);
    if (wf.width < 1.5f) continue;
    int gw = K.wall(wf, 0, gh, mGround);
    // ── 1층: 정면 = 점포 분절(기둥=남은 벽, 쇼윈도 개구부, 셔터박스, 간판), 측면 = 소창
    if (front) {
      float u = 0;
      while (u < wf.width - 0.5f) {
        float swd = rng.range(st["shopWidth"][0].f(4), st["shopWidth"][1].f(7));
        if (wf.width - (u + swd) < 2.5f) swd = wf.width - u;
        float a = u + pier, b = std::min(u + swd, wf.width - pier);
        FacadeKit::Win sw2; sw2.glass = M(st["glass"].str()); sw2.frame = M(st["frame"].str()); sw2.fw = 0.07f; sw2.fd = 0.09f;
        sw2.split = std::max(2, (int)((b - a) / 1.6f)); sw2.transom = true; sw2.door = true; sw2.depth = 0.24f;
        float yTopGlass = gh - sh - 0.1f - shutter;
        if (FacadeKit::meso().gameDoor && b-a>2.1f) {
          auto door=sw2; door.split=1; door.transom=false;
          K.opening(gw,a,a+1.05f,0.0f,yTopGlass,door);
          sw2.door=false; K.opening(gw,a+1.15f,b,0.15f,yTopGlass,sw2);
        } else K.opening(gw, a, b, 0.0f, yTopGlass, sw2);
        if (shutter > 0) {
          std::vector<vec3> spth{K.at(wf, a, yTopGlass + shutter * 0.5f, 0), K.at(wf, b, yTopGlass + shutter * 0.5f, 0)};
          float r = shutter * 0.5f;
          std::vector<vec2> prof{{0.f, -r}, {0.18f, -r}, {0.26f, -r * 0.6f}, {0.28f, 0.f}, {0.26f, r * 0.6f}, {0.18f, r}, {0.f, r}};
          mb.sweep(prof, false, spth, false, vec3(0, 1, 0), M("shutter"), true, wf.n);  // 롤셔터 박스: 둥근 단면
        }
        size_t sv0 = mb.v.size();
        K.box(wf, u + 0.05f, b - 0.05f, gh - sh - 0.05f, gh - 0.05f, 0, sd, signMat());
        mb.remapV(sv0, gh - sh - 0.05f + (sh - 1.2f) * 0.5f, rng.range(0.f, 8.f));
        if (!glassy && rng.chance(0.42f)) {  // 천막 어닝
          const char* cv[] = {"canvas_red", "canvas_blue", "canvas_green"};
          props::awning(K, M, wf, a + 0.05f, b - 0.05f, gh - sh - 0.12f, rng.range(0.9f, 1.3f), M(cv[rng.irange(0, 2)]));
        }
        if (rng.chance(0.28f)) {  // 배달 오토바이
          vec3 sc = K.at(wf, a + (b - a) * rng.range(0.2f, 0.8f), 0.02f, rng.range(1.0f, 1.5f));
          props::scooter(*detail_, M, sc, wf.r * (rng.chance(0.5f) ? 1.f : -1.f), rng);
        }
        K.box(wf, u + 0.03f, b - 0.03f, gh - sh - 0.09f, gh - sh - 0.03f, 0, sd + 0.03f, M("frame_dark"), true, true);  // 간판 하단 테
        u = u + swd;
      }
    } else if (!glassy) {
      Json gwj = Json::object(); Json wr = Json::array(); wr.push(0.8); wr.push(1.2); gwj.set("w", wr); gwj.set("h", 1.0); gwj.set("sill", 1.6); gwj.set("pitch", 4.5);
      punchedRow(K, gw, 0, gh, gwj, uw, rng, 0, mAC, mRail);
    }
    // ── 상층부
    if (!glassy) {
      for (int k = 1; k < floors; ++k) {
        float y0 = gh + fh * (k - 1);
        if (y0 + fh > Hlow + 0.01f) break;
        int wid = K.wall(wf, y0, y0 + fh, mWall);
        if (ribbon && (front || wf.width > 8.f)) {
          FacadeKit::Win rw = uw; rw.split = std::max(2, (int)(wf.width / 1.3f));
          K.opening(wid, 0.5f, wf.width - 0.5f, y0 + 0.85f, y0 + fh - 0.45f, rw);
        } else {
          punchedRow(K, wid, y0, fh, fz["upper"]["window"], uw, rng, fz["acProb"].f(0.3f), mAC, mRail);
        }
      }
    }
    if (front && floors >= 2 && rng.chance(fz["bladeSignProb"].f(0.5f))) {
      float u = rng.chance(0.5f) ? 0.45f : wf.width - 0.45f;
      K.bladeSign(wf, u, gh + 0.4f, std::min(Hlow - 0.6f, gh + 0.4f + fh * std::min(floors - 1, 3)), signMat(), mRail);
    }
  }
  if (glassy) curtainWall(K, body, gh, Hlow, fh, fz["mullionPitch"].f(1.5f), M("frame_dark"), M("frame_dark"));
  if (setTop) {
    if (glassy) curtainWall(K, top, Hlow, H, fh, fz["mullionPitch"].f(1.5f), M("frame_dark"), M("frame_dark"));
    else for (int fi = 0; fi < 4; ++fi) {
      WallFace wf = wallFace(top, (Face)fi);
      for (float y0 = Hlow; y0 + fh <= H + 0.01f; y0 += fh) {
        int wid = K.wall(wf, y0, y0 + fh, mWall);
        punchedRow(K, wid, y0, fh, fz["upper"]["window"], uw, rng, 0, mAC, mRail);
      }
    }
  }
  if (!glassy) {
    std::vector<float> fy; for (int k = 1; k < floors && gh + fh * (k - 1) < Hlow - 0.5f; ++k) fy.push_back(gh + fh * (k - 1));
    Face side = (lot.front == Face::N || lot.front == Face::S) ? Face::W : Face::N;
    WallFace sf = wallFace(body, side);
    if (!fy.empty()) props::gasRiser(K, M, sf, 0.45f, fy, 1.f);
    props::downspout(*detail_, M, K, sf, sf.width - 0.25f, Hlow + pp - 0.2f);
  }
  Rng rr(lot.seed ^ 0x51u);
  rooftopClutter(mb, roofR, H, t["rooftop"], rr);
  lot.params = Json::object();
  lot.params.set("floors", floors); lot.params.set("height", H);
  lot.params.set("wall", wallId); lot.params.set("typology", typeName);
  lot.params.set("upperWindows", ribbon ? "ribbon" : "punched");
  if (FacadeKit::meso().gameExport) { Json b=Json::array(); for(float v:{body.x0,body.z0,body.x1,body.z1}) b.push(v); lot.params.set("body",b); lot.params.set("groundHeight",gh); lot.params.set("floorHeight",fh); }
}

// ───────────────────────── 고층 ─────────────────────────
void CityBuilder::tower(Lot& lot, MeshBuilder& mb) {
  const Json& t = T["types"]["tower_office"];
  const Json& fz = t["facade"];
  Rng rng(lot.seed);
  Rect pod = inset(lot.r, t["podium"]["inset"].f(3));
  float pfh = t["podium"]["floorHeight"].f(5);
  float ph = t["podium"]["floors"].i(3) * pfh;
  int mPod = M(t["podium"]["material"].str()), mTow = M(t["tower"]["material"].str()), mCrown = M(t["crown"]["material"].str());
  mb.box({pod.x0, 0, pod.z0}, {pod.x1, ph, pod.z1}, mPod, M("paint_concrete"));
  float k = std::sqrt(t["tower"]["footprintRatio"].f(0.55f));
  float tw = pod.w() * k, td = pod.d() * k;
  float cx = pod.x0 + pod.w() * 0.55f, cz = pod.z0 + pod.d() * 0.45f;
  int floors = rng.irange(t["tower"]["floors"][0].i(17), t["tower"]["floors"][1].i(21));
  float tfh = t["tower"]["floorHeight"].f(3.9f);
  float H = ph + floors * tfh;
  Rect tr{cx - tw * 0.5f, cz - td * 0.5f, cx + tw * 0.5f, cz + td * 0.5f};
  mb.box({tr.x0, ph, tr.z0}, {tr.x1, H, tr.z1}, mTow, M("paint_concrete"));
  Rect cr = inset(tr, 1.2f);
  mb.box({cr.x0, H, cr.z0}, {cr.x1, H + t["crown"]["height"].f(5), cr.z1}, mCrown, M("paint_concrete"));
  FacadeKit K(mb, *detail_); K.utilities = false;
  int mMul = M(fz["mullionMaterial"].str());
  curtainWall(K, tr, ph, H, tfh, fz["mullionPitch"].f(1.5f), mMul, mMul);
  // 포디움: 1층 로비 유리 + 석재 기둥, 상부 수평창
  for (int fi = 0; fi < 4; ++fi) {
    WallFace wf = wallFace(pod, (Face)fi);
    int n = std::max(1, (int)(wf.width / 8.f));
    for (int j = 0; j < n; ++j) {
      float a = wf.width * j / n, b = wf.width * (j + 1) / n;
      K.box(wf, a, a + 0.9f, 0, ph, 0, 0.25f, mPod);
      FacadeKit::Win lw; lw.glass = M(fz["podiumGlass"].str()); lw.frame = mMul; lw.split = 4; lw.transom = true;
      K.window(wf, a + 0.95f, b - 0.05f, 0.1f, pfh - 0.5f, lw);
      FacadeKit::Win uw; uw.glass = M("window_glass"); uw.frame = mMul; uw.split = 3;
      for (int f = 1; f < t["podium"]["floors"].i(3); ++f) K.window(wf, a + 1.2f, b - 0.3f, f * pfh + 1.0f, f * pfh + pfh - 1.0f, uw);
    }
  }
  lot.params = Json::object();
  lot.params.set("floors", floors + t["podium"]["floors"].i(3)); lot.params.set("height", H);
}

void CityBuilder::megablock(Lot& lot, MeshBuilder& mb) {
  const Json& t = T["types"]["megablock_sanga"];
  const Json& fz = t["facade"];
  Rng rng(lot.seed);
  Rect pod = inset(lot.r, t["podium"]["inset"].f(1.5f));
  float pfh = t["podium"]["floorHeight"].f(4.4f);
  int pf = t["podium"]["floors"].i(4);
  float ph = pf * pfh;
  int mPod = M(t["podium"]["material"].str()), mSlab = M(t["slab"]["material"].str()), mRoof = M(t["roofMaterial"].str());
  int mBand = M("concrete_raw");
  mb.box({pod.x0, 0, pod.z0}, {pod.x1, ph, pod.z1}, -1, mRoof);
  float depth = t["slab"]["depth"].f(15);
  Rect sl{pod.x0, pod.z0, pod.x0 + depth, pod.z1};
  float sfh = t["slab"]["floorHeight"].f(2.9f);
  int sf = t["slab"]["floors"].i(10);
  float H = ph + sf * sfh;
  mb.box({sl.x0, ph, sl.z0}, {sl.x1, H, sl.z1}, -1, mRoof);
  FacadeKit K(mb, *detail_); K.utilities = false;
  Rect podRoof{sl.x1, pod.z0, pod.x1, pod.z1};
  parapet(mb, podRoof, ph, 1.1f, mPod, mRoof);
  K.coping(podRoof, ph + 1.1f, mBand);
  parapet(mb, sl, H, 1.1f, mSlab, mRoof);
  K.coping(sl, H + 1.1f, mBand);
  const char* signs[] = {"sign_red", "sign_blue", "sign_yellow", "sign_white", "sign_green", "sign_black"};
  // 포디움: 층마다 상가 유리띠(실제 개구부) + 층별 간판 적층
  for (int f = 1; f < pf; ++f) K.slabBand(pod, f * pfh, 0.06f, mBand);
  for (int fi = 0; fi < 4; ++fi) {
    WallFace wf = wallFace(pod, (Face)fi);
    for (int f = 0; f < pf; ++f) {
      float y0 = f * pfh;
      int wid = K.wall(wf, y0, y0 + pfh, mPod);
      FacadeKit::Win gw; gw.glass = M(f == 0 ? "glass_store" : "window_glass"); gw.frame = M("frame_dark");
      gw.split = std::max(2, (int)(wf.width / 1.8f)); gw.depth = 0.22f; gw.door = f == 0;
      float sb = fz["podiumSignBand"].f(1.2f);
      // 2.6m마다 기둥(남는 벽)으로 분절
      int bays = std::max(1, (int)(wf.width / 7.5f));
      for (int k = 0; k < bays; ++k) {
        float a = wf.width * k / bays + 0.35f, b = wf.width * (k + 1) / bays - 0.35f;
        FacadeKit::Win g2 = gw; g2.split = std::max(2, (int)((b - a) / 1.8f));
        K.opening(wid, a, b, y0 + (f == 0 ? 0.0f : 0.5f), y0 + pfh - sb - 0.25f, g2);
      }
      float u = 0.3f;
      while (u < wf.width - 1.f) {
        float w = std::min(rng.range(3.f, 8.f), wf.width - 0.3f - u);
        size_t sv0 = mb.v.size();
        K.box(wf, u, u + w - 0.15f, y0 + pfh - sb - 0.1f, y0 + pfh - 0.15f, 0, 0.22f, M(signs[rng.irange(0, 5)]));
        mb.remapV(sv0, y0 + pfh - sb - 0.1f - 0.05f, rng.range(0.f, 8.f));
        u += w;
      }
    }
  }
  // 판상 슬래브: 동측 복도식(연속 복도 띠 + 난간벽 + 세대 현관), 서측 세대창, 측벽
  const Json& win = fz["window"];
  float cd = fz["corridorDepth"].f(1.4f);
  for (int f = 0; f < sf; ++f) {
    float y0 = ph + f * sfh;
    WallFace e = wallFace(sl, Face::E), w = wallFace(sl, Face::W), n = wallFace(sl, Face::N), so = wallFace(sl, Face::S);
    int we = K.wall(e, y0, y0 + sfh, mSlab), ww = K.wall(w, y0, y0 + sfh, mSlab);
    int wn = K.wall(n, y0, y0 + sfh, mSlab), ws = K.wall(so, y0, y0 + sfh, mSlab);
    (void)wn; (void)ws;
    // 복도 슬래브 + 난간벽: 단면 스윕 (하부 물끊기 + 두겁)
    std::vector<vec3> cp{K.at(e, 0, y0, 0), K.at(e, e.width, y0, 0)};
    mb.sweep({{0.f, -0.15f}, {cd - 0.03f, -0.15f}, {cd, -0.12f}, {cd, fz["railH"].f(1.1f)}, {cd - 0.04f, fz["railH"].f(1.1f) + 0.04f},
              {cd - 0.17f, fz["railH"].f(1.1f) + 0.04f}, {cd - 0.17f, 0.15f}, {0.f, 0.15f}}, false, cp, false, vec3(0, 1, 0), mSlab, true, e.n);
    for (float u = 1.2f; u < e.width - 2.5f; u += win["pitch"].f(3.2f)) {
      FacadeKit::Win dw; dw.glass = M("door_steel"); dw.frame = M("frame_dark"); dw.door = true; dw.depth = 0.12f;
      K.opening(we, u, u + 0.9f, y0 + 0.15f, y0 + 2.1f, dw);
      FacadeKit::Win kw; kw.glass = M("window_glass"); kw.frame = M("frame_alu"); kw.split = 2; kw.depth = 0.12f;
      kw.grille = M("railing");
      K.opening(we, u + 1.25f, u + 2.2f, y0 + 1.25f, y0 + 2.1f, kw);
    }
    FacadeKit::Win wwi; wwi.glass = M("window_glass"); wwi.frame = M("frame_alu"); wwi.split = 2; wwi.sill = mBand; wwi.depth = 0.16f;
    for (float u = 0.8f; u < w.width - 1.5f; u += win["pitch"].f(3.2f)) {
      K.opening(ww, u, u + win["w"].f(1.3f), y0 + 0.9f, y0 + 0.9f + win["h"].f(1.2f), wwi);
      if (rng.chance(0.3f)) K.acUnit(w, u + win["w"].f(1.3f) + 0.6f, y0 + 0.3f, M("ac_unit"), M("railing"));
    }
  }
  for (int f = 1; f < sf; ++f) {
    // 서측·남북측 슬래브선 (동측은 복도 슬래브가 대신)
    float y = ph + f * sfh;
    for (Face fc : {Face::W, Face::N, Face::S}) K.band(wallFace(sl, fc), y - 0.1f, y + 0.1f, 0.05f, mBand, -0.05f, wallFace(sl, fc).width + 0.05f);
  }
  Json rule = Json::object(); rule.set("waterTankProb", 1.0); rule.set("stairHouseProb", 1.0);
  Json shs = Json::array(); shs.push(6.0); shs.push(3.4); shs.push(5.0); rule.set("stairHouse", shs);
  for (int i = 0; i < 3; ++i) {
    Rect seg{sl.x0, sl.z0 + sl.d() * i / 3.f, sl.x1, sl.z0 + sl.d() * (i + 1) / 3.f};
    rooftopClutter(mb, seg, H, rule, rng);
  }
  lot.params = Json::object(); lot.params.set("height", H);
}

// ───────────────────────── 지면/도로 ─────────────────────────
void CityBuilder::ground(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes) {
  const float h = plan.half;
  int mAlley = M(plan.raw["alleyGrid"]["alleyMaterial"].str());
  // 대상지 내부 지면 (골목 = 블록 사이 틈이 이 면으로 드러남)
  mb.quad({-h, 0.f, -h}, {-h, 0.f, h}, {h, 0.f, h}, {h, 0.f, -h}, mAlley);
  for (auto& rd : plan.roads) {
    const Rect& r = rd.r;
    if (rd.kind == "carriage") {
      mb.quad({r.x0, 0.012f, r.z0}, {r.x0, 0.012f, r.z1}, {r.x1, 0.012f, r.z1}, {r.x1, 0.012f, r.z0}, M("asphalt"));
    } else if (rd.kind == "marking") {
    } else {
      bool cut = false;
      for (auto& h : holes) if (h.x < r.x1 && h.z > r.x0 && h.y < r.z1 && h.w > r.z0) cut = true;
      int m[6] = {M("curb_granite"), M("curb_granite"), cut ? -1 : M("sidewalk_block"), -1, M("curb_granite"), M("curb_granite")};
      mb.box({r.x0, 0.f, r.z0}, {r.x1, 0.15f, r.z1}, m);
      if (cut) mb.groundWithHoles(r.x0, r.z0, r.x1, r.z1, 0.15f, holes, M("sidewalk_block"));
    }
  }
}

// 노면 표시: site.markings (차선 점선/실선/중앙선/횡단보도/정지선)
void CityBuilder::markings(SitePlan& plan, MeshBuilder& mb) {
  const float y = 0.05f;   // 스쿨존 적색 포장(0.02) 위에서 z-파이팅 없도록
  auto rectQ = [&](float x0, float z0, float x1, float z1, int m) { mb.quad({x0, y, z0}, {x0, y, z1}, {x1, y, z1}, {x1, y, z0}, m); };
  int mW = M("paint_white"), mY = M("paint_yellow");
  for (auto& mk : plan.raw["markings"].elements()) {
    std::string type = mk["type"].str();
    bool alongZ = mk["axis"].str() == "z";
    float c = mk["at"].f(), a0 = mk["from"].f(), a1 = mk["to"].f(), w = mk["width"].f(0.15f);
    int m = mk["color"].str() == "yellow" ? mY : mW;
    auto seg = [&](float s0, float s1, float off) {
      if (alongZ) rectQ(c + off - w * 0.5f, s0, c + off + w * 0.5f, s1, m); else rectQ(s0, c + off - w * 0.5f, s1, c + off + w * 0.5f, m);
    };
    if (type == "solid") seg(a0, a1, 0);
    else if (type == "double") { seg(a0, a1, -0.2f); seg(a0, a1, 0.2f); }
    else if (type == "dashed") for (float s = a0; s < a1; s += 8.f) seg(s, std::min(s + 3.f, a1), 0);
    else if (type == "zebra") {
      // 횡단보도: at = 보행 방향 중심, from/to = 도로 폭 구간, length = 줄무늬 길이
      float len = mk["length"].f(5.f);
      for (float s = a0 + 0.5f; s + 0.45f < a1; s += 0.9f) {
        if (alongZ) rectQ(s, c - len * 0.5f, s + 0.45f, c + len * 0.5f, mW); else rectQ(c - len * 0.5f, s, c + len * 0.5f, s + 0.45f, mW);
      }
    }
  }
}

// ───────────────────────── 원경 컨텍스트 ─────────────────────────
void CityBuilder::context(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes) {
  const Json& cx = plan.raw["context"];
  float rin = cx["ringInner"].f(108), rout = cx["ringOuter"].f(650);
  Rng rng(plan.seed ^ 0xC0FFEEu);
  // 원경 지면 + 대로 연장
  float G = 4000.f;
  mb.groundWithHoles(-G, -G, G, G, -0.03f, holes, M("ground_far"));
  Rect excl{-1e9f, -1e9f, -1e9f, -1e9f};
  if (plan.raw["map"].isObject()) { const Json& b = plan.raw["map"]["square"]; excl = {b[0].f() - 6, b[1].f() - 6, b[2].f() + 6, b[3].f() + 6}; }
  else if (plan.raw["district"].isObject()) { const Json& b = plan.raw["district"]["bounds"]; excl = {b[0].f() - 8, b[1].f() - 8, b[2].f() + 4, b[3].f() + 8}; }
  auto strip = [&](float x0, float z0, float x1, float z1) {
    mb.quad({x0, 0.005f, z0}, {x0, 0.005f, z1}, {x1, 0.005f, z1}, {x1, 0.005f, z0}, M("asphalt"));
  };
  strip(79, -rout, 104, -100); strip(79, 100, 104, rout);           // 동측 대로 연장
  strip(-rout, 80, -100, 101); strip(100, 80, rout, 101);           // 남측 간선 연장
  strip(-102, -rout, -88, -100); strip(-102, 100, -88, rout);       // 서측
  strip(-rout, -100, -88, -92); strip(100, -100, rout, -92);        // 북측
  auto onRoad = [](float x0, float z0, float x1, float z1) {
    auto ov = [&](float a0, float a1, float b0, float b1) { return a0 < b1 && b0 < a1; };
    return ov(x0, x1, 76, 107) || ov(z0, z1, 77, 104) || ov(x0, x1, -105, -85) || ov(z0, z1, -103, -89);
  };
  const char* skin[] = {"ctx_concrete", "ctx_tile", "ctx_beige", "ctx_granite", "context_building", "ctx_glass", "ctx_brick", "ctx_brick"};
  // 녹지 패치 (궁·묘역 방향 숲 덩어리 근사: 건물 배제 + 녹지면)
  struct Green { float x0, z0, x1, z1; };
  std::vector<Green> greens;
  for (auto& g : cx["greens"].elements()) greens.push_back({g[0].f(), g[1].f(), g[2].f(), g[3].f()});
  for (auto& g : greens) mb.quad({g.x0, 0.02f, g.z0}, {g.x0, 0.02f, g.z1}, {g.x1, 0.02f, g.z1}, {g.x1, 0.02f, g.z0}, M("mountain"));
  auto inGreen = [&](float x, float z) { for (auto& g : greens) if (x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1) return true; return false; };
  int placed = 0;
  // 블록: 크기·회전 가변 + 저주파 높이장(군집) → 격자감 제거
  auto hfield = [&](float x, float z) {
    float n = 0.5f + 0.3f * std::sin(x * 0.011f + 1.3f) * std::cos(z * 0.009f - 0.7f) + 0.2f * std::sin((x + z) * 0.023f + 2.1f);
    return clampf(n, 0.1f, 1.0f);
  };
  for (float gx0 = -rout; gx0 < rout; gx0 += 82.f)
    for (float gz0 = -rout; gz0 < rout; gz0 += 78.f) {
      float bw = rng.range(60.f, 80.f), bdp = rng.range(56.f, 74.f);
      vec2 bc(gx0 + rng.range(-8.f, 8.f) + 41.f, gz0 + rng.range(-8.f, 8.f) + 39.f);
      float yaw = rng.range(-0.13f, 0.13f);
      float r0 = std::sqrt(bc.x * bc.x + bc.y * bc.y);
      if (r0 > rout) continue;
      float ext = std::max(bw, bdp) * 0.62f;
      if (std::fabs(bc.x) < rin + ext * 0.3f && std::fabs(bc.y) < rin + ext * 0.3f) continue;
      if (bc.x + ext > excl.x0 && bc.x - ext < excl.x1 && bc.y + ext > excl.z0 && bc.y - ext < excl.z1) continue;
      if (onRoad(bc.x - ext, bc.y - ext, bc.x + ext, bc.y + ext)) continue;
      if (inGreen(bc.x, bc.y)) continue;
      size_t v0 = mb.v.size();
      bool arterial = bc.y > 104.f && bc.y < 260.f;
      float hf = hfield(bc.x, bc.y);
      mb.curAge = rng.range(0.4f, 0.9f);
      for (float x = -bw * 0.5f; x < bw * 0.5f - 6; ) {
        float w = std::min(rng.range(9.f, 21.f), bw * 0.5f - x);
        for (float z = -bdp * 0.5f; z < bdp * 0.5f - 6; ) {
          float dd = std::min(rng.range(10.f, 20.f), bdp * 0.5f - z);
          float x0 = x + 0.35f, z0 = z + 0.35f, x1 = x + w - 0.35f, z1 = z + dd - 0.35f;
          z += dd;
          if (rng.chance(0.06f)) continue;
          int floors;
          float u = rng.uni();
          if (arterial) floors = u < 0.3f ? rng.irange(4, 9) : rng.irange(10, 26);
          else floors = (int)(lerpf(2.f, 12.f, hf * hf) * rng.range(0.6f, 1.4f)) + (u > 0.95f ? rng.irange(5, 10) : 0);
          floors = std::max(2, floors);
          float H = floors * rng.range(3.0f, 3.5f);
          int m = M(skin[floors > 10 ? rng.irange(3, 5) : rng.irange(0, 7)]);
          int roof = floors <= 6 && rng.chance(0.65f) ? M("rooftop_green") : M("paint_concrete");
          if (floors >= 9 && rng.chance(0.5f)) {
            float hp = 3 * 4.5f;
            mb.box({x0, 0, z0}, {x1, hp, z1}, M("ctx_granite"), M("paint_concrete"));
            mb.box({x0 + 2, hp, z0 + 2}, {x1 - 2, H, z1 - 2}, m, M("paint_concrete"));
          } else if (floors >= 5 && rng.chance(0.3f)) {
            float Hl = H * rng.range(0.55f, 0.8f);  // 상부 셋백
            mb.box({x0, 0, z0}, {x1, Hl, z1}, m, roof);
            mb.box({x0 + 1.5f, Hl, z0 + 2.5f}, {x1 - 1.5f, H, z1 - 1.0f}, m, roof);
          } else {
            mb.box({x0, 0, z0}, {x1, H, z1}, m, roof);
          }
          if (floors <= 6 && rng.chance(0.45f) && w > 8) mb.box({x0 + 1, H, z0 + 1}, {x0 + 3.6f, H + 2.8f, z0 + 3.4f}, M("paint_concrete"), roof);
          if (floors <= 6 && rng.chance(0.35f)) mb.cylinder({x1 - 1.5f, H, z1 - 1.5f}, 0.8f, 1.5f, 10, M("water_tank"), M("water_tank"));
          ++placed;
        }
        x += w;
      }
      mb.transform(v0, yaw, vec3(bc.x, 0, bc.y));
    }
  // 북측 산세 (원경, 대기원근으로 흐려짐)
  const Json& mt = cx["mountain"];
  float dist = mt["distance"].f(2300), mh = mt["height"].f(330);
  float a0 = radians(mt["azimuthDeg"][0].f(-55)), a1 = radians(mt["azimuthDeg"][1].f(35));
  auto prof = [&](float a, float r) {
    float n = 0.55f + 0.25f * std::sin(a * 7.3f + 1.1f) + 0.15f * std::sin(a * 17.1f + 0.3f) + 0.08f * std::sin(a * 41.f);
    float edge = smoothstepf(a0, a0 + 0.25f, a) * (1.f - smoothstepf(a1 - 0.25f, a1, a));
    float rr = (r - dist) / 700.f;
    return mh * n * edge * std::max(0.f, 1.f - rr * rr);
  };
  uint32_t base = (uint32_t)mb.v.size();
  const int NA = 96, NR = 10;
  for (int j = 0; j <= NR; ++j)
    for (int i = 0; i <= NA; ++i) {
      float a = a0 + (a1 - a0) * i / NA, r = dist - 700 + 1400.f * j / NR;
      vec3 p(std::sin(a) * r, prof(a, r) - 2.f, -std::cos(a) * r);
      mb.vert(p, {0, 1, 0}, {p.x, p.z}, M("mountain"));
    }
  for (int j = 0; j < NR; ++j)
    for (int i = 0; i < NA; ++i) {
      uint32_t a = base + j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1;
      mb.idx.insert(mb.idx.end(), {a, b, d, a, d, c});
    }
  // 산 법선 재계산
  for (uint32_t k = base; k < mb.v.size(); ++k) { mb.v[k].nx = 0; mb.v[k].ny = 0; mb.v[k].nz = 0; }
  for (size_t k = 0; k < mb.idx.size(); k += 3) {
    if (mb.idx[k] < base) continue;
    Vertex &A = mb.v[mb.idx[k]], &B = mb.v[mb.idx[k + 1]], &C = mb.v[mb.idx[k + 2]];
    vec3 n = cross(vec3(B.px - A.px, B.py - A.py, B.pz - A.pz), vec3(C.px - A.px, C.py - A.py, C.pz - A.pz));
    for (Vertex* V : {&A, &B, &C}) { V->nx += n.x; V->ny += n.y; V->nz += n.z; }
  }
  for (uint32_t k = base; k < mb.v.size(); ++k) {
    vec3 n = normalize(vec3(mb.v[k].nx, mb.v[k].ny, mb.v[k].nz));
    if (n.y < 0) n = -n;
    mb.v[k].nx = n.x; mb.v[k].ny = n.y; mb.v[k].nz = n.z;
  }
  SE_LOG("[context] buildings=%d", placed);
}

// ───────────────────────── 가로 요소: 전신주 · 전선 · 인입선 · 가로수 ─────────────────────────
void CityBuilder::streetscape(SitePlan& plan, MeshBuilder& mb) {
  const Json& ss = plan.raw["streetscape"];
  if (ss.isNull()) return;
  Rng rng(plan.seed ^ 0x57EE7u);
  auto blocked = [&](float x, float z, float m) {
    for (auto& l : plan.lots)
      if (x > l.r.x0 - m && x < l.r.x1 + m && z > l.r.z0 - m && z < l.r.z1 + m) return true;
    return false;
  };
  const Json& pj = ss["pole"]; const Json& wj = ss["wire"];
  int mPole = M("pole_concrete"), mWire = M("wire"), mMetal = M("metal_panel"), mTank = M("water_tank");
  float sagK = wj["sag"].f(0.022f), wr = wj["radius"].f(0.022f) * 2.f;
  auto catenary = [&](vec3 a, vec3 b, float sag) {
    const int N = 10;
    vec3 prev = a;
    for (int k = 1; k <= N; ++k) {
      float t = (float)k / N;
      vec3 p = a + (b - a) * t;
      p.y -= sag * 4.f * t * (1.f - t);
      mb.beam(prev, p, wr, wr, mWire);
      prev = p;
    }
  };
  int poles = 0, trees = 0;
  for (auto& line : ss["poleLines"].elements()) {
    vec3 A(line["a"][0].f(), 0, line["a"][1].f()), B(line["b"][0].f(), 0, line["b"][1].f());
    vec3 dir = normalize(B - A), perp(-dir.z, 0, dir.x);
    float L = length(B - A), sp = line["spacing"].f(26);
    (void)line["across"];
    struct P { vec3 base; float h; bool ok; };
    std::vector<P> ps;
    for (float s = rng.range(2.f, 6.f); s <= L; s += sp * rng.range(0.85f, 1.12f)) {
      vec3 b = A + dir * s;
      bool ok = !blocked(b.x, b.z, 0.12f);
      ps.push_back({b, rng.range(pj["height"][0].f(9.5f), pj["height"][1].f(10.5f)), ok});
    }
    for (size_t i = 0; i < ps.size(); ++i) {
      const P& p = ps[i];
      if (!p.ok) continue;
      float r = rng.range(pj["radius"][0].f(0.13f), pj["radius"][1].f(0.19f));
      mb.cylinder(p.base, r, p.h, 10, mPole, mPole);
      // 완금(크로스암) 2단
      for (float yh : {p.h - 1.3f, p.h - 0.6f}) mb.beam(p.base + perp * -0.9f + vec3(0, yh, 0), p.base + perp * 0.9f + vec3(0, yh, 0), 0.09f, 0.09f, mMetal);
      if (rng.chance(pj["transformerProb"].f(0.3f))) {
        vec3 tp = p.base + perp * 0.45f + vec3(0, p.h - 3.6f, 0);
        mb.cylinder(tp, 0.28f, 0.95f, 12, mTank, mTank);
        mb.beam(p.base + vec3(0, p.h - 3.2f, 0), tp + vec3(0, 0.4f, 0), 0.06f, 0.06f, mMetal);
      }
      // 통신 단자함
      mb.box(p.base + perp * r + vec3(-0.15f, 3.2f, -0.15f), p.base + perp * (r + 0.22f) + vec3(0.15f, 3.8f, 0.15f), mMetal, mMetal);
      // 다음 전주까지 3가닥 (처짐)
      if (i + 1 < ps.size() && ps[i + 1].ok) {
        const P& q = ps[i + 1];
        float span = length(q.base - p.base);
        for (int k = 0; k < 3; ++k) {
          float off = (k - 1) * 0.75f, yy = wj["heights"][k].f(8.0f) - 9.8f;
          vec3 a = p.base + perp * off + vec3(0, p.h + yy, 0), b = q.base + perp * off + vec3(0, q.h + yy, 0);
          catenary(a, b, span * sagK * rng.range(0.8f, 1.25f));
        }
        // 통신선 다발(낮게)
        catenary(p.base + vec3(0, 5.6f, 0), q.base + vec3(0, 5.6f, 0), span * sagK * 1.6f);
      }
      // 인입선: 전주 → 가까운 건물의 실제 인입 애자 받침(계량기 전선관 상단). 받침이 없으면 걸지 않는다 (허공 전선 금지)
      {
        auto& an = FacadeKit::meso().anchors;
        int drops = rng.irange(pj["dropsPerPole"][0].i(1), pj["dropsPerPole"][1].i(3));
        for (int k = 0; k < drops; ++k) {
          int best = -1; float bd = 18.f;
          for (size_t i = 0; i < an.size(); ++i) {
            if (an[i].y < 0) continue;
            vec3 to(p.base.x - an[i].x, 0, p.base.z - an[i].z);
            float dd = length(to);
            if (dd < 1.5f || dot(to / dd, FacadeKit::meso().anchorN[i]) < 0.35f) continue;   // 벽이 전주를 향해야 함
            if (dd < bd) { bd = dd; best = (int)i; }
          }
          if (best < 0) break;
          vec3 tgt = an[(size_t)best];
          an[(size_t)best].y = -1.f;   // 사용됨
          vec3 src = p.base + vec3(0, p.h - 1.3f - rng.range(0.f, 0.8f), 0);
          catenary(src, tgt, length(tgt - src) * 0.04f);
        }
      }
      ++poles;
    }
  }
  // 은행나무 가로수
  const Json& tj = ss["tree"];
  int mBark = M("tree_bark"), mLeaf = M("tree_leaf");
  for (auto& line : ss["treeLines"].elements()) {
    vec3 A(line["a"][0].f(), 0, line["a"][1].f()), B(line["b"][0].f(), 0, line["b"][1].f());
    vec3 dir = normalize(B - A);
    float L = length(B - A), sp = line["spacing"].f(9);
    for (float s = 2.f; s <= L; s += sp * rng.range(0.92f, 1.08f)) {
      vec3 b = A + dir * s + vec3(0, 0.15f, 0);
      if (blocked(b.x, b.z, 0.5f)) continue;
      float h = rng.range(tj["height"][0].f(8), tj["height"][1].f(11)) * rng.range(0.75f, 1.15f);
      float cr = rng.range(tj["crown"][0].f(2.2f), tj["crown"][1].f(3.0f)) * rng.range(0.8f, 1.2f);
      int leaf = rng.chance(0.3f) ? M("tree_leaf_green") : mLeaf;
      vec3 lean(rng.range(-0.25f, 0.25f), 0, rng.range(-0.25f, 0.25f));
      mb.cylinder(b, 0.15f + rng.range(0.f, 0.07f), h * 0.5f, 8, mBark, -1);
      mb.box(b + vec3(-0.6f, -0.13f, -0.6f), b + vec3(0.6f, 0.02f, 0.6f), M("metal_panel"), M("frame_dark"));
      bool pruned = rng.chance(0.25f);   // 가지치기된 나무: 수관이 작고 높게
      int nb = pruned ? rng.irange(5, 7) : rng.irange(9, 15);
      float y0 = h * (pruned ? 0.55f : rng.range(0.3f, 0.42f));
      for (int k = 0; k < nb; ++k) {
        float t = rng.uni();
        float yy = y0 + (h - y0) * t;
        float rad = cr * (pruned ? 0.55f : 1.f) * (1.0f - 0.75f * t);
        float a = rng.range(0, 6.2832f), rr = rad * std::sqrt(rng.uni()) * 0.8f;
        vec3 c = b + lean * (yy / h) + vec3(std::cos(a) * rr, yy, std::sin(a) * rr);
        float bs = rng.range(0.6f, 1.3f) * (0.5f + 0.5f * (1.f - t));
        if (rr > 0.4f) mb.beam(b + lean * 0.6f + vec3(0, yy * 0.8f, 0), c, 0.06f, 0.06f, mBark);
        mb.blob(c, vec3(bs, bs * rng.range(0.7f, 1.0f), bs), rng.next(), rng.chance(0.15f) ? (leaf == mLeaf ? M("tree_leaf_green") : mLeaf) : leaf);
      }
      mb.cylinder(b + vec3(0, h * 0.5f, 0), 0.1f, h * 0.38f, 6, mBark, -1);
      ++trees;
    }
  }
  // 차량 (정지 스냅샷), 볼라드, 맨홀
  int cars = 0;
  const Json& tr = ss["traffic"];
  auto avoided = [&](float x, float z) {
    for (auto& a : tr["avoid"].elements()) if (x > a[0].f() && x < a[2].f() && z > a[1].f() && z < a[3].f()) return true;
    return false;
  };
  for (auto& line : tr["lines"].elements()) {
    vec3 A(line["a"][0].f(), 0.015f, line["a"][1].f()), B(line["b"][0].f(), 0.015f, line["b"][1].f());
    vec3 dir = normalize(B - A), fwd(line["dir"][0].f(), 0, line["dir"][1].f());
    float L = length(B - A), s0 = line["spacing"][0].f(6), s1 = line["spacing"][1].f(20), pr = line["prob"].f(0.5f);
    for (float s = rng.range(1.f, 6.f); s < L - 2.5f; s += rng.range(s0, s1)) {
      vec3 c = A + dir * s;
      if (avoided(c.x, c.z) || !rng.chance(pr)) continue;
      bool clash = false;  // 전주 충돌
      if (blocked(c.x, c.z, 0.2f)) clash = true;
      if (clash) continue;
      props::car(*detail_, M, c + vec3(-fwd.z, 0, fwd.x) * rng.range(-0.15f, 0.15f), fwd, rng);
      ++cars;
    }
  }
  for (auto& b : ss["bollards"].elements()) props::bollard(*detail_, M, vec3(b[0].f(), 0.0f, b[1].f()));
  const Json& mh = ss["manholes"];
  for (int k = 0; k < mh["count"].i(0); ++k) {
    const Json& a = mh["areas"][(size_t)rng.irange(0, (int)mh["areas"].size() - 1)];
    props::manhole(mb, M, vec3(rng.range(a[0].f(), a[2].f()), 0.016f, rng.range(a[1].f(), a[3].f())));
  }
  // 신호등 · 보행등
  int sig = 0;
  for (auto& g : ss["signals"].elements()) {
    vec3 b(g["at"][0].f(), 0.15f, g["at"][1].f());
    vec3 face(g["face"][0].f(), 0, g["face"][1].f());
    int lit = g["lit"].str() == "green" ? 1 : 0;
    if (g["type"].str() == "ped") props::pedSignal(mb, *detail_, M, b, face, lit);
    else props::trafficLight(mb, *detail_, M, b, vec3(g["arm"][0].f(), 0, g["arm"][1].f()), g["len"].f(10.f), face, lit);
    ++sig;
  }
  SE_LOG("[street] poles=%d trees=%d cars=%d signals=%d", poles, trees, cars, sig);
}

void CityBuilder::build(SitePlan& plan, WorldMeshes& out) {
  detail_ = &out.detail;
  {  // 메조 스케일 파생 규칙 설정
    auto& z = FacadeKit::meso();
    z.interior.assign(M.all().size(), 0);
    for (size_t i = 0; i < M.all().size(); ++i) { const Json& t = M.all()[i].tex; if (t.isObject() && t["interior"].isArray()) z.interior[i] = 1; }
    z.plinth = M("plinth_mortar"); z.meter = M("meter_box"); z.conduit = M("pvc_grey"); z.step = M("step_concrete");
    z.anchors.clear(); z.anchorN.clear();
  }
  std::vector<vec4> holes;
  if (plan.raw["district"].isObject()) {
    const Json& sw = plan.raw["district"]["subway"];
    float cx = sw["center"][0].f(), cz = sw["center"][1].f(), hw = sw["width"].f(3.2f) * 0.5f, hl = sw["length"].f(9.5f) * 0.5f;
    holes.push_back(vec4(cx - hw, cz - hl, cx + hw, cz + hl));
  }
  ground(plan, out.site, holes);
  for (auto& lot : plan.lots) {
    {  // 유형별 노후도 (익선동 구역)
      Rng ar(lot.seed ^ 0xA6Eu);
      float age = lot.type == "hanok_urban" ? ar.range(0.6f, 0.92f) : lot.type == "villa_dasedae" ? ar.range(0.45f, 0.75f)
                : lot.type == "geunsaeng_lowrise" ? ar.range(0.55f, 0.9f) : lot.type == "midrise_commercial" ? ar.range(0.35f, 0.6f)
                : lot.type == "tower_office" ? 0.15f : 0.95f;
      out.site.curAge = age; out.detail.curAge = age;
    }
    if (lot.type == "hanok_urban") hanok(lot, out.site);
    else if (lot.type == "villa_dasedae") villa(lot, out.site);
    else if (lot.type == "geunsaeng_lowrise") lowrise(lot, out.site, T["types"]["geunsaeng_lowrise"], "geunsaeng_lowrise");
    else if (lot.type == "midrise_commercial") lowrise(lot, out.site, T["types"]["midrise_commercial"], "midrise_commercial");
    else if (lot.type == "tower_office") tower(lot, out.site);
    else if (lot.type == "megablock_sanga") megablock(lot, out.site);
  }
  markings(plan, out.site);
  out.site.curAge = 0.55f; out.detail.curAge = 0.55f;
  district(plan, out.site, holes);
  if (getenv("SE_ANCHORS")) {
    const auto& z = FacadeKit::meso();
    for (size_t i = 0; i < z.anchors.size(); ++i) SE_LOG("[anchor] %.2f %.2f %.2f %.2f %.2f", z.anchors[i].x, z.anchors[i].y, z.anchors[i].z, z.anchorN[i].x, z.anchorN[i].z);
  }
  streetscape(plan, out.site);
  out.context.curAge = 0.6f;
  context(plan, out.context, holes);
  if (getenv("SE_MATSTAT")) {
    std::vector<size_t> cnt(M.all().size(), 0);
    for (size_t i = 0; i < out.detail.idx.size(); i += 3) cnt[(size_t)out.detail.v[out.detail.idx[i]].mat]++;
    for (size_t i = 0; i < cnt.size(); ++i) if (cnt[i] > 150000) SE_LOG("[matstat] detail %s %zu", M.all()[i].id.c_str(), cnt[i]);
  }
  SE_LOG("[build] site tris=%zu  detail tris=%zu  context tris=%zu", out.site.triCount(), out.detail.triCount(), out.context.triCount());
}

}  // namespace se
