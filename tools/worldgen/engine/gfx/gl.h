// SeoulEngine - GL 진입점. 타깃 API는 OpenGL ES 3.0 == WebGL2 공통 부분집합.
#pragma once
#if defined(__EMSCRIPTEN__)
  #include <GLES3/gl3.h>
#elif defined(__ANDROID__)
  #include <GLES3/gl3.h>
  #include <GLES2/gl2ext.h>
#else
  // headless/desktop 검증용: glad 로더 (GLES 3.0 프로파일)
  #include <glad/gles2.h>
#endif

#include <cstdio>
#define SE_LOG(...) do { std::fprintf(stderr, __VA_ARGS__); std::fputc('\n', stderr); } while (0)
