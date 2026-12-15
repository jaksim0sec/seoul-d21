// SeoulEngine - GLSL ES 3.00 (WebGL2 / GLES3 공통). 파일 IO 없이 바이너리에 임베드.
#pragma once

namespace se { namespace glsl {

#define SE_GLSL_HEADER "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\nprecision highp sampler2DShadow;\nprecision highp sampler2DArray;\n"

// ───────── 공용: 대기/하늘 ─────────
static const char* kAtmos = R"(
const float PI = 3.14159265;
uniform vec3 uSunDir;       // 태양을 향하는 단위벡터
uniform vec3 uSunColor;     // 태양 복사휘도 스케일 (E = uSunColor * PI)
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundColor;  // 지면 반사광(바운스) 근사
uniform float uFogDensity;
uniform float uFogFalloff;

float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * mu, 1.5)); }

vec3 skyRadiance(vec3 d) {
  float y = d.y;
  float h = clamp(y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.42));
  float mu = dot(d, uSunDir);
  // 태양 쪽 수평선 밝아짐 + 미 산란 헤일로
  sky += uSunColor * (0.10 * pow(max(mu, 0.0), 5.0) * (1.0 - h) + 0.035 * hg(mu, 0.80) * 4.0 * PI * 0.08);
  if (y < 0.0) {
    vec3 below = mix(uSkyHorizon * 0.85, uGroundColor * 0.9, clamp(-y * 4.0, 0.0, 1.0));
    sky = mix(sky, below, clamp(-y * 12.0, 0.0, 1.0));
  }
  return sky;
}

vec3 skyIrradianceAvg(vec3 n) {
  // 반구 평균 휘도 근사: 천정/수평/지면 + 태양측 비대칭
  float up = n.y * 0.5 + 0.5;
  vec3 skyAvg = mix(uSkyHorizon, uSkyZenith, 0.38);
  vec3 L = mix(uGroundColor, skyAvg, smoothstep(0.0, 1.0, up));
  vec3 sh = normalize(vec3(uSunDir.x, 0.25, uSunDir.z));
  L += uSunColor * 0.035 * max(dot(n, sh), 0.0);
  return L;
}

// ── 절차적 적운층 (고도 1600m 평면, 주기 없는 값 노이즈 fbm)
uniform float uCloudCover;
uniform vec2 uCloudOffset;
float chash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(chash(i), chash(i + vec2(1, 0)), f.x), mix(chash(i + vec2(0, 1)), chash(i + vec2(1, 1)), f.x), f.y);
}
float cfbm(vec2 p, int oct) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 6; ++i) { if (i >= oct) break; s += a * cnoise(p); p = p * 2.07 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
}
float cloudDensity(vec2 xz, int oct) {
  vec2 p = (xz + uCloudOffset) * 0.00085;
  float base = cfbm(p, oct);
  float big = cnoise(p * 0.23 + 3.1);                          // 구름 무리(덩어리) 분포
  float cov = uCloudCover * mix(0.55, 1.35, big);
  return smoothstep(1.0 - cov, 1.0 - cov + 0.22, base);
}
const float CLOUD_H = 1600.0;
vec4 cloudLayer(vec3 ro, vec3 d) {
  if (d.y <= 0.012 || uCloudCover <= 0.0) return vec4(0.0);
  float t = (CLOUD_H - ro.y) / d.y;
  vec2 xz = ro.xz + d.xz * t;
  float dens = cloudDensity(xz, 6);
  if (dens <= 0.002) return vec4(0.0);
  vec2 sd = normalize(uSunDir.xz + 1e-4) * 220.0;
  float d1 = cloudDensity(xz + sd, 5), d2 = cloudDensity(xz + sd * 2.0, 4);
  float lit = clamp(1.0 - (d1 * 0.55 + d2 * 0.35) + (dens - d1) * 0.6, 0.18, 1.0);   // 태양 쪽이 얇을수록 밝음
  vec3 shade = uSkyZenith * 1.25 + vec3(0.30, 0.33, 0.40);                             // 그늘진 하부(푸른 회색)
  vec3 lite = uSunColor * 0.62 + vec3(0.62, 0.62, 0.64);                               // 볕 받는 상부(흰빛)
  vec3 col = mix(shade, lite, lit);
  float mu = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (1.0 - dens) * (0.5 * pow(mu, 6.0) + 0.15);                       // 가장자리 은빛
  float fade = smoothstep(0.015, 0.16, d.y);
  col = mix(uSkyHorizon * 1.05, col, smoothstep(0.0, 0.25, d.y) * 0.6 + 0.4);         // 원거리 대기
  return vec4(col, dens * fade);
}
float cloudShadow(vec3 wp) {
  if (uCloudCover <= 0.0) return 1.0;
  vec2 xz = wp.xz + uSunDir.xz / max(uSunDir.y, 0.15) * (CLOUD_H - wp.y);
  return 1.0 - 0.72 * cloudDensity(xz, 3);
}

vec3 aerial(vec3 col, vec3 cam, vec3 wp) {
  vec3 v = wp - cam;
  float dist = length(v);
  vec3 d = v / max(dist, 1e-4);
  float k = uFogFalloff * v.y;
  float dens = uFogDensity * exp(-uFogFalloff * max(cam.y, 0.0));
  float integ = dens * dist * (abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0);
  float T = exp(-integ);
  vec3 fogCol = uSkyHorizon * 0.95 + uSunColor * (0.30 * pow(max(dot(d, uSunDir), 0.0), 6.0) + 0.02);
  return col * T + fogCol * (1.0 - T);
}
)";

