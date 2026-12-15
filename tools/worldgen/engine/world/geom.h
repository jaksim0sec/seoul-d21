// SeoulEngine - CPU 지오메트리 빌더. 모든 UV는 미터 단위 월드 투영 → Stage 3 텍스처가 스케일 일관되게 붙는다.
#pragma once
#include <cmath>
#include <functional>
#include <vector>
#include "../core/math.h"
#include "../gfx/gpu.h"

namespace se {

struct Aabb { vec3 lo{1e9f, 1e9f, 1e9f}, hi{-1e9f, -1e9f, -1e9f};
  void add(vec3 p) { lo = vmin(lo, p); hi = vmax(hi, p); } };

class MeshBuilder {
 public:
  std::vector<Vertex> v;
  std::vector<uint32_t> idx;
  Aabb bounds;
  float curAge = 0.6f;   // 이후 생성되는 정점의 노후도

  uint32_t vert(vec3 p, vec3 n, vec2 uv, int mat);
  // 평면 다각형(볼록, CCW from outside) - 법선 자동, UV 자동 투영
  void quad(vec3 a, vec3 b, vec3 c, vec3 d, int mat);
  void tri(vec3 a, vec3 b, vec3 c, int mat);
  // 축정렬 박스. mats: 0=+x 1=-x 2=+y(top) 3=-y 4=+z 5=-z, -1=생략
  void box(vec3 lo, vec3 hi, const int mats[6]);
  void box(vec3 lo, vec3 hi, int side, int top, int bottom = -1);
  // Y축 원기둥 (물탱크/기둥)
  void cylinder(vec3 base, float r, float h, int seg, int mat, int capMat);
  // 높이 함수 격자 h(x,z) over [x0,x1]x[z0,z1]; 법선은 중앙차분. flip=true면 아래를 향함(처마 밑면)
  void heightGrid(float x0, float z0, float x1, float z1, int nx, int nz,
                  const std::function<float(float, float)>& h, int mat, bool flip = false, bool swapUV = false);
  // 바깥 방향(out)을 향하도록 와인딩 자동 결정
  void quadFacing(vec3 a, vec3 b, vec3 c, vec3 d, vec3 out, int mat);
  // 임의 방향 각재 (전선, 마루, 가지): a→b 축, 단면 w×h
  void beam(vec3 a, vec3 b, float w, float h, int mat);
  // 프로파일 스윕. prof: (x = 경로 바깥쪽 s, y = N) 2D 점열, "재료가 왼쪽"이 되도록 진행 (바깥 법선 = (dy,-dx)).
  // closed 경로는 꼭짓점에서 마이터, s는 경로 중심에서 바깥으로 자동 정렬. 열린 경로는 s = cross(t, N) 또는 side 힌트.
  void sweep(const std::vector<vec2>& prof, bool profClosed, const std::vector<vec3>& path, bool pathClosed,
             vec3 N, int mat, bool caps = false, vec3 sideHint = vec3(0, 0, 0));
  // 절두체 (원기둥 민흘림 / seg=4 + rot=π/4 이면 각뿔대)
  void frustum(vec3 base, float r0, float r1, float h, int seg, int mat, int capMat, float rot = 0.f);
  // 노이즈 변형 이코사구 (수관 덩어리)
  void blob(vec3 c, vec3 radius, uint32_t seed, int mat);
  // [start, v.size()) 정점의 v를 (y - y0)로 재설정 (간판 글자 줄 정렬)
  void remapV(size_t start, float y0, float uOff = 0.f) { for (size_t i = start; i < v.size(); ++i) if (std::fabs(v[i].ny) < 0.5f) { v[i].v = v[i].py - y0; v[i].u += uOff; } }
  // [vStart, end) 정점을 Y축 회전(yaw) 후 평행이동 — 회전 필지 지원
  void transform(size_t vStart, float yaw, vec3 t) {
    float c = std::cos(yaw), sn = std::sin(yaw);
    for (size_t i = vStart; i < v.size(); ++i) {
      Vertex& q = v[i];
      float x = q.px, z = q.pz, nx = q.nx, nz = q.nz;
      q.px = c * x + sn * z + t.x; q.pz = -sn * x + c * z + t.z; q.py += t.y;
      q.nx = c * nx + sn * nz; q.nz = -sn * nx + c * nz;
      bounds.add({q.px, q.py, q.pz});
    }
  }
  // 수평 사각 면 + 사각 구멍들 (지하 계단 개구부 등)
  void groundWithHoles(float x0, float z0, float x1, float z1, float y, const std::vector<vec4>& holes, int mat);
  void append(const MeshBuilder& o);
  size_t triCount() const { return idx.size() / 3; }

  static vec2 projectUV(vec3 p, vec3 n);
};

}  // namespace se
