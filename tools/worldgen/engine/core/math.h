// SeoulEngine - minimal linear algebra (column-major, GL convention)
#pragma once
#include <cmath>
#include <cstdint>
#include <algorithm>

namespace se {

constexpr float kPi = 3.14159265358979f;
inline float radians(float d) { return d * kPi / 180.f; }
inline float clampf(float v, float a, float b) { return v < a ? a : (v > b ? b : v); }
inline float lerpf(float a, float b, float t) { return a + (b - a) * t; }
inline float smoothstepf(float a, float b, float x) { float t = clampf((x - a) / (b - a), 0.f, 1.f); return t * t * (3.f - 2.f * t); }

struct vec2 { float x = 0, y = 0;
  vec2() = default; vec2(float a, float b) : x(a), y(b) {}
  vec2 operator+(vec2 o) const { return {x + o.x, y + o.y}; }
  vec2 operator-(vec2 o) const { return {x - o.x, y - o.y}; }
  vec2 operator*(float s) const { return {x * s, y * s}; }
};

struct vec3 { float x = 0, y = 0, z = 0;
  vec3() = default; vec3(float a, float b, float c) : x(a), y(b), z(c) {}
  explicit vec3(float s) : x(s), y(s), z(s) {}
  vec3 operator+(vec3 o) const { return {x + o.x, y + o.y, z + o.z}; }
  vec3 operator-(vec3 o) const { return {x - o.x, y - o.y, z - o.z}; }
  vec3 operator-() const { return {-x, -y, -z}; }
  vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
  vec3 operator*(vec3 o) const { return {x * o.x, y * o.y, z * o.z}; }
  vec3 operator/(float s) const { return {x / s, y / s, z / s}; }
  vec3& operator+=(vec3 o) { x += o.x; y += o.y; z += o.z; return *this; }
  float operator[](int i) const { return (&x)[i]; }
  float& operator[](int i) { return (&x)[i]; }
};
inline float dot(vec3 a, vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline vec3 cross(vec3 a, vec3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float length(vec3 a) { return std::sqrt(dot(a, a)); }
inline vec3 normalize(vec3 a) { float l = length(a); return l > 1e-12f ? a / l : vec3(0, 1, 0); }
inline vec3 vmin(vec3 a, vec3 b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
inline vec3 vmax(vec3 a, vec3 b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }

struct vec4 { float x = 0, y = 0, z = 0, w = 0;
  vec4() = default; vec4(float a, float b, float c, float d) : x(a), y(b), z(c), w(d) {}
  vec4(vec3 v, float d) : x(v.x), y(v.y), z(v.z), w(d) {}
};

struct mat4 {
  float m[16];  // column-major
  mat4() { for (int i = 0; i < 16; ++i) m[i] = (i % 5 == 0) ? 1.f : 0.f; }
  float& operator()(int r, int c) { return m[c * 4 + r]; }
  float operator()(int r, int c) const { return m[c * 4 + r]; }
  mat4 operator*(const mat4& b) const {
    mat4 r;
    for (int c = 0; c < 4; ++c)
      for (int row = 0; row < 4; ++row) {
        float s = 0;
        for (int k = 0; k < 4; ++k) s += (*this)(row, k) * b(k, c);
        r(row, c) = s;
      }
    return r;
  }
  vec4 operator*(vec4 v) const {
    return { (*this)(0,0)*v.x + (*this)(0,1)*v.y + (*this)(0,2)*v.z + (*this)(0,3)*v.w,
             (*this)(1,0)*v.x + (*this)(1,1)*v.y + (*this)(1,2)*v.z + (*this)(1,3)*v.w,
             (*this)(2,0)*v.x + (*this)(2,1)*v.y + (*this)(2,2)*v.z + (*this)(2,3)*v.w,
             (*this)(3,0)*v.x + (*this)(3,1)*v.y + (*this)(3,2)*v.z + (*this)(3,3)*v.w };
  }
};

inline mat4 perspective(float fovy, float aspect, float zn, float zf) {
  mat4 r; float f = 1.f / std::tan(fovy * 0.5f);
  for (float& v : r.m) v = 0;
  r(0,0) = f / aspect; r(1,1) = f; r(2,2) = (zf + zn) / (zn - zf); r(2,3) = 2.f * zf * zn / (zn - zf); r(3,2) = -1.f;
  return r;
}
inline mat4 ortho(float l, float rr, float b, float t, float zn, float zf) {
  mat4 r;
  r(0,0) = 2.f / (rr - l); r(1,1) = 2.f / (t - b); r(2,2) = -2.f / (zf - zn);
  r(0,3) = -(rr + l) / (rr - l); r(1,3) = -(t + b) / (t - b); r(2,3) = -(zf + zn) / (zf - zn);
  return r;
}
inline mat4 lookAt(vec3 eye, vec3 at, vec3 up) {
  vec3 f = normalize(at - eye), s = normalize(cross(f, up)), u = cross(s, f);
  mat4 r;
  r(0,0) = s.x; r(0,1) = s.y; r(0,2) = s.z; r(0,3) = -dot(s, eye);
  r(1,0) = u.x; r(1,1) = u.y; r(1,2) = u.z; r(1,3) = -dot(u, eye);
  r(2,0) = -f.x; r(2,1) = -f.y; r(2,2) = -f.z; r(2,3) = dot(f, eye);
  return r;
}
inline mat4 inverse(const mat4& a) {
  const float* m = a.m; float inv[16];
  inv[0] = m[5]*m[10]*m[15]-m[5]*m[11]*m[14]-m[9]*m[6]*m[15]+m[9]*m[7]*m[14]+m[13]*m[6]*m[11]-m[13]*m[7]*m[10];
  inv[4] = -m[4]*m[10]*m[15]+m[4]*m[11]*m[14]+m[8]*m[6]*m[15]-m[8]*m[7]*m[14]-m[12]*m[6]*m[11]+m[12]*m[7]*m[10];
  inv[8] = m[4]*m[9]*m[15]-m[4]*m[11]*m[13]-m[8]*m[5]*m[15]+m[8]*m[7]*m[13]+m[12]*m[5]*m[11]-m[12]*m[7]*m[9];
  inv[12] = -m[4]*m[9]*m[14]+m[4]*m[10]*m[13]+m[8]*m[5]*m[14]-m[8]*m[6]*m[13]-m[12]*m[5]*m[10]+m[12]*m[6]*m[9];
  inv[1] = -m[1]*m[10]*m[15]+m[1]*m[11]*m[14]+m[9]*m[2]*m[15]-m[9]*m[3]*m[14]-m[13]*m[2]*m[11]+m[13]*m[3]*m[10];
  inv[5] = m[0]*m[10]*m[15]-m[0]*m[11]*m[14]-m[8]*m[2]*m[15]+m[8]*m[3]*m[14]+m[12]*m[2]*m[11]-m[12]*m[3]*m[10];
  inv[9] = -m[0]*m[9]*m[15]+m[0]*m[11]*m[13]+m[8]*m[1]*m[15]-m[8]*m[3]*m[13]-m[12]*m[1]*m[11]+m[12]*m[3]*m[9];
  inv[13] = m[0]*m[9]*m[14]-m[0]*m[10]*m[13]-m[8]*m[1]*m[14]+m[8]*m[2]*m[13]+m[12]*m[1]*m[10]-m[12]*m[2]*m[9];
  inv[2] = m[1]*m[6]*m[15]-m[1]*m[7]*m[14]-m[5]*m[2]*m[15]+m[5]*m[3]*m[14]+m[13]*m[2]*m[7]-m[13]*m[3]*m[6];
  inv[6] = -m[0]*m[6]*m[15]+m[0]*m[7]*m[14]+m[4]*m[2]*m[15]-m[4]*m[3]*m[14]-m[12]*m[2]*m[7]+m[12]*m[3]*m[6];
  inv[10] = m[0]*m[5]*m[15]-m[0]*m[7]*m[13]-m[4]*m[1]*m[15]+m[4]*m[3]*m[13]+m[12]*m[1]*m[7]-m[12]*m[3]*m[5];
  inv[14] = -m[0]*m[5]*m[14]+m[0]*m[6]*m[13]+m[4]*m[1]*m[14]-m[4]*m[2]*m[13]-m[12]*m[1]*m[6]+m[12]*m[2]*m[5];
  inv[3] = -m[1]*m[6]*m[11]+m[1]*m[7]*m[10]+m[5]*m[2]*m[11]-m[5]*m[3]*m[10]-m[9]*m[2]*m[7]+m[9]*m[3]*m[6];
  inv[7] = m[0]*m[6]*m[11]-m[0]*m[7]*m[10]-m[4]*m[2]*m[11]+m[4]*m[3]*m[10]+m[8]*m[2]*m[7]-m[8]*m[3]*m[6];
  inv[11] = -m[0]*m[5]*m[11]+m[0]*m[7]*m[9]+m[4]*m[1]*m[11]-m[4]*m[3]*m[9]-m[8]*m[1]*m[7]+m[8]*m[3]*m[5];
  inv[15] = m[0]*m[5]*m[10]-m[0]*m[6]*m[9]-m[4]*m[1]*m[10]+m[4]*m[2]*m[9]+m[8]*m[1]*m[6]-m[8]*m[2]*m[5];
  float det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
  mat4 r; if (std::fabs(det) < 1e-20f) return r;
  det = 1.f / det; for (int i = 0; i < 16; ++i) r.m[i] = inv[i] * det;
  return r;
}

// Deterministic PCG32 - 같은 시드 → 같은 도시. 데이터 재현성의 근간.
struct Rng {
  uint64_t state, inc;
  explicit Rng(uint64_t seed, uint64_t seq = 54u) : state(0), inc((seq << 1u) | 1u) { next(); state += seed; next(); }
  uint32_t next() {
    uint64_t old = state; state = old * 6364136223846793005ULL + inc;
    uint32_t xs = (uint32_t)(((old >> 18u) ^ old) >> 27u), rot = (uint32_t)(old >> 59u);
    return (xs >> rot) | (xs << ((-rot) & 31));
  }
  float uni() { return (next() >> 8) * (1.f / 16777216.f); }
  float range(float a, float b) { return a + (b - a) * uni(); }
  int irange(int a, int b) { return a + (int)(uni() * (float)(b - a + 1) * 0.99999f); }
  bool chance(float p) { return uni() < p; }
};
inline uint64_t hash64(uint64_t x) { x ^= x >> 33; x *= 0xff51afd7ed558ccdULL; x ^= x >> 33; x *= 0xc4ceb9fe1a85ec53ULL; x ^= x >> 33; return x; }

}  // namespace se