// ───────── 월드 정점 셰이더 ─────────
static const char* kWorldVS = R"(
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aUV;
layout(location=3) in float aMat;
layout(location=4) in float aAge;
uniform mat4 uVP;
out vec3 vPos;
out vec3 vNrm;
out vec2 vUV;
out float vAge;
flat out int vMat;
invariant gl_Position;
void main() {
  vPos = aPos; vNrm = aNrm; vUV = aUV; vMat = int(aMat + 0.5); vAge = aAge;
  gl_Position = uVP * vec4(aPos, 1.0);
}
)";

static const char* kDepthVS = R"(
layout(location=0) in vec3 aPos;
uniform mat4 uVP;
invariant gl_Position;
void main() { gl_Position = uVP * vec4(aPos, 1.0); }
)";
static const char* kDepthFS = R"(
out vec4 oCol;
void main() { oCol = vec4(1.0); }
)";

// ───────── 메인 셰이딩: GGX + 그림자 + SSAO + 대기 ─────────
static const char* kWorldFS = R"(
in vec3 vPos;
in vec3 vNrm;
in vec2 vUV;
in float vAge;
flat in int vMat;
uniform sampler2D uMatTex;         // 5×128 RGBA32F: [albedo,rough] [metal,weather,layer,nrmStr] [sec.rgb,secRough] [tileU,tileV,cavStr,emis] [실내종류,깊이,점등,불투명]
uniform sampler2DArray uAlbArr;    // rgb 알베도 배율×½, a 거칠기 배율×½
uniform sampler2DArray uNrmArr;    // rg 노멀, b 캐비티, a 2차색 마스크
uniform vec3 uCamPos;
uniform mat4 uLightVP;
uniform sampler2DShadow uShadow;
uniform sampler2D uAO;
uniform vec2 uInvRes;
uniform float uShadowTexel;
uniform float uOutScale;
uniform int uDebug;
out vec4 oCol;

float hash3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}

float shadowPCF(vec3 wp, vec3 n, float NdotL) {
  vec3 off = n * (0.04 + 0.10 * (1.0 - NdotL));
  vec4 lp = uLightVP * vec4(wp + off, 1.0);
  vec3 s = lp.xyz / lp.w * 0.5 + 0.5;
  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  float bias = 0.0006;
  float sum = 0.0;
  const vec2 k[8] = vec2[8](vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, 0.791), vec2(0.645, 0.493),
                            vec2(-0.651, -0.717), vec2(0.421, 0.027), vec2(-0.817, -0.271), vec2(-0.705, -0.668));
  for (int i = 0; i < 8; ++i) sum += texture(uShadow, vec3(s.xy + k[i] * uShadowTexel * 1.6, s.z - bias));
  return sum / 8.0;
}

float D_GGX(float NdH, float a) { float a2 = a * a; float d = NdH * NdH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float V_Smith(float NdV, float NdL, float a) { float k = a * 0.5; return 0.25 / ((NdV * (1.0 - k) + k) * (NdL * (1.0 - k) + k)); }
vec3 F_Schlick(vec3 f0, float VdH) { return f0 + (1.0 - f0) * pow(1.0 - VdH, 5.0); }
vec2 envBRDFApprox(float rough, float NdV) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = rough * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NdV)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a004 + r.zw;
}
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }

// ── 도시 환경광: 하늘만 비추던 반사를 '건너편 건물 + 지면 + 하늘'로 분리
//    골목·가로의 실제 하늘 시야각(sky view)은 15~35°에서 끊긴다 → 수평 반사는 맞은편 입면이 차지
vec3 envRadiance(vec3 R, float rough, vec3 wp) {
  vec3 sky = mix(skyRadiance(R), skyIrradianceAvg(R), rough);
  float az = atan(R.x, R.z);
  float hz = 0.22 + 0.22 * vnoise(vec3(az * 2.2, wp.x * 0.02, wp.z * 0.02));          // 지역별 건물 스카이라인 고도(sin)
  vec3 amb = skyIrradianceAvg(vec3(0.0, 1.0, 0.0));
  float lit = 0.5 + 0.5 * dot(normalize(vec3(-R.x, 0.0, -R.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z)));
  vec3 facade = (amb * 1.1 + uSunColor * 0.5 * lit) * mix(vec3(0.28, 0.27, 0.26), vec3(0.42, 0.36, 0.32), vnoise(vec3(az * 9.0, 0.0, 3.0)));
  // 날카로운 반사엔 맞은편 창 격자 (층 3m · 베이 2m 근사)
  if (rough < 0.3) {
    float el = R.y / max(length(R.xz), 1e-3);
    float gx = fract(az * 14.0 + wp.y * 0.0), gy = fract(el * 6.0 + 0.3);
    float win = step(0.25, gx) * step(gx, 0.85) * step(0.35, gy) * step(gy, 0.8);
    facade *= mix(1.0, 0.35, win * (1.0 - rough * 3.0));
  }
  vec3 ground = (amb * 0.5 + uSunColor * 0.25 * max(uSunDir.y, 0.0)) * 0.22;
  vec3 low = mix(ground, facade, smoothstep(-0.2, 0.02, R.y));
  float soft = 0.06 + rough * 0.35;
  return mix(low, sky, smoothstep(hz - soft, hz + soft, R.y));
}

