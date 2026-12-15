// SeoulEngine - 부착물 · 증축 · 스케일 오브젝트 (절차 생성, 단면 스윕 기반)
// 노후·증축 레이어(D): 베란다 확장 샷시, 옥상 가건물, 어닝
// 부착물(E): 우수관, 도시가스 배관+계량기, 차량, 배달 오토바이, 고무다라이 화분, 볼라드, 맨홀
#pragma once
#include "facade.h"

namespace se {

class MaterialTable;

namespace props {

void car(MeshBuilder& mb, const MaterialTable& M, vec3 c, vec3 fwd, Rng& rng);
void scooter(MeshBuilder& mb, const MaterialTable& M, vec3 c, vec3 fwd, Rng& rng);
void pot(MeshBuilder& mb, const MaterialTable& M, vec3 base, Rng& rng);
void bollard(MeshBuilder& mb, const MaterialTable& M, vec3 base);
void manhole(MeshBuilder& mb, const MaterialTable& M, vec3 c);
void downspout(MeshBuilder& md, const MaterialTable& M, FacadeKit& K, const WallFace& wf, float u, float yTop);
void gasRiser(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u, const std::vector<float>& floorY, float dir);
void awning(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u0, float u1, float y, float depth, int canvas);
void shed(MeshBuilder& mb, const MaterialTable& M, const Rect& r, float y, Rng& rng);
// 신호등: 기둥 + 가로 암 + 4구 가로형 신호(적·황·좌회전·녹), lit = 0 적 / 1 녹
void trafficLight(MeshBuilder& mb, MeshBuilder& md, const MaterialTable& M, vec3 base, vec3 armDir, float armLen, vec3 face, int lit);
void pedSignal(MeshBuilder& mb, MeshBuilder& md, const MaterialTable& M, vec3 base, vec3 face, int lit);
void enclosedBalcony(FacadeKit& K, const MaterialTable& M, const WallFace& wf, float u0, float u1, float y0, float depth,
                     int wallMat, int bandMat, int frame);

}  // namespace props
}  // namespace se
