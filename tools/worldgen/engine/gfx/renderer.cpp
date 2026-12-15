#include <cstdlib>
#include "renderer.h"
#include <cmath>
#include <cstring>
#include <string>
#include "shaders.h"

namespace se {

static const char* kSkyVS = R"(
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);   // depth = 1 → 비어있는 픽셀만 통과
}
)";

static std::string src(const char* body, bool atmos) {
  std::string s = SE_GLSL_HEADER;
  if (atmos) s += glsl::kAtmos;
  s += body;
  return s;
}

Lighting Lighting::fromSun(float az, float el, float turbidity, float ev) {
  Lighting L;
  float a = radians(az), e = radians(el);
  L.sunDir = normalize(vec3(std::sin(a) * std::cos(e), std::sin(e), -std::cos(a) * std::cos(e)));
  float t = smoothstepf(0.f, 40.f, el);
  // 저고도 태양: 대기 경로가 길어 청색 감쇠 → 따뜻한 색, 세기 감소
  vec3 warm(1.0f, 0.60f, 0.33f), noon(1.0f, 0.95f, 0.88f);
  L.sunColor = (warm * (1 - t) + noon * t) * lerpf(1.7f, 3.3f, t);
  float haze = clampf((turbidity - 2.f) / 6.f, 0.f, 1.f);
  vec3 zen(0.105f, 0.230f, 0.520f), hor(0.80f, 0.86f, 0.95f), horWarm(1.05f, 0.86f, 0.68f);
  L.skyZenith = zen * lerpf(0.75f, 1.05f, t) * (1.f + haze * 0.6f);
  L.skyHorizon = (horWarm * (1 - t) * 0.6f + hor * (0.4f + 0.6f * t)) * lerpf(0.75f, 1.0f, t);
  vec3 skyAvg = L.skyHorizon * 0.62f + L.skyZenith * 0.38f;
  L.ground = (L.sunColor * std::sin(e) * 0.55f + skyAvg) * 0.20f;
  L.fogDensity = 0.00018f + 0.00008f * turbidity;
  L.exposure = 0.78f * std::pow(2.f, ev);
  return L;
}

bool Renderer::init(int w, int h, const RenderSettings& rs) {
  settings = rs;
  bool ok = true;
  ok &= sDepth_.build("depth", src(glsl::kDepthVS, false).c_str(), src(glsl::kDepthFS, false).c_str());
  ok &= sWorld_.build("world", src(glsl::kWorldVS, false).c_str(), src(glsl::kWorldFS, true).c_str());
  ok &= sSky_.build("sky", src(kSkyVS, false).c_str(), src(glsl::kSkyFS, true).c_str());
  ok &= sSSAO_.build("ssao", src(glsl::kFullVS, false).c_str(), src(glsl::kSSAOFS, false).c_str());
  ok &= sAOBlur_.build("aoblur", src(glsl::kFullVS, false).c_str(), src(glsl::kAOBlurFS, false).c_str());
  ok &= sDoF_.build("dof", src(glsl::kFullVS, false).c_str(), src(glsl::kDoFFS, false).c_str());
  ok &= sBright_.build("bright", src(glsl::kFullVS, false).c_str(), src(glsl::kBrightFS, false).c_str());
  ok &= sDown_.build("down", src(glsl::kFullVS, false).c_str(), src(glsl::kDownFS, false).c_str());
  ok &= sUp_.build("up", src(glsl::kFullVS, false).c_str(), src(glsl::kUpFS, false).c_str());
  ok &= sComp_.build("composite", src(glsl::kFullVS, false).c_str(), src(glsl::kCompositeFS, false).c_str());
  if (!ok) return false;
  tri_.init();
  shadow_.createDepthOnly(settings.shadowRes, settings.shadowRes, true);
  w_ = w; h_ = h;
  createTargets();
  return true;
}