// ── 실내 매핑: 유리 판 뒤 가상 방(벽·바닥·천장·가구·커튼)을 광선 교차로 그린다
//    판 UV는 0..1 정규화, vAge-2 = 방 시드, 판 크기는 화면미분(dp/du)으로 복원
vec3 interiorRad(vec2 uv, float seed, vec3 D, vec3 T, vec3 B, vec3 N, float W, float H, vec4 P, out float frost) {
  float s1 = h1(seed * 13.1 + 1.0), s2 = h1(seed * 7.7 + 2.0), s3 = h1(seed * 3.3 + 3.0), s4 = h1(seed * 5.9 + 4.0), s5 = h1(seed * 9.4 + 5.0);
  bool store = P.x > 1.5;
  vec3 d = normalize(vec3(dot(D, T), dot(D, B), -dot(D, N)));
  d.z = max(d.z, 0.05);
  vec3 p0 = vec3((uv.x - 0.5) * W, uv.y * H, 0.0);
  float tall = step(1.9, H);
  float fl = mix(-0.85 - 0.15 * s2, -0.04, tall), ce = max(fl + (store ? 3.0 : 2.45), H + 0.12);
  float xl = -W * 0.5 - mix(0.3, 1.6, s1), xr = W * 0.5 + mix(0.3, 1.6, s2);
  float dep = (store ? mix(4.5, 9.0, s3) : mix(3.0, 5.0, s3)) * P.y;
  float tx = ((d.x > 0.0 ? xr : xl) - p0.x) / d.x;
  float ty = ((d.y > 0.0 ? ce : fl) - p0.y) / d.y;
  float tz = (dep - p0.z) / d.z;
  float t = min(min(abs(tx), abs(ty)), tz);
  vec3 h = p0 + d * t;
  int face = (t == tz) ? 0 : ((t == abs(ty)) ? (d.y > 0.0 ? 2 : 1) : 3);  // 0 뒷벽 1 바닥 2 천장 3 옆벽
  // 색: 한국 주거 = 흰/미색 벽지 + 노란 장판·강마루, 점포 = 회백 타일
  vec3 wallC = s4 < 0.45 ? vec3(0.78, 0.76, 0.72) : (s4 < 0.75 ? vec3(0.74, 0.69, 0.6) : (s4 < 0.88 ? vec3(0.62, 0.68, 0.66) : vec3(0.75, 0.66, 0.64)));
  vec3 floorC = store ? vec3(0.5, 0.5, 0.48) : (s5 < 0.5 ? vec3(0.66, 0.5, 0.26) : vec3(0.42, 0.29, 0.18));
  vec3 alb = face == 0 ? wallC : (face == 1 ? floorC : (face == 2 ? vec3(0.82) : wallC * 0.92));
  if (face == 0 || face == 3) alb *= 1.0 + 0.04 * sin((face == 0 ? h.x : h.z) * 38.0) * step(0.6, s4);  // 벽지 줄무늬
  // 가구 실루엣 2개 (창 쪽을 향한 면): 붙박이장/냉장고/선반 + 낮은 책상·소파
  for (int k = 0; k < 2; ++k) {
    float fk = float(k);
    float fz = dep * mix(0.92, 0.45, fk) - 0.05;
    float fx0 = mix(xl, xr, h1(seed + 11.0 + fk * 3.0) * 0.6), fw = mix(0.8, 2.2, h1(seed + 12.0 + fk));
    float fh = k == 0 ? mix(1.1, 2.1, h1(seed + 13.0)) : mix(0.45, 0.8, h1(seed + 14.0));
    if (store) fh = k == 0 ? mix(1.3, 1.9, h1(seed + 15.0)) : 0.95;   // 진열장 / 카운터
    float tf = (fz - p0.z) / d.z;
    vec3 hf = p0 + d * tf;
    if (tf > 0.0 && tf < t && hf.x > fx0 && hf.x < fx0 + fw && hf.y > fl && hf.y < fl + fh) {
      t = tf; h = hf; face = 4;
      float c = h1(seed + 16.0 + fk);
      alb = c < 0.35 ? vec3(0.32, 0.22, 0.14) : (c < 0.7 ? vec3(0.72, 0.71, 0.68) : vec3(0.1, 0.1, 0.11));
      if (store) {  // 진열 칸: 선반 띠 + 상품 색 점열
        float shelf = step(0.88, fract((hf.y - fl) * 2.2));
        float prod = h1(floor(hf.x * 7.0) + floor((hf.y - fl) * 2.2) * 13.0 + seed * 50.0);
        vec3 pc = 0.25 + 0.6 * vec3(h1(prod * 3.1), h1(prod * 5.3), h1(prod * 7.7));
        alb = shelf > 0.5 ? vec3(0.75) : mix(vec3(0.12), pc, step(0.25, prod));
      }
    }
  }
  // 조명: 창 채광(깊이 감쇠) + 실내등(점등 시드)
  vec3 day = skyIrradianceAvg(N) * 0.4 / (1.0 + h.z * 0.6);
  bool on = s1 * 0.7 + s5 * 0.3 < P.z;
  vec3 lampC = s2 < 0.6 ? vec3(0.95, 0.97, 1.0) : vec3(1.0, 0.82, 0.6);    // 주광색 LED 다수 + 전구색
  float lum = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));
  vec3 lamp = on ? lampC * lum * (store ? 0.12 : 0.06) : vec3(0.0);
  vec3 lampHere = lamp * (face == 2 ? 0.45 : 1.0) * mix(0.6, 1.0, smoothstep(dep, 0.0, abs(h.z - dep * 0.45) * 1.6));
  // 모서리 AO
  float e = 1.0;
  if (face != 4) {
    float ex = min(h.x - xl, xr - h.x), ey = min(h.y - fl, ce - h.y), ez = dep - h.z;
    float m = face == 0 ? min(ex, ey) : (face == 3 ? min(ez, ey) : min(ex, ez));
    e = mix(0.55, 1.0, smoothstep(0.0, 0.6, m));
  } else e = 0.8;
  vec3 col = alb * (day + lampHere) * e;
  // 천장 조명기구(발광)
  if (face == 2 && on) {
    vec2 q = vec2(h.x, h.z - dep * 0.45);
    float panel = store ? step(abs(fract(h.x * 0.5) - 0.5), 0.08) * step(abs(fract(h.z * 0.4) - 0.5), 0.3) : step(abs(q.x), 0.35) * step(abs(q.y), 0.35);
    col += lampC * lum * panel * 0.9;
  }
  // 창 쪽 막: 커튼 / 블라인드 / 시트지 (유리 바로 뒤 z=0.08)
  float tc = (0.08 - p0.z) / d.z;
  vec3 hc = p0 + d * tc;
  float cu = (hc.x / max(W, 0.1)) + 0.5, cv = hc.y / max(H, 0.1);
  vec3 lightBack = day * 1.4 + lamp * 0.8;
  float s6 = h1(seed * 2.1 + 6.0);
  if (!store && s6 < 0.4) {               // 커튼: 한쪽 또는 양쪽, 주름
    float cov = s6 < 0.2 ? step(cu, mix(0.25, 0.7, s3)) : step(cu, 0.22 + 0.15 * s2) + step(1.0 - 0.22 - 0.15 * s1, cu);
    vec3 cc = s2 < 0.5 ? vec3(0.8, 0.76, 0.66) : (s2 < 0.8 ? vec3(0.5, 0.56, 0.62) : vec3(0.62, 0.5, 0.48));
    col = mix(col, cc * lightBack * (0.85 + 0.15 * sin(hc.x * 28.0)), clamp(cov, 0.0, 1.0) * 0.96);
  } else if (!store && s6 < 0.62) {       // 롤 블라인드 내린 높이
    float cov = step(1.0 - mix(0.25, 0.95, s4), cv);
    col = mix(col, vec3(0.78, 0.76, 0.7) * lightBack * (0.92 + 0.08 * step(0.5, fract(hc.y * 12.0))), cov * 0.97);
  } else if (store && s6 < 0.3) {         // 점포 하부 시트지
    float cov = step(cv, mix(0.25, 0.5, s4));
    col = mix(col, (s2 < 0.5 ? vec3(0.85) : vec3(0.75, 0.15, 0.1)) * (day * 1.6 + lamp), cov);
  }
  frost = (!store && (H < 0.75 || s5 > 0.9)) ? 1.0 : 0.0;   // 욕실·주방 소창 = 불투명 유리
  if (frost > 0.5) col = wallC * (day * 1.1 + lamp * 0.6) * (0.9 + 0.1 * uv.y);
  return col;
}

