// SeoulEngine - GPU 리소스 래퍼 (셰이더, 렌더타깃, 정적 메시)
#pragma once
#include <string>
#include <unordered_map>
#include <vector>
#include "../core/math.h"
#include "gl.h"

namespace se {

class Shader {
 public:
  bool build(const char* name, const char* vs, const char* fs);
  void use() const { glUseProgram(prog_); }
  GLint loc(const char* n);
  void set(const char* n, float v) { glUniform1f(loc(n), v); }
  void set(const char* n, int v) { glUniform1i(loc(n), v); }
  void set(const char* n, vec2 v) { glUniform2f(loc(n), v.x, v.y); }
  void set(const char* n, vec3 v) { glUniform3f(loc(n), v.x, v.y, v.z); }
  void set(const char* n, vec4 v) { glUniform4f(loc(n), v.x, v.y, v.z, v.w); }
  void set(const char* n, const mat4& m) { glUniformMatrix4fv(loc(n), 1, GL_FALSE, m.m); }
  GLuint id() const { return prog_; }
 private:
  GLuint prog_ = 0;
  std::string name_;
  std::unordered_map<std::string, GLint> cache_;
};

// 단일 컬러(+선택적 깊이) FBO
struct Target {
  GLuint fbo = 0, color = 0, depth = 0;
  int w = 0, h = 0;
  bool create(int w, int h, GLenum internalFmt, GLenum fmt, GLenum type, bool withDepthTex, bool linear = true);
  bool createDepthOnly(int w, int h, bool compare);
  void bind() const { glBindFramebuffer(GL_FRAMEBUFFER, fbo); glViewport(0, 0, w, h); }
  void destroy();
};

// 정적 월드 버텍스: pos(3) normal(3) uv(2, 미터 단위 월드 투영) mat(1)
struct Vertex { float px, py, pz, nx, ny, nz, u, v, mat, age; };  // age: 건물 노후도 0..1 → 풍화 배율

struct GpuMesh {
  GLuint vao = 0, vbo = 0, ibo = 0;
  GLsizei count = 0;
  void upload(const std::vector<Vertex>& v, const std::vector<uint32_t>& idx);
  void draw() const;
  void destroy();
};

// 풀스크린 삼각형
struct FullscreenTri {
  GLuint vao = 0;
  void init() { glGenVertexArrays(1, &vao); }
  void draw() const { glBindVertexArray(vao); glDrawArrays(GL_TRIANGLES, 0, 3); }
};

}  // namespace se
