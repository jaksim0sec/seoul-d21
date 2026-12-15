#include "engine/gfx/texgen.h"
#include <fstream>
#include <iostream>
#include <vector>
using namespace se;
int main(int argc,char**argv){if(argc!=2)return 2;std::string p=argv[1];std::ofstream out(p+"/patterns.bin",std::ios::binary),meta(p+"/patterns.json");const int N=512;std::vector<uint8_t>a(N*N*4),n(N*N*4);meta<<"{\"size\":"<<N<<",\"patterns\":[";int i=0;for(auto& pat:TexGen::patterns()){TexGen::generate(i,N,0x5E0u,a.data(),n.data());out.write((char*)a.data(),a.size());out.write((char*)n.data(),n.size());if(i++)meta<<",";meta<<"{\"name\":\""<<pat.name<<"\",\"tile\":["<<pat.tileU<<","<<pat.tileV<<"]}";}meta<<"]}";std::cout<<i<<" original 512px pattern pairs\n";}
