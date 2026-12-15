// SeoulEngine - 파일 접근 추상화.
// headless: 디스크 경로 / web: Emscripten --preload-file 가상 FS / android: AAssetManager 훅.
#pragma once
#include <functional>
#include <string>

namespace se {

using FileReader = std::function<bool(const std::string& path, std::string& out)>;

void setFileReader(FileReader reader);   // 플랫폼 레이어가 교체 (Android)
void setDataRoot(const std::string& root);
bool readFile(const std::string& relPath, std::string& out);
bool writeFile(const std::string& path, const std::string& data);

}  // namespace se