void main() {
  vec4 M0 = texelFetch(uMatTex, ivec2(0, vMat), 0);
  vec4 M1 = texelFetch(uMatTex, ivec2(1, vMat), 0);
  vec4 M2 = texelFetch(uMatTex, ivec2(2, vMat), 0);
  vec4 M3 = texelFetch(uMatTex, ivec2(3, vMat), 0);
  vec4 M4 = texelFetch(uMatTex, ivec2(4, vMat), 0);
  vec3 albedo = M0.rgb;
  float rough = M0.a;
  float metal = M1.x;
  vec3 Ng = normalize(vNrm);
  if (!gl_FrontFacing) Ng = -Ng;
  vec3 n = Ng;
  float cav = 1.0;
  bool interior = M4.x > 0.5 && vAge >= 1.99;
  float roomSeed = floor((vAge - 2.0) * 1000.0 + 0.5) / 1000.0;

  // ── 재질 텍스처 (패턴 레이어 > 0)
  float layer = M1.z;
  if (layer > 0.5 && !interior) {
    vec2 uv = vUV / M3.xy;
    vec3 tc = vec3(uv, layer);
    vec4 ta = texture(uAlbArr, tc);
    vec4 tn = texture(uNrmArr, tc);
    float m = tn.a;
    albedo = mix(albedo, M2.rgb, m) * ta.rgb * 2.0;
    rough = mix(rough, M2.a, m) * ta.a * 2.0;
    metal *= (1.0 - m);
    cav = mix(1.0, tn.b, M3.z);
    // 코탄젠트 프레임 (정점 탄젠트 없이 화면 미분으로)
    vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);
    vec2 du1 = dFdx(vUV), du2 = dFdy(vUV);
    vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1);
    vec3 T = dp2p * du1.x + dp1p * du2.x;
    vec3 Bt = dp2p * du1.y + dp1p * du2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-20));
    vec2 nxy = (tn.rg * 2.0 - 1.0) * M1.w;
    n = normalize(T * inv * nxy.x + Bt * inv * nxy.y + Ng * sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
    if (dot(n, Ng) < 0.05) n = Ng;
  }
  // 근경 미세 입자(월드공간, 타일 반복과 무관) + 지면 대역 색조 편차
  {
    float dist = length(uCamPos - vPos);
    if (!interior && dist < 18.0 && rough > 0.4) {
      float g = vnoise(vPos * 37.0) * 0.6 + vnoise(vPos * 91.0) * 0.4;
      albedo *= mix(1.0, 0.9 + 0.2 * g, 1.0 - smoothstep(6.0, 18.0, dist));
    }
    if (Ng.y > 0.7 && !interior) albedo *= 0.9 + 0.2 * vnoise(vPos * vec3(0.11, 0.0, 0.11) + 3.7);
  }
  rough = clamp(rough, 0.06, 1.0);

  // ── 벽 하단 시멘트 띠 (담장·조적 벽 하단 0.2~0.45m: 기초 노출 + 미장) — 지오메트리 걸레받이가 없는 벽에도 적용
  if (!interior && M4.w > 0.5 && abs(Ng.y) < 0.3) {
    float bh = 0.22 + 0.2 * vnoise(vec3(floor(vPos.x * 0.25), 0.0, floor(vPos.z * 0.25)) * 1.7);
    float bm = 1.0 - smoothstep(bh - 0.004, bh + 0.004, vPos.y);
    albedo = mix(albedo, vec3(0.3, 0.29, 0.275) * (0.85 + 0.3 * vnoise(vPos * 6.0)), bm);
    rough = mix(rough, 0.92, bm);
    cav *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.012, abs(vPos.y - bh)));   // 띠 상단 이음 그늘
  }

  // ── 풍화: 저주파 얼룩 + 지면 근처 오염 + 수직면 빗물 자국
  float age = clamp(vAge, 0.0, 1.0);
  float w = interior ? 0.0 : M1.y * mix(0.3, 1.75, age);   // 건물 노후도 → 풍화 배율
  albedo *= mix(1.0, 0.86, w * 0.35);
  float nz = vnoise(vPos * 0.55) * 0.6 + vnoise(vPos * 2.3) * 0.4;
  albedo *= mix(1.0, 0.88 + 0.24 * nz, w);
  float vertical = 1.0 - abs(Ng.y);
  // 지면 접합부: 튀김 오염(0~0.35m 진하게) + 모세관 흡습띠(불규칙 상단)
  float splash = 1.0 - smoothstep(0.0, 0.35 + 0.25 * vnoise(vPos * vec3(1.7, 0.0, 1.7)), vPos.y);
  albedo *= mix(1.0, mix(0.78, 1.0, smoothstep(0.0, 1.4, vPos.y)), w * vertical);
  albedo *= 1.0 - 0.2 * splash * vertical * min(1.0, w * 1.5 + 0.25);
  rough = min(1.0, rough + 0.1 * splash * vertical);
  float streak = vnoise(vec3(vPos.x * 4.0 + vPos.z * 4.0, vPos.y * 0.18, vPos.z * 0.3 - vPos.x * 0.3));
  streak = smoothstep(0.55, 0.85, streak) * vertical * w;
  albedo *= 1.0 - 0.22 * streak;
  rough = min(1.0, rough + 0.1 * streak);
  // 수평면: 벽 밑 그늘진 지면의 먼지·이끼 (AO가 큰 곳에서 더 짙게 → 아래 ambient에서 처리)

  vec3 V = normalize(uCamPos - vPos);
  vec3 L = uSunDir;
  vec3 H = normalize(V + L);
  float NdL = max(dot(n, L), 0.0), NdV = max(dot(n, V), 1e-3), NdH = max(dot(n, H), 0.0), VdH = max(dot(V, H), 0.0);
  float NgL = dot(Ng, L);
  vec3 f0 = mix(vec3(0.04), albedo, metal);
  vec3 diffC = albedo * (1.0 - metal);
  float a = rough * rough;

  vec2 aoc = texture(uAO, gl_FragCoord.xy * uInvRes).rg;
  float sh = NgL > 0.0 ? shadowPCF(vPos, Ng, max(NgL, 0.0)) : 0.0;
  sh *= aoc.g;                                   // 화면공간 접촉 그림자
  sh *= cloudShadow(vPos);
  vec3 E = uSunColor * PI;
  vec3 F = F_Schlick(f0, VdH);
  vec3 spec = D_GGX(NdH, a) * V_Smith(NdV, NdL, a) * F;
  vec3 direct = (diffC * (1.0 - F) / PI + spec) * E * NdL * sh * mix(1.0, cav, 0.5);

  float ao = aoc.r * cav;
  if (Ng.y > 0.7) albedo *= mix(0.62, 1.0, smoothstep(0.25, 0.92, aoc.r));  // 벽 밑·구석 지면의 먼지·물때 퇴적
  else if (abs(Ng.y) < 0.3) albedo *= mix(0.8, 1.0, smoothstep(0.2, 0.85, aoc.r) + step(0.6, vPos.y));
  diffC = albedo * (1.0 - metal);
  vec3 R = reflect(-V, n);
  float horizon = clamp(1.0 + dot(R, Ng), 0.0, 1.0);
  vec2 ab = envBRDFApprox(rough, NdV);
  float specOcc = clamp(pow(NdV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
  vec3 envSpec = envRadiance(R, rough, vPos) * (f0 * ab.x + ab.y) * horizon * horizon * specOcc;
  // 간접광: 하늘 + 양지 지면 반사(아래 반구) + 맞은편 양지 입면 반사(태양 반대쪽 수직면)
  float sunUp = max(uSunDir.y, 0.0);
  vec3 sH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5);
  vec3 groundB = uSunColor * 0.2 * sunUp * 0.65 * clamp(0.5 - 0.5 * n.y, 0.0, 1.0);
  vec3 facadeB = uSunColor * 0.3 * length(uSunDir.xz) * 0.3 * clamp(-dot(n, sH), 0.0, 1.0) * (1.0 - abs(n.y));
  vec3 skyB = skyIrradianceAvg(n);
  vec3 ambient = diffC * (skyB + groundB + facadeB) * ao + envSpec * mix(0.55, 1.0, sh);

  vec3 col = direct + ambient + M0.rgb * M3.w;   // M3.w = 발광 세기 (신호등 등)

  // ── 유리 뒤 실내
  if (interior) {
    vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);
    vec2 du1 = dFdx(vUV), du2 = dFdy(vUV);
    float det = du1.x * du2.y - du2.x * du1.y;
    vec3 dpdu = (dp1 * du2.y - dp2 * du1.y) / det, dpdv = (dp2 * du1.x - dp1 * du2.x) / det;
    float Wp = clamp(length(dpdu), 0.3, 12.0), Hp = clamp(length(dpdv), 0.3, 6.0);
    vec3 Tt = normalize(dpdu - Ng * dot(dpdu, Ng)), Bb = normalize(cross(Ng, Tt));
    if (dot(Bb, vec3(0.0, 1.0, 0.0)) < 0.0) Bb = -Bb;
    float frost;
    vec3 inside = interiorRad(clamp(vUV, 0.0, 1.0), roomSeed, -V, Tt, Bb, Ng, Wp, Hp, M4, frost);
    float Fg = 0.06 + 0.94 * pow(1.0 - NdV, 5.0);
    vec3 tint = vec3(0.86, 0.92, 0.9);                       // 판유리 녹색 투과
    vec3 envG = envRadiance(reflect(-V, Ng), mix(0.03, 0.35, frost), vPos);
    float dirt = 0.06 + 0.08 * h1(roomSeed * 31.0);                          // 유리 오염 산란
    col = inside * tint * (1.0 - Fg) * (1.0 - dirt) + envG * Fg * specOcc + skyIrradianceAvg(Ng) * dirt * 0.35 + spec * E * NdL * sh;
  }
  col = aerial(col, uCamPos, vPos);
  if (uDebug == 1) col = vec3(aoc.r) * 0.5; else if (uDebug == 2) col = vec3(aoc.g) * 3.0;
  col = min(col, vec3(2000.0));
  if (any(isnan(col))) col = vec3(0.0);
  oCol = vec4(col * uOutScale, 1.0);
}
)";

