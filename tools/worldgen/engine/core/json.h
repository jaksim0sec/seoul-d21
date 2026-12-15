// SeoulEngine - compact JSON DOM (read + write). 외부 의존 없이 웹/APK 공통.
#pragma once
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace se {

class Json {
 public:
  enum Type { Null, Bool, Number, String, Array, Object };
  Json() = default;
  Json(double v) : type_(Number), num_(v) {}
  Json(int v) : type_(Number), num_(v) {}
  Json(bool v) : type_(Bool), b_(v) {}
  Json(const char* s) : type_(String), str_(s) {}
  Json(std::string s) : type_(String), str_(std::move(s)) {}
  static Json array() { Json j; j.type_ = Array; return j; }
  static Json object() { Json j; j.type_ = Object; return j; }

  static Json parse(const std::string& text, std::string* err = nullptr);
  std::string dump(int indent = -1) const;

  Type type() const { return type_; }
  bool isNull() const { return type_ == Null; }
  bool isArray() const { return type_ == Array; }
  bool isObject() const { return type_ == Object; }
  bool isNumber() const { return type_ == Number; }
  bool isString() const { return type_ == String; }

  double num(double def = 0) const { return type_ == Number ? num_ : def; }
  float f(float def = 0) const { return (float)num(def); }
  int i(int def = 0) const { return type_ == Number ? (int)num_ : def; }
  bool boolean(bool def = false) const { return type_ == Bool ? b_ : def; }
  const std::string& str() const { return str_; }

  size_t size() const { return type_ == Array ? arr_.size() : (type_ == Object ? obj_.size() : 0); }
  const Json& operator[](size_t idx) const;
  const Json& operator[](int idx) const { return (*this)[(size_t)idx]; }
  const Json& operator[](const std::string& key) const;
  const Json& operator[](const char* key) const { return (*this)[std::string(key)]; }
  bool has(const std::string& key) const { return type_ == Object && obj_.count(key) > 0; }
  const std::map<std::string, Json>& items() const { return obj_; }
  const std::vector<Json>& elements() const { return arr_; }

  void push(Json v) { if (type_ != Array) { *this = array(); } arr_.push_back(std::move(v)); }
  void set(const std::string& k, Json v) { if (type_ != Object) { *this = object(); } obj_[k] = std::move(v); }

 private:
  Type type_ = Null;
  double num_ = 0;
  bool b_ = false;
  std::string str_;
  std::vector<Json> arr_;
  std::map<std::string, Json> obj_;
  void dumpTo(std::string& out, int indent, int depth) const;
  friend struct JsonParser;
};

}  // namespace se
