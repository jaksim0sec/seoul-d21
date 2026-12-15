#include "props.h"
#include <cmath>
#include "builder.h"

namespace se {
namespace props {

static std::vector<vec2> circle(float cx, float cy, float r, int n) {
  std::vector<vec2> p;
  for (int k = 0; k < n; ++k) { float a = 2.f * kPi * k / n; p.push_back({cx + r * std::cos(a), cy + r * std::sin(a)}); }
  return p;
}

// ───────── 차량: 측면 실루엣을 차폭 방향으로 스윕 (차체 / 유리 하우스 / 지붕 / 바퀴) ─────────
void car(MeshBuilder& mb, const MaterialTable& M, vec3 c, vec3 fwd, Rng& rng) {
  fwd = normalize(vec3(fwd.x, 0, fwd.z));
  vec3 right = normalize(cross(fwd, vec3(0, 1, 0)));
  float u = rng.uni();
  int type = u < 0.38f ? 0 : (u < 0.68f ? 1 : (u < 0.84f ? 2 : 3));  // 0 세단, 1 SUV, 2 경차, 3 1톤 트럭
  float sc = rng.range(0.94f, 1.06f);
  float L = (type == 0 ? 4.8f : type == 1 ? 4.65f : type == 2 ? 3.6f : 5.1f) * sc;
  float W = (type == 2 ? 1.6f : type == 3 ? 1.74f : 1.86f) * rng.range(0.97f, 1.03f);
  float hl = L * 0.5f;
  const char* paints[] = {"car_white", "car_white", "car_white", "car_white", "car_black", "car_black", "car_black",
                          "car_silver", "car_silver", "car_grey", "car_grey", "car_blue", "car_red"};
  int paint = type == 3 ? M(rng.chance(0.7f) ? "truck_blue" : "car_white") : M(paints[rng.irange(0, 12)]);
  int glass = M("car_glass"), tire = M("tire"), chrome = M("car_silver");
  auto across = [&](float w) { return std::vector<vec3>{c - right * (w * 0.5f), c + right * (w * 0.5f)}; };
  auto wheels = [&](float wf, float wb, float wr) {
    for (float x : {wf, wb})
      for (int sgn = -1; sgn <= 1; sgn += 2) {
        vec3 a = c + right * (sgn * (W * 0.5f - 0.24f)), b = c + right * (sgn * (W * 0.5f + 0.005f));
        mb.sweep(circle(x, wr, wr, 12), true, {a, b}, false, vec3(0, 1, 0), tire, true, fwd);
        vec3 h0 = c + right * (sgn * (W * 0.5f - 0.01f)), h1 = c + right * (sgn * (W * 0.5f + 0.012f));
        mb.sweep(circle(x, wr, wr * 0.58f, 10), true, {h0, h1}, false, vec3(0, 1, 0), chrome, true, fwd);
      }
  };
  if (type == 3) {
    // 1톤 트럭: 앞 캡(유리창 포함) + 적재함(문짝 테두리)
    float cabL = 1.55f, bedZ0 = hl - cabL - 0.08f;
    mb.sweep({{hl - cabL, 0.45f}, {hl, 0.45f}, {hl, 1.05f}, {hl - 0.12f, 1.25f}, {hl - 0.35f, 1.95f}, {hl - cabL, 1.98f}}, true, across(W), false, vec3(0, 1, 0), paint, true, fwd);
    mb.sweep({{hl - 0.18f, 1.2f}, {hl - 0.36f, 1.88f}, {hl - cabL + 0.15f, 1.9f}, {hl - cabL + 0.15f, 1.22f}}, true, across(W * 1.005f), false, vec3(0, 1, 0), glass, true, fwd);
    mb.sweep({{-hl, 0.55f}, {bedZ0, 0.55f}, {bedZ0, 0.72f}, {-hl, 0.72f}}, true, across(W * 1.02f), false, vec3(0, 1, 0), M("metal_panel"), true, fwd);
    for (int sgn = -1; sgn <= 1; sgn += 2) {
      std::vector<vec3> side{c + right * (sgn * W * 0.49f), c + right * (sgn * W * 0.52f)};
      mb.sweep({{-hl, 0.72f}, {bedZ0, 0.72f}, {bedZ0, 1.12f}, {-hl, 1.12f}}, true, side, false, vec3(0, 1, 0), M("metal_panel"), true, fwd);
    }
    mb.sweep({{-hl, 0.72f}, {-hl + 0.04f, 0.72f}, {-hl + 0.04f, 1.12f}, {-hl, 1.12f}}, true, across(W), false, vec3(0, 1, 0), M("metal_panel"), true, fwd);
    if (rng.chance(0.5f)) {  // 적재물(덮개 씌운 짐)
      vec3 cc = c - fwd * (hl * 0.35f) + vec3(0, 0.72f, 0);
      mb.blob(cc + vec3(0, 0.25f, 0), vec3(1.0f, 0.45f, 0.75f), rng.next(), M("tarp_blue"));
    }
    wheels(hl - 0.72f, -hl + 1.1f, 0.3f);
    return;
  }
  float belt = (type == 1 ? 1.05f : 0.92f) * rng.range(0.97f, 1.03f), roof = (type == 1 ? 1.72f : (type == 2 ? 1.52f : 1.44f)) * rng.range(0.97f, 1.04f);
  float fA = type == 0 ? hl * rng.range(0.38f, 0.5f) : hl * 0.62f, fB = type == 0 ? hl * rng.range(0.0f, 0.1f) : hl * 0.3f;
  std::vector<vec2> body{{-hl + 0.05f, 0.30f}, {hl - 0.05f, 0.30f}, {hl, 0.5f}, {hl - 0.03f, 0.68f}, {hl - 0.25f, belt - 0.1f},
                         {fA, belt}, {-hl * 0.7f, belt + 0.02f}, {-hl + 0.12f, belt - 0.04f}, {-hl, 0.66f}, {-hl + 0.02f, 0.45f}};
  mb.sweep(body, true, across(W), false, vec3(0, 1, 0), paint, true, fwd);
  float rB = type == 0 ? -hl * rng.range(0.4f, 0.5f) : -hl * 0.78f, rA = type == 0 ? -hl * 0.7f : -hl * 0.9f;
  std::vector<vec2> cab{{fA, belt}, {fB, roof - 0.04f}, {rB, roof - 0.04f}, {rA, belt + 0.02f}};
  mb.sweep(cab, true, across(W * 0.86f), false, vec3(0, 1, 0), glass, true, fwd);
  std::vector<vec2> rf{{fB + 0.05f, roof - 0.06f}, {rB - 0.03f, roof - 0.06f}, {rB - 0.03f, roof}, {fB, roof}};
  mb.sweep(rf, true, across(W * 0.88f), false, vec3(0, 1, 0), paint, true, fwd);
  for (int sgn = -1; sgn <= 1; sgn += 2) {
    std::vector<vec3> pil{c + right * (sgn * W * 0.435f), c + right * (sgn * W * 0.445f)};
    mb.sweep({{fA - 0.02f, belt}, {fA + 0.06f, belt}, {fB + 0.06f, roof - 0.02f}, {fB - 0.02f, roof - 0.02f}}, true, pil, false, vec3(0, 1, 0), paint, true, fwd);
    mb.sweep({{0.02f, belt}, {0.1f, belt}, {0.08f, roof - 0.04f}, {0.0f, roof - 0.04f}}, true, pil, false, vec3(0, 1, 0), paint, true, fwd);  // B필러
  }
  if (type == 1 && rng.chance(0.4f))  // 루프랙
    for (int sgn = -1; sgn <= 1; sgn += 2) mb.beam(c + right * (sgn * W * 0.36f) + fwd * (fB - 0.1f) + vec3(0, roof + 0.05f, 0), c + right * (sgn * W * 0.36f) + fwd * (rB + 0.1f) + vec3(0, roof + 0.05f, 0), 0.04f, 0.05f, M("frame_dark"));
  float wx = hl - (type == 2 ? 0.62f : 0.82f), wr = type == 2 ? 0.29f : 0.34f;
  wheels(wx, -wx + 0.05f, wr);
  mb.sweep({{hl - 0.02f, 0.62f}, {hl + 0.01f, 0.62f}, {hl - 0.06f, 0.72f}, {hl - 0.1f, 0.72f}}, true, across(W * 0.8f), false, vec3(0, 1, 0), M("sign_white"), true, fwd);
  mb.sweep({{-hl - 0.01f, 0.64f}, {-hl + 0.02f, 0.64f}, {-hl + 0.08f, 0.76f}, {-hl + 0.04f, 0.76f}}, true, across(W * 0.84f), false, vec3(0, 1, 0), M("sign_red"), true, fwd);
  // 번호판
  mb.sweep({{-hl - 0.015f, 0.42f}, {-hl + 0.005f, 0.42f}, {-hl + 0.005f, 0.53f}, {-hl - 0.015f, 0.53f}}, true, across(0.52f), false, vec3(0, 1, 0), M("sign_white"), true, fwd);
}

void scooter(MeshBuilder& mb, const MaterialTable& M, vec3 c, vec3 fwd, Rng& rng) {
  fwd = normalize(vec3(fwd.x, 0, fwd.z));
  vec3 right = normalize(cross(fwd, vec3(0, 1, 0)));
  int paint = M(rng.chance(0.5f) ? "car_white" : (rng.chance(0.5f) ? "sign_red" : "car_grey")), tire = M("tire");
  auto across = [&](float w) { return std::vector<vec3>{c - right * (w * 0.5f), c + right * (w * 0.5f)}; };
  mb.sweep({{-0.7f, 0.3f}, {0.55f, 0.3f}, {0.62f, 0.45f}, {0.5f, 1.0f}, {0.38f, 1.0f}, {0.3f, 0.55f}, {-0.2f, 0.55f}, {-0.35f, 0.78f}, {-0.75f, 0.78f}, {-0.8f, 0.5f}},
           true, across(0.36f), false, vec3(0, 1, 0), paint, true, fwd);
  mb.sweep({{-0.72f, 0.78f}, {-0.2f, 0.78f}, {-0.22f, 0.86f}, {-0.7f, 0.86f}}, true, across(0.3f), false, vec3(0, 1, 0), M("tire"), true, fwd);  // 시트
  for (float x : {0.55f, -0.62f}) mb.sweep(circle(x, 0.22f, 0.22f, 10), true, across(0.11f), false, vec3(0, 1, 0), tire, true, fwd);
  mb.beam(c + fwd * 0.45f + vec3(0, 1.0f, 0), c + fwd * 0.42f + vec3(0, 1.12f, 0), 0.05f, 0.05f, M("frame_dark"));
  mb.beam(c + fwd * 0.42f + vec3(0, 1.12f, 0) - right * 0.33f, c + fwd * 0.42f + vec3(0, 1.12f, 0) + right * 0.33f, 0.035f, 0.035f, M("frame_dark"));
  if (rng.chance(0.75f)) {  // 배달통
    vec3 b0 = c - fwd * 0.62f + vec3(0, 0.86f, 0);
    vec3 a = b0 - fwd * 0.24f - right * 0.24f, b = b0 + fwd * 0.24f + right * 0.24f + vec3(0, 0.42f, 0);
    mb.box(vmin(a, b), vmax(a, b), M(rng.chance(0.5f) ? "sign_white" : "sign_blue"), M("sign_white"));
  }
}

void pot(MeshBuilder& mb, const MaterialTable& M, vec3 b, Rng& rng) {
  int kind = rng.irange(0, 2);
  float sc = rng.range(0.75f, 1.3f);
  float r0, r1, h;
  int mat;
  if (kind == 0) { r0 = 0.26f; r1 = 0.33f; h = 0.3f; mat = M("pot_black"); }       // 고무다라이
  else if (kind == 1) { r0 = 0.22f; r1 = 0.3f; h = 0.28f; mat = M("pot_red"); }
  else { r0 = 0.12f; r1 = 0.2f; h = 0.36f; mat = M("pot_red"); }                   // 옹기 화분
  r0 *= sc; r1 *= sc; h *= sc;
  mb.frustum(b, r0, r1, h, 14, mat, M("courtyard_ground"));
  mb.frustum(b + vec3(0, h - 0.03f, 0), r1, r1 + 0.02f, 0.04f, 14, mat, -1);      // 테두리
  int n = rng.irange(1, 3);
  for (int k = 0; k < n; ++k) {
    float rr = r1 * rng.range(0.7f, 1.2f);
    vec3 cc = b + vec3(rng.range(-0.08f, 0.08f), h + rr * 0.6f + k * 0.12f, rng.range(-0.08f, 0.08f));
    mb.blob(cc, vec3(rr, rr * rng.range(0.7f, 1.3f), rr), rng.next(), M("plant_green"));
  }
}

void bollard(MeshBuilder& mb, const MaterialTable& M, vec3 b) {
  mb.frustum(b, 0.1f, 0.09f, 0.75f, 12, M("granite_panel"), -1);
  mb.frustum(b + vec3(0, 0.75f, 0), 0.09f, 0.03f, 0.1f, 12, M("granite_panel"), M("granite_panel"));
}

void manhole(MeshBuilder& mb, const MaterialTable& M, vec3 c) {
  mb.frustum(c, 0.36f, 0.35f, 0.012f, 20, M("frame_dark"), M("frame_dark"));
}

void downspout(MeshBuilder& md, const MaterialTable& M, FacadeKit& K, const WallFace& wf, float u, float yTop) {
  int m = M("pvc_grey");
  std::vector<vec3> p{K.at(wf, u, yTop, -0.15f), K.at(wf, u, yTop, 0.11f), K.at(wf, u, yTop - 0.35f, 0.11f), K.at(wf, u, 0.32f, 0.11f), K.at(wf, u, 0.06f, 0.32f)};
  md.sweep(circle(0, 0, 0.048f, 8), true, p, false, wf.r, m, true);
  for (float y = 0.9f; y < yTop - 0.5f; y += 1.6f) K.box(wf, u - 0.03f, u + 0.03f, y, y + 0.06f, 0, 0.13f, M("metal_panel"), true, true);
}

void gasRiser(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u, const std::vector<float>& floorY, float dir) {
  if (floorY.empty()) return;
  int g = M("gas_yellow"), meter = M("metal_panel");
  float top = floorY.back() + 2.2f;
  std::vector<vec2> pipe = circle(0, 0, 0.028f, 6);
  K.md.sweep(pipe, true, {K.at(wf, u, 0.5f, 0.0f), K.at(wf, u, 0.5f, 0.08f), K.at(wf, u, top, 0.08f), K.at(wf, u, top, 0.0f)}, false, wf.r, g, true);
  K.box(wf, u - 0.2f, u + 0.2f, 0.75f, 1.25f, 0, 0.2f, meter, true, true);  // 정압기/메인밸브함
  for (float y : floorY) {
    float yy = y + 2.15f;
    float u2 = u + dir * 0.85f;
    K.md.sweep(pipe, true, {K.at(wf, u, yy, 0.08f), K.at(wf, u2, yy, 0.08f), K.at(wf, u2, yy - 0.35f, 0.08f)}, false, wf.n, g, true);
    K.box(wf, u2 - 0.045f, u2 + 0.045f, yy - 0.4f, yy - 0.31f, 0, 0.1f, g, true, true);  // 벽 관통 플랜지
    K.box(wf, u2 - 0.16f, u2 + 0.16f, yy - 0.95f, yy - 0.5f, 0, 0.16f, meter, true, true);  // 계량기함
  }
}

void awning(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u0, float u1, float y, float depth, int canvas) {
  std::vector<vec3> p{K.at(wf, u0, y, 0), K.at(wf, u1, y, 0)};
  float d = depth;
  K.mb.sweep({{0.f, -0.04f}, {d - 0.03f, -0.48f}, {d - 0.03f, -0.72f}, {d, -0.72f}, {d, -0.45f}, {0.f, 0.f}}, true, p, false, vec3(0, 1, 0), canvas, true, wf.n);
  int fr = M("frame_dark");
  for (float u : {u0 + 0.05f, u1 - 0.05f, 0.5f * (u0 + u1)}) K.md.beam(K.at(wf, u, y - 0.7f, 0.02f), K.at(wf, u, y - 0.47f, d - 0.05f), 0.025f, 0.025f, fr);
}

void shed(MeshBuilder& mb, const MaterialTable& M, const Rect& r, float y, Rng& rng) {
  int m = M(rng.chance(0.55f) ? "sandwich_blue" : "sandwich_white");
  float h = rng.range(2.2f, 2.5f);
  mb.box({r.x0, y, r.z0}, {r.x1, y + h, r.z1}, m, m);
  bool alongX = r.w() >= r.d();
  float hw = (alongX ? r.d() : r.w()) * 0.5f + 0.15f;
  vec3 a = alongX ? vec3(r.x0 - 0.15f, y + h, 0.5f * (r.z0 + r.z1)) : vec3(0.5f * (r.x0 + r.x1), y + h, r.z0 - 0.15f);
  vec3 b = alongX ? vec3(r.x1 + 0.15f, y + h, 0.5f * (r.z0 + r.z1)) : vec3(0.5f * (r.x0 + r.x1), y + h, r.z1 + 0.15f);
  mb.sweep({{hw, -0.02f}, {hw, 0.03f}, {0.f, 0.42f}, {-hw, 0.03f}, {-hw, -0.02f}}, true, {a, b}, false, vec3(0, 1, 0), m, true);
  FacadeKit K(mb, mb);
  WallFace wf = wallFace(r, alongX ? Face::S : Face::E);
  K.box(wf, wf.width * 0.3f, wf.width * 0.3f + 0.85f, y, y + 1.95f, 0, 0.04f, M("door_steel"));
  FacadeKit::Win w; w.glass = M("window_glass"); w.frame = M("frame_alu"); w.split = 2;
  K.window(wf, wf.width * 0.55f, std::min(wf.width - 0.3f, wf.width * 0.55f + 1.1f), y + 1.0f, y + 1.8f, w);
  if (rng.chance(0.35f)) {  // 방수포 덮개
    mb.sweep({{hw * 0.7f, 0.05f}, {0.f, 0.47f}, {-hw * 0.7f, 0.05f}, {0.f, 0.44f}}, true, {a + (b - a) * 0.15f, a + (b - a) * 0.75f}, false, vec3(0, 1, 0), M("tarp_blue"), true);
  }
}

static void lens(MeshBuilder& md, vec3 c, vec3 face, vec3 side, float r, int mat, int hood) {
  std::vector<vec2> disc; for (int k = 0; k < 14; ++k) { float a = 2.f * kPi * k / 14; disc.push_back({r * std::cos(a), r * std::sin(a)}); }
  md.sweep(disc, true, {c, c + face * 0.02f}, false, vec3(0, 1, 0), mat, true, side);
  // 차양(후드): 위쪽 반원 띠
  std::vector<vec2> arc; for (int k = 0; k <= 7; ++k) { float a = kPi * k / 7; arc.push_back({(r + 0.02f) * std::cos(a), (r + 0.02f) * std::sin(a)}); }
  for (int k = 7; k >= 0; --k) { float a = kPi * k / 7; arc.push_back({(r + 0.035f) * std::cos(a), (r + 0.035f) * std::sin(a)}); }
  md.sweep(arc, true, {c, c + face * 0.16f}, false, vec3(0, 1, 0), hood, true, side);
}

void trafficLight(MeshBuilder& mb, MeshBuilder& md, const MaterialTable& M, vec3 base, vec3 armDir, float armLen, vec3 face, int lit) {
  int pole = M("metal_panel"), body = M("sign_black");
  armDir = normalize(armDir); face = normalize(face);
  float H = 6.6f;
  mb.frustum(base, 0.15f, 0.11f, H, 12, pole, pole);
  mb.frustum(base, 0.22f, 0.2f, 0.5f, 12, M("concrete_raw"), M("concrete_raw"));
  vec3 a0 = base + vec3(0, H - 0.4f, 0), a1 = a0 + armDir * armLen + vec3(0, 0.15f, 0);
  std::vector<vec2> arm; for (int k = 0; k < 8; ++k) { float a = 2.f * kPi * k / 8; arm.push_back({0.07f * std::cos(a), 0.07f * std::sin(a)}); }
  mb.sweep(arm, true, {a0, a1}, false, vec3(0, 1, 0), pole, true);
  md.beam(base + vec3(0, H - 1.6f, 0), a0 + armDir * 1.8f, 0.04f, 0.04f, pole);  // 보강재
  // 신호등 헤드 (암 끝 근처, 가로형)
  auto head = [&](vec3 c) {
    vec3 side = normalize(cross(vec3(0, 1, 0), face));
    float w = 1.32f, h = 0.36f, dpt = 0.26f;
    vec3 lo = c - side * (w * 0.5f) - vec3(0, h * 0.5f, 0) - face * dpt, hi = c + side * (w * 0.5f) + vec3(0, h * 0.5f, 0);
    mb.box(vmin(lo, hi), vmax(lo, hi), body, body);
    md.beam(c + vec3(0, h * 0.5f, 0) - face * dpt * 0.5f, c + vec3(0, 0.62f, 0) - face * dpt * 0.5f, 0.05f, 0.05f, pole);
    const char* off = "lamp_off";
    int mats[4] = {M(lit == 0 ? "lamp_red" : off), M(off), M(off), M(lit == 1 ? "lamp_green" : off)};
    for (int k = 0; k < 4; ++k) lens(md, c + side * (-0.45f + 0.3f * k) + face * 0.001f, face, side, 0.11f, mats[k], body);
  };
  head(a1 - vec3(0, 0.62f, 0) - armDir * 0.4f);
  head(a0 + armDir * (armLen * 0.55f) - vec3(0, 0.62f, 0));
}

void pedSignal(MeshBuilder& mb, MeshBuilder& md, const MaterialTable& M, vec3 base, vec3 face, int lit) {
  int pole = M("metal_panel"), body = M("sign_black");
  face = normalize(face);
  vec3 side = normalize(cross(vec3(0, 1, 0), face));
  mb.frustum(base, 0.08f, 0.07f, 3.4f, 10, pole, pole);
  vec3 c = base + vec3(0, 2.75f, 0) + face * 0.12f;
  vec3 lo = c - side * 0.19f - vec3(0, 0.42f, 0) - face * 0.08f, hi = c + side * 0.19f + vec3(0, 0.42f, 0) + face * 0.12f;
  mb.box(vmin(lo, hi), vmax(lo, hi), body, body);
  md.box(vmin(c + face * 0.121f - side * 0.13f + vec3(0, 0.06f, 0), c + face * 0.135f + side * 0.13f + vec3(0, 0.34f, 0)),
         vmax(c + face * 0.121f - side * 0.13f + vec3(0, 0.06f, 0), c + face * 0.135f + side * 0.13f + vec3(0, 0.34f, 0)), M(lit == 0 ? "lamp_red" : "lamp_off"), M("lamp_off"));
  md.box(vmin(c + face * 0.121f - side * 0.13f - vec3(0, 0.34f, 0), c + face * 0.135f + side * 0.13f - vec3(0, 0.06f, 0)),
         vmax(c + face * 0.121f - side * 0.13f - vec3(0, 0.34f, 0), c + face * 0.135f + side * 0.13f - vec3(0, 0.06f, 0)), M(lit == 1 ? "lamp_green" : "lamp_off"), M("lamp_off"));
  // 보행자 작동 신호기(버튼함)
  md.box(base + vec3(-0.08f, 1.0f, -0.08f) + face * 0.1f, base + vec3(0.08f, 1.25f, 0.08f) + face * 0.14f, M("paint_yellow"), M("paint_yellow"));
}

void enclosedBalcony(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u0, float u1, float y0, float depth,
                     int wallMat, int bandMat, int frame) {
  const float hp = 0.95f, hTop = 2.5f;
  // 하부 난간벽 (앞+양옆)
  K.box(wf, u0, u1, y0, y0 + hp, depth - 0.12f, depth, wallMat);
  K.box(wf, u0, u0 + 0.12f, y0, y0 + hp, 0, depth, wallMat);
  K.box(wf, u1 - 0.12f, u1, y0, y0 + hp, 0, depth, wallMat);
  // 바닥/천장 슬래브 (단면 띠)
  std::vector<vec3> edge{K.at(wf, u0, y0, 0), K.at(wf, u0, y0, depth), K.at(wf, u1, y0, depth), K.at(wf, u1, y0, 0)};
  K.mb.sweep({{0.f, -0.17f}, {0.03f, -0.15f}, {0.03f, 0.02f}, {-0.4f, 0.02f}}, false, edge, false, vec3(0, 1, 0), bandMat, true);
  std::vector<vec3> top{K.at(wf, u0, y0 + hTop, 0), K.at(wf, u0, y0 + hTop, depth), K.at(wf, u1, y0 + hTop, depth), K.at(wf, u1, y0 + hTop, 0)};
  K.mb.sweep({{0.f, 0.0f}, {0.04f, 0.0f}, {0.04f, 0.16f}, {0.f, 0.18f}, {-0.4f, 0.18f}}, false, top, false, vec3(0, 1, 0), bandMat, true);
  K.mb.quadFacing(top[0] + vec3(0, 0.18f, 0), top[3] + vec3(0, 0.18f, 0), top[2] + vec3(0, 0.18f, 0), top[1] + vec3(0, 0.18f, 0), vec3(0, 1, 0), bandMat);
  // 샷시 유리 (앞 + 측면) + 알루미늄 멀리언
  int gl = M("window_glass");
  K.panel(wf, u0 + 0.06f, u1 - 0.06f, y0 + hp, y0 + hTop, depth - 0.05f, gl);
  WallFace L = wf, R = wf;
  // 측면 유리: 벽면 좌표계를 측면으로 회전
  L.p0 = K.at(wf, u0, 0, depth); L.r = -wf.n; L.n = -wf.r; L.width = depth;
  R.p0 = K.at(wf, u1, 0, 0); R.r = wf.n; R.n = wf.r; R.width = depth;
  K.panel(L, 0.05f, depth - 0.05f, y0 + hp, y0 + hTop, 0.0f, gl);
  K.panel(R, 0.05f, depth - 0.05f, y0 + hp, y0 + hTop, 0.0f, gl);
  int n = std::max(2, (int)((u1 - u0) / 0.8f));
  for (int k = 0; k <= n; ++k) {
    float u = u0 + 0.06f + (u1 - u0 - 0.12f) * k / n;
    K.box(wf, u - 0.025f, u + 0.025f, y0 + hp, y0 + hTop, depth - 0.08f, depth - 0.02f, frame, false, true);
  }
  K.box(wf, u0, u1, y0 + hp - 0.03f, y0 + hp + 0.03f, depth - 0.1f, depth, frame, false, true);
  K.box(wf, u0, u1, y0 + hTop - 0.05f, y0 + hTop, depth - 0.1f, depth, frame, false, true);
}

}  // namespace props
}  // namespace se
