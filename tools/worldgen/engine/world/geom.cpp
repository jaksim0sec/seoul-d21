#include "geom.h"
#include <algorithm>
#include <cmath>

namespace se {

vec2 MeshBuilder::projectUV(vec3 p, vec3 n) {
  if (std::fabs(n.y) > 0.7f) return {p.x, p.z};
  vec3 t = normalize(cross(vec3(0, 1, 0), n));
  return {dot(p, t), p.y};
}

uint32_t MeshBuilder::vert(vec3 p, vec3 n, vec2 uv, int mat) {
  v.push_back({p.x, p.y, p.z, n.x, n.y, n.z, uv.x, uv.y, (float)mat, curAge});
  bounds.add(p);
  return (uint32_t)(v.size() - 1);
}

void MeshBuilder::quad(vec3 a, vec3 b, vec3 c, vec3 d, int mat) {
  if (mat < 0) return;
  vec3 n = normalize(cross(b - a, c - a));
  if (length(cross(b - a, c - a)) < 1e-9f) n = normalize(cross(c - a, d - a));
  uint32_t i0 = vert(a, n, projectUV(a, n), mat), i1 = vert(b, n, projectUV(b, n), mat);
  uint32_t i2 = vert(c, n, projectUV(c, n), mat), i3 = vert(d, n, projectUV(d, n), mat);
  idx.insert(idx.end(), {i0, i1, i2, i0, i2, i3});
}

void MeshBuilder::tri(vec3 a, vec3 b, vec3 c, int mat) {
  if (mat < 0) return;
  vec3 n = normalize(cross(b - a, c - a));
  uint32_t i0 = vert(a, n, projectUV(a, n), mat), i1 = vert(b, n, projectUV(b, n), mat), i2 = vert(c, n, projectUV(c, n), mat);
  idx.insert(idx.end(), {i0, i1, i2});
}

void MeshBuilder::box(vec3 lo, vec3 hi, const int m[6]) {
  vec3 p000 = lo, p111 = hi;
  vec3 p100(hi.x, lo.y, lo.z), p010(lo.x, hi.y, lo.z), p001(lo.x, lo.y, hi.z);
  vec3 p110(hi.x, hi.y, lo.z), p101(hi.x, lo.y, hi.z), p011(lo.x, hi.y, hi.z);
  quad(p100, p110, p111, p101, m[0]);  // +x
  quad(p001, p011, p010, p000, m[1]);  // -x
  quad(p010, p011, p111, p110, m[2]);  // +y
  quad(p000, p100, p101, p001, m[3]);  // -y
  quad(p001, p101, p111, p011, m[4]);  // +z
  quad(p100, p000, p010, p110, m[5]);  // -z
}

void MeshBuilder::box(vec3 lo, vec3 hi, int side, int top, int bottom) {
  int m[6] = {side, side, top, bottom, side, side};
  box(lo, hi, m);
}

void MeshBuilder::cylinder(vec3 b, float r, float h, int seg, int mat, int capMat) {
  uint32_t base = (uint32_t)v.size();
  for (int s = 0; s <= seg; ++s) {
    float a = 2.f * kPi * s / seg; vec3 n(std::cos(a), 0, std::sin(a));
    vec3 p0 = b + n * r, p1 = p0 + vec3(0, h, 0);
    vert(p0, n, {a * r, p0.y}, mat); vert(p1, n, {a * r, p1.y}, mat);
  }
  for (int s = 0; s < seg; ++s) {
    uint32_t i = base + s * 2;
    idx.insert(idx.end(), {i, i + 1, i + 3, i, i + 3, i + 2});
  }
  if (capMat >= 0) {
    uint32_t c = vert(b + vec3(0, h, 0), {0, 1, 0}, {b.x, b.z}, capMat);
    uint32_t first = (uint32_t)v.size();
    for (int s = 0; s <= seg; ++s) {
      float a = 2.f * kPi * s / seg; vec3 p = b + vec3(std::cos(a) * r, h, std::sin(a) * r);
      vert(p, {0, 1, 0}, {p.x, p.z}, capMat);
    }
    for (int s = 0; s < seg; ++s) idx.insert(idx.end(), {c, first + s + 1, first + s});
  }
}

void MeshBuilder::heightGrid(float x0, float z0, float x1, float z1, int nx, int nz,
                             const std::function<float(float, float)>& h, int mat, bool flip, bool swapUV) {
  uint32_t base = (uint32_t)v.size();
  float dx = (x1 - x0) / nx, dz = (z1 - z0) / nz, e = 0.02f;
  for (int j = 0; j <= nz; ++j)
    for (int i = 0; i <= nx; ++i) {
      float x = x0 + dx * i, z = z0 + dz * j;
      float y = h(x, z);
      vec3 n = normalize(vec3(h(x - e, z) - h(x + e, z), 2.f * e, h(x, z - e) - h(x, z + e)));
      if (flip) n = -n;
      vert({x, y, z}, n, swapUV ? vec2(z, x) : vec2(x, z), mat);
    }
  for (int j = 0; j < nz; ++j)
    for (int i = 0; i < nx; ++i) {
      uint32_t a = base + j * (nx + 1) + i, b = a + 1, c = a + (nx + 1), d = c + 1;
      if (!flip) idx.insert(idx.end(), {a, c, d, a, d, b});
      else idx.insert(idx.end(), {a, d, c, a, b, d});
    }
}

void MeshBuilder::quadFacing(vec3 a, vec3 b, vec3 c, vec3 d, vec3 out, int mat) {
  if (dot(cross(b - a, c - a), out) < 0) quad(d, c, b, a, mat); else quad(a, b, c, d, mat);
}

void MeshBuilder::beam(vec3 a, vec3 b, float w, float h, int mat) {
  vec3 ax = b - a; float L = length(ax);
  if (L < 1e-4f || mat < 0) return;
  ax = ax / L;
  vec3 side = std::fabs(ax.y) > 0.95f ? normalize(cross(ax, vec3(1, 0, 0))) : normalize(cross(ax, vec3(0, 1, 0)));
  vec3 up = cross(side, ax);
  vec3 s = side * (w * 0.5f), u = up * (h * 0.5f);
  vec3 c[8] = {a - s - u, a + s - u, a + s + u, a - s + u, b - s - u, b + s - u, b + s + u, b - s + u};
  vec3 mid = (a + b) * 0.5f;
  auto face = [&](int i, int j, int k, int l) {
    vec3 fc = (c[i] + c[j] + c[k] + c[l]) * 0.25f;
    quadFacing(c[i], c[j], c[k], c[l], fc - mid, mat);
  };
  face(0, 1, 2, 3); face(4, 5, 6, 7); face(0, 1, 5, 4); face(1, 2, 6, 5); face(2, 3, 7, 6); face(3, 0, 4, 7);
}

void MeshBuilder::blob(vec3 c, vec3 rad, uint32_t seed, int mat) {
  const float t = 1.618034f;
  std::vector<vec3> p = {{-1, t, 0}, {1, t, 0}, {-1, -t, 0}, {1, -t, 0}, {0, -1, t}, {0, 1, t}, {0, -1, -t}, {0, 1, -t}, {t, 0, -1}, {t, 0, 1}, {-t, 0, -1}, {-t, 0, 1}};
  std::vector<int> f = {0,11,5, 0,5,1, 0,1,7, 0,7,10, 0,10,11, 1,5,9, 5,11,4, 11,10,2, 10,7,6, 7,1,8,
                        3,9,4, 3,4,2, 3,2,6, 3,6,8, 3,8,9, 4,9,5, 2,4,11, 6,2,10, 8,6,7, 9,8,1};
  for (auto& v : p) v = normalize(v);
  // 1회 분할 (80면)
  std::vector<int> f2;
  auto midp = [&](int a, int b) { p.push_back(normalize((p[a] + p[b]) * 0.5f)); return (int)p.size() - 1; };
  for (size_t i = 0; i < f.size(); i += 3) {
    int a = f[i], b = f[i + 1], cc = f[i + 2];
    int ab = midp(a, b), bc = midp(b, cc), ca = midp(cc, a);
    f2.insert(f2.end(), {a, ab, ca, b, bc, ab, cc, ca, bc, ab, bc, ca});
  }
  Rng rng(seed);
  std::vector<float> k(p.size());
  for (size_t i = 0; i < p.size(); ++i) {
    vec3 q = p[i];
    // 위치 기반 해시 노이즈 → 중복 정점이 같은 변위를 갖도록
    float h = std::sin(q.x * 12.9f + seed * 0.01f) * std::sin(q.y * 9.7f + 1.3f) * std::sin(q.z * 11.3f + 2.1f);
    k[i] = 0.82f + 0.3f * (0.5f + 0.5f * h) + 0.06f * rng.uni();
  }
  uint32_t base = (uint32_t)v.size();
  for (size_t i = 0; i < p.size(); ++i) {
    vec3 q = p[i] * k[i];
    vec3 pos = c + vec3(q.x * rad.x, q.y * rad.y, q.z * rad.z);
    vec3 n = normalize(vec3(q.x / rad.x, q.y / rad.y, q.z / rad.z));
    vert(pos, n, {pos.x, pos.y}, mat);
  }
  for (size_t i = 0; i < f2.size(); i += 3) {
    vec3 A = p[f2[i]], B = p[f2[i + 1]], C = p[f2[i + 2]];
    if (dot(cross(B - A, C - A), A + B + C) > 0) idx.insert(idx.end(), {base + f2[i], base + f2[i + 1], base + f2[i + 2]});
    else idx.insert(idx.end(), {base + f2[i], base + f2[i + 2], base + f2[i + 1]});
  }
}

void MeshBuilder::sweep(const std::vector<vec2>& prof, bool profClosed, const std::vector<vec3>& path, bool pathClosed,
                        vec3 N, int mat, bool caps, vec3 sideHint) {
  const size_t P = path.size(), K = prof.size();
  if (P < 2 || K < 2 || mat < 0) return;
  N = normalize(N);
  std::vector<vec3> S(P);
  std::vector<float> scale(P, 1.f);
  vec3 centroid(0, 0, 0);
  for (auto& p : path) centroid += p;
  centroid = centroid / (float)P;
  auto segSide = [&](size_t a, size_t b) {
    vec3 t = path[b] - path[a];
    t = normalize(t - N * dot(t, N));
    return normalize(cross(t, N));
  };
  for (size_t i = 0; i < P; ++i) {
    bool hasPrev = pathClosed || i > 0, hasNext = pathClosed || i + 1 < P;
    size_t ip = (i + P - 1) % P, in = (i + 1) % P;
    vec3 sPrev = hasPrev ? segSide(ip, i) : vec3(0, 0, 0), sNext = hasNext ? segSide(i, in) : vec3(0, 0, 0);
    vec3 sv = normalize(sPrev + sNext);
    float c = dot(sv, hasNext ? sNext : sPrev);
    S[i] = sv; scale[i] = c > 0.2f ? 1.f / c : 5.f;
  }
  // 방향 정렬
  bool flip = false;
  if (pathClosed || length(sideHint) < 0.1f) flip = dot(S[0], path[0] - centroid) < 0;
  else flip = dot(S[0], sideHint) < 0;
  if (flip) for (auto& v : S) v = -v;
  std::vector<std::vector<vec3>> ring(P, std::vector<vec3>(K));
  for (size_t i = 0; i < P; ++i)
    for (size_t k = 0; k < K; ++k) ring[i][k] = path[i] + S[i] * (prof[k].x * scale[i]) + N * prof[k].y;
  size_t segs = pathClosed ? P : P - 1, edges = profClosed ? K : K - 1;
  for (size_t i = 0; i < segs; ++i) {
    size_t j = (i + 1) % P;
    vec3 sMid = normalize(S[i] + S[j]);
    for (size_t k = 0; k < edges; ++k) {
      size_t k2 = (k + 1) % K;
      vec2 e = prof[k2] - prof[k];
      vec3 out = sMid * e.y + N * (-e.x);  // (dy, -dx)
      quadFacing(ring[i][k], ring[i][k2], ring[j][k2], ring[j][k], out, mat);
    }
  }
  if (caps && !pathClosed) {
    vec3 t0 = normalize(path[0] - path[1]), t1 = normalize(path[P - 1] - path[P - 2]);
    for (size_t k = 1; k + 1 < K; ++k) {
      vec3 a = ring[0][0], b = ring[0][k], c = ring[0][k + 1];
      if (dot(cross(b - a, c - a), t0) < 0) tri(a, c, b, mat); else tri(a, b, c, mat);
      a = ring[P - 1][0]; b = ring[P - 1][k]; c = ring[P - 1][k + 1];
      if (dot(cross(b - a, c - a), t1) < 0) tri(a, c, b, mat); else tri(a, b, c, mat);
    }
  }
}

void MeshBuilder::frustum(vec3 b, float r0, float r1, float h, int seg, int mat, int capMat, float rot) {
  uint32_t base = (uint32_t)v.size();
  float slope = (r0 - r1) / h;
  for (int s = 0; s <= seg; ++s) {
    float a = rot + 2.f * kPi * s / seg;
    vec3 d(std::cos(a), 0, std::sin(a));
    vec3 n = normalize(vec3(d.x, slope, d.z));
    vec3 p0 = b + d * r0, p1 = b + d * r1 + vec3(0, h, 0);
    float u = (a - rot) * (r0 + r1) * 0.5f;
    vert(p0, n, {u, p0.y}, mat); vert(p1, n, {u, p1.y}, mat);
  }
  for (int s = 0; s < seg; ++s) { uint32_t i = base + s * 2; idx.insert(idx.end(), {i, i + 1, i + 3, i, i + 3, i + 2}); }
  if (capMat >= 0) {
    uint32_t c = vert(b + vec3(0, h, 0), {0, 1, 0}, {b.x, b.z}, capMat);
    uint32_t first = (uint32_t)v.size();
    for (int s = 0; s <= seg; ++s) {
      float a = rot + 2.f * kPi * s / seg; vec3 p = b + vec3(std::cos(a) * r1, h, std::sin(a) * r1);
      vert(p, {0, 1, 0}, {p.x, p.z}, capMat);
    }
    for (int s = 0; s < seg; ++s) idx.insert(idx.end(), {c, first + s + 1, first + s});
  }
}

void MeshBuilder::groundWithHoles(float x0, float z0, float x1, float z1, float y, const std::vector<vec4>& holes, int mat) {
  std::vector<float> xs{x0, x1}, zs{z0, z1};
  for (auto& h : holes) { xs.push_back(clampf(h.x, x0, x1)); xs.push_back(clampf(h.z, x0, x1)); zs.push_back(clampf(h.y, z0, z1)); zs.push_back(clampf(h.w, z0, z1)); }
  std::sort(xs.begin(), xs.end()); xs.erase(std::unique(xs.begin(), xs.end()), xs.end());
  std::sort(zs.begin(), zs.end()); zs.erase(std::unique(zs.begin(), zs.end()), zs.end());
  for (size_t j = 0; j + 1 < zs.size(); ++j)
    for (size_t i = 0; i + 1 < xs.size(); ++i) {
      float cx = 0.5f * (xs[i] + xs[i + 1]), cz = 0.5f * (zs[j] + zs[j + 1]);
      bool in = false;
      for (auto& h : holes) if (cx > h.x && cx < h.z && cz > h.y && cz < h.w) in = true;
      if (!in) quad({xs[i], y, zs[j]}, {xs[i], y, zs[j + 1]}, {xs[i + 1], y, zs[j + 1]}, {xs[i + 1], y, zs[j]}, mat);
    }
}

void MeshBuilder::append(const MeshBuilder& o) {
  uint32_t base = (uint32_t)v.size();
  v.insert(v.end(), o.v.begin(), o.v.end());
  for (uint32_t i : o.idx) idx.push_back(base + i);
  bounds.add(o.bounds.lo); bounds.add(o.bounds.hi);
}

}  // namespace se
