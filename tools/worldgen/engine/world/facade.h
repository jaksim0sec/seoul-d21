// SeoulEngine - FacadeKit: 축정렬 벽면 위 입면 시스템.
// 벽면 좌표: u = 바깥에서 볼 때 왼→오, y = 높이(월드), d = 벽면에서 바깥(+)/안(-)
//
// Stage 2.5: 벽은 박스 측면이 아니라 '등록된 벽면(WallSurface)'으로 생성된다.
//   wall() 로 벽면 등록 → opening() 이 실제 구멍 + 리빌(벽 두께) + 문선 + 프레임 단면 + 창대를 만들고
//   flush() 가 구멍을 뺀 벽면을 행 병합 격자로 방출한다.
// 메시는 base(구조·벽·리빌·띠) / detail(프레임·멀리언·창대·방범창·실외기·난간) 두 갈래 → Stage 4 거리별 LOD 분리 단위.
#pragma once
#include <vector>
#include "geom.h"
#include "site.h"

namespace se {

struct WallFace {
  vec3 p0, r, n;   // 좌하단(y=0), 오른쪽 방향, 바깥 법선
  float width = 0;
  Face dir = Face::S;
};
WallFace wallFace(const Rect& b, Face f);

class FacadeKit {
 public:
  FacadeKit(MeshBuilder& base, MeshBuilder& detail) : mb(base), md(detail) {}
  ~FacadeKit() { flush(); }
  MeshBuilder& mb;   // 구조
  MeshBuilder& md;   // 디테일 (LOD로 제거 가능)
  bool utilities = true;  // 현관 계량기·전선관 파생 (한옥·궁·학교·업무·상가아파트는 끔: 계량기실/별도 인입)

  vec3 at(const WallFace& f, float u, float y, float d) const { return f.p0 + f.r * u + vec3(0, y, 0) + f.n * d; }
  void box(const WallFace& f, float u0, float u1, float y0, float y1, float d0, float d1, int mat, bool skipBack = true, bool detail = false);
  void panel(const WallFace& f, float u0, float u1, float y0, float y1, float d, int mat, bool detail = false);

  // ── 벽면 등록 / 방출
  int wall(const WallFace& f, float y0, float y1, int mat);
  const WallFace& face(int wallId) const { return walls_[(size_t)wallId].f; }
  void flush();

  struct Win {
    int glass = -1, frame = -1, sill = -1, grille = -1;
    float fw = 0.06f, fd = 0.07f;  // 프레임 폭/깊이
    float depth = 0.16f;           // 리빌 깊이 (벽 두께 중 창이 들어간 깊이)
    int split = 1;
    bool transom = false;
    int trim = -1; float trimW = 0.f, trimD = 0.f;  // 문선(외부 몰딩)
    bool door = false;
  };
  // 실제 개구부. 벽면에 구멍 등록 + 리빌·프레임·유리·창대
  void opening(int wallId, float u0, float u1, float y0, float y1, const Win& w);
  // 구멍 없이 벽 앞에 붙는 창 (한옥 광창 등 얇은 벽, 레거시)
  void window(const WallFace& f, float u0, float u1, float y0, float y1, const Win& w);

  void acUnit(const WallFace& f, float u, float y, int body, int bracket);
  void balcony(const WallFace& f, float u0, float u1, float y, float depth, int slab, int rail);
  void bladeSign(const WallFace& f, float u, float y0, float y1, int mat, int bracket);
  void band(const WallFace& f, float y0, float y1, float d, int mat, float u0 = 0, float u1 = -1) {
    box(f, u0, u1 < 0 ? f.width : u1, y0, y1, 0, d, mat);
  }
  // ── 프로파일 스윕 요소 (사각 둘레)
  void slabBand(const Rect& r, float y, float proj, int mat);   // 층 슬래브 띠 (하부 챔퍼 + 물끊기)
  void coping(const Rect& r, float yTop, int mat);              // 파라펫 두겁 (경사 상면 + 물끊기)
  void plinthCap(const Rect& r, float yTop, float out, int mat); // 기단 갓돌 (상부 모접기)

  // ── 메조 스케일 파생 규칙 (건물 기능에서 자동 파생 — 모든 생성기에 동시 적용)
  struct GameOpening { vec3 pivot, right, normal; float width, height; bool door, movable; int mat; size_t begin, end, detailBegin, detailEnd; };
  struct Meso {
    bool gameExport = false, gameDoor = false;
    std::vector<GameOpening> gameOpenings;
    std::vector<char> interior;   // 재질별 실내 매핑 여부 (유리 판 UV 정규화 + 방 시드)
    int plinth = -1;              // 지면 벽 하단 걸레받이/물끊기 띠
    int meter = -1, conduit = -1; // 현관 옆 전기계량기함 + 인입 전선관
    int step = -1;                // 현관 디딤판
    std::vector<vec3> anchors, anchorN;  // 인입 애자 받침 위치·벽 법선 (전주 인입선이 실제로 걸리는 점)
  };
  static Meso& meso() { static Meso m; return m; }
  // [vStart, mb.v.size()) 4정점 묶음(quad)의 UV를 판 기준 0..1로 정규화하고 age = 2 + 시드
  static void markPane(MeshBuilder& m, size_t vStart, float seed);
  void glassPane(const WallFace& f, float u0, float u1, float y0, float y1, float d, int mat);

 private:
  struct Hole { float u0, u1, y0, y1; };
  struct WallSurface { WallFace f; float y0, y1; int mat; std::vector<Hole> holes; bool done = false; };
  std::vector<WallSurface> walls_;
};

}  // namespace se
