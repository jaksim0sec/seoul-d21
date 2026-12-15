// SeoulEngine - 확장 구역: 경운동·운니동 (교동초 · 운현궁 · 주거 블록 · 지하철 출입구)
// 핵심 변경(평가 반영): 격자 일괄 생성 → '시대 레이어로 성장한' 유기적 필지
//   1930 도시한옥 분할 → 1975 양옥/근생 교체 → 1995 필지 합병 다세대 → 2015 한옥 카페 개조 / 방치
//   골목 = 폭이 변하는 곡선, 필지 = 골목 접선에 맞춰 회전한 사각형, 건물마다 노후도(age) 상이
#include <cmath>
#include "builder.h"
#include "facade.h"
#include "props.h"
#include "../gfx/gl.h"

namespace se {

static inline float sq2(float x) { return x * x; }

// ── 회전 사각형 겹침 (2D SAT)
static void obbAxes(const OBB& o, vec2 ax[2]) {
  float c = std::cos(o.yaw), s = std::sin(o.yaw);
  ax[0] = {c, -s}; ax[1] = {s, c};   // local x → world, local z → world (transform()과 동일 규약)
}
static bool obbOverlap(const OBB& a, const OBB& b) {
  vec2 aa[2], bb[2]; obbAxes(a, aa); obbAxes(b, bb);
  vec2 axes[4] = {aa[0], aa[1], bb[0], bb[1]};
  vec2 d = b.c - a.c;
  for (auto& ax : axes) {
    float ra = a.h.x * std::fabs(aa[0].x * ax.x + aa[0].y * ax.y) + a.h.y * std::fabs(aa[1].x * ax.x + aa[1].y * ax.y);
    float rb = b.h.x * std::fabs(bb[0].x * ax.x + bb[0].y * ax.y) + b.h.y * std::fabs(bb[1].x * ax.x + bb[1].y * ax.y);
    if (std::fabs(d.x * ax.x + d.y * ax.y) > ra + rb) return false;
  }
  return true;
}
static void obbCorners(const OBB& o, vec2 out[4]) {
  vec2 ax[2]; obbAxes(o, ax);
  int k = 0;
  for (int sx = -1; sx <= 1; sx += 2)
    for (int sz = -1; sz <= 1; sz += 2) out[k++] = o.c + ax[0] * (sx * o.h.x) + ax[1] * (sz * o.h.y);
}

// 필지를 로컬(정면 = +z, 중심 원점)에서 짓고 회전·이동
void CityBuilder::buildOriented(Lot lot, vec2 center, float yaw, float age, MeshBuilder& mb) {
  size_t v0 = mb.v.size(), d0 = detail_->v.size();
  const size_t i0=mb.idx.size(),di0=detail_->idx.size();
  size_t a0 = FacadeKit::meso().anchors.size();
  mb.curAge = age; detail_->curAge = age;
  if (lot.type == "hanok_urban") hanok(lot, mb);
  else if (lot.type == "villa_dasedae") villa(lot, mb);
  else if (lot.type == "yangok_1970") yangok(lot, mb);
  else if (lot.type == "geunsaeng_lowrise") lowrise(lot, mb, T["types"]["geunsaeng_lowrise"], "geunsaeng_lowrise");
  mb.transform(v0, yaw, vec3(center.x, 0, center.y));
  detail_->transform(d0, yaw, vec3(center.x, 0, center.y));
  if(districtSink_)districtSink_(lot,center,yaw,age,mb,i0,mb.idx.size(),*detail_,di0,detail_->idx.size());
  auto& an = FacadeKit::meso().anchors;
  float c = std::cos(yaw), sn = std::sin(yaw);
  auto& anN = FacadeKit::meso().anchorN;
  for (size_t i = a0; i < an.size(); ++i) {
    vec3 q = an[i]; an[i] = vec3(c * q.x + sn * q.z + center.x, q.y, -sn * q.x + c * q.z + center.y);
    vec3 nn = anN[i]; anN[i] = vec3(c * nn.x + sn * nn.z, 0, -sn * nn.x + c * nn.z);
  }
}

// ───────── 70년대 양옥 (2층 벽돌 단독주택: 앞마당·담장·철대문·외부 철계단·옥상 난간·물탱크) ─────────
void CityBuilder::yangok(Lot& lot, MeshBuilder& mb) {
  Rng rng(lot.seed);
  LotFrame F(lot);
  FacadeKit K(mb, *detail_);
  const char* walls[] = {"brick_red", "brick_brown", "brick_red_dark", "brick_orange", "tile_white", "tile_beige", "paint_concrete", "brick_grey"};
  int mWall = M(walls[rng.irange(0, 7)]), mBand = M("concrete_raw"), mRoof = M("rooftop_green"), mRail = M("railing");
  float yard = rng.range(2.2f, 3.8f), ins = rng.range(0.5f, 0.9f);
  bool stairRight = rng.chance(0.5f);   // 외부 철계단이 놓일 옆마당은 1.1m 확보 (이웃 필지 침범 방지)
  if (F.D - yard < 6.5f) yard = std::max(1.2f, F.D - 6.5f);
  float fh = 2.75f; int floors = rng.chance(0.75f) ? 2 : 1;
  float H = fh * floors + 0.3f;
  Rect body = F.rectLocal(stairRight ? ins : 1.15f, yard, F.W - (stairRight ? 1.15f : ins), F.D - 0.6f);
  mb.box({body.x0, 0, body.z0}, {body.x1, 0.3f, body.z1}, M("concrete_raw"), -1);
  mb.box({body.x0, 0.3f, body.z0}, {body.x1, H, body.z1}, -1, mRoof);
  K.slabBand(body, 0.3f, 0.03f, mBand);
  FacadeKit::Win st; st.glass = M("window_glass"); st.frame = M(rng.chance(0.6f) ? "frame_alu" : "frame_dark"); st.split = 2; st.sill = mBand; st.depth = 0.14f;
  for (int f = 0; f < floors; ++f) {
    float y0 = 0.3f + f * fh;
    if (f > 0) K.slabBand(body, y0, 0.05f, mBand);
    for (int fi = 0; fi < 4; ++fi) {
      Face fc = (Face)fi;
      WallFace wf = wallFace(body, fc);
      int wid = K.wall(wf, y0, y0 + fh, mWall);
      FacadeKit::Win s2 = st; if (f == 0) s2.grille = mRail;
      if (fc == lot.front && f == 0) {
        FacadeKit::Win dw; dw.glass = M("door_steel"); dw.frame = M("frame_dark"); dw.door = true; dw.depth = 0.2f;
        dw.trim = M("granite_panel"); dw.trimW = 0.08f; dw.trimD = 0.03f;
        float dc = wf.width * rng.range(0.25f, 0.4f);
        K.opening(wid, dc - 0.5f, dc + 0.5f, y0, y0 + 2.1f, dw);
        std::vector<vec3> cp{K.at(wf, dc - 0.9f, y0 + 2.35f, 0), K.at(wf, dc + 0.9f, y0 + 2.35f, 0)};
        mb.sweep({{0.8f, -0.08f}, {0.8f, 0.04f}, {0.f, 0.06f}, {0.f, -0.08f}}, true, cp, false, vec3(0, 1, 0), mBand, true, wf.n);
        float c2 = wf.width * 0.72f;
        K.opening(wid, c2 - 0.9f, c2 + 0.9f, y0 + 0.8f, y0 + 2.2f, s2);
      } else {
        punchedRow(K, wid, y0, fh, T["types"]["villa_dasedae"]["facade"]["window"], s2, rng, f > 0 ? 0.25f : 0.f, M("ac_unit"), mRail);
      }
    }
  }
  // 옥상: 파이프 난간 + 물탱크
  std::vector<vec2> pipe; for (int k = 0; k < 6; ++k) { float a = 2.f * kPi * k / 6; pipe.push_back({0.025f * std::cos(a), 0.025f * std::sin(a)}); }
  Rect rr{body.x0 + 0.1f, body.z0 + 0.1f, body.x1 - 0.1f, body.z1 - 0.1f};
  std::vector<vec3> rail{{rr.x0, H + 0.95f, rr.z0}, {rr.x1, H + 0.95f, rr.z0}, {rr.x1, H + 0.95f, rr.z1}, {rr.x0, H + 0.95f, rr.z1}};
  detail_->sweep(pipe, true, rail, true, vec3(0, 1, 0), mRail);
  for (auto& p : rail) detail_->beam(vec3(p.x, H, p.z), p, 0.04f, 0.04f, mRail);
  for (float x = rr.x0 + 1.5f; x < rr.x1 - 1.0f; x += 1.5f) { detail_->beam({x, H, rr.z0}, {x, H + 0.95f, rr.z0}, 0.03f, 0.03f, mRail); detail_->beam({x, H, rr.z1}, {x, H + 0.95f, rr.z1}, 0.03f, 0.03f, mRail); }
  K.slabBand(body, H, 0.04f, mBand);
  Json rule = Json::object(); rule.set("waterTankProb", 0.85); rule.set("stairHouseProb", 0.0); rule.set("shedProb", 0.2);
  rooftopClutter(mb, rr, H, rule, rng);
  // 외부 철계단 (옆면, 마당 → 옥상)
  {
    // 로컬 프레임(정면 S): u+ = 동(E). 계단은 1.15m 확보한 쪽 면
    Face side = stairRight ? Face::E : Face::W;
    WallFace sf = wallFace(body, side);
    int steps = (int)(H / 0.2f);
    float run = std::min(0.24f, (sf.width - 1.0f) / steps);
    for (int k = 0; k < steps; ++k) {
      float u = 0.3f + k * run, y = (k + 1) * (H / steps);
      K.box(sf, u, u + run + 0.02f, y - 0.04f, y, 0.05f, 0.9f, mRail, false, true);
    }
    vec3 a = K.at(sf, 0.3f, 0.0f, 0.9f), b = K.at(sf, 0.3f + steps * run, H, 0.9f);
    detail_->beam(a, b, 0.05f, 0.18f, mRail);
    detail_->beam(a + vec3(0, 0.9f, 0), b + vec3(0, 0.9f, 0), 0.035f, 0.035f, mRail);
    for (int k = 0; k <= 4; ++k) { vec3 p = a + (b - a) * (k / 4.f); detail_->beam(p, p + vec3(0, 0.9f, 0), 0.025f, 0.025f, mRail); }
  }
  // 담장 + 철대문 + 마당 바닥
  float fhgt = rng.range(1.6f, 2.0f);
  int mFence = M(rng.chance(0.5f) ? "brick_red" : "paint_concrete");
  F.box(mb, 0, 0, F.W, yard, 0.f, 0.04f, M("concrete_raw"), M("concrete_raw"));
  float gw = 1.4f, gc = F.W * rng.range(0.3f, 0.7f);
  F.box(mb, 0, 0, gc - gw * 0.5f, 0.2f, 0, fhgt, mFence, mFence);
  F.box(mb, gc + gw * 0.5f, 0, F.W, 0.2f, 0, fhgt, mFence, mFence);
  F.box(mb, 0, 0.2f, 0.2f, yard, 0, fhgt, mFence, mFence);
  F.box(mb, F.W - 0.2f, 0.2f, F.W, yard, 0, fhgt, mFence, mFence);
  const char* gates[] = {"sign_green", "door_steel", "sign_blue", "door_steel"};
  F.box(mb, gc - gw * 0.5f, 0.06f, gc + gw * 0.5f, 0.14f, 0.05f, 1.85f, M(gates[rng.irange(0, 3)]), M(gates[0]));
  F.box(mb, gc - gw * 0.5f - 0.15f, -0.05f, gc + gw * 0.5f + 0.15f, 0.25f, fhgt, fhgt + 0.12f, mBand, mBand);
  // 생활 흔적: 화분, 가스 계량기, 우수관
  WallFace ff = wallFace(body, lot.front);
  for (int k = 0, n = rng.irange(0, 3); k < n; ++k) props::pot(*detail_, M, K.at(ff, ff.width * rng.range(0.1f, 0.9f), 0.04f, rng.range(0.5f, yard - 0.6f)), rng);
  std::vector<float> fy; for (int f = 0; f < floors; ++f) fy.push_back(0.3f + f * fh);
  props::gasRiser(K, M, wallFace(body, Face::S == lot.front ? Face::E : Face::S), 0.4f, fy, 1.f);
  props::downspout(*detail_, M, K, ff, ff.width - 0.2f, H + 0.2f);
  lot.params = Json::object(); lot.params.set("floors", floors); lot.params.set("yard", yard);
}

// ───────── 유기적 블록: 곡선 골목 + 회전 필지 + 시대 레이어 ─────────
struct AlleyPath { std::vector<vec2> p; std::vector<float> w; };

void CityBuilder::organicBlock(const Json& bj, MeshBuilder& mb, Rng& rng, std::vector<OBB>& placed, std::vector<DistrictLot>& out) {
  Rect B{bj["rect"][0].f(), bj["rect"][1].f(), bj["rect"][2].f(), bj["rect"][3].f()};
  const Json& era = bj["era"];
  int mAlley = M("alley_concrete");
  // 1) 골목 (가로/세로 교대, 관통 또는 막다른)
  std::vector<AlleyPath> alleys;
  int na = bj["alleys"].i(2);
  for (int a = 0; a < na; ++a) {
    bool horiz = (a % 2 == 0) == (B.w() > B.d());
    AlleyPath ap;
    float span = horiz ? B.w() : B.d();
    float along0 = horiz ? B.x0 : B.z0;
    float cross = horiz ? rng.range(B.z0 + 18, B.z1 - 18) : rng.range(B.x0 + 18, B.x1 - 18);
    bool through = rng.chance(0.55f);
    float len = through ? span : span * rng.range(0.45f, 0.75f);
    bool fromStart = rng.chance(0.5f);
    int nv = 6;
    float drift = 0;
    for (int k = 0; k <= nv; ++k) {
      float t = (float)k / nv;
      float s = fromStart ? along0 + t * len : along0 + span - t * len;
      drift += rng.range(-2.6f, 2.6f);
      drift = clampf(drift, -6.f, 6.f);
      float c = cross + (k == 0 ? 0 : drift);
      ap.p.push_back(horiz ? vec2(s, c) : vec2(c, s));
      ap.w.push_back(rng.range(2.0f, 3.8f));
    }
    alleys.push_back(ap);
  }
  // 골목 바닥 띠 (폭 가변)
  for (auto& ap : alleys)
    for (size_t k = 0; k + 1 < ap.p.size(); ++k) {
      vec2 a = ap.p[k], b = ap.p[k + 1], t = b - a;
      float L = std::sqrt(t.x * t.x + t.y * t.y); t = t * (1.f / L);
      vec2 n(-t.y, t.x);
      float wa = ap.w[k] * 0.5f, wb = ap.w[k + 1] * 0.5f;
      vec3 p0(a.x + n.x * wa, 0.014f, a.y + n.y * wa), p1(b.x + n.x * wb, 0.014f, b.y + n.y * wb);
      vec3 p2(b.x - n.x * wb, 0.014f, b.y - n.y * wb), p3(a.x - n.x * wa, 0.014f, a.y - n.y * wa);
      mb.quadFacing(p0, p1, p2, p3, vec3(0, 1, 0), mAlley);
    }
  auto alleyDist = [&](vec2 q, float& halfW) {
    float best = 1e9f; halfW = 1.5f;
    for (auto& ap : alleys)
      for (size_t k = 0; k + 1 < ap.p.size(); ++k) {
        vec2 a = ap.p[k], b = ap.p[k + 1], ab = b - a, aq = q - a;
        float t = clampf((aq.x * ab.x + aq.y * ab.y) / (ab.x * ab.x + ab.y * ab.y), 0, 1);
        vec2 c = a + ab * t, dq = q - c;
        float d = std::sqrt(dq.x * dq.x + dq.y * dq.y);
        if (d < best) { best = d; halfW = lerpf(ap.w[k], ap.w[k + 1], t) * 0.5f; }
      }
    return best;
  };
  // 시대 레이어 → 유형 · 노후도
  auto decide = [&](DistrictLot& dl, bool street, bool shopsFront) {
    float area = dl.w * dl.d;
    std::string hist;
    bool hanokNow = rng.chance(era["hanok"].f(0.55f));
    dl.type = hanokNow ? "hanok_urban" : "yangok_1970";
    hist = hanokNow ? "1930 도시한옥" : "1960s 단독주택";
    if (hanokNow && rng.chance(era["replace1975"].f(0.45f))) {
      dl.type = (street && shopsFront) ? "geunsaeng_lowrise" : "yangok_1970";
      hist += dl.type == "yangok_1970" ? " → 1975 양옥 신축" : " → 1978 근생 신축";
    } else if (!hanokNow && street && shopsFront && rng.chance(0.6f)) {
      dl.type = "geunsaeng_lowrise"; hist += " → 1982 근생 신축";
    }
    if (dl.merged) { dl.type = "villa_dasedae"; hist += " → 1995 합필 다세대"; }
    if (dl.type == "hanok_urban" && area < 60.f) { dl.type = "yangok_1970"; hist += " → 1975 양옥"; }
    if (dl.type == "villa_dasedae" && area < 120.f) dl.type = "yangok_1970";
    dl.cafe = dl.type == "hanok_urban" && rng.chance(era["cafe2015"].f(0.2f));
    dl.abandoned = dl.type == "hanok_urban" && !dl.cafe && rng.chance(0.14f);
    if (dl.cafe) { hist += " → 2016 카페 개조"; dl.twoStory = rng.chance(0.5f); if (dl.twoStory) hist += "(2층 증축)"; }
    if (dl.type == "yangok_1970" && !street && rng.chance(0.08f) && area > 80.f) { dl.type = "hanok_urban"; dl.twoStory = true; hist += " → 2019 신한옥 신축"; }
    if (dl.abandoned) hist += " → 빈집";
    if (dl.type == "hanok_urban") dl.age = dl.twoStory ? rng.range(0.05f, 0.15f) : dl.cafe ? rng.range(0.12f, 0.3f) : (dl.abandoned ? 1.f : rng.range(0.65f, 0.92f));
    else if (dl.type == "yangok_1970") dl.age = rng.range(0.62f, 0.95f);
    else if (dl.type == "villa_dasedae") dl.age = rng.range(0.42f, 0.72f);
    else dl.age = rng.range(0.5f, 0.88f);
    dl.history = hist;
  };
  auto tryPlace = [&](DistrictLot dl) {
    OBB o{dl.c, vec2(dl.w * 0.5f - 0.2f, dl.d * 0.5f - 0.2f), dl.yaw};
    vec2 cs[4]; obbCorners(o, cs);
    for (auto& c : cs) if (c.x < B.x0 + 0.3f || c.x > B.x1 - 0.3f || c.y < B.z0 + 0.3f || c.y > B.z1 - 0.3f) return false;
    for (auto& c : cs) { float hw; if (alleyDist(c, hw) < hw + 0.2f) return false; }
    { float hw; if (alleyDist(dl.c, hw) < hw + 0.5f) return false; }
    for (auto& q : placed) if (obbOverlap(o, q)) return false;
    placed.push_back(o);
    out.push_back(dl);
    return true;
  };
  // 2) 블록 외곽 (가로변) 필지
  float shops = bj["frontShops"].f(0.4f);
  for (int side = 0; side < 4; ++side) {
    bool alongX = side == 0 || side == 2;
    float L = alongX ? B.w() : B.d();
    vec2 outN = side == 0 ? vec2(0, -1) : side == 1 ? vec2(1, 0) : side == 2 ? vec2(0, 1) : vec2(-1, 0);
    float s = 0.4f;
    while (s < L - 4.f) {
      DistrictLot dl;
      dl.merged = rng.chance(era["merge1995"].f(0.3f));
      dl.w = rng.range(7.5f, 12.5f) * (dl.merged ? 1.75f : 1.f);
      dl.d = rng.range(10.f, 15.5f);
      if (s + dl.w > L - 0.3f) dl.w = L - 0.3f - s;
      if (dl.w < 6.f) break;
      float along = s + dl.w * 0.5f;
      vec2 edge = side == 0 ? vec2(B.x0 + along, B.z0) : side == 1 ? vec2(B.x1, B.z0 + along) : side == 2 ? vec2(B.x1 - along, B.z1) : vec2(B.x0, B.z1 - along);
      dl.c = edge - outN * (dl.d * 0.5f + 0.3f);
      dl.yaw = std::atan2(outN.x, outN.y) + rng.range(-0.02f, 0.02f);
      decide(dl, true, rng.chance(shops));
      dl.seed = rng.next();
      if (!tryPlace(dl)) { s += 2.f; continue; }
      s += dl.w + rng.range(0.0f, 0.6f);
    }
  }
  // 3) 골목변 필지: 골목 접선에 맞춰 회전, 깊이 가변
  for (auto& ap : alleys) {
    std::vector<float> cum{0};
    for (size_t k = 0; k + 1 < ap.p.size(); ++k) { vec2 d = ap.p[k + 1] - ap.p[k]; cum.push_back(cum.back() + std::sqrt(d.x * d.x + d.y * d.y)); }
    float total = cum.back();
    auto at = [&](float s, vec2& P, vec2& Tn, float& hw) {
      size_t k = 0; while (k + 2 < cum.size() && cum[k + 1] < s) ++k;
      float t = clampf((s - cum[k]) / (cum[k + 1] - cum[k]), 0, 1);
      P = ap.p[k] + (ap.p[k + 1] - ap.p[k]) * t;
      Tn = ap.p[k + 1] - ap.p[k]; float l = std::sqrt(Tn.x * Tn.x + Tn.y * Tn.y); Tn = Tn * (1.f / l);
      hw = lerpf(ap.w[k], ap.w[k + 1], t) * 0.5f;
    };
    for (int side = -1; side <= 1; side += 2) {
      float s = rng.range(3.f, 7.f);
      while (s < total - 6.f) {
        DistrictLot dl;
        dl.merged = rng.chance(era["merge1995"].f(0.3f) * 0.7f);
        dl.w = rng.range(7.0f, 11.5f) * (dl.merged ? 1.7f : 1.f);
        dl.d = rng.range(9.5f, 14.5f);
        vec2 P, Tn; float hw;
        at(s + dl.w * 0.5f, P, Tn, hw);
        vec2 n(-Tn.y * side, Tn.x * side);
        bool ok = false;
        for (int tryD = 0; tryD < 3 && !ok; ++tryD) {
          DistrictLot cand = dl;
          cand.d = dl.d * (1.f - 0.22f * tryD);
          cand.c = P + n * (hw + 0.35f + cand.d * 0.5f + rng.range(0.f, 0.4f));
          vec2 front = n * -1.f;
          cand.yaw = std::atan2(front.x, front.y) + rng.range(-0.05f, 0.05f);
          decide(cand, false, false);
          cand.seed = rng.next();
          ok = tryPlace(cand);
        }
        s += ok ? dl.w + rng.range(0.f, 0.5f) : 2.0f;
      }
    }
  }
  // 4) 내부 채움: 골목에 직접 면하지 않는 안쪽 필지(좁은 샛길로 접근) — 서울 블록의 꽉 찬 밀도
  for (int it = 0; it < 420; ++it) {
    DistrictLot dl;
    dl.c = vec2(rng.range(B.x0 + 5, B.x1 - 5), rng.range(B.z0 + 5, B.z1 - 5));
    dl.w = rng.range(6.5f, 11.f); dl.d = rng.range(8.5f, 13.f);
    // 가장 가까운 골목 방향을 따름 (없으면 블록 축)
    float best = 1e9f; vec2 tan(1, 0);
    for (auto& ap : alleys)
      for (size_t k = 0; k + 1 < ap.p.size(); ++k) {
        vec2 a = ap.p[k], b = ap.p[k + 1], ab = b - a, aq = dl.c - a;
        float t = clampf((aq.x * ab.x + aq.y * ab.y) / (ab.x * ab.x + ab.y * ab.y), 0, 1);
        vec2 q = dl.c - (a + ab * t); float dd = q.x * q.x + q.y * q.y;
        if (dd < best) { best = dd; float l = std::sqrt(ab.x * ab.x + ab.y * ab.y); tan = ab * (1.f / l); }
      }
    if (best > 900.f) tan = rng.chance(0.5f) ? vec2(1, 0) : vec2(0, 1);
    vec2 n(-tan.y, tan.x);
    if (rng.chance(0.5f)) n = n * -1.f;
    dl.yaw = std::atan2(n.x, n.y) + rng.range(-0.06f, 0.06f);
    dl.merged = false;
    decide(dl, false, false);
    dl.seed = rng.next();
    tryPlace(dl);
  }
}

// ───────── 학교 ─────────
void CityBuilder::school(const Json& sj, MeshBuilder& mb, Rng& rng) {
  Rect S{sj["rect"][0].f(), sj["rect"][1].f(), sj["rect"][2].f(), sj["rect"][3].f()};
  FacadeKit K(mb, *detail_); K.utilities = false;
  mb.curAge = 0.62f; detail_->curAge = 0.62f;
  int mBrick = M("brick_red"), mFrame = M("paint_concrete"), mRoof = M("rooftop_green"), mRail = M("railing");
  mb.quad({S.x0, 0.008f, S.z0}, {S.x0, 0.008f, S.z1}, {S.x1, 0.008f, S.z1}, {S.x1, 0.008f, S.z0}, M("alley_concrete"));
  // 운동장 + 트랙
  const Json& fj = sj["field"];
  Rect Fd{fj[0].f(), fj[1].f(), fj[2].f(), fj[3].f()};
  mb.quad({Fd.x0, 0.02f, Fd.z0}, {Fd.x0, 0.02f, Fd.z1}, {Fd.x1, 0.02f, Fd.z1}, {Fd.x1, 0.02f, Fd.z0}, M("track_dirt"));
  {
    int mW = M("paint_white");
    for (float inset : {3.0f, 4.2f}) {
      float cx = 0.5f * (Fd.x0 + Fd.x1), cz = 0.5f * (Fd.z0 + Fd.z1);
      float hx = Fd.w() * 0.5f - inset, hz = Fd.d() * 0.5f - inset, r = hz;
      std::vector<vec2> pts;
      for (int k = 0; k <= 16; ++k) { float a = -kPi * 0.5f + kPi * k / 16; pts.push_back({cx + (hx - r) + r * std::cos(a), cz + r * std::sin(a)}); }
      for (int k = 0; k <= 16; ++k) { float a = kPi * 0.5f + kPi * k / 16; pts.push_back({cx - (hx - r) + r * std::cos(a), cz + r * std::sin(a)}); }
      pts.push_back(pts[0]);
      for (size_t k = 0; k + 1 < pts.size(); ++k) {
        vec2 a = pts[k], b = pts[k + 1], t = b - a; float L = std::sqrt(t.x * t.x + t.y * t.y); if (L < 1e-3f) continue; t = t * (1.f / L);
        vec2 n(-t.y * 0.05f, t.x * 0.05f);
        mb.quadFacing({a.x + n.x, 0.03f, a.y + n.y}, {b.x + n.x, 0.03f, b.y + n.y}, {b.x - n.x, 0.03f, b.y - n.y}, {a.x - n.x, 0.03f, a.y - n.y}, vec3(0, 1, 0), mW);
      }
    }
    // 축구 골대
    int mG = M("sign_white");
    float cz = 0.5f * (Fd.z0 + Fd.z1);
    for (float x : {Fd.x0 + 1.2f, Fd.x1 - 1.2f}) {
      float dir = x < 0.5f * (Fd.x0 + Fd.x1) ? -1.f : 1.f;
      vec3 a(x, 0, cz - 2.5f), b(x, 0, cz + 2.5f);
      detail_->beam(a, a + vec3(0, 2.0f, 0), 0.08f, 0.08f, mG); detail_->beam(b, b + vec3(0, 2.0f, 0), 0.08f, 0.08f, mG);
      detail_->beam(a + vec3(0, 2.0f, 0), b + vec3(0, 2.0f, 0), 0.08f, 0.08f, mG);
      detail_->beam(a + vec3(0, 2.0f, 0), a + vec3(dir * 1.2f, 0.05f, 0), 0.04f, 0.04f, mRail);
      detail_->beam(b + vec3(0, 2.0f, 0), b + vec3(dir * 1.2f, 0.05f, 0), 0.04f, 0.04f, mRail);
    }
  }
  // 교사동 (ㄱ자): 교실면 = 운동장 쪽, 복도면 = 반대
  const Json& bjs = sj["building"];
  int floors = bjs["floors"].i(4); float fh = bjs["floorHeight"].f(3.6f);
  float H = floors * fh;
  std::vector<Rect> wings;
  for (auto& w : bjs["wings"].elements()) wings.push_back({w[0].f(), w[1].f(), w[2].f(), w[3].f()});
  auto inOther = [&](size_t self, vec3 p) {
    for (size_t i = 0; i < wings.size(); ++i) if (i != self && p.x > wings[i].x0 - 0.2f && p.x < wings[i].x1 + 0.2f && p.z > wings[i].z0 - 0.2f && p.z < wings[i].z1 + 0.2f) return true;
    return false;
  };
  FacadeKit::Win cw; cw.glass = M("window_glass"); cw.frame = M("frame_alu"); cw.split = 3; cw.transom = true; cw.depth = 0.2f; cw.sill = mFrame;
  FacadeKit::Win corr = cw; corr.split = 2; corr.transom = false;
  for (size_t wi = 0; wi < wings.size(); ++wi) {
    const Rect& r = wings[wi];
    mb.box({r.x0, 0, r.z0}, {r.x1, H, r.z1}, -1, mRoof);
    for (int f = 1; f <= floors; ++f) K.slabBand(r, f * fh, 0.08f, mFrame);
    K.slabBand(r, 0.25f, 0.04f, M("granite_panel"));
    parapet(mb, r, H, 1.0f, mBrick, mRoof);
    K.coping(r, H + 1.0f, mFrame);
    for (int fi = 0; fi < 4; ++fi) {
      Face fc = (Face)fi;
      WallFace wf = wallFace(r, fc);
      vec3 mid = K.at(wf, wf.width * 0.5f, 0, 0.0f);
      vec3 toField = vec3(0.5f * (Fd.x0 + Fd.x1), 0, 0.5f * (Fd.z0 + Fd.z1)) - mid;
      bool classroom = dot(wf.n, toField) > 0 && wf.width > 20.f;
      bool corridor = !classroom && wf.width > 20.f;
      float bay = 3.0f;
      int nb = (int)(wf.width / bay);
      for (int f = 0; f < floors; ++f) {
        float y0 = f * fh;
        int wid = K.wall(wf, y0, y0 + fh, mBrick);
        for (int k = 0; k < nb; ++k) {
          float a = wf.width * k / nb, b = wf.width * (k + 1) / nb, c = 0.5f * (a + b);
          if (inOther(wi, K.at(wf, c, 1.0f, -0.5f))) continue;
          // 기둥 (노출 프레임)
          if (f == 0) K.box(wf, a - 0.18f, a + 0.18f, 0.25f, H, 0, 0.12f, mFrame);
          if (classroom) {
            bool entrance = f == 0 && std::fabs(c - wf.width * 0.5f) < bay * 0.6f;
            if (entrance) {
              FacadeKit::Win dw; dw.glass = M("glass_store"); dw.frame = M("frame_dark"); dw.split = 2; dw.door = true; dw.depth = 0.35f; dw.transom = true;
              K.opening(wid, a + 0.3f, b - 0.3f, y0 + 0.25f, y0 + 2.8f, dw);
            } else K.opening(wid, a + 0.35f, b - 0.35f, y0 + 0.9f, y0 + fh - 0.45f, cw);
          } else if (corridor) {
            K.opening(wid, a + 0.55f, b - 0.55f, y0 + 1.1f, y0 + fh - 0.6f, corr);
          } else if (k % 2 == 0) {
            FacadeKit::Win sw = corr; sw.split = 1;
            K.opening(wid, c - 0.5f, c + 0.5f, y0 + 1.0f, y0 + fh - 0.5f, sw);  // 계단실 세로창
          }
        }
      }
      if (classroom && wi == 0) {
        // 현관 캐노피 + 시계 (본관 교실면 한 곳만)
        float c = wf.width * 0.5f;
        std::vector<vec3> cp{K.at(wf, c - 3.2f, 3.1f, 0), K.at(wf, c + 3.2f, 3.1f, 0)};
        mb.sweep({{2.4f, -0.25f}, {2.4f, 0.05f}, {2.35f, 0.1f}, {0.f, 0.1f}, {0.f, -0.25f}}, true, cp, false, vec3(0, 1, 0), mFrame, true, wf.n);
        for (float u : {c - 3.0f, c + 3.0f}) mb.frustum(K.at(wf, u, 0, 2.2f), 0.16f, 0.16f, 3.0f, 10, mFrame, -1);
        vec3 cc = K.at(wf, c, H - 1.4f, 0.0f);
        std::vector<vec2> disc; for (int k = 0; k < 20; ++k) { float a = 2.f * kPi * k / 20; disc.push_back({0.75f * std::cos(a), 0.75f * std::sin(a)}); }
        std::vector<vec2> rim; for (int k = 0; k < 20; ++k) { float a = 2.f * kPi * k / 20; rim.push_back({0.85f * std::cos(a), 0.85f * std::sin(a)}); }
        // 원판: 벽 법선 방향 짧은 경로 스윕 (N = 위, 프로파일 x = 벽면 r 방향)
        auto discAt = [&](float r0, float d0, float d1, int mat) {
          std::vector<vec2> pr; for (int k = 0; k < 20; ++k) { float a = 2.f * kPi * k / 20; pr.push_back({r0 * std::cos(a), r0 * std::sin(a)}); }
          detail_->sweep(pr, true, {cc + wf.n * d0, cc + wf.n * d1}, false, vec3(0, 1, 0), mat, true, wf.r);
        };
        discAt(0.85f, 0.0f, 0.12f, M("frame_dark"));
        discAt(0.74f, 0.0f, 0.14f, M("sign_white"));
        detail_->beam(cc + wf.n * 0.16f, cc + wf.n * 0.16f + vec3(0, 0.55f, 0), 0.05f, 0.03f, M("frame_dark"));
        detail_->beam(cc + wf.n * 0.17f, cc + wf.n * 0.17f + wf.r * 0.38f + vec3(0, -0.12f, 0), 0.06f, 0.03f, M("frame_dark"));
        // 구령대
        vec3 pc = K.at(wf, c, 0, 9.0f);
        mb.box(pc + vec3(-3.5f, 0, -1.6f), pc + vec3(3.5f, 1.1f, 1.6f), M("granite_panel"), M("paint_concrete"));
        for (int st = 0; st < 3; ++st) {
          vec3 s0 = K.at(wf, c - 1.2f, 0, 10.6f + st * 0.32f), s1 = K.at(wf, c + 1.2f, 1.1f - (st + 1) * 0.36f, 10.6f + (st + 1) * 0.32f);
          mb.box(vmin(s0, s1), vmax(s0, s1), M("granite_panel"), M("granite_panel"));
        }
        for (int fp = -1; fp <= 1; ++fp) { vec3 b = K.at(wf, c + fp * 1.6f + 6.f, 0, 8.5f); detail_->frustum(b, 0.06f, 0.035f, 9.0f, 8, M("metal_panel"), M("metal_panel")); }
      }
    }
    Json rule = Json::object(); rule.set("waterTankProb", 1.0); rule.set("stairHouseProb", 1.0); rule.set("shedProb", 0.0);
    Json shs = Json::array(); shs.push(5.0); shs.push(3.2); shs.push(4.0); rule.set("stairHouse", shs);
    rooftopClutter(mb, r, H, rule, rng);
  }
  // 스탠드 (운동장 서측 계단)
  for (int st = 0; st < 4; ++st) {
    float x0 = Fd.x0 - 4.8f + st * 1.0f;
    mb.box({x0, 0, Fd.z0 + 6}, {Fd.x0 - 0.2f, 0.42f * (st + 1), Fd.z1 - 6}, M("concrete_raw"), M("concrete_raw"));
  }
  // 담장: 콘크리트 기초 + 철망 펜스 (정문/후문 개구부)
  const Json& gj = sj["gate"];
  float gz = gj["z"].f(16.f);
  auto fenceSeg = [&](vec3 a, vec3 b) {
    vec3 d = b - a; float L = length(d); if (L < 0.3f) return;
    vec3 t = d / L, n(-t.z, 0, t.x);
    vec3 lo = vmin(a - n * 0.15f, b + n * 0.15f), hi = vmax(a - n * 0.15f, b + n * 0.15f);
    mb.box({lo.x, 0, lo.z}, {hi.x, 0.65f, hi.z}, M("paint_concrete"), M("concrete_raw"));
    detail_->beam(a + vec3(0, 2.3f, 0), b + vec3(0, 2.3f, 0), 0.05f, 0.05f, mRail);
    detail_->beam(a + vec3(0, 1.5f, 0), b + vec3(0, 1.5f, 0), 0.03f, 0.03f, mRail);
    for (float s = 0; s <= L; s += 0.22f) { vec3 p = a + t * s; detail_->beam(p + vec3(0, 0.65f, 0), p + vec3(0, 2.3f, 0), 0.018f, 0.018f, mRail); }
    for (float s = 0; s <= L; s += 2.4f) { vec3 p = a + t * s; detail_->beam(p + vec3(0, 0.65f, 0), p + vec3(0, 2.4f, 0), 0.07f, 0.07f, mRail); }
  };
  float gx = S.x1 - 0.2f;
  fenceSeg({S.x0 + 0.2f, 0, S.z0 + 0.2f}, {S.x1 - 0.2f, 0, S.z0 + 0.2f});
  fenceSeg({S.x0 + 0.2f, 0, S.z0 + 0.2f}, {S.x0 + 0.2f, 0, S.z1 - 0.2f});
  fenceSeg({S.x0 + 0.2f, 0, S.z1 - 0.2f}, {S.x0 + 30.f, 0, S.z1 - 0.2f});
  fenceSeg({S.x0 + 34.f, 0, S.z1 - 0.2f}, {S.x1 - 0.2f, 0, S.z1 - 0.2f});
  fenceSeg({gx, 0, S.z0 + 0.2f}, {gx, 0, gz - 4.2f});
  fenceSeg({gx, 0, gz + 4.2f}, {gx, 0, S.z1 - 0.2f});
  // 정문 기둥 + 교명판 + 미닫이 철문(반쯤 열림)
  for (float z : {gz - 4.2f, gz + 4.2f}) mb.box({gx - 0.5f, 0, z - 0.5f}, {gx + 0.5f, 2.6f, z + 0.5f}, M("granite_panel"), M("granite_panel"));
  {
    size_t sv = mb.v.size();
    mb.box({gx + 0.5f, 1.0f, gz + 3.8f}, {gx + 0.56f, 2.2f, gz + 4.6f}, M("sign_black"), M("sign_black"));
    mb.remapV(sv, 0.95f, 1.3f);
  }
  for (float z = gz - 3.7f; z < gz - 0.2f; z += 0.16f) detail_->beam({gx, 0.08f, z}, {gx, 1.8f, z}, 0.025f, 0.025f, mRail);
  detail_->beam({gx, 1.8f, gz - 3.7f}, {gx, 1.8f, gz - 0.2f}, 0.06f, 0.06f, mRail);
  detail_->beam({gx, 0.08f, gz - 3.7f}, {gx, 0.08f, gz - 0.2f}, 0.06f, 0.06f, mRail);
  // 담장 안쪽 수목
  for (float z = S.z0 + 6; z < S.z1 - 4; z += rng.range(5.f, 7.f)) {
    if (std::fabs(z - gz) < 6.f) continue;
    vec3 b(S.x1 - 2.5f, 0, z);
    mb.cylinder(b, 0.15f, 3.2f, 8, M("tree_bark"), -1);
    for (int k = 0; k < 6; ++k) detail_->blob(b + vec3(rng.range(-1.2f, 1.2f), rng.range(3.2f, 5.6f), rng.range(-1.2f, 1.2f)), vec3(rng.range(0.9f, 1.4f)), rng.next(), M("plant_green"));
  }
  // 스쿨존: 적색 포장 + 옐로카펫(정문 앞 횡단보도 대기 공간)
  const Json& zr = sj["zone"];
  if (zr.isArray()) mb.quad({zr[0].f(), 0.02f, zr[1].f()}, {zr[0].f(), 0.02f, zr[3].f()}, {zr[2].f(), 0.02f, zr[3].f()}, {zr[2].f(), 0.02f, zr[1].f()}, M("schoolzone_red"));
  mb.quadFacing({-115.8f, 0.165f, gz - 3.f}, {-112.2f, 0.165f, gz - 3.f}, {-112.2f, 0.165f, gz - 0.2f}, {-115.8f, 0.165f, gz - 0.2f}, vec3(0, 1, 0), M("paint_yellow"));
}

// ───────── 궁 (담장 · 솟을대문 · 대형 한옥 · 송림) ─────────
void CityBuilder::palace(const Json& pj, MeshBuilder& mb, Rng& rng) {
  Rect P{pj["rect"][0].f(), pj["rect"][1].f(), pj["rect"][2].f(), pj["rect"][3].f()};
  mb.curAge = 0.55f; detail_->curAge = 0.55f;
  mb.quad({P.x0, 0.01f, P.z0}, {P.x0, 0.01f, P.z1}, {P.x1, 0.01f, P.z1}, {P.x1, 0.01f, P.z0}, M("track_dirt"));
  float wh = pj["wall"]["height"].f(2.7f), wt = pj["wall"]["thickness"].f(0.5f);
  float gu = pj["gate"]["u"].f(0.6f), gx = P.x0 + P.w() * gu, gwid = 3.6f;
  int mLow = M("fence_wall"), mUp = M("hanok_plaster"), mGiwa = M("giwa"), mMortar = M("ridge_mortar");
  auto wall = [&](vec3 a, vec3 b) {
    vec3 lo = vmin(a, b) - vec3(wt * 0.5f, 0, wt * 0.5f), hi = vmax(a, b) + vec3(wt * 0.5f, 0, wt * 0.5f);
    mb.box({lo.x, 0, lo.z}, {hi.x, 1.3f, hi.z}, mLow, mLow);
    mb.box({lo.x + 0.04f, 1.3f, lo.z + 0.04f}, {hi.x - 0.04f, wh, hi.z - 0.04f}, mUp, mUp);
    // 담장 기와 지붕 단면 (양쪽 경사 + 마루)
    mb.sweep({{0.55f, -0.05f}, {0.55f, 0.02f}, {0.12f, 0.3f}, {-0.12f, 0.3f}, {-0.55f, 0.02f}, {-0.55f, -0.05f}}, true, {vec3(a.x, wh, a.z), vec3(b.x, wh, b.z)}, false, vec3(0, 1, 0), mGiwa, true);
    mb.sweep({{0.13f, 0.26f}, {0.13f, 0.42f}, {-0.13f, 0.42f}, {-0.13f, 0.26f}}, true, {vec3(a.x, wh, a.z), vec3(b.x, wh, b.z)}, false, vec3(0, 1, 0), mMortar, true);
  };
  wall({P.x0, 0, P.z0}, {P.x1, 0, P.z0});
  wall({P.x0, 0, P.z0}, {P.x0, 0, P.z1});
  wall({P.x1, 0, P.z0}, {P.x1, 0, P.z1});
  wall({P.x0, 0, P.z1}, {gx - gwid * 0.5f - 4.2f, 0, P.z1});
  wall({gx + gwid * 0.5f + 4.2f, 0, P.z1}, {P.x1, 0, P.z1});
  // 솟을대문: 가운데 문간이 높고 양옆 행랑이 낮음
  WingRoof base;
  base.overhang = 0.95f; base.concavity = 1.45f; base.lift = 0.35f; base.gableStart = 0.6f; base.slab = 0.24f; base.ridgeH = 0.3f; base.open0 = base.open1 = false;
  for (int k = -1; k <= 1; ++k) {
    bool center = k == 0;
    float cx = gx + k * (gwid * 0.5f + 2.1f);
    float hw = center ? gwid * 0.5f + 0.1f : 2.1f;
    Rect wr{cx - hw, P.z1 - 1.6f, cx + hw, P.z1 + 1.6f};
    float wallTop = center ? 4.0f : 3.0f;
    mb.box({wr.x0, 0, wr.z0}, {wr.x1, 0.45f, wr.z1}, M("hanok_stone"), M("hanok_stone"));
    if (!center) mb.box({wr.x0, 0.45f, wr.z0}, {wr.x1, wallTop, wr.z1}, mUp, -1);
    for (float x : {wr.x0, wr.x1}) for (float z : {wr.z0, wr.z1}) mb.frustum({x, 0.45f, z}, 0.15f, 0.13f, wallTop - 0.45f, 12, M("hanok_wood"), -1);
    if (center) {
      mb.box({wr.x0, wallTop - 0.4f, wr.z0}, {wr.x1, wallTop, wr.z1}, M("hanok_wood"), -1);
      mb.box({wr.x0 + 0.2f, 0.45f, P.z1 - 0.06f}, {cx - 0.02f, wallTop - 0.45f, P.z1 + 0.06f}, M("changho_wood"), M("changho_wood"));
      mb.box({cx + 0.02f, 0.45f, P.z1 - 0.06f}, {wr.x1 - 0.2f, wallTop - 0.45f, P.z1 + 0.06f}, M("changho_wood"), M("changho_wood"));
    }
    WingRoof r = base; r.wing = wr; r.alongX = true; r.rise = center ? 1.7f : 1.4f; r.wallTop = wallTop;
    hanokWingRoof(mb, r, mGiwa, mMortar, M("fence_wall"));
  }
  // 전각: 도시한옥 빌더를 1.5배 스케일로
  for (auto& h : pj["halls"].elements()) {
    Lot lot; lot.r = {h[0].f(), h[1].f(), h[2].f(), h[3].f()}; lot.front = Face::S; lot.seed = rng.next();
    lot.params = Json::object(); lot.params.set("scale", 1.5); lot.params.set("noFence", true); lot.params.set("plan", "I");
    mb.curAge = 0.5f; detail_->curAge = 0.5f;
    hanok(lot, mb);
  }
  // 송림
  for (int k = 0; k < 26; ++k) {
    vec3 b(rng.range(P.x0 + 3, P.x1 - 3), 0, rng.range(P.z0 + 3, P.z1 - 3));
    bool clash = false;
    for (auto& h : pj["halls"].elements()) if (b.x > h[0].f() - 3 && b.x < h[2].f() + 3 && b.z > h[1].f() - 3 && b.z < h[3].f() + 3) clash = true;
    if (clash) continue;
    float th = rng.range(5.f, 8.f);
    vec3 lean(rng.range(-0.8f, 0.8f), 0, rng.range(-0.8f, 0.8f));
    detail_->beam(b, b + lean + vec3(0, th, 0), 0.28f, 0.28f, M("tree_bark"));
    for (int c = 0; c < 4; ++c) detail_->blob(b + lean + vec3(rng.range(-1.6f, 1.6f), th + rng.range(-0.6f, 0.8f), rng.range(-1.6f, 1.6f)), vec3(rng.range(1.4f, 2.0f), rng.range(0.6f, 0.9f), rng.range(1.4f, 2.0f)), rng.next(), M("plant_green"));
  }
}

// ───────── 지하철 출입구 (보도에서 하강 계단 + 유리 캐노피) ─────────
void CityBuilder::subway(const Json& sj, MeshBuilder& mb) {
  vec2 c(sj["center"][0].f(), sj["center"][1].f());
  float L = sj["length"].f(9.5f), Wd = sj["width"].f(3.2f);
  float x0 = c.x - Wd * 0.5f, x1 = c.x + Wd * 0.5f, z0 = c.y - L * 0.5f, z1 = c.y + L * 0.5f;
  mb.curAge = 0.35f; detail_->curAge = 0.35f;
  int mG = M("granite_panel"), mRail = M("railing"), mSt = M("granite_panel");
  const int N = 18; const float rise = 0.17f, run = 0.3f, top = 0.15f;
  for (int k = 0; k < N; ++k) {
    float y = top - (k + 1) * rise, za = z0 + k * run, zb = za + run;
    mb.box({x0, -3.8f, za}, {x1, y, zb}, -1, mSt);
    mb.quadFacing({x0, y, za}, {x1, y, za}, {x1, y + rise, za}, {x0, y + rise, za}, vec3(0, 0, -1), mSt);  // 챌판
    detail_->box({x0 + 0.02f, y - 0.005f, za}, {x1 - 0.02f, y + 0.008f, za + 0.05f}, M("paint_yellow"), M("paint_yellow"));  // 논슬립
  }
  float yl = top - N * rise;
  mb.quadFacing({x0, yl, z0 + N * run}, {x0, yl, z1 + 3.f}, {x1, yl, z1 + 3.f}, {x1, yl, z0 + N * run}, vec3(0, 1, 0), mSt);
  // 측벽 (지하 → 지상 1m 난간벽) + 끝벽 + 하부 통로 천장
  for (float xs : {x0 - 0.22f, x1}) {
    mb.box({xs, -3.8f, z0}, {xs + 0.22f, 1.0f, z1}, mG, mG);
    detail_->beam({xs + 0.11f, 1.0f + 0.08f, z0}, {xs + 0.11f, 1.08f, z1}, 0.05f, 0.05f, mRail);
  }
  mb.box({x0 - 0.22f, -3.8f, z0 - 0.22f}, {x1 + 0.22f, 1.0f, z0}, mG, mG);
  mb.box({x0 - 0.22f, yl + 2.6f, z1}, {x1 + 0.22f, top, z1 + 3.2f}, mG, mG);
  mb.box({x0 - 0.22f, -3.8f, z1 + 3.f}, {x1 + 0.22f, yl + 2.6f, z1 + 3.2f}, mG, -1);
  for (float xs : {x0 - 0.22f, x1}) mb.box({xs, yl, z1}, {xs + 0.22f, yl + 2.6f, z1 + 3.f}, mG, -1);
  mb.quadFacing({x0 + 0.3f, yl, z1 + 2.99f}, {x1 - 0.3f, yl, z1 + 2.99f}, {x1 - 0.3f, yl + 2.3f, z1 + 2.99f}, {x0 + 0.3f, yl + 2.3f, z1 + 2.99f}, vec3(0, 0, -1), M("glass_store"));
  // 손잡이 (계단 양옆)
  for (float xs : {x0 + 0.08f, x1 - 0.08f}) detail_->beam({xs, top + 0.9f, z0 + 0.2f}, {xs, yl + 0.9f, z0 + N * run}, 0.045f, 0.045f, M("water_tank"));
  // 유리 캐노피: 아치 단면 + 리브
  float ch = 2.7f;
  std::vector<vec2> arch, archIn;
  for (int k = 0; k <= 10; ++k) { float a = kPi * k / 10; arch.push_back({(Wd * 0.5f + 0.35f) * std::cos(a), ch + 0.55f * std::sin(a)}); }
  for (int k = 10; k >= 0; --k) { float a = kPi * k / 10; archIn.push_back({(Wd * 0.5f + 0.3f) * std::cos(a), ch - 0.04f + 0.55f * std::sin(a)}); }
  std::vector<vec2> shell = arch; shell.insert(shell.end(), archIn.begin(), archIn.end());
  mb.sweep(shell, true, {vec3(c.x, 0, z0 - 0.3f), vec3(c.x, 0, z1 + 0.2f)}, false, vec3(0, 1, 0), M("ctx_glass"), true, vec3(1, 0, 0));
  for (float z = z0 - 0.3f; z <= z1 + 0.25f; z += 1.6f) {
    std::vector<vec3> rib;
    for (int k = 0; k <= 10; ++k) { float a = kPi * k / 10; rib.push_back({c.x + (Wd * 0.5f + 0.36f) * std::cos(a), ch + 0.56f * std::sin(a), z}); }
    for (size_t k = 0; k + 1 < rib.size(); ++k) detail_->beam(rib[k], rib[k + 1], 0.06f, 0.08f, M("frame_dark"));
    detail_->beam({x0 - 0.33f, 1.0f, z}, {x0 - 0.33f, ch, z}, 0.08f, 0.08f, M("frame_dark"));
    detail_->beam({x1 + 0.33f, 1.0f, z}, {x1 + 0.33f, ch, z}, 0.08f, 0.08f, M("frame_dark"));
  }
  // 역명 표지 기둥
  vec3 sp(x1 + 0.7f, 0.15f, z1 + 0.6f);
  detail_->frustum(sp, 0.07f, 0.07f, 3.1f, 10, M("frame_dark"), -1);
  size_t sv = mb.v.size();
  mb.box(sp + vec3(-0.06f, 2.3f, -0.6f), sp + vec3(0.06f, 3.0f, 0.6f), M("sign_blue"), M("sign_blue"));
  mb.remapV(sv, sp.y + 2.3f - 0.25f, 2.0f);
  std::vector<vec2> disc; for (int k = 0; k < 16; ++k) { float a = 2.f * kPi * k / 16; disc.push_back({0.28f * std::cos(a), 0.28f * std::sin(a)}); }
  detail_->sweep(disc, true, {sp + vec3(0.07f, 3.4f, 0), sp + vec3(0.12f, 3.4f, 0)}, false, vec3(0, 1, 0), M("sign_yellow"), true, vec3(0, 0, 1));
}

// ───────── 구역 본체 ─────────
void CityBuilder::district(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes) {
  const Json& dj = plan.raw["district"];
  if (dj.isNull()) return;
  Rng rng(plan.seed ^ 0xD157u);
  const Json& bd = dj["bounds"];
  // 지하철 계단 개구부
  const Json& sw = dj["subway"];
  mb.curAge = 0.6f;
  std::vector<vec4> gh = holes;
  gh.push_back(vec4(-100.f, -100.f, 100.f, 100.f));   // 익선동 구역은 자체 지면
  mb.groundWithHoles(bd[0].f(), bd[1].f(), bd[2].f(), bd[3].f(), 0.0f, gh, M("alley_concrete"));
  // 가로 (차도 + 보도)
  for (auto& st : dj["streets"].elements()) {
    Rect r{st["rect"][0].f(), st["rect"][1].f(), st["rect"][2].f(), st["rect"][3].f()};
    mb.quad({r.x0, 0.012f, r.z0}, {r.x0, 0.012f, r.z1}, {r.x1, 0.012f, r.z1}, {r.x1, 0.012f, r.z0}, M("asphalt"));
    float sw2 = st["sidewalk"].f(0.f);
    if (sw2 > 0) {
      bool alongX = r.w() > r.d();
      int m[6] = {M("curb_granite"), M("curb_granite"), M("sidewalk_block"), -1, M("curb_granite"), M("curb_granite")};
      if (alongX) { mb.box({r.x0, 0, r.z0}, {r.x1, 0.15f, r.z0 + sw2}, m); mb.box({r.x0, 0, r.z1 - sw2}, {r.x1, 0.15f, r.z1}, m); }
      else { mb.box({r.x0, 0, r.z0}, {r.x0 + sw2, 0.15f, r.z1}, m); mb.box({r.x1 - sw2, 0, r.z0}, {r.x1, 0.15f, r.z1}, m); }
    }
    // 빗물받이(연석 앞 0.4×0.9 주철 그레이팅) + 보도 없는 길은 U형 측구 띠
    {
      bool alongX = r.w() > r.d();
      float L = alongX ? r.w() : r.d();
      int mGr = M("grate_iron"), mFr = M("frame_dark"), mGut = M("gutter_concrete");
      Rng drng((uint64_t)(std::fabs(r.x0 * 131.f + r.z0 * 17.f)) ^ 0xD7A1u);
      auto inOther = [&](float x, float z) {
        for (auto& o : dj["streets"].elements()) {
          Rect q{o["rect"][0].f(), o["rect"][1].f(), o["rect"][2].f(), o["rect"][3].f()};
          if (q.x0 == r.x0 && q.z0 == r.z0 && q.x1 == r.x1 && q.z1 == r.z1) continue;
          if (x > q.x0 - 1.f && x < q.x1 + 1.f && z > q.z0 - 1.f && z < q.z1 + 1.f) return true;
        }
        return false;
      };
      for (int side = 0; side < 2; ++side) {
        float edge = side == 0 ? (alongX ? r.z0 : r.x0) + sw2 : (alongX ? r.z1 : r.x1) - sw2;
        float in = side == 0 ? 1.f : -1.f;
        auto P = [&](float s, float a) { return alongX ? vec3(r.x0 + s, 0, edge + in * a) : vec3(edge + in * a, 0, r.z0 + s); };
        if (sw2 <= 0.f) {
          vec3 a = P(0, 0), b = P(L, 0.34f);
          vec3 lo = vmin(a, b), hi = vmax(a, b);
          mb.quad({lo.x, 0.03f, lo.z}, {lo.x, 0.03f, hi.z}, {hi.x, 0.03f, hi.z}, {hi.x, 0.03f, lo.z}, mGut);
        }
        for (float s = drng.range(4.f, 9.f); s < L - 2.f; s += drng.range(14.f, 21.f)) {
          vec3 c = P(s, 0.24f);
          if (inOther(c.x, c.z)) continue;
          vec3 h = alongX ? vec3(0.46f, 0, 0.21f) : vec3(0.21f, 0, 0.46f);
          int mm[6] = {mFr, mFr, mGr, -1, mFr, mFr};
          mb.box(vec3(c.x - h.x, 0.0f, c.z - h.z), vec3(c.x + h.x, 0.04f, c.z + h.z), mm);
        }
      }
    }
  }
  Json sch = dj["school"]; sch.set("zone", dj["schoolZone"]["rect"]);
  palace(dj["palace"], mb, rng);
  school(sch, mb, rng);
  subway(sw, mb);
  std::vector<OBB> placed;
  std::vector<DistrictLot> lots;
  for (auto& b : dj["organic"].elements()) organicBlock(b, mb, rng, placed, lots);
  int counts[5] = {0};
  Json hist = Json::array();
  for (auto& dl : lots) {
    Lot lot;
    lot.r = {-dl.w * 0.5f, -dl.d * 0.5f, dl.w * 0.5f, dl.d * 0.5f};
    lot.front = Face::S; lot.type = dl.type; lot.seed = dl.seed;
    lot.params = Json::object();
    if (dl.cafe) lot.params.set("cafe", true);
    if (dl.abandoned) lot.params.set("abandoned", true);
    if (dl.twoStory) lot.params.set("twoStory", true);
    buildOriented(lot, dl.c, dl.yaw, dl.age, mb);
    if (dl.type == "hanok_urban") counts[0]++; else if (dl.type == "yangok_1970") counts[1]++;
    else if (dl.type == "villa_dasedae") counts[2]++; else counts[3]++;
    if (dl.cafe) counts[4]++;
    Json h = Json::object(); h.set("type", dl.type); h.set("history", dl.history); h.set("age", dl.age);
    Json c = Json::array(); c.push(dl.c.x); c.push(dl.c.y); h.set("center", c); h.set("yaw", dl.yaw);
    hist.push(h);
  }
  plan.districtLots = hist;
  SE_LOG("[district] lots=%zu hanok=%d(cafe %d) yangok=%d villa=%d geunsaeng=%d", lots.size(), counts[0], counts[4], counts[1], counts[2], counts[3]);
}

}  // namespace se