// ───────── 풀스크린 공용 VS ─────────
static const char* kFullVS = R"(
out vec2 vUV;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUV = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
)";

// ───────── 하늘 (depth == 1 영역) ─────────
static const char* kSkyFS = R"(
in vec2 vUV;
uniform mat4 uInvVP;
uniform float uOutScale;
out vec4 oCol;
void main() {
  vec4 p = uInvVP * vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec3 d = normalize(p.xyz / p.w - (uInvVP * vec4(vUV * 2.0 - 1.0, -1.0, 1.0)).xyz / (uInvVP * vec4(vUV * 2.0 - 1.0, -1.0, 1.0)).w);
  vec3 c = skyRadiance(d);
  float mu = dot(d, uSunDir);
  c += uSunColor * 60.0 * smoothstep(0.99996, 0.99999, mu);
  vec3 ro = (uInvVP * vec4(vUV * 2.0 - 1.0, -1.0, 1.0)).xyz / (uInvVP * vec4(vUV * 2.0 - 1.0, -1.0, 1.0)).w;
  vec4 cl = cloudLayer(ro, d);
  c = mix(c, cl.rgb, cl.a);
  // 지평선 뭉게구름(적운·적란운 탑): 방위각-고도 공간의 실루엣 + 뭉게 경계 + 상부 볕
  if (uCloudCover > 0.0 && d.y > -0.02) {
    float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0));
    float prof = 0.035 + 0.24 * pow(cfbm(vec2(az * 1.7 + 4.0, 0.5), 4), 2.6) * smoothstep(0.25, 0.75, cnoise(vec2(az * 0.9 + 1.3, 2.0)));
    float puff = cfbm(vec2(az * 26.0, el * 26.0) + 7.0, 5);
    float edge = prof + (puff - 0.5) * 0.06 - el;
    float dens = smoothstep(0.0, 0.025, edge) * smoothstep(-0.03, 0.02, el);
    if (dens > 0.0) {
      float top = 1.0 - smoothstep(0.0, prof * 0.8 + 0.02, edge);          // 윗부분일수록 1
      vec3 sunSide = normalize(vec3(uSunDir.x, 0.0, uSunDir.z));
      float facing = 0.5 + 0.5 * dot(normalize(vec3(d.x, 0.0, d.z)), sunSide);
      vec3 shade = uSkyZenith * 1.1 + vec3(0.36, 0.40, 0.48);
      vec3 lite = uSunColor * 0.55 + vec3(0.7, 0.7, 0.72);
      vec3 cc = mix(shade, lite, clamp(top * 0.75 + facing * 0.35 + (puff - 0.5) * 0.6, 0.0, 1.0));
      cc = mix(uSkyHorizon * 1.1, cc, smoothstep(0.0, 0.06, el) * 0.7 + 0.3);
      c = mix(c, cc, dens);
    }
  }
  oCol = vec4(c * uOutScale, 1.0);
}
)";

