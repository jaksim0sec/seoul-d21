#include "json.h"
#include <cstdio>
#include <cstdlib>
#include <cstring>

namespace se {

static const Json kNullJson;

const Json& Json::operator[](size_t idx) const {
  if (type_ != Array || idx >= arr_.size()) return kNullJson;
  return arr_[idx];
}
const Json& Json::operator[](const std::string& key) const {
  if (type_ != Object) return kNullJson;
  auto it = obj_.find(key);
  return it == obj_.end() ? kNullJson : it->second;
}

struct JsonParser {
  const char* p; const char* end; std::string err;
  void ws() { while (p < end && (*p == ' ' || *p == '\n' || *p == '\r' || *p == '\t')) ++p; }
  bool fail(const char* m) { if (err.empty()) err = m; return false; }
  bool parseString(std::string& out) {
    if (*p != '"') return fail("expected string");
    ++p;
    while (p < end && *p != '"') {
      if (*p == '\\') {
        ++p; if (p >= end) return fail("bad escape");
        char c = *p++;
        switch (c) {
          case 'n': out += '\n'; break; case 't': out += '\t'; break; case 'r': out += '\r'; break;
          case 'b': out += '\b'; break; case 'f': out += '\f'; break;
          case 'u': {
            if (end - p < 4) return fail("bad \\u");
            unsigned cp = (unsigned)strtoul(std::string(p, 4).c_str(), nullptr, 16); p += 4;
            if (cp < 0x80) out += (char)cp;
            else if (cp < 0x800) { out += (char)(0xC0 | (cp >> 6)); out += (char)(0x80 | (cp & 0x3F)); }
            else { out += (char)(0xE0 | (cp >> 12)); out += (char)(0x80 | ((cp >> 6) & 0x3F)); out += (char)(0x80 | (cp & 0x3F)); }
          } break;
          default: out += c;
        }
      } else out += *p++;
    }
    if (p >= end) return fail("unterminated string");
    ++p; return true;
  }
  bool parseValue(Json& v) {
    ws(); if (p >= end) return fail("unexpected end");
    char c = *p;
    if (c == '{') {
      ++p; v = Json::object(); ws();
      if (*p == '}') { ++p; return true; }
      while (true) {
        ws(); std::string k; if (!parseString(k)) return false;
        ws(); if (*p != ':') return fail("expected :"); ++p;
        Json child; if (!parseValue(child)) return false;
        v.obj_[k] = std::move(child);
        ws(); if (*p == ',') { ++p; continue; }
        if (*p == '}') { ++p; return true; }
        return fail("expected , or }");
      }
    }
    if (c == '[') {
      ++p; v = Json::array(); ws();
      if (*p == ']') { ++p; return true; }
      while (true) {
        Json child; if (!parseValue(child)) return false;
        v.arr_.push_back(std::move(child));
        ws(); if (*p == ',') { ++p; continue; }
        if (*p == ']') { ++p; return true; }
        return fail("expected , or ]");
      }
    }
    if (c == '"') { std::string s; if (!parseString(s)) return false; v = Json(std::move(s)); return true; }
    if (!strncmp(p, "true", 4)) { p += 4; v = Json(true); return true; }
    if (!strncmp(p, "false", 5)) { p += 5; v = Json(false); return true; }
    if (!strncmp(p, "null", 4)) { p += 4; v = Json(); return true; }
    char* e = nullptr; double d = strtod(p, &e);
    if (e == p) return fail("bad token");
    p = e; v = Json(d); return true;
  }
};

Json Json::parse(const std::string& text, std::string* err) {
  JsonParser ps{text.data(), text.data() + text.size(), {}};
  Json v;
  if (!ps.parseValue(v)) { if (err) *err = ps.err + " at offset " + std::to_string(ps.p - text.data()); return Json(); }
  return v;
}

static void escapeTo(std::string& out, const std::string& s) {
  out += '"';
  for (char c : s) {
    if (c == '"') out += "\\\""; else if (c == '\\') out += "\\\\"; else if (c == '\n') out += "\\n";
    else out += c;
  }
  out += '"';
}

void Json::dumpTo(std::string& out, int indent, int depth) const {
  auto nl = [&](int d) { if (indent >= 0) { out += '\n'; out.append((size_t)(d * indent), ' '); } };
  switch (type_) {
    case Null: out += "null"; break;
    case Bool: out += b_ ? "true" : "false"; break;
    case Number: { char buf[32]; snprintf(buf, sizeof buf, "%.17g", num_); out += buf; } break;
    case String: escapeTo(out, str_); break;
    case Array: {
      out += '[';
      bool flat = true; for (auto& e : arr_) if (e.type_ == Array || e.type_ == Object) flat = false;
      for (size_t k = 0; k < arr_.size(); ++k) {
        if (k) out += flat ? ", " : ",";
        if (!flat) nl(depth + 1);
        arr_[k].dumpTo(out, indent, depth + 1);
      }
      if (!flat && !arr_.empty()) nl(depth);
      out += ']';
    } break;
    case Object: {
      out += '{'; size_t k = 0;
      for (auto& kv : obj_) {
        if (k++) out += ',';
        nl(depth + 1); escapeTo(out, kv.first); out += indent >= 0 ? ": " : ":";
        kv.second.dumpTo(out, indent, depth + 1);
      }
      if (!obj_.empty()) nl(depth);
      out += '}';
    } break;
  }
}

std::string Json::dump(int indent) const { std::string s; dumpTo(s, indent, 0); return s; }

}  // namespace se
