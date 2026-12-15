#include "engine/world/builder.h"
#include "engine/core/fs.h"
#include <fstream>
#include <filesystem>
#include <set>
#include <stdexcept>
using namespace se;
static Json arr(std::initializer_list<double> values) { Json j=Json::array(); for(auto v:values) j.push(v); return j; }
static Json v3(vec3 v) {return arr({v.x,v.y,v.z});}
static Json read(const std::string& p) {std::ifstream f(p); if(!f) throw std::runtime_error(p); std::string s((std::istreambuf_iterator<char>(f)),{}); std::string e; auto j=Json::parse(s,&e); if(!e.empty()) throw std::runtime_error(e); return j;}
struct Exporter {
 std::ofstream bin; Json entities=Json::array(); std::string path; size_t offset=0;
 Exporter(std::string p):bin(p+"/raw.bin",std::ios::binary),path(p){}
 Json mesh(const MeshBuilder& m, const std::vector<std::pair<size_t,size_t>>& ranges, bool exclude,vec3 origin) {
   // expand indexed triangles; conversion stage deduplicates vertices and partitions material.
   size_t count=0, begin=offset; size_t range=0;
   for(size_t i=0;i<m.idx.size();i+=3){while(range<ranges.size() && i>=ranges[range].second) ++range; bool inside=range<ranges.size()&&i>=ranges[range].first&&i<ranges[range].second; if(inside==exclude)continue;
     for(int k=0;k<3;k++){Vertex v=m.v[m.idx[i+k]]; v.px-=origin.x;v.py-=origin.y;v.pz-=origin.z;bin.write((const char*)&v,sizeof(v));offset+=sizeof(v);count++;}
   }
   Json j=Json::object();j.set("offset",double(begin));j.set("count",double(count));return j;
 }
 Json entity(std::string id,std::string parent,std::string kind,vec3 local,vec3 world,std::string motion="static"){
  Json j=Json::object();j.set("id",id);if(!parent.empty())j.set("parentId",parent);j.set("kind",kind);j.set("motion",motion);j.set("position",v3(local));j.set("rotation",arr({0,0,0,1}));j.set("worldOrigin",v3(world));return j;
 }
 void add(Json j){entities.push(std::move(j));}
};
void CityBuilder::exportGame(SitePlan& plan,const std::string& dir,bool includeDistrict){
 std::filesystem::create_directories(dir); Exporter e(dir); auto& z=FacadeKit::meso(); z.gameExport=true;z.interior.assign(M.all().size(),0);for(size_t i=0;i<M.all().size();i++) if(M.all()[i].tex["interior"].isArray())z.interior[i]=1;
 z.plinth=M("plinth_mortar");z.meter=M("meter_box");z.conduit=M("pvc_grey");z.step=M("step_concrete");z.anchors.clear();z.anchorN.clear();
 auto root=e.entity("ikseon","","district",{},{});e.add(root);
 auto staticMesh=[&](std::string id,std::string kind,MeshBuilder& m,bool collision){auto j=e.entity(id,"ikseon",kind,{},{});j.set("base",e.mesh(m,{},true,{}));j.set("collision",collision);e.add(j);};
 // Actual site ground and original road geometry; preserve road identity before emitting triangles.
 MeshBuilder g; std::vector<vec4> holes;if(plan.raw["district"].isObject()){const auto& sw=plan.raw["district"]["subway"];float x=sw["center"][0].f(),z=sw["center"][1].f(),w=sw["width"].f(3.2f)*.5f,h=sw["length"].f(9.5f)*.5f;holes.emplace_back(x-w,z-h,x+w,z+h);} SitePlan only=plan;only.roads.clear();ground(only,g,holes);staticMesh("ikseon/ground","terrain",g,true);
 for(size_t i=0;i<plan.roads.size();++i){auto& r=plan.roads[i];if(r.kind=="marking")continue;MeshBuilder m;auto a=r.r;
 if(r.kind=="carriage")m.quad({a.x0,.012f,a.z0},{a.x0,.012f,a.z1},{a.x1,.012f,a.z1},{a.x1,.012f,a.z0},M("asphalt"));else {bool cut=false;for(auto h:holes)if(h.x<a.x1&&h.z>a.x0&&h.y<a.z1&&h.w>a.z0)cut=true;int mats[6]={M("curb_granite"),M("curb_granite"),cut?-1:M("sidewalk_block"),-1,M("curb_granite"),M("curb_granite")};m.box({a.x0,0,a.z0},{a.x1,.15f,a.z1},mats);if(cut)m.groundWithHoles(a.x0,a.z0,a.x1,a.z1,.15f,holes,M("sidewalk_block"));}staticMesh("ikseon/road/"+std::to_string(i),r.kind,m,true);}
 MeshBuilder mk;markings(plan,mk);staticMesh("ikseon/markings","markings",mk,false);
 // Pilot: two blocks along the original alley camera, plus their immediate street-facing neighbours.
 const std::set<int> chosen={38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,62,63,64,66,67,68,70,71,72,74,75,76};
 for(auto& lot:plan.lots){bool pilot=chosen.count(lot.id)!=0;z.gameExport=pilot;MeshBuilder m,d;detail_=&d;z.gameOpenings.clear();z.gameDoor=(lot.id==49);Rng ar(lot.seed^0xA6Eu);float age=lot.type=="hanok_urban"?ar.range(.6f,.92f):lot.type=="villa_dasedae"?ar.range(.45f,.75f):lot.type=="geunsaeng_lowrise"?ar.range(.55f,.9f):lot.type=="midrise_commercial"?ar.range(.35f,.6f):lot.type=="tower_office"?.15f:.95f;m.curAge=d.curAge=age;
 if(lot.type=="hanok_urban")hanok(lot,m);else if(lot.type=="villa_dasedae")villa(lot,m);else if(lot.type=="geunsaeng_lowrise")lowrise(lot,m,T["types"]["geunsaeng_lowrise"],"geunsaeng_lowrise");else if(lot.type=="midrise_commercial")lowrise(lot,m,T["types"]["midrise_commercial"],"midrise_commercial");else if(lot.type=="tower_office")tower(lot,m);else if(lot.type=="megablock_sanga")megablock(lot,m);
 const std::string id="ikseon/lot/"+std::to_string(lot.id);vec3 o((lot.r.x0+lot.r.x1)*.5f,0,(lot.r.z0+lot.r.z1)*.5f);auto j=e.entity(id,"ikseon","building",o,o);j.set("typology",lot.type);j.set("params",lot.params);j.set("sourceRect",arr({lot.r.x0,lot.r.z0,lot.r.x1,lot.r.z1}));
 std::vector<std::pair<size_t,size_t>> rb,rd;for(auto& a:z.gameOpenings){rb.emplace_back(a.begin,a.end);rd.emplace_back(a.detailBegin,a.detailEnd);}j.set("base",e.mesh(m,rb,true,o));j.set("detail",e.mesh(d,rd,true,o));j.set("collision",pilot);j.set("visualOnly",!pilot);e.add(j);
 if(!pilot)continue;
 int floors=std::max(1,lot.params["floors"].i(1));float gh=lot.params["groundHeight"].f(0),fh=lot.params["floorHeight"].f(0);if(gh<=0){fh=lot.params["height"].f(3)/floors;gh=fh;}
 for(int f=0;f<floors;f++){float y=f?gh+(f-1)*fh:0;auto fl=e.entity(id+"/floor/"+std::to_string(f),id,"floor",{0,y,0},o+vec3(0,y,0));fl.set("level",f);e.add(fl);}
 int n=0;for(auto& a:z.gameOpenings){int f=0;while(f+1<floors && a.pivot.y>=gh+f*fh-.05f)f++;float y=f?gh+(f-1)*fh:0;std::string fp=id+"/floor/"+std::to_string(f);vec3 fo=o+vec3(0,y,0);auto op=e.entity(id+"/opening/"+std::to_string(n++),fp,a.door?"door":"window",a.pivot-fo,a.pivot,a.movable?"kinematic":"static");op.set("width",a.width);op.set("height",a.height);op.set("right",v3(a.right));op.set("normal",v3(a.normal));op.set("material",a.mat);op.set("operable",a.movable);op.set("base",e.mesh(m,{{a.begin,a.end}},false,a.pivot));op.set("detail",e.mesh(d,{{a.detailBegin,a.detailEnd}},false,a.pivot));op.set("collision",!a.movable);e.add(op);}
 if(lot.id==49){auto b=lot.params["body"];float x0=b[0].f(),z0=b[1].f(),x1=b[2].f(),z1=b[3].f();auto r=e.entity(id+"/room/shop",id+"/floor/0","room",{},o);r.set("bounds",arr({x0,0,z0,x1,gh,z1}));r.set("business","소담문구");e.add(r);for(int f=0;f<floors;f++){float y=f?gh+(f-1)*fh:0;MeshBuilder slab;slab.box({x0,y-.16f,z0},{x1,y+.015f,z1},M("concrete_raw"),M("concrete_raw"),M("concrete_raw"));auto so=o+vec3(0,y,0);auto s=e.entity(id+"/floor/"+std::to_string(f)+"/slab",id+"/floor/"+std::to_string(f),"slab",{},so);s.set("base",e.mesh(slab,{},true,so));s.set("collision",true);e.add(s);}}
 }
 z.gameDoor=false;z.gameExport=false;if(includeDistrict){MeshBuilder districtBase,districtDetail; detail_=&districtDetail; districtBase.curAge=districtDetail.curAge=.55f;
 std::vector<std::pair<size_t,size_t>> baseRanges,detailRanges;
 districtSink_=[&](const Lot& lot,vec2 center,float yaw,float age,const MeshBuilder& base,size_t begin,size_t end,const MeshBuilder& detail,size_t db,size_t de){
  const auto id="ikseon/district/lot/"+std::to_string(lot.seed); vec3 o(center.x,0,center.y); auto j=e.entity(id,"ikseon","building",o,o); j.set("typology",lot.type);j.set("params",lot.params);j.set("sourceYaw",yaw);j.set("age",age);j.set("base",e.mesh(base,{{begin,end}},false,o));j.set("detail",e.mesh(detail,{{db,de}},false,o));j.set("collision",false);j.set("visualOnly",true);e.add(j);baseRanges.emplace_back(begin,end);detailRanges.emplace_back(db,de);
 }; district(plan,districtBase,holes); districtSink_=nullptr; auto b=e.entity("ikseon/district/structures","ikseon","district-geometry",{},{});b.set("base",e.mesh(districtBase,baseRanges,true,{}));b.set("detail",e.mesh(districtDetail,detailRanges,true,{}));b.set("collision",false);b.set("visualOnly",true);e.add(b); }
 MeshBuilder s,d;detail_=&d;s.curAge=d.curAge=.55f;streetscape(plan,s);staticMesh("ikseon/street-furnishing","streetscape",s,false);staticMesh("ikseon/street-detail","street-detail",d,false);
 MeshBuilder ctx;ctx.curAge=.6f;context(plan,ctx,holes);staticMesh("ikseon/context","context",ctx,false);
 Json out=Json::object();out.set("entities",e.entities);out.set("site",plan.raw["site"]);out.set("lighting",plan.raw["lighting"]);out.set("cameras",plan.raw["cameras"]);std::ofstream f(dir+"/raw.json");f<<out.dump();
}
int main(int argc,char** argv){try {if(argc!=3&&argc!=4)throw std::runtime_error("export DATA OUT [--district]");std::string p=argv[1];auto site=read(p+"/site_ikseon.json"),t=read(p+"/typology.json"),m=read(p+"/materials.json");SitePlan plan;MaterialTable mt;if(!plan.load(site)||!mt.load(m))return 2;plan.subdivide(t);CityBuilder(mt,t).exportGame(plan,argv[2],argc==4&&std::string(argv[3])=="--district");}catch(const std::exception& e){fprintf(stderr,"%s\n",e.what());return 1;}}