// ───────── SSAO (반해상도, 깊이 재구성) ─────────
static const char* kSSAOFS = R"(
in vec2 vUV;
uniform sampler2D uDepth;
uniform vec4 uProj;       // P00, P11, near, far
uniform vec2 uTexel;      // 깊이 텍셀
uniform float uRadius;
uniform vec3 uSunV;       // 뷰 공간 태양 방향
out vec4 oCol;
float linZ(float d) { float n = uProj.z, f = uProj.w; float z = d * 2.0 - 1.0; return 2.0 * n * f / (f + n - z * (f - n)); }
vec3 viewPos(vec2 uv) {
  float z = linZ(texture(uDepth, uv).r);
  return vec3((uv.x * 2.0 - 1.0) * z / uProj.x, (uv.y * 2.0 - 1.0) * z / uProj.y, -z);
}
vec2 toUV(vec3 v) { return vec2(v.x * uProj.x / -v.z, v.y * uProj.y / -v.z) * 0.5 + 0.5; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// 반구 샘플 차폐 (반경 rad, 샘플 수 n)
float occlusion(vec3 P, vec3 N, float rad, int n, float rot) {
  vec3 T = normalize(abs(N.y) < 0.99 ? cross(N, vec3(0, 1, 0)) : cross(N, vec3(1, 0, 0)));
  vec3 Bt = cross(N, T);
  float occ = 0.0, cnt = 0.0;
  for (int i = 0; i < 16; ++i) {
    if (i >= n) break;
    float t = (float(i) + 0.5) / float(n);
    float ang = rot + float(i) * 2.3999632;
    float r = sqrt(t);
    vec3 dir = normalize(T * cos(ang) * r + Bt * sin(ang) * r + N * sqrt(max(0.0, 1.0 - t)));
    vec3 S3 = P + dir * rad * mix(0.2, 1.0, t * t);
    vec2 suv = toUV(S3);
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    float sz = -linZ(texture(uDepth, suv).r);
    float range = smoothstep(0.0, 1.0, rad / abs(P.z - sz));
    occ += (sz >= S3.z + 0.02 * rad ? 1.0 : 0.0) * range; cnt += 1.0;
  }
  return 1.0 - occ / max(cnt, 1.0);
}
void main() {
  float d = texture(uDepth, vUV).r;
  if (d >= 1.0) { oCol = vec4(1.0); return; }
  vec3 P = viewPos(vUV);
  vec3 px = viewPos(vUV + vec2(uTexel.x, 0.0)), nx = viewPos(vUV - vec2(uTexel.x, 0.0));
  vec3 py = viewPos(vUV + vec2(0.0, uTexel.y)), ny = viewPos(vUV - vec2(0.0, uTexel.y));
  vec3 dx = abs(px.z - P.z) < abs(nx.z - P.z) ? px - P : P - nx;
  vec3 dy = abs(py.z - P.z) < abs(ny.z - P.z) ? py - P : P - ny;
  vec3 N = normalize(cross(dx, dy));
  float rot = ign(gl_FragCoord.xy) * 6.2831853;
  // 2단 AO: 공간 규모(거리 비례) × 접촉 규모(고정 0.3m — 벽-지면, 창대 밑, 기단 이음)
  float big = occlusion(P, N, uRadius * clamp(-P.z / 25.0, 0.6, 6.0), 12, rot);
  float small = -P.z < 45.0 ? occlusion(P, N, 0.3, 8, rot + 1.3) : 1.0;
  small = mix(small, 1.0, smoothstep(25.0, 45.0, -P.z));
  float ao = pow(clamp(big, 0.0, 1.0), 1.5) * pow(clamp(small, 0.0, 1.0), 1.8);
  // 접촉 그림자: 태양 방향 화면공간 레이마칭 (그림자맵 해상도 이하의 문턱·배관·창틀 그림자)
  float cs = 1.0;
  if (uSunV.z < 0.98 && -P.z < 60.0) {
    float len = mix(0.35, 1.2, clamp(-P.z / 60.0, 0.0, 1.0));
    vec3 o = P + N * 0.02 * (-P.z / 10.0 + 1.0);
    float jit = ign(gl_FragCoord.xy + 17.0);
    for (int i = 0; i < 14; ++i) {
      float t = (float(i) + jit) / 14.0;
      vec3 Q = o + uSunV * len * t;
      vec2 quv = toUV(Q);
      if (quv.x < 0.0 || quv.x > 1.0 || quv.y < 0.0 || quv.y > 1.0) break;
      float sz = -linZ(texture(uDepth, quv).r);
      float dz = sz - Q.z;                          // >0 이면 깊이버퍼 표면이 광선보다 카메라 쪽
      float thick = 0.25 + 0.02 * -Q.z;
      if (dz > 0.015 * (1.0 + -Q.z * 0.05) && dz < thick) { cs = 0.6 * t * t; break; }
    }
    cs = mix(cs, 1.0, smoothstep(40.0, 60.0, -P.z));
  }
  oCol = vec4(clamp(ao, 0.0, 1.0), cs, 0.0, 1.0);
}
)";

