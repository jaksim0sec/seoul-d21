#include "site.h"
#include <cmath>
#include <functional>
#include "../gfx/gl.h"

namespace se {

const char* faceName(Face f) {
  static const char* n[] = {"N", "E", "S", "W"};
  return n[(int)f];
}

static Rect rectOf(const Json& a) { return {a[0].f(), a[1].f(), a[2].f(), a[3].f()}; }

bool SitePlan::load(const Json& site) {
  raw = site;
  half = site["site"]["half"].f(100.f);
  seed = (uint64_t)site["site"]["seed"].num(1);
  roads.clear();
  for (auto& r : site["roads"].elements()) roads.push_back({r["kind"].str(), r["label"].str(), rectOf(r["rect"])});
  xBands.clear(); zBands.clear();
  for (auto& b : site["alleyGrid"]["xBands"].elements()) xBands.push_back({b[0].f(), 0, b[1].f(), 0});
  for (auto& b : site["alleyGrid"]["zBands"].elements()) zBands.push_back({0, b[0].f(), 0, b[1].f()});
  return !roads.empty() && !xBands.empty() && !zBands.empty();
}

// 블록 한 변이 무엇과 맞닿는지: street(차도/보도) | alley(격자 골목)
std::string SitePlan::sideKind(const Rect& r, Face f) const {
  const float tol = 0.75f;
  for (auto& rd : roads) {
    const Rect& q = rd.r;
    bool touch = false; float overlap = 0, len = 1;
    switch (f) {
      case Face::N: touch = std::fabs(q.z1 - r.z0) < tol; overlap = std::min(q.x1, r.x1) - std::max(q.x0, r.x0); len = r.w(); break;
      case Face::S: touch = std::fabs(q.z0 - r.z1) < tol; overlap = std::min(q.x1, r.x1) - std::max(q.x0, r.x0); len = r.w(); break;
      case Face::W: touch = std::fabs(q.x1 - r.x0) < tol; overlap = std::min(q.z1, r.z1) - std::max(q.z0, r.z0); len = r.d(); break;
      case Face::E: touch = std::fabs(q.x0 - r.x1) < tol; overlap = std::min(q.z1, r.z1) - std::max(q.z0, r.z0); len = r.d(); break;
    }
    if (touch && overlap > 0.5f * len) return "street";
  }
  return "alley";
}

static float kindScore(const std::string& k) {
  if (k == "street") return 3.f;
  if (k == "alley") return 2.f;
  if (k == "inner") return 1.5f;
  return 0.f;  // back
}

std::string SitePlan::pickType(const Json& mix, Rng& rng) const {
  float total = 0;
  for (auto& kv : mix.items()) total += kv.second.f();
  float x = rng.uni() * total;
  for (auto& kv : mix.items()) { x -= kv.second.f(); if (x <= 0) return kv.first; }
  return mix.items().empty() ? std::string("geunsaeng_lowrise") : mix.items().rbegin()->first;
}

struct BlockCtx { std::string kinds[4]; };

static void subdivideRec(SitePlan& sp, const Rect& b, BlockCtx ctx, const Json& zone, const std::string& zn,
                         int row, int col, Rng& rng, int level,
                         const std::function<void(const Rect&, Face, const std::string&)>& emitRow) {
  float dmin = zone["lot"]["depth"][0].f(10), dmax = zone["lot"]["depth"][1].f(13);
  float ia = zone["innerAlley"].f(2.f);
  // 1) 행 방향 결정: street 변이 있으면 그 변과 평행하게 행을 세운다 (대로변 정면성)
  int bestStreet = -1; float bestLen = 0;
  for (int f = 0; f < 4; ++f)
    if (ctx.kinds[f] == "street") { float L = (f == 0 || f == 2) ? b.w() : b.d(); if (L > bestLen) { bestLen = L; bestStreet = f; } }
  bool rowsAlongX;  // true → 정면이 N/S
  if (bestStreet >= 0) rowsAlongX = (bestStreet == 0 || bestStreet == 2);
  else rowsAlongX = b.w() >= b.d();
  Face A = rowsAlongX ? Face::N : Face::W, B = rowsAlongX ? Face::S : Face::E;
  float D = rowsAlongX ? b.d() : b.w();
  const std::string& kA = ctx.kinds[(int)A]; const std::string& kB = ctx.kinds[(int)B];

  if (D <= dmax * 1.2f || level > 4) {
    float sA = kindScore(kA), sB = kindScore(kB);
    Face front = (sA > sB) ? A : (sB > sA ? B : B);  // 동점이면 남/동 향 (채광)
    emitRow(b, front, ctx.kinds[(int)front]);
    return;
  }
  if (D <= 2.f * dmax * 1.08f && kindScore(kA) > 0 && kindScore(kB) > 0) {
    float cut = D * 0.5f + rng.range(-0.12f, 0.12f) * D;
    cut = clampf(cut, dmin, D - dmin);
    Rect ra = b, rb = b;
    if (rowsAlongX) { ra.z1 = b.z0 + cut; rb.z0 = ra.z1; } else { ra.x1 = b.x0 + cut; rb.x0 = ra.x1; }
    emitRow(ra, A, kA);
    emitRow(rb, B, kB);
    return;
  }
  // 3) 깊은 블록 → 내부 골목(막다른/관통) 삽입 후 재귀. 건양사식 도시한옥 단지의 핵심 조직.
  float mid = D * 0.5f + rng.range(-0.08f, 0.08f) * D;
  float w = ia * rng.range(0.85f, 1.15f);
  Rect ra = b, rb = b, al = b;
  if (rowsAlongX) { ra.z1 = b.z0 + mid - w * 0.5f; rb.z0 = b.z0 + mid + w * 0.5f; al.z0 = ra.z1; al.z1 = rb.z0; }
  else { ra.x1 = b.x0 + mid - w * 0.5f; rb.x0 = b.x0 + mid + w * 0.5f; al.x0 = ra.x1; al.x1 = rb.x0; }
  sp.alleys.push_back({al, "inner"});
  BlockCtx ca = ctx, cb = ctx;
  ca.kinds[(int)B] = "inner"; cb.kinds[(int)A] = "inner";
  subdivideRec(sp, ra, ca, zone, zn, row, col, rng, level + 1, emitRow);
  subdivideRec(sp, rb, cb, zone, zn, row, col, rng, level + 1, emitRow);
}

void SitePlan::row(const Rect& strip, Face front, const Json& zone, const std::string& zn, int rowI, int colI, Rng& rng) {
  float wmin = zone["lot"]["width"][0].f(8), wmax = zone["lot"]["width"][1].f(12);
  bool alongX = (front == Face::N || front == Face::S);
  float L = alongX ? strip.w() : strip.d();
  float s = 0;
  while (s < L - 0.01f) {
    float w = rng.range(wmin, wmax);
    if (L - (s + w) < wmin * 0.7f) w = L - s;  // 남는 자투리는 마지막 필지에 흡수
    Lot lot;
    lot.r = strip;
    if (alongX) { lot.r.x0 = strip.x0 + s; lot.r.x1 = strip.x0 + s + w; }
    else { lot.r.z0 = strip.z0 + s; lot.r.z1 = strip.z0 + s + w; }
    lot.front = front;
    lot.zone = zn; lot.cellRow = rowI; lot.cellCol = colI;
    lot.id = (int)lots.size();
    lot.seed = hash64(seed ^ (uint64_t)(lot.id * 7919 + 17));
    lots.push_back(lot);
    s += w;
  }
}

void SitePlan::subdivide(const Json& typology) {
  (void)typology;
  lots.clear(); alleys.clear();
  Rng rng(seed);
  const Json& cells = raw["cells"];
  const Json& zones = raw["zones"];
  std::vector<std::vector<bool>> consumed(zBands.size(), std::vector<bool>(xBands.size(), false));

  for (size_t r = 0; r < zBands.size(); ++r)
    for (size_t c = 0; c < xBands.size(); ++c) {
      if (consumed[r][c]) continue;
      std::string zn = cells[r][c].str();
      const Json& zone = zones[zn];
      Rect cell{xBands[c].x0, zBands[r].z0, xBands[c].x1, zBands[r].z1};
      if (zone["mode"].str() == "single") {
        // 수직으로 같은 존이 이어지면 골목을 덮는 단일 메가블록으로 병합
        size_t r2 = r;
        if (zone["mergeAcross"].boolean())
          while (r2 + 1 < zBands.size() && cells[r2 + 1][c].str() == zn) ++r2;
        for (size_t k = r; k <= r2; ++k) consumed[k][c] = true;
        cell.z1 = zBands[r2].z1;
        Lot lot; lot.r = cell; lot.zone = zn; lot.type = zone["type"].str();
        lot.cellRow = (int)r; lot.cellCol = (int)c; lot.id = (int)lots.size();
        lot.seed = hash64(seed ^ (uint64_t)(lot.id * 7919 + 17));
        int bestF = 2; float bestS = -1;
        for (int f = 0; f < 4; ++f) { float sc = kindScore(sideKind(cell, (Face)f)) + (f == 2 ? 0.1f : 0); if (sc > bestS) { bestS = sc; bestF = f; } }
        lot.front = (Face)bestF; lot.frontKind = sideKind(cell, lot.front);
        lots.push_back(lot);
        continue;
      }
      consumed[r][c] = true;
      BlockCtx ctx;
      for (int f = 0; f < 4; ++f) ctx.kinds[f] = sideKind(cell, (Face)f);
      Rng crng(hash64(seed + r * 131 + c * 977));
      int rr = (int)r, cc = (int)c;
      subdivideRec(*this, cell, ctx, zone, zn, rr, cc, crng, 0,
                   [&](const Rect& strip, Face front, const std::string& fk) {
                     size_t before = lots.size();
                     row(strip, front, zone, zn, rr, cc, crng);
                     for (size_t k = before; k < lots.size(); ++k) lots[k].frontKind = fk;
                   });
    }

  // 유형 배정: 존 혼합비 + 대로변 정면 규칙 + 최소 면적 규칙
  for (auto& lot : lots) {
    if (!lot.type.empty()) continue;
    const Json& zone = zones[lot.zone];
    Rng lr(lot.seed);
    if (lot.frontKind == "street" && zone.has("frontage")) lot.type = pickType(zone["frontage"]["mix"], lr);
    else lot.type = pickType(zone["mix"], lr);
    if (lot.type == "hanok_urban" && lot.r.area() < 58.f) lot.type = "geunsaeng_lowrise";
    if (lot.type == "villa_dasedae" && lot.r.area() < 90.f) lot.type = "geunsaeng_lowrise";
  }
  int counts[8] = {0};
  const char* names[] = {"hanok_urban", "villa_dasedae", "geunsaeng_lowrise", "midrise_commercial", "tower_office", "megablock_sanga"};
  for (auto& l : lots) for (int k = 0; k < 6; ++k) if (l.type == names[k]) counts[k]++;
  SE_LOG("[site] lots=%zu  hanok=%d villa=%d geunsaeng=%d midrise=%d tower=%d mega=%d  innerAlleys=%zu",
         lots.size(), counts[0], counts[1], counts[2], counts[3], counts[4], counts[5], alleys.size());
}

Json SitePlan::exportLots() const {
  Json root = Json::object();
  root.set("site", raw["site"]["name"]);
  root.set("frame", raw["site"]["frame"]);
  Json arr = Json::array();
  for (auto& l : lots) {
    Json o = Json::object();
    o.set("id", l.id);
    Json r = Json::array(); r.push(l.r.x0); r.push(l.r.z0); r.push(l.r.x1); r.push(l.r.z1);
    o.set("rect", r);
    o.set("front", faceName(l.front));
    o.set("frontKind", l.frontKind);
    o.set("zone", l.zone);
    o.set("type", l.type);
    o.set("params", l.params);
    arr.push(o);
  }
  root.set("lots", arr);
  Json al = Json::array();
  for (auto& a : alleys) { Json r = Json::array(); r.push(a.r.x0); r.push(a.r.z0); r.push(a.r.x1); r.push(a.r.z1); al.push(r); }
  root.set("innerAlleys", al);
  root.set("districtLots", districtLots);
  return root;
}

}  // namespace se
