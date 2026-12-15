// SeoulEngine - 조형군 빌더. Lot + 조형 기준(typology.json) → 매스 지오메트리.
// Stage 1: 매스(볼륨·지붕형·옥상 요소). Stage 2: 각 빌더에 facade 세분화 훅을 추가한다.
#pragma once
#include <map>
#include <string>
#include "../core/json.h"
#include "geom.h"
#include "site.h"
#include "facade.h"

namespace se {

struct MaterialDef { std::string id; vec3 albedo; float rough, metal; Json tex; };

class MaterialTable {
 public:
  bool load(const Json& j);
  int operator()(const std::string& id) const;
  const std::vector<MaterialDef>& all() const { return defs_; }
 private:
  std::vector<MaterialDef> defs_;
  std::map<std::string, int> index_;
};

// 필지 로컬 프레임: u = 정면 폭 방향, w = 정면에서 안쪽 깊이 (0 = 길가)
struct LotFrame {
  Rect r; Face f; float W, D;
  explicit LotFrame(const Lot& lot);
  vec3 P(float u, float y, float w) const;
  Rect rectLocal(float u0, float w0, float u1, float w1) const;  // 로컬 → 월드 AABB(xz)
  // 로컬 박스. m: front, back, left, right, top, bottom (-1 생략)
  void box(MeshBuilder& mb, float u0, float w0, float u1, float w1, float y0, float y1,
           int front, int back, int left, int right, int top, int bottom) const;
  void box(MeshBuilder& mb, float u0, float w0, float u1, float w1, float y0, float y1, int side, int top) const {
    box(mb, u0, w0, u1, w1, y0, y1, side, side, side, side, top, -1);
  }
};

struct OBB { vec2 c, h; float yaw; };
struct DistrictLot {
  vec2 c; float w = 0, d = 0, yaw = 0, age = 0.6f;
  std::string type, history;
  bool merged = false, cafe = false, abandoned = false, twoStory = false;
  uint64_t seed = 0;
};

struct WorldMeshes {
  MeshBuilder site;     // 대상지 200m 내부 (그림자 캐스터)
  MeshBuilder context;  // 원경 매스/산
  MeshBuilder detail;   // 근경 디테일 (프레임·창대·서까래·난간·실외기) → Stage 4 거리 LOD 컷
};

class CityBuilder {
 public:
  CityBuilder(const MaterialTable& m, const Json& typology) : M(m), T(typology) {}
  void build(SitePlan& plan, WorldMeshes& out);
  void exportGame(SitePlan& plan, const std::string& dir, bool includeDistrict = false);

 private:
  const MaterialTable& M;
  const Json& T;
  MeshBuilder* detail_ = nullptr;
  std::function<void(const Lot&,vec2,float,float,const MeshBuilder&,size_t,size_t,const MeshBuilder&,size_t,size_t)> districtSink_;
  void ground(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes);
  void hanok(Lot& lot, MeshBuilder& mb);
  void villa(Lot& lot, MeshBuilder& mb);
  void lowrise(Lot& lot, MeshBuilder& mb, const Json& t, const char* typeName);
  void tower(Lot& lot, MeshBuilder& mb);
  void megablock(Lot& lot, MeshBuilder& mb);
  void rooftopClutter(MeshBuilder& mb, const Rect& roof, float y, const Json& rule, Rng& rng);
  void parapet(MeshBuilder& mb, const Rect& r, float y, float h, int wallMat, int roofMat);
  void context(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes);
  // 확장 구역 (district.cpp)
  void district(SitePlan& plan, MeshBuilder& mb, const std::vector<vec4>& holes);
  void organicBlock(const Json& bj, MeshBuilder& mb, Rng& rng, std::vector<OBB>& placed, std::vector<DistrictLot>& out);
  void buildOriented(Lot lot, vec2 center, float yaw, float age, MeshBuilder& mb);
  void yangok(Lot& lot, MeshBuilder& mb);
  void school(const Json& sj, MeshBuilder& mb, Rng& rng);
  void palace(const Json& pj, MeshBuilder& mb, Rng& rng);
  void subway(const Json& sj, MeshBuilder& mb);
  void streetscape(SitePlan& plan, MeshBuilder& mb);
  void markings(SitePlan& plan, MeshBuilder& mb);
  void punchedRow(FacadeKit& K, int wallId, float y0, float fh, const Json& win,
                  const FacadeKit::Win& style, Rng& rng, float acProb, int acBody, int acBracket);
  void curtainWall(FacadeKit& K, const Rect& r, float y0, float y1, float fh, float pitch, int mullion, int spandrel);

 public:
  // 한옥 날개 지붕 (팔작/회첨). alongX: 용마루가 x축. open0/1: 끝단이 직교 날개에 박히는지(합각 없음)
  struct WingRoof {
    Rect wing; bool alongX; bool open0, open1; float ext0, ext1;
    float overhang, rise, concavity, lift, gableStart, slab, ridgeH;
    float wallTop;
    bool gutter = false;
    int rafterMat = -1;
  };
  void hanokWingRoof(MeshBuilder& mb, const WingRoof& w, int giwa, int mortar, int gableMat);
};

}  // namespace se