static const char* kAOBlurFS = R"(
in vec2 vUV;
uniform sampler2D uAO;
uniform sampler2D uDepth;
uniform vec2 uTexel;
uniform vec4 uProj;
out vec4 oCol;
float linZ(float d) { float n = uProj.z, f = uProj.w; float z = d * 2.0 - 1.0; return 2.0 * n * f / (f + n - z * (f - n)); }
void main() {
  float z0 = linZ(texture(uDepth, vUV).r);
  vec2 s = vec2(0.0); float wsum = 0.0;
  for (int y = -2; y <= 2; ++y)
    for (int x = -2; x <= 2; ++x) {
      vec2 uv = vUV + vec2(float(x), float(y)) * uTexel;
      float z = linZ(texture(uDepth, uv).r);
      float w = exp(-abs(z - z0) / (0.02 * z0 + 0.05));
      s += texture(uAO, uv).rg * w; wsum += w;
    }
  oCol = vec4(s / max(wsum, 1e-4), 0.0, 1.0);
}
)";

// ───────── 피사계심도: 물리 CoC + 외곽 미세흐림(시선 유도) ─────────
static const char* kDoFFS = R"(
in vec2 vUV;
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform vec2 uRes;
uniform vec4 uProj;          // P00, P11, near, far
uniform vec4 uLens;          // focal mm, f-stop, sensor height mm, manual focus m (<0 = auto)
uniform vec4 uEdge;          // inner radius, outer radius, max edge CoC px, max depth CoC px
out vec4 oCol;
float linZ(float d) { float n = uProj.z, f = uProj.w; float z = d * 2.0 - 1.0; return 2.0 * n * f / (f + n - z * (f - n)); }
float focusDist() {
  if (uLens.w > 0.0) return uLens.w;
  float s = 0.0;
  s += linZ(texture(uDepth, vec2(0.5, 0.5)).r);
  s += linZ(texture(uDepth, vec2(0.47, 0.5)).r);
  s += linZ(texture(uDepth, vec2(0.53, 0.5)).r);
  s += linZ(texture(uDepth, vec2(0.5, 0.46)).r);
  s += linZ(texture(uDepth, vec2(0.5, 0.54)).r);
  return min(s / 5.0, 800.0);
}
float cocPx(vec2 uv, float S) {
  float D = linZ(texture(uDepth, uv).r) * 1000.0;  // mm
  float f = uLens.x, A = f / uLens.y; S *= 1000.0;
  float c = abs(A * f * (D - S) / (D * (S - f)));
  float px = c / uLens.z * uRes.y;
  float aspect = uRes.x / uRes.y;
  vec2 q = (uv - 0.5) * vec2(aspect, 1.0);
  float r = length(q) / (0.5 * sqrt(aspect * aspect + 1.0));
  float edge = smoothstep(uEdge.x, uEdge.y, r) * uEdge.z;
  return max(min(px, uEdge.w), edge);
}
void main() {
  float S = focusDist();
  float c0 = cocPx(vUV, S);
  vec3 center = texture(uColor, vUV).rgb;
  if (c0 < 0.5) { oCol = vec4(center, 1.0); return; }
  vec3 acc = center; float wsum = 1.0;
  const int N = 36;
  for (int i = 0; i < N; ++i) {
    float t = (float(i) + 0.5) / float(N);
    float r = sqrt(t) * c0;
    float a = float(i) * 2.3999632;
    vec2 uv = vUV + vec2(cos(a), sin(a)) * r / uRes;
    float cs = cocPx(uv, S);
    float w = clamp(cs - r + 1.0, 0.0, 1.0);    // 샘플의 착란원이 현재 픽셀을 덮을 때만 기여
    acc += texture(uColor, uv).rgb * w; wsum += w;
  }
  oCol = vec4(acc / wsum, 1.0);
}
)";

