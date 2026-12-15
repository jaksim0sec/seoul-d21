// SeoulEngine - 사이트 플랜 → 블록 → 필지(Lot) → 유형 배정.
// 출력 Lot 목록은 JSON으로 내보내 재활용(다른 툴/실측 데이터 교체)할 수 있다.
#pragma once
#include <string>
#include <vector>
#include "../core/json.h"
#include "../core/math.h"

namespace se {

enum class Face { N = 0, E = 1, S = 2, W = 3 };  // 필지 정면이 바라보는 방향 (N = -z)

struct Rect { float x0, z0, x1, z1;
  float w() const { return x1 - x0; } float d() const { return z1 - z0; }
  float area() const { return w() * d(); } };

struct RoadRect { std::string kind, label; Rect r; };

struct Lot {
  int id = 0;
  Rect r;
  Face front = Face::S;
  std::string frontKind;  // street | alley | inner
  std::string zone, type;
  int cellRow = -1, cellCol = -1;
  uint64_t seed = 0;
  Json params;             // 빌더가 확정한 조형 파라미터(층수, 평면형, 재질...) - export용
};

struct Alley { Rect r; std::string kind; };  // grid | inner

class SitePlan {
 public:
  bool load(const Json& site);
  void subdivide(const Json& typology);
  Json exportLots() const;

  Json raw;
  float half = 100.f;
  uint64_t seed = 1;
  std::vector<RoadRect> roads;
  std::vector<Alley> alleys;
  std::vector<Lot> lots;
  std::vector<Rect> xBands, zBands;
  Json districtLots;   // 확장 구역 필지 + 시대 이력 (export)

 private:
  std::string sideKind(const Rect& r, Face f) const;
  void lotsInBlock(const Rect& block, const Json& zone, const std::string& zoneName, int row, int col, Rng& rng, int depthLevel);
  void row(const Rect& strip, Face front, const Json& zone, const std::string& zoneName, int row, int col, Rng& rng);
  std::string pickType(const Json& mix, Rng& rng) const;
};

const char* faceName(Face f);

}  // namespace se