void Renderer::createTargets() {
  // HDR: RGBA16F 렌더 가능 여부 확인(EXT_color_buffer_float / half_float). 실패 시 RGBA8 + 1/8 스케일 폴백
  hdrFloat_ = main_.create(w_, h_, GL_RGBA16F, GL_RGBA, GL_HALF_FLOAT, true);
  if (!hdrFloat_) {
    main_.destroy();
    main_.create(w_, h_, GL_RGBA8, GL_RGBA, GL_UNSIGNED_BYTE, true);
    SE_LOG("[renderer] float RT unsupported → RGBA8 fallback");
  }
  GLenum cf = hdrFloat_ ? GL_RGBA16F : GL_RGBA8, ct = hdrFloat_ ? GL_HALF_FLOAT : GL_UNSIGNED_BYTE;
  int hw = std::max(1, w_ / 2), hh = std::max(1, h_ / 2);
  aoRaw_.create(hw, hh, GL_RG8, GL_RG, GL_UNSIGNED_BYTE, false);
  aoBlur_.create(hw, hh, GL_RG8, GL_RG, GL_UNSIGNED_BYTE, false);
  dof_.create(w_, h_, cf, GL_RGBA, ct, false);
  for (int i = 0; i < 4; ++i) bloom_[i].create(std::max(1, w_ >> (i + 1)), std::max(1, h_ >> (i + 1)), cf, GL_RGBA, ct, false);
}

void Renderer::destroyTargets() {
  main_.destroy(); aoRaw_.destroy(); aoBlur_.destroy(); dof_.destroy();
  for (auto& b : bloom_) b.destroy();
}

void Renderer::resize(int w, int h) {
  if (w == w_ && h == h_) return;
  destroyTargets(); w_ = w; h_ = h; createTargets();
}

void Renderer::setMaterials(const std::vector<MaterialGpu>& mats) {
  std::vector<float> data(5 * 128 * 4, 0.f);
  for (size_t i = 0; i < mats.size() && i < 128; ++i) {
    const vec4* cols[5] = {&mats[i].a, &mats[i].b, &mats[i].c, &mats[i].d, &mats[i].e};
    for (int c = 0; c < 5; ++c) {
      float* p = &data[(i * 5 + c) * 4];
      p[0] = cols[c]->x; p[1] = cols[c]->y; p[2] = cols[c]->z; p[3] = cols[c]->w;
    }
  }
  if (!matTex_) glGenTextures(1, &matTex_);
  glBindTexture(GL_TEXTURE_2D, matTex_);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA32F, 5, 128, 0, GL_RGBA, GL_FLOAT, data.data());
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
}

static bool hasExt(const char* name) {
  GLint n = 0; glGetIntegerv(GL_NUM_EXTENSIONS, &n);
  for (GLint i = 0; i < n; ++i) { const char* e = (const char*)glGetStringi(GL_EXTENSIONS, (GLuint)i); if (e && !strcmp(e, name)) return true; }
  return false;
}

void Renderer::setTextures(int N, int layers, const std::vector<uint8_t>& alb, const std::vector<uint8_t>& nrm) {
  const bool aniso = hasExt("GL_EXT_texture_filter_anisotropic");
  auto make = [&](GLuint& tex, const std::vector<uint8_t>& src) {
    if (!tex) glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D_ARRAY, tex);
    glTexImage3D(GL_TEXTURE_2D_ARRAY, 0, GL_RGBA8, N, N, layers, 0, GL_RGBA, GL_UNSIGNED_BYTE, src.data());
    glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_S, GL_REPEAT);
    glTexParameteri(GL_TEXTURE_2D_ARRAY, GL_TEXTURE_WRAP_T, GL_REPEAT);
    if (aniso) glTexParameterf(GL_TEXTURE_2D_ARRAY, 0x84FE /*TEXTURE_MAX_ANISOTROPY_EXT*/, 8.f);
    glGenerateMipmap(GL_TEXTURE_2D_ARRAY);
  };
  make(albArr_, alb);
  make(nrmArr_, nrm);
  SE_LOG("[renderer] texture array %dx%d x%d layers  aniso=%d", N, N, layers, aniso);
}

void Renderer::setAtmos(Shader& s, const Lighting& L) {
  s.set("uSunDir", L.sunDir); s.set("uSunColor", L.sunColor);
  s.set("uSkyZenith", L.skyZenith); s.set("uSkyHorizon", L.skyHorizon); s.set("uGroundColor", L.ground);
  s.set("uFogDensity", L.fogDensity); s.set("uFogFalloff", L.fogFalloff);
  s.set("uCloudCover", L.cloudCover); s.set("uCloudOffset", L.cloudOffset);
}

