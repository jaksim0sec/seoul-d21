#include "fs.h"
#include <cstdio>

namespace se {

static std::string g_root = "data/";

static bool stdioRead(const std::string& path, std::string& out) {
  FILE* f = fopen(path.c_str(), "rb");
  if (!f) return false;
  fseek(f, 0, SEEK_END); long n = ftell(f); fseek(f, 0, SEEK_SET);
  out.resize((size_t)n);
  size_t got = n > 0 ? fread(&out[0], 1, (size_t)n, f) : 0;
  fclose(f);
  return got == (size_t)n;
}

static FileReader g_reader = [](const std::string& rel, std::string& out) { return stdioRead(g_root + rel, out); };

void setFileReader(FileReader reader) { g_reader = std::move(reader); }
void setDataRoot(const std::string& root) {
  g_root = root;
  if (!g_root.empty() && g_root.back() != '/') g_root += '/';
}
bool readFile(const std::string& relPath, std::string& out) { return g_reader(relPath, out); }

bool writeFile(const std::string& path, const std::string& data) {
  FILE* f = fopen(path.c_str(), "wb");
  if (!f) return false;
  fwrite(data.data(), 1, data.size(), f);
  fclose(f);
  return true;
}

}  // namespace se
