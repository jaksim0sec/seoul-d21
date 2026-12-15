// SeoulEngine - 절차적 재질 텍스처 생성기 (CPU, 결정론적, 이음매 없는 타일)
// 레이어 하나 = 패턴 하나. 출력 2장:
//   A (RGBA8): rgb = 알베도 배율(×2, 128=1.0), a = 거칠기 배율(×2)
//   N (RGBA8): rg = 탄젠트 노멀 xy, b = 캐비티(오목부 차폐), a = 2차색 마스크(줄눈/유리/글자/살)
// 사진 텍스처로 교체할 때도 이 채널 규약만 지키면 된다.
#pragma once
#include <cstdint>
#include <string>
#include <vector>

namespace se {

struct PatternInfo { const char* name; float tileU, tileV; };

class TexGen {
 public:
  static const std::vector<PatternInfo>& patterns();
  static int layerOf(const std::string& name);   // 없으면 -1 (0번 = flat)
  // N×N 레이어 생성. A, Nrm 각각 N*N*4 바이트
  static void generate(int layer, int N, uint32_t seed, uint8_t* A, uint8_t* Nrm);
};

}  // namespace se