void Renderer::render(const std::vector<const GpuMesh*>& meshes, const Camera& cam, const Lighting& L,
                      GLuint outFbo, int outW, int outH, float time) {
  const float aspect = (float)w_ / (float)h_;
  mat4 V = cam.view(), P = cam.proj(aspect), VP = P * V;
  const float outScale = hdrFloat_ ? 1.f : 0.125f;

  // ── 1. 태양 그림자맵: 수광영역(대상지)에 정사영을 맞추고, 태양 쪽으로 near를 확장해 원경 차폐체 포함
  // 그림자 수광 중심 = 카메라 전방 지면 (텍셀 단위로 스냅해 흔들림 방지)
  vec3 fwd = cam.forward(); fwd.y = 0; fwd = length(fwd) > 1e-3f ? normalize(fwd) : vec3(0, 0, -1);
  float reach = clampf(settings.shadowExtent * 0.55f + cam.pos.y * 0.5f, 40.f, 400.f);
  vec3 c0 = vec3(cam.pos.x, 0, cam.pos.z) + fwd * reach;
  float snap = 2.f * settings.shadowExtent / settings.shadowRes * 8.f;
  c0.x = std::floor(c0.x / snap) * snap; c0.z = std::floor(c0.z / snap) * snap;
  vec3 up = std::fabs(L.sunDir.y) > 0.97f ? vec3(0, 0, 1) : vec3(0, 1, 0);
  mat4 LV = se::lookAt(c0 + L.sunDir * 600.f, c0, up);
  vec3 lo(1e9f), hi(-1e9f);
  const float E = settings.shadowExtent;
  for (int i = 0; i < 8; ++i) {
    vec3 p(c0.x + ((i & 1) ? E : -E), (i & 2) ? 110.f : 0.f, c0.z + ((i & 4) ? E : -E));
    vec4 q = LV * vec4(p, 1.f);
    lo = vmin(lo, vec3(q.x, q.y, q.z)); hi = vmax(hi, vec3(q.x, q.y, q.z));
  }
  mat4 LP = ortho(lo.x, hi.x, lo.y, hi.y, -hi.z - 700.f, -lo.z + 20.f);
  mat4 LVP = LP * LV;

  glEnable(GL_DEPTH_TEST); glDepthMask(GL_TRUE); glDepthFunc(GL_LESS);
  glEnable(GL_CULL_FACE); glCullFace(GL_BACK);
  glDisable(GL_BLEND);

  shadow_.bind();
  glClear(GL_DEPTH_BUFFER_BIT);
  glEnable(GL_POLYGON_OFFSET_FILL); glPolygonOffset(1.6f, 3.0f);
  glDisable(GL_CULL_FACE);  // 얇은 지붕 슬래브/단면 누락 방지
  sDepth_.use(); sDepth_.set("uVP", LVP);
  for (auto* m : meshes) m->draw();
  glDisable(GL_POLYGON_OFFSET_FILL);
  glEnable(GL_CULL_FACE);

  // ── 2. 깊이 프리패스
  main_.bind();
  glClearColor(0, 0, 0, 1);
  glDepthMask(GL_TRUE);
  glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
  glColorMask(GL_FALSE, GL_FALSE, GL_FALSE, GL_FALSE);
  sDepth_.use(); sDepth_.set("uVP", VP);
  for (auto* m : meshes) m->draw();
  glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);

  // ── 3. SSAO (½해상도) + 깊이인지 블러
  glDisable(GL_DEPTH_TEST); glDisable(GL_CULL_FACE);
  vec4 projP(P(0, 0), P(1, 1), cam.nearZ(), cam.farZ());
  aoRaw_.bind();
  sSSAO_.use(); bindTex(0, main_.depth);
  sSSAO_.set("uDepth", 0); sSSAO_.set("uProj", projP);
  sSSAO_.set("uTexel", vec2(1.f / w_, 1.f / h_) * 2.f); sSSAO_.set("uRadius", settings.ssaoRadius);
  { vec4 sv = V * vec4(L.sunDir, 0.f); sSSAO_.set("uSunV", vec3(sv.x, sv.y, sv.z)); }
  tri_.draw();
  aoBlur_.bind();
  sAOBlur_.use(); bindTex(0, aoRaw_.color); bindTex(1, main_.depth);
  sAOBlur_.set("uAO", 0); sAOBlur_.set("uDepth", 1); sAOBlur_.set("uProj", projP);
  sAOBlur_.set("uTexel", vec2(1.f / aoRaw_.w, 1.f / aoRaw_.h));
  tri_.draw();

  // ── 4. 포워드 PBR (깊이 EQUAL 재사용) + 하늘
  main_.bind();
  glEnable(GL_DEPTH_TEST); glDepthMask(GL_FALSE); glDepthFunc(GL_LEQUAL);
  glEnable(GL_CULL_FACE);  // 프리패스와 동일 컬링 (모든 판은 바깥쪽 와인딩으로 생성됨)
  sWorld_.use();
  setAtmos(sWorld_, L);
  sWorld_.set("uVP", VP); sWorld_.set("uLightVP", LVP); sWorld_.set("uCamPos", cam.pos);
  sWorld_.set("uInvRes", vec2(1.f / w_, 1.f / h_));
  sWorld_.set("uShadowTexel", 1.f / settings.shadowRes);
  sWorld_.set("uOutScale", outScale);
  { static int dbg = getenv("SE_DEBUG") ? atoi(getenv("SE_DEBUG")) : 0; sWorld_.set("uDebug", dbg); }
  bindTex(0, shadow_.depth); sWorld_.set("uShadow", 0);
  bindTex(1, aoBlur_.color); sWorld_.set("uAO", 1);
  bindTex(2, matTex_); sWorld_.set("uMatTex", 2);
  glActiveTexture(GL_TEXTURE3); glBindTexture(GL_TEXTURE_2D_ARRAY, albArr_); sWorld_.set("uAlbArr", 3);
  glActiveTexture(GL_TEXTURE4); glBindTexture(GL_TEXTURE_2D_ARRAY, nrmArr_); sWorld_.set("uNrmArr", 4);
  for (auto* m : meshes) m->draw();

  sSky_.use(); setAtmos(sSky_, L);
  sSky_.set("uInvVP", inverse(VP)); sSky_.set("uOutScale", outScale);
  tri_.draw();
  glDepthMask(GL_TRUE);
  glDisable(GL_DEPTH_TEST);

  // ── 5. DoF: 물리 CoC(초점거리·조리개·초점) ∪ 외곽 반경 흐림
  dof_.bind();
  sDoF_.use(); bindTex(0, main_.color); bindTex(1, main_.depth);
  sDoF_.set("uColor", 0); sDoF_.set("uDepth", 1);
  sDoF_.set("uRes", vec2((float)w_, (float)h_)); sDoF_.set("uProj", projP);
  sDoF_.set("uLens", vec4(cam.focalMM, cam.fstop, cam.sensorH, cam.focusM));
  sDoF_.set("uEdge", settings.edgeBlur);
  tri_.draw();

  // ── 6. 블룸 (½ → 1/16, 텐트 업샘플 가산)
  bloom_[0].bind();
  sBright_.use(); bindTex(0, dof_.color);
  sBright_.set("uSrc", 0); sBright_.set("uTexel", vec2(1.f / w_, 1.f / h_));
  sBright_.set("uExposure", L.exposure / outScale); sBright_.set("uThreshold", settings.bloomThreshold);
  tri_.draw();
  sDown_.use(); sDown_.set("uSrc", 0);
  for (int i = 1; i < 4; ++i) {
    bloom_[i].bind(); bindTex(0, bloom_[i - 1].color);
    sDown_.set("uTexel", vec2(1.f / bloom_[i - 1].w, 1.f / bloom_[i - 1].h));
    tri_.draw();
  }
  glEnable(GL_BLEND); glBlendFunc(GL_ONE, GL_ONE);
  sUp_.use(); sUp_.set("uSrc", 0);
  for (int i = 3; i > 0; --i) {
    bloom_[i - 1].bind(); bindTex(0, bloom_[i].color);
    sUp_.set("uTexel", vec2(1.f / bloom_[i].w, 1.f / bloom_[i].h));
    tri_.draw();
  }
  glDisable(GL_BLEND);

  // ── 7. 합성
  glBindFramebuffer(GL_FRAMEBUFFER, outFbo);
  glViewport(0, 0, outW, outH);
  sComp_.use(); bindTex(0, dof_.color); bindTex(1, bloom_[0].color);
  sComp_.set("uColor", 0); sComp_.set("uBloom", 1);
  sComp_.set("uRes", vec2((float)outW, (float)outH));
  sComp_.set("uExposure", L.exposure); sComp_.set("uBloomStrength", settings.bloomStrength);
  sComp_.set("uInScale", 1.f / outScale); sComp_.set("uTime", time);
  sComp_.set("uLensFx", settings.lensFx);
  sComp_.set("uGrade", L.grade); sComp_.set("uShadowTint", L.shadowTint); sComp_.set("uHighTint", L.highTint);
  tri_.draw();
}

}  // namespace se
