#include "facade.h"
#include <algorithm>
#include <cmath>

namespace se {

WallFace wallFace(const Rect& b, Face f) {
  WallFace w; w.dir = f;
  switch (f) {
    case Face::N: w.p0 = {b.x1, 0, b.z0}; w.r = {-1, 0, 0}; w.n = {0, 0, -1}; w.width = b.w(); break;
    case Face::S: w.p0 = {b.x0, 0, b.z1}; w.r = {1, 0, 0};  w.n = {0, 0, 1};  w.width = b.w(); break;
    case Face::E: w.p0 = {b.x1, 0, b.z1}; w.r = {0, 0, -1}; w.n = {1, 0, 0};  w.width = b.d(); break;
    case Face::W: w.p0 = {b.x0, 0, b.z0}; w.r = {0, 0, 1};  w.n = {-1, 0, 0}; w.width = b.d(); break;
  }
  return w;
}

static int faceIndex(vec3 n) {
  if (n.x > 0.5f) return 0; if (n.x < -0.5f) return 1;
  if (n.y > 0.5f) return 2; if (n.y < -0.5f) return 3;
  if (n.z > 0.5f) return 4; return 5;
}

void FacadeKit::box(const WallFace& f, float u0, float u1, float y0, float y1, float d0, float d1, int mat, bool skipBack, bool detail) {
  if (mat < 0 || u1 - u0 < 1e-3f || y1 - y0 < 1e-3f) return;
  vec3 a = at(f, u0, y0, d0), b = at(f, u1, y1, d1);
  int m[6] = {mat, mat, mat, mat, mat, mat};
  if (skipBack && d0 <= 0.001f && d0 >= -0.001f) m[faceIndex(-f.n)] = -1;
  (detail ? md : mb).box(vmin(a, b), vmax(a, b), m);
}

void FacadeKit::panel(const WallFace& f, float u0, float u1, float y0, float y1, float d, int mat, bool detail) {
  if (mat < 0) return;
  (detail ? md : mb).quadFacing(at(f, u0, y0, d), at(f, u1, y0, d), at(f, u1, y1, d), at(f, u0, y1, d), f.n, mat);
}

// ───────── 벽면 ─────────
int FacadeKit::wall(const WallFace& f, float y0, float y1, int mat) {
  walls_.push_back({f, y0, y1, mat, {}, false});
  return (int)walls_.size() - 1;
}

void FacadeKit::flush() {
  for (auto& w : walls_) {
    if (w.done) continue;
    w.done = true;
    if (w.mat < 0 || w.f.width < 1e-3f) continue;
    // 걸레받이/물끊기 띠: 지면에 닿는 벽 하단, 지면까지 내려오는 개구부(문)는 건너뜀
    if (meso().plinth >= 0 && w.y0 < 0.05f && w.y1 - w.y0 > 1.5f) {
      vec3 c = at(w.f, 0, 0, 0);
      float hsh = std::fabs(std::sin(c.x * 3.17f + c.z * 5.71f) * 437.585f); hsh -= std::floor(hsh);
      float ph = 0.28f + 0.3f * hsh;
      std::vector<std::pair<float, float>> segs{{0.f, w.f.width}};
      for (auto& h : w.holes) {
        if (h.y0 > ph) continue;
        std::vector<std::pair<float, float>> nx;
        for (auto& sg : segs) {
          if (h.u1 <= sg.first || h.u0 >= sg.second) { nx.push_back(sg); continue; }
          if (h.u0 > sg.first) nx.push_back({sg.first, h.u0});
          if (h.u1 < sg.second) nx.push_back({h.u1, sg.second});
        }
        segs.swap(nx);
      }
      for (auto& sg : segs) if (sg.second - sg.first > 0.08f) {
        box(w.f, sg.first, sg.second, w.y0, ph, 0, 0.022f, meso().plinth, true, false);
        // 상단 물끊기 모접기
        md.sweep({{0.022f, -0.01f}, {0.022f, 0.0f}, {0.0f, 0.012f}, {0.0f, -0.01f}}, true,
                 {at(w.f, sg.first, ph, 0), at(w.f, sg.second, ph, 0)}, false, vec3(0, 1, 0), meso().plinth, true, w.f.n);
      }
    }
    std::vector<float> us{0.f, w.f.width}, ys{w.y0, w.y1};
    for (auto& h : w.holes) {
      us.push_back(clampf(h.u0, 0, w.f.width)); us.push_back(clampf(h.u1, 0, w.f.width));
      ys.push_back(clampf(h.y0, w.y0, w.y1)); ys.push_back(clampf(h.y1, w.y0, w.y1));
    }
    std::sort(us.begin(), us.end()); us.erase(std::unique(us.begin(), us.end(), [](float a, float b) { return std::fabs(a - b) < 1e-4f; }), us.end());
    std::sort(ys.begin(), ys.end()); ys.erase(std::unique(ys.begin(), ys.end(), [](float a, float b) { return std::fabs(a - b) < 1e-4f; }), ys.end());
    auto inHole = [&](float u, float y) {
      for (auto& h : w.holes) if (u > h.u0 && u < h.u1 && y > h.y0 && y < h.y1) return true;
      return false;
    };
    for (size_t j = 0; j + 1 < ys.size(); ++j) {
      float yc = 0.5f * (ys[j] + ys[j + 1]);
      size_t i = 0;
      while (i + 1 < us.size()) {
        if (inHole(0.5f * (us[i] + us[i + 1]), yc)) { ++i; continue; }
        size_t k = i + 1;  // 같은 행에서 연속된 벽 셀 병합
        while (k + 1 < us.size() && !inHole(0.5f * (us[k] + us[k + 1]), yc)) ++k;
        panel(w.f, us[i], us[k], ys[j], ys[j + 1], 0.f, w.mat);
        i = k;
      }
    }
  }
}

// ───────── 개구부 ─────────
void FacadeKit::opening(int wallId, float u0, float u1, float y0, float y1, const Win& w) {
  WallSurface& ws = walls_[(size_t)wallId];
  const WallFace& f = ws.f;
  if (u1 - u0 < 0.2f || y1 - y0 < 0.2f) return;
  ws.holes.push_back({u0, u1, y0, y1});
  const float D = w.depth, fw = w.fw, fd = std::min(w.fd, D * 0.8f);
  std::vector<vec3> ring{at(f, u0, y0, 0), at(f, u1, y0, 0), at(f, u1, y1, 0), at(f, u0, y1, 0)};
  // 리빌(벽 두께면): 개구부 경계에서 안쪽으로 D
  mb.sweep({{0.f, 0.f}, {0.f, -D}}, false, ring, true, f.n, ws.mat);
  // 문선(외부 몰딩)
  if (w.trim >= 0 && w.trimW > 0) {
    float tw = w.trimW, td = w.trimD;
    mb.sweep({{tw, 0.f}, {tw, td * 0.6f}, {tw - 0.015f, td}, {0.f, td}, {0.f, 0.f}}, false, ring, true, f.n, w.trim);
  }
  // 프레임 단면 (모접기 있는 새시 틀)
  std::vector<vec3> ringIn{at(f, u0, y0, 0), at(f, u1, y0, 0), at(f, u1, y1, 0), at(f, u0, y1, 0)};
  md.sweep({{0.f, -D + fd}, {-fw + 0.012f, -D + fd}, {-fw, -D + fd - 0.012f}, {-fw, -D}}, false, ringIn, true, f.n, w.frame);
  const size_t gameStart = mb.idx.size(), gameDetailStart = md.idx.size();
  // 유리 (프레임 깊이 중간)
  glassPane(f, u0 + fw * 0.6f, u1 - fw * 0.6f, y0 + fw * 0.6f, y1 - fw * 0.6f, -D + fd * 0.45f, w.glass);
  // 문짝 분할 / 무목(가로살)
  for (int k = 1; k < w.split; ++k) {
    float u = u0 + (u1 - u0) * k / w.split;
    box(f, u - fw * 0.45f, u + fw * 0.45f, y0 + fw, y1 - fw, -D, -D + fd * 0.85f, w.frame, false, true);
  }
  if (w.transom) {
    float yt = y1 - (y1 - y0) * 0.26f;
    box(f, u0 + fw, u1 - fw, yt - fw * 0.45f, yt + fw * 0.45f, -D, -D + fd * 0.85f, w.frame, false, true);
  }
  if (meso().gameExport) meso().gameOpenings.push_back({at(f,u0+fw*0.6f,y0+fw*0.6f,-D+fd*0.45f),f.r,f.n,u1-u0-fw*1.2f,y1-y0-fw*1.2f,w.door,meso().gameDoor && w.door && w.split==1 && y0<0.1f,w.glass,gameStart,mb.idx.size(),gameDetailStart,md.idx.size()});
  // 창대: 바깥으로 튀어나온 경사 물끊기, 리빌 안까지 이어짐
  if (w.sill >= 0 && !w.door) {
    std::vector<vec3> sp{at(f, u0 - 0.05f, y0, 0), at(f, u1 + 0.05f, y0, 0)};
    md.sweep({{0.065f, -0.055f}, {0.065f, -0.02f}, {0.f, 0.012f}, {-D, 0.012f}, {-D, -0.055f}}, true, sp, false,
             vec3(0, 1, 0), w.sill, true, f.n);
  }
  if (w.door) box(f, u0, u1, y0 - 0.02f, y0 + 0.03f, -D, 0.04f, w.trim >= 0 ? w.trim : ws.mat, false, false);  // 문턱
  if (w.door && y0 < 0.7f) {
    const Meso& z = meso();
    vec3 c = at(f, 0.5f * (u0 + u1), 0, 0);
    float hsh = std::fabs(std::sin(c.x * 12.9898f + c.z * 78.233f) * 43758.5453f); hsh -= std::floor(hsh);
    // 디딤판: 문턱 높이까지 올라오는 콘크리트/석재 단 (밑면 물끊기 그림자가 생기도록 0.02 띄움 없이 지면 접지)
    if (z.step >= 0 && y0 > 0.07f) box(f, u0 - 0.12f, u1 + 0.12f, 0.f, y0 - 0.005f, 0, 0.38f + 0.1f * hsh, z.step, true, false);
    // 전기계량기함: 문 옆 1.5m, 위로 전선관 → 인입선 받침
    if (utilities && z.meter >= 0 && hsh < 0.7f) {
      bool right = hsh < 0.35f;
      float mu = right ? u1 + 0.22f : u0 - 0.22f - 0.34f;
      if (mu > 0.05f && mu + 0.34f < f.width - 0.05f) {
        box(f, mu, mu + 0.34f, 1.35f, 1.8f, 0, 0.13f, z.meter, true, true);
        box(f, mu + 0.02f, mu + 0.32f, 1.47f, 1.71f, 0.13f, 0.136f, z.conduit, true, true);   // 검침창
        if (z.conduit >= 0) {
          float cu = mu + 0.17f;
          box(f, cu - 0.016f, cu + 0.016f, 1.8f, 3.4f + 0.6f * hsh, 0.03f, 0.062f, z.conduit, true, true);
          box(f, cu - 0.05f, cu + 0.05f, 3.35f + 0.6f * hsh, 3.45f + 0.6f * hsh, 0, 0.18f, z.meter, true, true);  // 인입 애자 받침
          meso().anchors.push_back(at(f, cu, 3.4f + 0.6f * hsh, 0.18f)); meso().anchorN.push_back(f.n);
        }
      }
    }
  }
  // 방범창: 벽에서 띄운 철제 케이지
  if (w.grille >= 0) {
    const float d0 = 0.08f, d1 = 0.105f;
    box(f, u0 - 0.04f, u1 + 0.04f, y0 - 0.02f, y0 + 0.02f, 0, d1, w.grille, true, true);
    box(f, u0 - 0.04f, u1 + 0.04f, y1 - 0.02f, y1 + 0.02f, 0, d1, w.grille, true, true);
    int bars = std::max(3, (int)((u1 - u0) / 0.15f));
    for (int k = 0; k <= bars; ++k) {
      float u = u0 + (u1 - u0) * k / bars;
      box(f, u - 0.011f, u + 0.011f, y0, y1, d0, d1, w.grille, false, true);
    }
    box(f, u0, u1, (y0 + y1) * 0.5f - 0.011f, (y0 + y1) * 0.5f + 0.011f, d0, d1, w.grille, false, true);
  }
}

void FacadeKit::window(const WallFace& f, float u0, float u1, float y0, float y1, const Win& w) {
  const float fw = w.fw, fd = w.fd;
  glassPane(f, u0 + fw * 0.5f, u1 - fw * 0.5f, y0 + fw * 0.5f, y1 - fw * 0.5f, 0.012f, w.glass);
  std::vector<vec3> ring{at(f, u0, y0, 0), at(f, u1, y0, 0), at(f, u1, y1, 0), at(f, u0, y1, 0)};
  md.sweep({{0.f, fd}, {-fw + 0.01f, fd}, {-fw, fd - 0.01f}, {-fw, 0.f}}, false, ring, true, f.n, w.frame);
  for (int k = 1; k < w.split; ++k) {
    float u = u0 + (u1 - u0) * k / w.split;
    box(f, u - fw * 0.4f, u + fw * 0.4f, y0 + fw, y1 - fw, 0, fd * 0.8f, w.frame, true, true);
  }
  if (w.transom) { float yt = y1 - (y1 - y0) * 0.28f; box(f, u0 + fw, u1 - fw, yt - fw * 0.4f, yt + fw * 0.4f, 0, fd * 0.8f, w.frame, true, true); }
}

void FacadeKit::acUnit(const WallFace& f, float u, float y, int body, int bracket) {
  const float w = 0.84f, h = 0.62f, dpt = 0.30f;
  box(f, u - w * 0.5f - 0.05f, u + w * 0.5f + 0.05f, y - 0.05f, y, 0, dpt + 0.12f, bracket, true, true);
  // 본체: 수평 모서리 라운드 프로파일
  std::vector<vec3> path{at(f, u - w * 0.5f, y, 0.08f), at(f, u + w * 0.5f, y, 0.08f)};
  const float r = 0.03f;
  md.sweep({{dpt, r}, {dpt, h - r}, {dpt - r * 0.3f, h - r * 0.3f}, {dpt - r, h}, {0, h}, {0, 0}, {dpt - r, 0}, {dpt - r * 0.3f, r * 0.3f}},
           true, path, false, vec3(0, 1, 0), body, true, f.n);
  panel(f, u - w * 0.42f, u + w * 0.08f, y + 0.08f, y + h - 0.08f, 0.08f + dpt + 0.004f, bracket, true);
  // 배관 (실외기 → 벽 관통)
  vec3 p0 = at(f, u + w * 0.5f - 0.08f, y + 0.12f, 0.2f), p1 = at(f, u + w * 0.5f + 0.15f, y + 0.12f, 0.04f);
  md.beam(p0, p1, 0.045f, 0.045f, bracket);
  md.beam(p1, p1 + vec3(0, 0.9f, 0), 0.045f, 0.045f, bracket);
}

void FacadeKit::balcony(const WallFace& f, float u0, float u1, float y, float depth, int slab, int rail) {
  // 슬래브: 둥근 모서리 테두리 프로파일
  std::vector<vec3> edge{at(f, u0, y, 0), at(f, u0, y, depth), at(f, u1, y, depth), at(f, u1, y, 0)};
  mb.sweep({{0.f, -0.17f}, {0.015f, -0.16f}, {0.02f, -0.02f}, {0.005f, 0.0f}, {-0.3f, 0.0f}}, false, edge, false, vec3(0, 1, 0), slab, true, f.n);
  mb.quadFacing(at(f, u0, y, 0), at(f, u1, y, 0), at(f, u1, y, depth - 0.01f), at(f, u0, y, depth - 0.01f), vec3(0, 1, 0), slab);
  // 난간: 둥근 손스침 + 하부 띠 + 동자
  const float rh = 1.05f;
  std::vector<vec3> top{at(f, u0 + 0.03f, y + rh, 0), at(f, u0 + 0.03f, y + rh, depth - 0.03f), at(f, u1 - 0.03f, y + rh, depth - 0.03f), at(f, u1 - 0.03f, y + rh, 0)};
  std::vector<vec2> round8;
  for (int k = 0; k < 8; ++k) { float a = 2.f * kPi * k / 8.f; round8.push_back({0.025f * std::cos(a), 0.025f * std::sin(a)}); }
  md.sweep(round8, true, top, false, vec3(0, 1, 0), rail, true, f.n);
  std::vector<vec3> low = top; for (auto& p : low) p.y = y + 0.12f;
  md.sweep(round8, true, low, false, vec3(0, 1, 0), rail, true, f.n);
  auto posts = [&](vec3 a, vec3 b) {
    int n = std::max(2, (int)(length(b - a) / 0.11f));
    for (int k = 0; k <= n; ++k) { vec3 p = a + (b - a) * ((float)k / n); md.beam(vec3(p.x, y + 0.12f, p.z), vec3(p.x, y + rh, p.z), 0.016f, 0.016f, rail); }
  };
  posts(top[0], top[1]); posts(top[1], top[2]); posts(top[2], top[3]);
}

void FacadeKit::bladeSign(const WallFace& f, float u, float y0, float y1, int mat, int bracket) {
  const float out0 = 0.15f, out1 = 0.95f, th = 0.18f;
  box(f, u - 0.03f, u + 0.03f, y1 - 0.08f, y1, 0, out0 + 0.05f, bracket, true, true);
  box(f, u - 0.03f, u + 0.03f, y0, y0 + 0.08f, 0, out0 + 0.05f, bracket, true, true);
  size_t s0 = mb.v.size();
  box(f, u - th * 0.5f, u + th * 0.5f, y0, y1, out0, out1, mat, false);
  mb.remapV(s0, y0 + (y1 - y0) * 0.5f - 0.6f);
  // 테두리 프레임
  box(f, u - th * 0.5f - 0.01f, u + th * 0.5f + 0.01f, y1 - 0.04f, y1 + 0.02f, out0 - 0.02f, out1 + 0.02f, bracket, false, true);
  box(f, u - th * 0.5f - 0.01f, u + th * 0.5f + 0.01f, y0 - 0.02f, y0 + 0.04f, out0 - 0.02f, out1 + 0.02f, bracket, false, true);
}

void FacadeKit::markPane(MeshBuilder& m, size_t vStart, float seed) {
  for (size_t i = vStart; i + 3 < m.v.size(); i += 4) {
    float u0 = 1e9f, u1 = -1e9f, v0 = 1e9f, v1 = -1e9f;
    for (size_t k = i; k < i + 4; ++k) { u0 = std::min(u0, m.v[k].u); u1 = std::max(u1, m.v[k].u); v0 = std::min(v0, m.v[k].v); v1 = std::max(v1, m.v[k].v); }
    if (u1 - u0 < 1e-3f || v1 - v0 < 1e-3f) continue;
    for (size_t k = i; k < i + 4; ++k) { m.v[k].u = (m.v[k].u - u0) / (u1 - u0); m.v[k].v = (m.v[k].v - v0) / (v1 - v0); m.v[k].age = 2.f + seed; }
  }
}

void FacadeKit::glassPane(const WallFace& f, float u0, float u1, float y0, float y1, float d, int mat) {
  if (mat < 0) return;
  size_t s0 = mb.v.size();
  panel(f, u0, u1, y0, y1, d, mat);
  const auto& in = meso().interior;
  if ((size_t)mat < in.size() && in[(size_t)mat]) {
    vec3 c = at(f, 0.5f * (u0 + u1), 0.5f * (y0 + y1), 0);
    float h = std::fabs(std::sin(c.x * 12.9898f + c.y * 4.1414f + c.z * 78.233f) * 43758.5453f);
    markPane(mb, s0, std::floor((h - std::floor(h)) * 997.f) / 1000.f);
  }
}

static std::vector<vec3> rectPath(const Rect& r, float y) {
  return {{r.x0, y, r.z0}, {r.x1, y, r.z0}, {r.x1, y, r.z1}, {r.x0, y, r.z1}};
}

void FacadeKit::slabBand(const Rect& r, float y, float proj, int mat) {
  mb.sweep({{0.f, -0.12f}, {proj * 0.7f, -0.11f}, {proj, -0.06f}, {proj, 0.08f}, {proj + 0.015f, 0.1f}, {0.f, 0.12f}},
           false, rectPath(r, y), true, vec3(0, 1, 0), mat);
}

void FacadeKit::coping(const Rect& r, float yTop, int mat) {
  mb.sweep({{0.035f, -0.05f}, {0.035f, 0.0f}, {-0.09f, 0.035f}, {-0.235f, 0.025f}, {-0.235f, -0.05f}}, true,
           rectPath(r, yTop), true, vec3(0, 1, 0), mat);
}

void FacadeKit::plinthCap(const Rect& r, float yTop, float out, int mat) {
  mb.sweep({{out, -0.12f}, {out, -0.02f}, {out - 0.02f, 0.0f}, {-0.3f, 0.0f}}, false, rectPath(r, yTop), true, vec3(0, 1, 0), mat);
}

}  // namespace se
