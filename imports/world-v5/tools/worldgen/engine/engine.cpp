#include "engine.h"
#include "core/fs.h"
#include "gfx/texgen.h"
#include <chrono>
#include <cmath>

namespace se {

bool Engine::loadJson(const std::string& file, Json& out) {
  std::string text, err;
  if (!readFile(file, text)) { SE_LOG("[engine] cannot read %s", file.c_str()); return false; }
  out = Json::parse(text, &err);
  if (!err.empty()) { SE_LOG("[engine] %s: %s", file.c_str(), err.c_str()); return false; }
  return true;
}

bool Engine::init(int w, int h, const EngineConfig& cfg) {
  w_ = w; h_ = h;
  if (!loadJson(cfg.siteFile, site_) || !loadJson(cfg.typologyFile, typology_) || !loadJson(cfg.materialsFile, materialsJson_)) return false;
  if (!materials_.load(materialsJson_)) return false;
  if (!plan.load(site_)) { SE_LOG("[engine] bad site plan"); return false; }

  // 배치 → 매스
  plan.subdivide(typology_);
  WorldMeshes wm;
  CityBuilder builder(materials_, typology_);
  builder.build(plan, wm);

  if (!renderer.init(w, h, cfg.render)) return false;
  siteMesh_.upload(wm.site.v, wm.site.idx);
  contextMesh_.upload(wm.context.v, wm.context.idx);
  detailMesh_.upload(wm.detail.v, wm.detail.idx);

  std::vector<MaterialGpu> mg;
  const auto& pats = TexGen::patterns();
  for (auto& m : materials_.all()) {
    float weather = 0.75f;
    if (m.id == "curtain_glass" || m.id == "metal_panel" || m.id == "water_tank" || m.id.rfind("ctx_glass", 0) == 0) weather = 0.15f;
    if (m.id == "window_glass" || m.id == "glass_store") weather = 0.1f;
    if (m.id == "mountain" || m.id == "ground_far" || m.id == "tree_leaf") weather = 0.f;
    if (m.id == "giwa") weather = 0.45f;
    if (m.id.rfind("car_", 0) == 0 || m.id == "tire") weather = 0.12f;
    if (m.id == "plant_green") weather = 0.f;
    MaterialGpu g;
    g.a = vec4(m.albedo, m.rough);
    float layer = 0, nrm = 1, cavS = 1, tu = 1, tv = 1;
    vec3 sec = m.albedo; float secR = m.rough;
    if (m.tex.isObject()) {
      int l = TexGen::layerOf(m.tex["pattern"].str());
      if (l > 0) {
        layer = l == 0 ? 0.f : (float)l;
        tu = pats[(size_t)l].tileU; tv = pats[(size_t)l].tileV;
        if (m.tex["tile"].isArray()) { tu = m.tex["tile"][0].f(tu); tv = m.tex["tile"][1].f(tv); }
        nrm = m.tex["normal"].f(1.f); cavS = m.tex["cavity"].f(1.f);
        if (m.tex["secondary"].isArray()) sec = vec3(m.tex["secondary"][0].f(), m.tex["secondary"][1].f(), m.tex["secondary"][2].f());
        secR = m.tex["secRough"].f(m.rough);
      }
    }
    g.b = vec4(m.metal, weather, layer, nrm);
    g.c = vec4(sec, secR);
    float emis = m.tex.isObject() ? m.tex["emissive"].f(0.f) : 0.f;
    g.d = vec4(tu, tv, cavS, emis);
    g.e = vec4(0.f, 0.f, 0.f, 0.f);
    if (m.tex.isObject() && m.tex["interior"].isArray()) {
      const Json& in = m.tex["interior"];
      g.e = vec4(in[0].f(1.f), in[1].f(1.f), in[2].f(0.3f), in[3].f(0.f));
    }
    if (m.tex.isObject() && m.tex["baseBand"].f(0.f) > 0.f) g.e.w = 1.f;   // 벽 하단 시멘트 띠 (셰이더)
    mg.push_back(g);
  }
  {
    auto t0 = std::chrono::steady_clock::now();
    const int N = cfg.texSize, L = (int)pats.size();
    std::vector<uint8_t> alb((size_t)N * N * 4 * L), nrmData((size_t)N * N * 4 * L);
    for (int l = 0; l < L; ++l) TexGen::generate(l, N, 0x5E0u, &alb[(size_t)N * N * 4 * l], &nrmData[(size_t)N * N * 4 * l]);
    renderer.setTextures(N, L, alb, nrmData);
    SE_LOG("[texgen] %d layers %dpx in %.2fs", L, N, std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count());
  }
  renderer.setMaterials(mg);

  const Json& lt = site_["lighting"];
  light = Lighting::fromSun(lt["sunAzimuthDeg"].f(236), lt["sunElevationDeg"].f(17), lt["turbidity"].f(3), lt["exposureEV"].f(0));
  const Json& st = lt["style"];
  if (st.isObject()) {
    auto v3 = [](const Json& a, vec3 d) { return a.isArray() ? vec3(a[0].f(), a[1].f(), a[2].f()) : d; };
    light.skyZenith = v3(st["skyZenith"], light.skyZenith);
    light.skyHorizon = v3(st["skyHorizon"], light.skyHorizon);
    light.cloudCover = st["cloudCover"].f(0.f);
    light.cloudOffset = vec2(st["cloudOffset"][0].f(0), st["cloudOffset"][1].f(0));
    light.grade = vec4(st["saturation"].f(1), st["contrast"].f(1), st["vibrance"].f(0), st["lift"].f(0));
    light.shadowTint = v3(st["shadowTint"], vec3(0, 0, 0));
    light.highTint = v3(st["highTint"], vec3(0, 0, 0));
    light.fogDensity *= st["haze"].f(1.f);
    vec3 skyAvg = light.skyHorizon * 0.62f + light.skyZenith * 0.38f;
    light.ground = (light.sunColor * std::sin(radians(lt["sunElevationDeg"].f(17))) * 0.55f + skyAvg) * 0.2f;
  }
  setCameraPreset("rooftop");
  return true;
}

bool Engine::setCameraPreset(const std::string& name) {
  const Json& c = site_["cameras"][name];
  if (c.isNull()) return false;
  cam.loadPreset(c);
  return true;
}

void Engine::resize(int w, int h) { w_ = w; h_ = h; renderer.resize(w, h); }

void Engine::frame(float dt, GLuint outFbo) {
  time_ += dt;
  std::vector<const GpuMesh*> meshes{&siteMesh_, &detailMesh_, &contextMesh_};
  renderer.render(meshes, cam, light, outFbo, w_, h_, time_);
}

}  // namespace se
