// SeoulEngine - 실사 렌더 파이프라인
// shadow → depth prepass → SSAO(½) → forward PBR(HDR) + sky → DoF(물리 CoC + 외곽) → bloom → ACES/lens → out
#pragma once
#include <vector>
#include "../scene/camera.h"
#include "gpu.h"

namespace se {

struct MaterialGpu { vec4 a, b, c, d, e; };  // e = 실내 매핑 [종류, 깊이배율, 점등확률, 불투명유리확률]  // [albedo,rough] [metal,weather,layer,nrmStr] [sec.rgb,secRough] [tileU,tileV,cavStr,-]

struct Lighting {
  vec3 sunDir{0, 1, 0}, sunColor{3, 3, 3};
  vec3 skyZenith, skyHorizon, ground;
  float fogDensity = 0.00028f, fogFalloff = 1.f / 600.f;
  float exposure = 0.55f;
  float cloudCover = 0.f; vec2 cloudOffset{0, 0};
  vec4 grade{1, 1, 0, 0}; vec3 shadowTint{0, 0, 0}, highTint{0, 0, 0};
  static Lighting fromSun(float azimuthDeg, float elevationDeg, float turbidity, float ev);
};

struct RenderSettings {
  int shadowRes = 2048;
  float shadowExtent = 125.f;   // 수광 영역 반경(m), 카메라 전방 추종
  float ssaoRadius = 0.9f;
  vec4 edgeBlur{0.55f, 1.05f, 3.2f, 14.f};  // inner r, outer r, max edge CoC px, max depth CoC px
  vec4 lensFx{0.32f, 1.2f, 0.022f, 0};      // vignette, CA px, grain
  float bloomStrength = 0.04f, bloomThreshold = 1.4f;
};

class Renderer {
 public:
  bool init(int w, int h, const RenderSettings& rs);
  void resize(int w, int h);
  void setMaterials(const std::vector<MaterialGpu>& mats);
  // 패턴 텍스처 배열 업로드 (layers × N×N RGBA8 ×2)
  void setTextures(int N, int layers, const std::vector<uint8_t>& alb, const std::vector<uint8_t>& nrm);
  // meshes[0..n): 그림자/깊이/셰이딩 모두 동일 정적 메시
  void render(const std::vector<const GpuMesh*>& meshes, const Camera& cam, const Lighting& L,
              GLuint outFbo, int outW, int outH, float time);
  RenderSettings settings;
  bool hdrFloat() const { return hdrFloat_; }

 private:
  int w_ = 0, h_ = 0;
  bool hdrFloat_ = true;
  Shader sDepth_, sWorld_, sSky_, sSSAO_, sAOBlur_, sDoF_, sBright_, sDown_, sUp_, sComp_;
  Target shadow_, main_, aoRaw_, aoBlur_, dof_;
  Target bloom_[4];
  FullscreenTri tri_;
  GLuint matTex_ = 0, albArr_ = 0, nrmArr_ = 0;
  void createTargets();
  void destroyTargets();
  void bindTex(int unit, GLuint tex) { glActiveTexture(GL_TEXTURE0 + unit); glBindTexture(GL_TEXTURE_2D, tex); }
  void setAtmos(Shader& s, const Lighting& L);
};

}  // namespace se
