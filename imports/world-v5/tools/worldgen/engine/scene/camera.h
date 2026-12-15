// SeoulEngine - 물리 카메라 (초점거리 mm / 조리개 / 초점거리 m) + 터치용 자유시점
#pragma once
#include <cmath>
#include "../core/json.h"
#include "../core/math.h"

namespace se {

struct Camera {
  vec3 pos{0, 1.6f, 0};
  float yaw = 0, pitch = 0;     // rad. yaw 0 = -z(북)
  float focalMM = 32, fstop = 5.6f, focusM = -1;  // focusM < 0 → 화면 중앙 자동초점
  float sensorH = 24.f;         // 풀프레임 세로

  void lookAt(vec3 target) {
    vec3 d = normalize(target - pos);
    yaw = std::atan2(d.x, -d.z);
    pitch = std::asin(clampf(d.y, -1.f, 1.f));
  }
  vec3 forward() const { return {std::sin(yaw) * std::cos(pitch), std::sin(pitch), -std::cos(yaw) * std::cos(pitch)}; }
  float fovY() const { return 2.f * std::atan(0.5f * sensorH / focalMM); }
  float nearZ() const { return clampf(pos.y * 0.012f, 0.25f, 2.5f); }
  float farZ() const { return 6000.f; }
  mat4 view() const { return se::lookAt(pos, pos + forward(), {0, 1, 0}); }
  mat4 proj(float aspect) const { return perspective(fovY(), aspect, nearZ(), farZ()); }

  void loadPreset(const Json& j) {
    pos = {j["pos"][0].f(), j["pos"][1].f(), j["pos"][2].f()};
    lookAt({j["target"][0].f(), j["target"][1].f(), j["target"][2].f()});
    focalMM = j["focalMM"].f(32); fstop = j["fstop"].f(5.6f);
    focusM = j["focus"].isNumber() ? j["focus"].f() : -1.f;
  }
  // 터치 조작: 1손가락 = 시선, 2손가락 드래그 = 이동, 핀치 = 전후진
  void look(float dxPx, float dyPx, float viewH) {
    float k = fovY() / viewH;
    yaw += dxPx * k; pitch = clampf(pitch - dyPx * k, -1.45f, 1.45f);
  }
  void move(float fwd, float right, float up) {
    vec3 f(std::sin(yaw), 0, -std::cos(yaw)), r(std::cos(yaw), 0, std::sin(yaw));
    pos += f * fwd + r * right + vec3(0, up, 0);
    pos.y = std::max(pos.y, 0.4f);
  }
};

}  // namespace se
