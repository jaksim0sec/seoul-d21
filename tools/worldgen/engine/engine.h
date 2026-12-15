// SeoulEngine - 플랫폼 공통 진입점. web(Emscripten) / APK(NativeActivity) / headless 모두 이 API만 쓴다.
#pragma once
#include <string>
#include "core/json.h"
#include "gfx/renderer.h"
#include "world/builder.h"
#include "world/site.h"

namespace se {

struct EngineConfig {
  std::string siteFile = "site_ikseon.json";
  std::string typologyFile = "typology.json";
  std::string materialsFile = "materials.json";
  RenderSettings render;
  int texSize = 512;   // 패턴 텍스처 해상도 (모바일 256 권장)
};

class Engine {
 public:
  bool init(int w, int h, const EngineConfig& cfg);
  void resize(int w, int h);
  void frame(float dt, GLuint outFbo = 0);
  bool setCameraPreset(const std::string& name);

  // 입력 (플랫폼 레이어가 호출)
  void onLook(float dxPx, float dyPx) { cam.look(dxPx, dyPx, (float)h_); }
  void onMove(float fwd, float right, float up = 0) { cam.move(fwd, right, up); }

  Json exportLots() const { return plan.exportLots(); }
  Camera cam;
  Lighting light;
  Renderer renderer;
  SitePlan plan;

 private:
  int w_ = 0, h_ = 0;
  float time_ = 0;
  Json site_, typology_, materialsJson_;
  MaterialTable materials_;
  GpuMesh siteMesh_, contextMesh_, detailMesh_;
  bool loadJson(const std::string& file, Json& out);
};

}  // namespace se