// ───────── 블룸 ─────────
static const char* kBrightFS = R"(
in vec2 vUV;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uThreshold;
out vec4 oCol;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUV + uTexel * vec2(-1, -1)).rgb; c += texture(uSrc, vUV + uTexel * vec2(1, -1)).rgb;
  c += texture(uSrc, vUV + uTexel * vec2(-1, 1)).rgb;  c += texture(uSrc, vUV + uTexel * vec2(1, 1)).rgb;
  c *= 0.25 * uExposure;
  float l = max(c.r, max(c.g, c.b));
  float k = max(l - uThreshold, 0.0) / max(l, 1e-4);
  oCol = vec4(c * k, 1.0);
}
)";
static const char* kDownFS = R"(
in vec2 vUV;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 oCol;
void main() {
  vec3 c = texture(uSrc, vUV).rgb * 0.25;
  c += texture(uSrc, vUV + uTexel * vec2(-1, -1)).rgb * 0.1875; c += texture(uSrc, vUV + uTexel * vec2(1, -1)).rgb * 0.1875;
  c += texture(uSrc, vUV + uTexel * vec2(-1, 1)).rgb * 0.1875;  c += texture(uSrc, vUV + uTexel * vec2(1, 1)).rgb * 0.1875;
  oCol = vec4(c, 1.0);
}
)";
static const char* kUpFS = R"(
in vec2 vUV;
uniform sampler2D uSrc;
uniform vec2 uTexel;
out vec4 oCol;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUV + uTexel * vec2(-1, 0)).rgb; c += texture(uSrc, vUV + uTexel * vec2(1, 0)).rgb;
  c += texture(uSrc, vUV + uTexel * vec2(0, -1)).rgb; c += texture(uSrc, vUV + uTexel * vec2(0, 1)).rgb;
  c += texture(uSrc, vUV).rgb * 4.0;
  oCol = vec4(c / 8.0, 1.0);
}
)";

// ───────── 최종 합성: 노출 → ACES → 렌즈(비네팅, 색수차) → 그레인 → sRGB ─────────
static const char* kCompositeFS = R"(
in vec2 vUV;
uniform sampler2D uColor;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uInScale;
uniform float uTime;
uniform vec4 uLensFx;  // vignette, chromatic aberration px, grain, -
uniform vec4 uGrade;   // saturation, contrast, vibrance, lift
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
out vec4 oCol;
vec3 aces(vec3 x) {
  // ACES fitted (Hill): RRT+ODT 근사
  const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  vec3 v = i * x;
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return clamp(o * (a / b), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 q = vUV - 0.5;
  float r2 = dot(q * vec2(uRes.x / uRes.y, 1.0), q * vec2(uRes.x / uRes.y, 1.0));
  vec2 ca = q * (r2 * 2.2) * uLensFx.y / uRes * 2.0;   // 중심부 무색수차, 외곽으로 r² 증가 (가는 차선 무지개 번짐 방지)
  vec3 c;
  c.r = texture(uColor, vUV + ca).r;
  c.g = texture(uColor, vUV).g;
  c.b = texture(uColor, vUV - ca).b;
  c *= uInScale;
  c += texture(uBloom, vUV).rgb * uBloomStrength / max(uExposure, 1e-4);
  c *= uExposure;
  // 자연 비네팅(cos^4 근사)
  float vig = pow(1.0 / (1.0 + r2 * uLensFx.x), 2.0);
  c *= vig;
  c = aces(c);
  c = toSRGB(c);
  // 애니 배경풍 그레이딩: 채도·바이브런스·대비 + 스플릿 토닝 (디테일은 그대로, 색만)
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float satNow = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, uGrade.x * (1.0 + uGrade.z * (1.0 - satNow)));
  c = (c - 0.5) * uGrade.y + 0.5 + uGrade.w;
  c += uShadowTint * pow(1.0 - l, 2.0) + uHighTint * l * l;
  float g = hash(vUV * uRes + fract(uTime) * 91.7) - 0.5;
  c += g * uLensFx.z * (1.0 - c * 0.6);
  oCol = vec4(clamp(c, 0.0, 1.0), 1.0);
}
)";

}}  // namespace se::glsl
