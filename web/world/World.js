const B = ()=>BABYLON;
async function createPhysics(scene) {
    const b = B();
    if (scene.getPhysicsEngine()) throw Error('Physics world already exists');
    const plugin = new b.HavokPlugin(true, await HavokPhysics());
    if (!scene.enablePhysics(new b.Vector3(0, -9.81, 0), plugin)) throw Error('Havok initialization failed');
    scene.getPhysicsEngine().setTimeStep(1 / 60);
    return plugin;
}

const worldVertex = "precision highp float; attribute vec3 position; attribute vec3 normal; attribute vec2 uv; attribute vec4 color; uniform mat4 world; uniform mat4 worldViewProjection; varying vec3 vPos; varying vec3 vNrm; varying vec2 vUV; varying float vAge; flat varying float vSeed; varying float vOcc; void main(){vSeed=color.r;vOcc=color.g;vPos=(world*vec4(position,1.0)).xyz;vNrm=normalize(mat3(world)*normal);vUV=uv;vAge=color.r;gl_Position=worldViewProjection*vec4(position,1.0);}";
const worldFragment = "precision highp float;\nprecision highp int;\n\nconst float PI = 3.14159265;\nuniform vec3 uSunDir;       // 태양을 향하는 단위벡터\nuniform vec3 uSunColor;     // 태양 복사휘도 스케일 (E = uSunColor * PI)\nuniform vec3 uSkyZenith;\nuniform vec3 uSkyHorizon;\nuniform vec3 uGroundColor;  // 지면 반사광(바운스) 근사\nuniform float uFogDensity;\nuniform float uFogFalloff;\n\nfloat hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * mu, 1.5)); }\n\nvec3 skyRadiance(vec3 d) {\n  float y = d.y;\n  float h = clamp(y, 0.0, 1.0);\n  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.42));\n  float mu = dot(d, uSunDir);\n  // 태양 쪽 수평선 밝아짐 + 미 산란 헤일로\n  sky += uSunColor * (0.10 * pow(max(mu, 0.0), 5.0) * (1.0 - h) + 0.035 * hg(mu, 0.80) * 4.0 * PI * 0.08);\n  if (y < 0.0) {\n    vec3 below = mix(uSkyHorizon * 0.85, uGroundColor * 0.9, clamp(-y * 4.0, 0.0, 1.0));\n    sky = mix(sky, below, clamp(-y * 12.0, 0.0, 1.0));\n  }\n  return sky;\n}\n\nvec3 skyIrradianceAvg(vec3 n) {\n  // 반구 평균 휘도 근사: 천정/수평/지면 + 태양측 비대칭\n  float up = n.y * 0.5 + 0.5;\n  vec3 skyAvg = mix(uSkyHorizon, uSkyZenith, 0.38);\n  vec3 L = mix(uGroundColor, skyAvg, smoothstep(0.0, 1.0, up));\n  vec3 sh = normalize(vec3(uSunDir.x, 0.25, uSunDir.z));\n  L += uSunColor * 0.035 * max(dot(n, sh), 0.0);\n  return L;\n}\n\n// ── 절차적 적운층 (고도 1600m 평면, 주기 없는 값 노이즈 fbm)\nuniform float uCloudCover;\nuniform vec2 uCloudOffset;\nfloat chash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nfloat cnoise(vec2 p) {\n  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n  return mix(mix(chash(i), chash(i + vec2(1, 0)), f.x), mix(chash(i + vec2(0, 1)), chash(i + vec2(1, 1)), f.x), f.y);\n}\nfloat cfbm(vec2 p, int oct) {\n  float s = 0.0, a = 0.5;\n  for (int i = 0; i < 6; ++i) { if (i >= oct) break; s += a * cnoise(p); p = p * 2.07 + vec2(1.7, 9.2); a *= 0.5; }\n  return s;\n}\nfloat cloudDensity(vec2 xz, int oct) {\n  vec2 p = (xz + uCloudOffset) * 0.00085;\n  float base = cfbm(p, oct);\n  float big = cnoise(p * 0.23 + 3.1);                          // 구름 무리(덩어리) 분포\n  float cov = uCloudCover * mix(0.55, 1.35, big);\n  return smoothstep(1.0 - cov, 1.0 - cov + 0.22, base);\n}\nconst float CLOUD_H = 1600.0;\nvec4 cloudLayer(vec3 ro, vec3 d) {\n  if (d.y <= 0.012 || uCloudCover <= 0.0) return vec4(0.0);\n  float t = (CLOUD_H - ro.y) / d.y;\n  vec2 xz = ro.xz + d.xz * t;\n  float dens = cloudDensity(xz, d.y > 0.16 ? 6 : (d.y > 0.07 ? 4 : 3));   // 수평선 쪽 구름은 픽셀보다 잘아서 지글거린다\n  if (dens <= 0.002) return vec4(0.0);\n  vec2 sd = normalize(uSunDir.xz + 1e-4) * 220.0;\n  float d1 = cloudDensity(xz + sd, 5), d2 = cloudDensity(xz + sd * 2.0, 4);\n  float lit = clamp(1.0 - (d1 * 0.55 + d2 * 0.35) + (dens - d1) * 0.6, 0.18, 1.0);   // 태양 쪽이 얇을수록 밝음\n  vec3 shade = uSkyZenith * 1.25 + vec3(0.30, 0.33, 0.40);                             // 그늘진 하부(푸른 회색)\n  vec3 lite = uSunColor * 0.62 + vec3(0.62, 0.62, 0.64);                               // 볕 받는 상부(흰빛)\n  vec3 col = mix(shade, lite, lit);\n  float mu = max(dot(d, uSunDir), 0.0);\n  col += uSunColor * (1.0 - dens) * (0.5 * pow(mu, 6.0) + 0.15);                       // 가장자리 은빛\n  float fade = smoothstep(0.015, 0.16, d.y);\n  col = mix(uSkyHorizon * 1.05, col, smoothstep(0.0, 0.25, d.y) * 0.6 + 0.4);         // 원거리 대기\n  return vec4(col, dens * fade);\n}\nfloat cloudShadow(vec3 wp) {\n  if (uCloudCover <= 0.0) return 1.0;\n  vec2 xz = wp.xz + uSunDir.xz / max(uSunDir.y, 0.15) * (CLOUD_H - wp.y);\n  return 1.0 - 0.72 * cloudDensity(xz, 3);\n}\n\nvec3 aerial(vec3 col, vec3 cam, vec3 wp) {\n  vec3 v = wp - cam;\n  float dist = length(v);\n  vec3 d = v / max(dist, 1e-4);\n  float k = uFogFalloff * v.y;\n  float dens = uFogDensity * exp(-uFogFalloff * max(cam.y, 0.0));\n  float integ = dens * dist * (abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0);\n  float T = exp(-integ);\n  vec3 fogCol = uSkyHorizon * 0.95 + uSunColor * (0.30 * pow(max(dot(d, uSunDir), 0.0), 6.0) + 0.02);\n  return col * T + fogCol * (1.0 - T);\n}\nvec3 aces(vec3 x) {\n  // ACES fitted (Hill): RRT+ODT 근사\n  const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);\n  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);\n  vec3 v = i * x;\n  vec3 a = v * (v + 0.0245786) - 0.000090537;\n  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;\n  return clamp(o * (a / b), 0.0, 1.0);\n}\nvec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }\n\nconst float uStudy=0.0; uniform float uExposure; uniform vec4 uGrade; uniform vec3 uShadowTint; uniform vec3 uHighTint;\nvec3 gradeOutput(vec3 c){c=toSRGB(aces(max(c*uExposure*(uStudy>3.5?.90:1.),vec3(0.0))));float l=dot(c,vec3(.2126,.7152,.0722));float satNow=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,(uStudy>3.5?1.0:uGrade.x)*(1.0+(uStudy>3.5?0.0:uGrade.z)*(1.0-satNow)));c=(c-.5)*(uStudy>3.5?.97:uGrade.y)+.5+uGrade.w;c+=uShadowTint*pow(1.0-l,2.0)+uHighTint*l*l;return clamp(c,0.0,1.0);}\n\nvarying vec3 vPos;\nvarying vec3 vNrm;\nvarying vec2 vUV;\nvarying float vAge;\nflat varying float vSeed;\nvarying float vOcc; // 구운 가림(0 = 트인 곳)\n\nuniform vec4 M0,M1,M2,M3,M4; //         // 5×128 RGBA32F: [albedo,rough] [metal,weather,layer,nrmStr] [sec.rgb,secRough] [tileU,tileV,cavStr,emis] [실내종류,깊이,점등,불투명]\nuniform sampler2D uAlbArr;    // rgb 알베도 배율×½, a 거칠기 배율×½\nuniform sampler2D uNrmArr;    // rg 노멀, b 캐비티, a 2차색 마스크\nuniform vec3 uCamPos;\nuniform mat4 uLightVP;\nuniform sampler2D uShadow;\nuniform float uHasShadow;\n\n\nuniform float uShadowTexel;\n\n\n\n\nfloat hash3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\nfloat vnoise(vec3 x) {\n  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);\n  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),\n             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);\n}\n\nuniform sampler2D uShadowDyn;\nuniform mat4 uDynVP;\nuniform float uHasDyn;\nuniform float uDynTexel;\nuniform float uShadowMeters;\nfloat shadowDyn(vec3 wp, vec3 n) {\n  if (uHasDyn < 0.5) return 1.0;\n  vec3 s = (uDynVP * vec4(wp + n * 0.03, 1.0)).xyz * 0.5 + 0.5;\n  if (any(lessThan(s, vec3(0.01))) || any(greaterThan(s, vec3(0.99)))) return 1.0;\n  float sum = 0.0;\n  for (int i = 0; i < 4; ++i) { vec2 o = vec2(i == 0 || i == 3 ? 0.7 : -0.7, i < 2 ? 0.7 : -0.7); sum += step(s.z - 0.00025, dot(texture2D(uShadowDyn, s.xy + o * uDynTexel).rgb, vec3(1.0, 1.0/255.0, 1.0/65025.0))); }\n  return sum * 0.25;\n}\nfloat shadowPCF(vec3 wp, vec3 n, float NdotL) {\n  if(uHasShadow < 0.5) return 1.0;\n  vec3 off = n * uShadowMeters * (0.8 + 1.8 * (1.0 - NdotL));\n  vec4 lp = uLightVP * vec4(wp + off, 1.0);\n  vec3 s = lp.xyz / lp.w * 0.5 + 0.5;\n  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0 || s.z > 1.0) return 1.0;\n  float bias = 0.00044;\n  float sum = 0.0;\n  const vec2 k[8] = vec2[8](vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, 0.791), vec2(0.645, 0.493),\n                            vec2(-0.651, -0.717), vec2(0.421, 0.027), vec2(-0.817, -0.271), vec2(-0.705, -0.668));\n  for (int i = 0; i < 8; ++i) sum += step(s.z-bias, dot(texture2D(uShadow,s.xy+k[i]*uShadowTexel*1.6).rgb,vec3(1.0,1.0/255.0,1.0/65025.0)));\n  vec2 e = smoothstep(vec2(0.0), vec2(0.06), min(s.xy, 1.0 - s.xy));\n  return mix(1.0, sum / 8.0, e.x * e.y);\n}\n\n\nuniform sampler2D uContactDepth;\nuniform mat4 uCameraVP;\nuniform float uHasContact;\nfloat sceneDistance(vec2 uv){return 120.0*dot(texture2D(uContactDepth,uv).rgb,vec3(1.,1./255.,1./65025.));}\nfloat occluded(vec3 origin,vec3 sampleP,float range){\n vec4 clip=uCameraVP*vec4(sampleP,1.); if(clip.w<=.05)return 0.;\n vec2 uv=clip.xy/clip.w*.5+.5; if(any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))return 0.;\n float z=sceneDistance(uv); float dz=clip.w-z; float base=(uCameraVP*vec4(origin,1.)).w;\n float slack=.02+.006*base; return smoothstep(slack,slack+.065,dz)*(1.-smoothstep(range*.7,range*1.5,abs(z-base)));\n}\nvec2 contactTerms(vec3 p,vec3 n,vec3 sun){\n if(uHasContact<.5|| length(p-uCamPos)>26.)return vec2(1.);\n float fade=1.-smoothstep(14.,26.,length(p-uCamPos));\n vec3 t=normalize(cross(n,abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0))),b=cross(n,t);float o=0.;\n for(int i=0;i<9;i++){float fi=float(i),a=fi*2.399963;float r=mix(.07,.46,(fi+.5)/9.);float z=mix(.25,.85,fract(fi*.618034));vec3 d=(t*cos(a)+b*sin(a))*sqrt(1.-z*z)+n*z; o+=occluded(p,p+n*.025+d*r,r+.16);}\n float c=0.;if(dot(n,sun)>.03)for(int i=1;i<=3;i++){float r=float(i)*.11;c=max(c,occluded(p,p+n*.02+sun*r,r+.20));}\n return mix(vec2(1.),vec2(clamp(1.-o*.125,.31,1.),1.-.86*c),fade);\n}\n\n// Directional neighborhood estimate from an orthographic height/color field.\n// The field is not a cubemap or ray-traced GI; thin and overhanging geometry is approximate.\nuniform sampler2D uLightField; uniform float uGlassMaterial; uniform float uStoreMaterial; uniform float uStoreAlpha;\nvec4 fieldAt(vec2 p){vec2 uv=p/384.+.5; if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec4(0.);return texture2D(uLightField,uv);}\nvec3 localRadiance(vec3 p,vec3 d,float rough){\n  vec3 sk=skyRadiance(d);\n  if(d.y>.025 && rough<.65){vec4 cl=cloudLayer(p,d);sk=mix(sk,cl.rgb,cl.a*(1.-rough*.7));}\n  vec3 fallback=mix(uGroundColor*.8,sk,smoothstep(-.23,.10,d.y));\n  if(d.y>.88)return fallback;\n  bool escaped=fieldAt(p.xz).a*160.<p.y+.45;\n  float t=.75, prevH=0.;\n  for(int i=0;i<15;i++){\n    vec3 q=p+d*t;vec4 v=fieldAt(q.xz);float h=v.a*160.;\n    bool occupied=h>max(q.y+.45,.8);\n    if(!occupied)escaped=true;\n    if(occupied && escaped){\n      float sunFacing=max(dot(normalize(vec3(-d.x,.0,-d.z)+vec3(1e-5)),uSunDir),0.);\n      vec3 bounce=v.rgb*(skyIrradianceAvg(vec3(0,1,0))*.75+uSunColor*sunFacing*.63);\n      return mix(bounce,fallback,smoothstep(45.,125.,t)*.7);\n    }\n    if(q.y<.1)return uGroundColor*.85;\n    prevH=h;t+=max(.75,t*.30);\n  }\n  return fallback;\n}\nvec3 neighborhoodDiffuse(vec3 p,vec3 n){\n  vec3 t=normalize(cross(n,abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0))),b=cross(n,t);\n  vec3 sum=localRadiance(p+n*.8,n,1.)*.28;\n  for(int i=0;i<4;i++){float a=(float(i)+.5)*1.5707963;vec3 d=normalize(n*.62+(t*cos(a)+b*sin(a))*.78);sum+=localRadiance(p+n*.65,d,1.)*.18;}\n  return sum;\n}\n\nfloat D_GGX(float NdH, float a) { float a2 = a * a; float d = NdH * NdH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }\nfloat V_Smith(float NdV, float NdL, float a) { float k = a * 0.5; return 0.25 / ((NdV * (1.0 - k) + k) * (NdL * (1.0 - k) + k)); }\nvec3 F_Schlick(vec3 f0, float VdH) { return f0 + (1.0 - f0) * pow(1.0 - VdH, 5.0); }\nvec2 envBRDFApprox(float rough, float NdV) {\n  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);\n  const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);\n  vec4 r = rough * c0 + c1;\n  float a004 = min(r.x * r.x, exp2(-9.28 * NdV)) * r.x + r.y;\n  return vec2(-1.04, 1.04) * a004 + r.zw;\n}\nfloat h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }\n\n// ── 도시 환경광: 하늘만 비추던 반사를 '건너편 건물 + 지면 + 하늘'로 분리\n//    골목·가로의 실제 하늘 시야각(sky view)은 15~35°에서 끊긴다 → 수평 반사는 맞은편 입면이 차지\nvec3 envRadiance(vec3 R, float rough, vec3 wp) {\n  vec3 sky = mix(skyRadiance(R), skyIrradianceAvg(R), rough);\n  float az = atan(R.x, R.z);\n  float hz = 0.22 + 0.22 * vnoise(vec3(az * 2.2, wp.x * 0.02, wp.z * 0.02));          // 지역별 건물 스카이라인 고도(sin)\n  vec3 amb = skyIrradianceAvg(vec3(0.0, 1.0, 0.0));\n  float lit = 0.5 + 0.5 * dot(normalize(vec3(-R.x, 0.0, -R.z) + 1e-4), normalize(vec3(uSunDir.x, 0.0, uSunDir.z)));\n  vec3 facade = (amb * 1.1 + uSunColor * 0.5 * lit) * mix(vec3(0.28, 0.27, 0.26), vec3(0.42, 0.36, 0.32), vnoise(vec3(az * 9.0, 0.0, 3.0)));\n  // 날카로운 반사엔 맞은편 창 격자 (층 3m · 베이 2m 근사)\n  if (rough < 0.3) {\n    float el = R.y / max(length(R.xz), 1e-3);\n    float gx = fract(az * 14.0 + wp.y * 0.0), gy = fract(el * 6.0 + 0.3);\n    float win = step(0.25, gx) * step(gx, 0.85) * step(0.35, gy) * step(gy, 0.8);\n    facade *= mix(1.0, 0.35, win * (1.0 - rough * 3.0));\n  }\n  vec3 ground = (amb * 0.5 + uSunColor * 0.25 * max(uSunDir.y, 0.0)) * 0.22;\n  vec3 low = mix(ground, facade, smoothstep(-0.2, 0.02, R.y));\n  float soft = 0.06 + rough * 0.35;\n  return mix(low, sky, smoothstep(hz - soft, hz + soft, R.y));\n}\n\n// ── 실내 매핑: 유리 판 뒤 가상 방(벽·바닥·천장·가구·커튼)을 광선 교차로 그린다\n//    판 UV는 0..1 정규화, vAge-2 = 방 시드, 판 크기는 화면미분(dp/du)으로 복원\nvec3 interiorRad(vec2 uv, float seed, vec3 D, vec3 T, vec3 B, vec3 N, float W, float H, vec4 P, out float frost) {\n  float s1 = h1(seed * 13.1 + 1.0), s2 = h1(seed * 7.7 + 2.0), s3 = h1(seed * 3.3 + 3.0), s4 = h1(seed * 5.9 + 4.0), s5 = h1(seed * 9.4 + 5.0);\n  bool store = P.x > 1.5;\n  vec3 d = normalize(vec3(dot(D, T), dot(D, B), -dot(D, N)));\n  d.z = max(d.z, 0.05);\n  vec3 p0 = vec3((uv.x - 0.5) * W, uv.y * H, 0.0);\n  float tall = step(1.9, H);\n  float fl = mix(-0.85 - 0.15 * s2, -0.04, tall), ce = max(fl + (store ? 3.0 : 2.45), H + 0.12);\n  float xl = -W * 0.5 - mix(0.3, 1.6, s1), xr = W * 0.5 + mix(0.3, 1.6, s2);\n  float dep = (store ? mix(4.5, 9.0, s3) : mix(3.0, 5.0, s3)) * P.y;\n  float tx = ((d.x > 0.0 ? xr : xl) - p0.x) / d.x;\n  float ty = ((d.y > 0.0 ? ce : fl) - p0.y) / d.y;\n  float tz = (dep - p0.z) / d.z;\n  float t = min(min(abs(tx), abs(ty)), tz);\n  vec3 h = p0 + d * t;\n  int face = (t == tz) ? 0 : ((t == abs(ty)) ? (d.y > 0.0 ? 2 : 1) : 3);  // 0 뒷벽 1 바닥 2 천장 3 옆벽\n  // 색: 한국 주거 = 흰/미색 벽지 + 노란 장판·강마루, 점포 = 회백 타일\n  vec3 wallC = s4 < 0.45 ? vec3(0.78, 0.76, 0.72) : (s4 < 0.75 ? vec3(0.74, 0.69, 0.6) : (s4 < 0.88 ? vec3(0.62, 0.68, 0.66) : vec3(0.75, 0.66, 0.64)));\n  vec3 floorC = store ? vec3(0.5, 0.5, 0.48) : (s5 < 0.5 ? vec3(0.66, 0.5, 0.26) : vec3(0.42, 0.29, 0.18));\n  vec3 alb = face == 0 ? wallC : (face == 1 ? floorC : (face == 2 ? vec3(0.82) : wallC * 0.92));\n  if (face == 0 || face == 3) alb *= 1.0 + 0.04 * sin((face == 0 ? h.x : h.z) * 38.0) * step(0.6, s4);  // 벽지 줄무늬\n  // 가구 실루엣 2개 (창 쪽을 향한 면): 붙박이장/냉장고/선반 + 낮은 책상·소파\n  for (int k = 0; k < 2; ++k) {\n    float fk = float(k);\n    float fz = dep * mix(0.92, 0.45, fk) - 0.05;\n    float fx0 = mix(xl, xr, h1(seed + 11.0 + fk * 3.0) * 0.6), fw = mix(0.8, 2.2, h1(seed + 12.0 + fk));\n    float fh = k == 0 ? mix(1.1, 2.1, h1(seed + 13.0)) : mix(0.45, 0.8, h1(seed + 14.0));\n    if (store) fh = k == 0 ? mix(1.3, 1.9, h1(seed + 15.0)) : 0.95;   // 진열장 / 카운터\n    float tf = (fz - p0.z) / d.z;\n    vec3 hf = p0 + d * tf;\n    if (tf > 0.0 && tf < t && hf.x > fx0 && hf.x < fx0 + fw && hf.y > fl && hf.y < fl + fh) {\n      t = tf; h = hf; face = 4;\n      float c = h1(seed + 16.0 + fk);\n      alb = c < 0.35 ? vec3(0.32, 0.22, 0.14) : (c < 0.7 ? vec3(0.72, 0.71, 0.68) : vec3(0.1, 0.1, 0.11));\n      if (store) {  // 진열 칸: 선반 띠 + 상품 색 점열\n        float shelf = step(0.88, fract((hf.y - fl) * 2.2));\n        float prod = h1(floor(hf.x * 7.0) + floor((hf.y - fl) * 2.2) * 13.0 + seed * 50.0);\n        vec3 pc = 0.25 + 0.6 * vec3(h1(prod * 3.1), h1(prod * 5.3), h1(prod * 7.7));\n        alb = shelf > 0.5 ? vec3(0.75) : mix(vec3(0.12), pc, step(0.25, prod));\n      }\n    }\n  }\n  // 조명: 창 채광(깊이 감쇠) + 실내등(점등 시드)\n  vec3 day = skyIrradianceAvg(N) * 0.4 / (1.0 + h.z * 0.6);\n  bool on = s1 * 0.7 + s5 * 0.3 < P.z;\n  vec3 lampC = s2 < 0.6 ? vec3(0.95, 0.97, 1.0) : vec3(1.0, 0.82, 0.6);    // 주광색 LED 다수 + 전구색\n  float lum = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));\n  vec3 lamp = on ? lampC * lum * (store ? 0.12 : 0.06) : vec3(0.0);\n  vec3 lampHere = lamp * (face == 2 ? 0.45 : 1.0) * mix(0.6, 1.0, smoothstep(dep, 0.0, abs(h.z - dep * 0.45) * 1.6));\n  // 모서리 AO\n  float e = 1.0;\n  if (face != 4) {\n    float ex = min(h.x - xl, xr - h.x), ey = min(h.y - fl, ce - h.y), ez = dep - h.z;\n    float m = face == 0 ? min(ex, ey) : (face == 3 ? min(ez, ey) : min(ex, ez));\n    e = mix(0.55, 1.0, smoothstep(0.0, 0.6, m));\n  } else e = 0.8;\n  vec3 col = alb * (day + lampHere) * e;\n  // 천장 조명기구(발광)\n  if (face == 2 && on) {\n    vec2 q = vec2(h.x, h.z - dep * 0.45);\n    float panel = store ? step(abs(fract(h.x * 0.5) - 0.5), 0.08) * step(abs(fract(h.z * 0.4) - 0.5), 0.3) : step(abs(q.x), 0.35) * step(abs(q.y), 0.35);\n    col += lampC * lum * panel * 0.9;\n  }\n  // 창 쪽 막: 커튼 / 블라인드 / 시트지 (유리 바로 뒤 z=0.08)\n  float tc = (0.08 - p0.z) / d.z;\n  vec3 hc = p0 + d * tc;\n  float cu = (hc.x / max(W, 0.1)) + 0.5, cv = hc.y / max(H, 0.1);\n  vec3 lightBack = day * 1.4 + lamp * 0.8;\n  float s6 = h1(seed * 2.1 + 6.0);\n  if (!store && s6 < 0.4) {               // 커튼: 한쪽 또는 양쪽, 주름\n    float cov = s6 < 0.2 ? step(cu, mix(0.25, 0.7, s3)) : step(cu, 0.22 + 0.15 * s2) + step(1.0 - 0.22 - 0.15 * s1, cu);\n    vec3 cc = s2 < 0.5 ? vec3(0.8, 0.76, 0.66) : (s2 < 0.8 ? vec3(0.5, 0.56, 0.62) : vec3(0.62, 0.5, 0.48));\n    col = mix(col, cc * lightBack * (0.85 + 0.15 * sin(hc.x * 28.0)), clamp(cov, 0.0, 1.0) * 0.96);\n  } else if (!store && s6 < 0.62) {       // 롤 블라인드 내린 높이\n    float cov = step(1.0 - mix(0.25, 0.95, s4), cv);\n    col = mix(col, vec3(0.78, 0.76, 0.7) * lightBack * (0.92 + 0.08 * step(0.5, fract(hc.y * 12.0))), cov * 0.97);\n  } else if (store && s6 < 0.3) {         // 점포 하부 시트지\n    float cov = step(cv, mix(0.25, 0.5, s4));\n    col = mix(col, (s2 < 0.5 ? vec3(0.85) : vec3(0.75, 0.15, 0.1)) * (day * 1.6 + lamp), cov);\n  }\n  frost = (!store && (H < 0.75 || s5 > 0.9)) ? 1.0 : 0.0;   // 욕실·주방 소창 = 불투명 유리\n  if (frost > 0.5) col = wallC * (day * 1.1 + lamp * 0.6) * (0.9 + 0.1 * uv.y);\n  return col;\n}\n\nvoid main() {\n  vec3 albedo = M0.rgb;\n  float rough = M0.a;\n  float metal = M1.x;\n  vec3 Ng = normalize(vNrm);\n  if (!gl_FrontFacing && vOcc < 1.5) Ng = -Ng;   // vOcc+2 = 잎(앞뒤 같은 법선)\n  vec3 n = Ng;\n  float cav = 1.0;\n  bool interior = M4.x > 0.5 && vAge >= 1.99;\n  float roomSeed = floor((vSeed - 2.0) * 1000.0 + 0.5) / 1000.0;\n\n  // ── 재질 텍스처 (패턴 레이어 > 0)\n  float layer = M1.z;\n  if (layer > 0.5 && !interior) {\n    vec2 uv = vUV / M3.xy;\n    vec2 tc = uv;\n    vec4 ta = texture2D(uAlbArr, tc);\n    vec4 tn = texture2D(uNrmArr, tc);\n    float m = tn.a;\n    albedo = mix(albedo, M2.rgb, m) * ta.rgb * 2.0;\n    rough = mix(rough, M2.a, m) * ta.a * 2.0;\n    metal *= (1.0 - m);\n    cav = mix(1.0, tn.b, M3.z);\n    // 코탄젠트 프레임 (정점 탄젠트 없이 화면 미분으로)\n    vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);\n    vec2 du1 = dFdx(vUV), du2 = dFdy(vUV);\n    vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1);\n    vec3 T = dp2p * du1.x + dp1p * du2.x;\n    vec3 Bt = dp2p * du1.y + dp1p * du2.y;\n    float inv = inversesqrt(max(max(dot(T, T), dot(Bt, Bt)), 1e-20));\n    vec2 nxy = (tn.rg * 2.0 - 1.0) * M1.w;\n    n = normalize(T * inv * nxy.x + Bt * inv * nxy.y + Ng * sqrt(max(0.0, 1.0 - dot(nxy, nxy))));\n    if (dot(n, Ng) < 0.05) n = Ng;\n  }\n  // 근경 미세 입자(월드공간, 타일 반복과 무관) + 지면 대역 색조 편차\n  {\n    float dist = length(uCamPos - vPos);\n    if (!interior && dist < 18.0 && rough > 0.4) {\n      float g = vnoise(vPos * 37.0) * 0.6 + vnoise(vPos * 91.0) * 0.4;\n      albedo *= mix(1.0, 0.9 + 0.2 * g, 1.0 - smoothstep(6.0, 18.0, dist));\n    }\n    if (Ng.y > 0.7 && !interior) albedo *= 0.9 + 0.2 * vnoise(vPos * vec3(0.11, 0.0, 0.11) + 3.7);\n  }\n  rough = clamp(rough, 0.06, 1.0);\n  if(uStudy>3.5){vec3 nx=dFdx(n),ny=dFdy(n);rough=sqrt(clamp(rough*rough+min(.20,.35*(dot(nx,nx)+dot(ny,ny))),.0036,1.));}\n\n  // ── 벽 하단 시멘트 띠 (담장·조적 벽 하단 0.2~0.45m: 기초 노출 + 미장) — 지오메트리 걸레받이가 없는 벽에도 적용\n  if (!interior && M4.w > 0.5 && abs(Ng.y) < 0.3) {\n    float bh = 0.22 + 0.2 * vnoise(vec3(floor(vPos.x * 0.25), 0.0, floor(vPos.z * 0.25)) * 1.7);\n    float bm = 1.0 - smoothstep(bh - 0.004, bh + 0.004, vPos.y);\n    albedo = mix(albedo, vec3(0.3, 0.29, 0.275) * (0.85 + 0.3 * vnoise(vPos * 6.0)), bm);\n    rough = mix(rough, 0.92, bm);\n    cav *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.012, abs(vPos.y - bh)));   // 띠 상단 이음 그늘\n  }\n\n  // ── 풍화: 저주파 얼룩 + 지면 근처 오염 + 수직면 빗물 자국\n  float age = clamp(vAge, 0.0, 1.0);\n  float w = interior ? 0.0 : M1.y * mix(0.3, 1.75, age);   // 건물 노후도 → 풍화 배율\n  albedo *= mix(1.0, 0.86, w * 0.35);\n  float nz = vnoise(vPos * 0.55) * 0.6 + vnoise(vPos * 2.3) * 0.4;\n  albedo *= mix(1.0, 0.88 + 0.24 * nz, w);\n  float vertical = 1.0 - abs(Ng.y);\n  // 지면 접합부: 튀김 오염(0~0.35m 진하게) + 모세관 흡습띠(불규칙 상단)\n  float splash = 1.0 - smoothstep(0.0, 0.35 + 0.25 * vnoise(vPos * vec3(1.7, 0.0, 1.7)), vPos.y);\n  albedo *= mix(1.0, mix(0.78, 1.0, smoothstep(0.0, 1.4, vPos.y)), w * vertical);\n  albedo *= 1.0 - 0.2 * splash * vertical * min(1.0, w * 1.5 + 0.25);\n  rough = min(1.0, rough + 0.1 * splash * vertical);\n  float streak = vnoise(vec3(vPos.x * 4.0 + vPos.z * 4.0, vPos.y * 0.18, vPos.z * 0.3 - vPos.x * 0.3));\n  streak = smoothstep(0.55, 0.85, streak) * vertical * w;\n  albedo *= 1.0 - 0.22 * streak;\n  rough = min(1.0, rough + 0.1 * streak);\n  // 수평면: 벽 밑 그늘진 지면의 먼지·이끼 (AO가 큰 곳에서 더 짙게 → 아래 ambient에서 처리)\n\n  vec3 V = normalize(uCamPos - vPos);\n  vec3 L = uSunDir;\n  vec3 H = normalize(V + L);\n  float NdL = max(dot(n, L), 0.0), NdV = max(dot(n, V), 1e-3), NdH = max(dot(n, H), 0.0), VdH = max(dot(V, H), 0.0);\n  float NgL = dot(Ng, L);\n  vec3 f0 = mix(vec3(0.04), albedo, metal);\n  bool glassLike=interior||(metal>.5&&rough<.23);\n  if(uStudy>4.5)glassLike=interior||uGlassMaterial>.5;\n  if(uStudy>.5&&glassLike){f0=vec3(.04);metal=0.;}\n  vec3 diffC = albedo * (1.0 - metal);\n  if(uStudy>.5&&glassLike&&!interior)diffC*=uStudy>4.5?.28:.12;\n  float a = rough * rough;\n\n  vec2 aoc = contactTerms(vPos,Ng,L);\n  float sh = NgL > 0.0 ? shadowPCF(vPos, Ng, max(NgL, 0.0)) * shadowDyn(vPos, Ng) : 0.0;\n  sh *= aoc.g;                                   // 화면공간 접촉 그림자\n  if (sh > 0.0) sh *= cloudShadow(vPos);\n  vec3 E = uSunColor * PI;\n  vec3 F = F_Schlick(f0, VdH);\n  vec3 spec = D_GGX(NdH, a) * V_Smith(NdV, NdL, a) * F;\n  vec3 direct = (diffC * (1.0 - F) / PI + spec) * E * NdL * sh * mix(1.0, cav, 0.5);\n\n  float baked = 1.0 - smoothstep(0.12, 0.3, vOcc > 1.5 ? vOcc - 2.0 : vOcc);   // 실내처럼 음영을 구워 둔 곳은 화면공간 AO를 빼서 테두리 번짐을 막는다\n  aoc.r = mix(1.0, aoc.r, baked);\n  float ao = aoc.r * cav * (1.0 - clamp(vOcc > 1.5 ? vOcc - 2.0 : vOcc, 0.0, 0.95));\n  if (Ng.y > 0.7) albedo *= mix(0.62, 1.0, smoothstep(0.25, 0.92, aoc.r));  // 벽 밑·구석 지면의 먼지·물때 퇴적\n  else if (abs(Ng.y) < 0.3) albedo *= mix(0.8, 1.0, smoothstep(0.2, 0.85, aoc.r) + step(0.6, vPos.y));\n  diffC = albedo * (1.0 - metal);\n  if(uStudy>.5&&glassLike&&!interior)diffC*=uStudy>4.5?.28:.12;\n  vec3 R = reflect(-V, n);\n  float horizon = clamp(1.0 + dot(R, Ng), 0.0, 1.0);\n  vec2 ab = envBRDFApprox(rough, NdV);\n  float specOcc = clamp(pow(NdV + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);\n  vec3 envSpec = envRadiance(R, rough, vPos) * (f0 * ab.x + ab.y) * horizon * horizon * specOcc;\n  if(uStudy>.5){vec3 lr=localRadiance(vPos+Ng*.45,R,rough);envSpec=mix(lr,skyIrradianceAvg(n),rough*rough*.48)*(f0*ab.x+ab.y)*horizon*horizon*mix(.65,1.,specOcc);if(uStudy>4.5){vec3 oldEnv=envRadiance(R,rough,vPos)*(f0*ab.x+ab.y)*horizon*horizon*specOcc;envSpec=mix(oldEnv,envSpec,glassLike?.82:.32);} }\n  // 간접광: 하늘 + 양지 지면 반사(아래 반구) + 맞은편 양지 입면 반사(태양 반대쪽 수직면)\n  float sunUp = max(uSunDir.y, 0.0);\n  vec3 sH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 1e-5);\n  vec3 groundB = uSunColor * 0.2 * sunUp * 0.65 * clamp(0.5 - 0.5 * n.y, 0.0, 1.0);\n  vec3 facadeB = uSunColor * 0.3 * length(uSunDir.xz) * 0.3 * clamp(-dot(n, sH), 0.0, 1.0) * (1.0 - abs(n.y));\n  vec3 skyB = skyIrradianceAvg(n); skyB=mix(vec3(dot(skyB,vec3(.2126,.7152,.0722))),skyB,.48); skyB*=.82;\n  vec3 ambient = diffC * (skyB + groundB*1.25 + facadeB*1.25) * ao + envSpec * mix(0.55, 1.0, sh);\n\n  if(uStudy>1.5){vec3 local=neighborhoodDiffuse(vPos,Ng);vec3 irradiance=mix(skyB+groundB*1.25+facadeB*1.25,local,.70);if(uStudy>4.5){float lum=dot(local,vec3(.2126,.7152,.0722));local=mix(vec3(lum)*vec3(1.06,1.,.93),local,.35);irradiance=mix(skyB+groundB*1.25+facadeB*1.25,local,.45);irradiance+=uSunColor*.055*(1.-max(Ng.y,0.));}ambient=diffC*irradiance*mix(.62,1.,ao)+envSpec*mix(.72,1.,sh);}\n  vec3 col = direct + ambient + mix(M0.rgb,albedo,uStoreMaterial) * M3.w; if(uStoreMaterial>.5 && vAge<-.5) col += albedo * .22;   // M3.w = 발광 세기 (신호등 등)\n\n  // ── 유리 뒤 실내\n  if (interior) {\n    vec3 dp1 = dFdx(vPos), dp2 = dFdy(vPos);\n    vec2 du1 = dFdx(vUV), du2 = dFdy(vUV);\n    float det = du1.x * du2.y - du2.x * du1.y;\n    vec3 dpdu = (dp1 * du2.y - dp2 * du1.y) / det, dpdv = (dp2 * du1.x - dp1 * du2.x) / det;\n    float Wp = clamp(length(dpdu), 0.3, 12.0), Hp = clamp(length(dpdv), 0.3, 6.0);\n    vec3 Tt = normalize(dpdu - Ng * dot(dpdu, Ng)), Bb = normalize(cross(Ng, Tt));\n    if (dot(Bb, vec3(0.0, 1.0, 0.0)) < 0.0) Bb = -Bb;\n    float frost;\n    vec3 inside = interiorRad(clamp(vUV, 0.0, 1.0), roomSeed, -V, Tt, Bb, Ng, Wp, Hp, M4, frost);\n    float Fg = 0.06 + 0.94 * pow(1.0 - NdV, 5.0);\n    if(uStudy>.5)Fg=.04+.96*pow(1.-NdV,5.);\n    vec3 tint = vec3(0.86, 0.92, 0.9);                       // 판유리 녹색 투과\n    vec3 envG = envRadiance(reflect(-V, Ng), mix(0.03, 0.35, frost), vPos);\n    if(uStudy>.5)envG=localRadiance(vPos+Ng*.45,reflect(-V,Ng),mix(.03,.35,frost));\n    float dirt = 0.06 + 0.08 * h1(roomSeed * 31.0);                          // 유리 오염 산란\n    col = inside * tint * (1.0 - Fg) * (1.0 - dirt) + envG * Fg * (uStudy>.5?mix(.75,1.,specOcc):specOcc) + skyIrradianceAvg(Ng) * dirt * 0.35 + spec * E * NdL * sh;\n  }\n  col = aerial(col, uCamPos, vPos);\n  if(uStudy>2.5){vec3 delta=vPos-uCamPos;float dist=length(delta);vec3 d=delta/max(dist,.001);float k=clamp(delta.y/750.,-3.,3.);float density=(uStudy>4.5?.00078:.00115)*exp(-max(uCamPos.y,0.)/750.);float od=density*max(dist-12.,0.)*(abs(k)>.001?(1.-exp(-k))/k:1.);vec3 air=skyRadiance(normalize(vec3(d.x,max(.025,d.y),d.z)));col=mix(col,air,1.-exp(-od));}\n\n  col = min(col, vec3(2000.0));\n  if (any(isnan(col))) col = vec3(0.0);\n  gl_FragColor = vec4(gradeOutput(col), uStoreAlpha);\n}\n";
const skyVertex = "precision highp float;attribute vec3 position;uniform mat4 worldViewProjection;varying vec3 dir;void main(){dir=position;gl_Position=worldViewProjection*vec4(position,1.0); }";
const skyFragment = "precision highp float;\nprecision highp int;\n\nconst float PI = 3.14159265;\nuniform vec3 uSunDir;       // 태양을 향하는 단위벡터\nuniform vec3 uSunColor;     // 태양 복사휘도 스케일 (E = uSunColor * PI)\nuniform vec3 uSkyZenith;\nuniform vec3 uSkyHorizon;\nuniform vec3 uGroundColor;  // 지면 반사광(바운스) 근사\nuniform float uFogDensity;\nuniform float uFogFalloff;\n\nfloat hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * mu, 1.5)); }\n\nvec3 skyRadiance(vec3 d) {\n  float y = d.y;\n  float h = clamp(y, 0.0, 1.0);\n  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(h, 0.42));\n  float mu = dot(d, uSunDir);\n  // 태양 쪽 수평선 밝아짐 + 미 산란 헤일로\n  sky += uSunColor * (0.10 * pow(max(mu, 0.0), 5.0) * (1.0 - h) + 0.035 * hg(mu, 0.80) * 4.0 * PI * 0.08);\n  if (y < 0.0) {\n    vec3 below = mix(uSkyHorizon * 0.85, uGroundColor * 0.9, clamp(-y * 4.0, 0.0, 1.0));\n    sky = mix(sky, below, clamp(-y * 12.0, 0.0, 1.0));\n  }\n  return sky;\n}\n\nvec3 skyIrradianceAvg(vec3 n) {\n  // 반구 평균 휘도 근사: 천정/수평/지면 + 태양측 비대칭\n  float up = n.y * 0.5 + 0.5;\n  vec3 skyAvg = mix(uSkyHorizon, uSkyZenith, 0.38);\n  vec3 L = mix(uGroundColor, skyAvg, smoothstep(0.0, 1.0, up));\n  vec3 sh = normalize(vec3(uSunDir.x, 0.25, uSunDir.z));\n  L += uSunColor * 0.035 * max(dot(n, sh), 0.0);\n  return L;\n}\n\n// ── 절차적 적운층 (고도 1600m 평면, 주기 없는 값 노이즈 fbm)\nuniform float uCloudCover;\nuniform vec2 uCloudOffset;\nfloat chash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nfloat cnoise(vec2 p) {\n  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);\n  return mix(mix(chash(i), chash(i + vec2(1, 0)), f.x), mix(chash(i + vec2(0, 1)), chash(i + vec2(1, 1)), f.x), f.y);\n}\nfloat cfbm(vec2 p, int oct) {\n  float s = 0.0, a = 0.5;\n  for (int i = 0; i < 6; ++i) { if (i >= oct) break; s += a * cnoise(p); p = p * 2.07 + vec2(1.7, 9.2); a *= 0.5; }\n  return s;\n}\nfloat cloudDensity(vec2 xz, int oct) {\n  vec2 p = (xz + uCloudOffset) * 0.00085;\n  float base = cfbm(p, oct);\n  float big = cnoise(p * 0.23 + 3.1);                          // 구름 무리(덩어리) 분포\n  float cov = uCloudCover * mix(0.55, 1.35, big);\n  return smoothstep(1.0 - cov, 1.0 - cov + 0.22, base);\n}\nconst float CLOUD_H = 1600.0;\nvec4 cloudLayer(vec3 ro, vec3 d) {\n  if (d.y <= 0.012 || uCloudCover <= 0.0) return vec4(0.0);\n  float t = (CLOUD_H - ro.y) / d.y;\n  vec2 xz = ro.xz + d.xz * t;\n  float dens = cloudDensity(xz, d.y > 0.16 ? 6 : (d.y > 0.07 ? 4 : 3));   // 수평선 쪽 구름은 픽셀보다 잘아서 지글거린다\n  if (dens <= 0.002) return vec4(0.0);\n  vec2 sd = normalize(uSunDir.xz + 1e-4) * 220.0;\n  float d1 = cloudDensity(xz + sd, 5), d2 = cloudDensity(xz + sd * 2.0, 4);\n  float lit = clamp(1.0 - (d1 * 0.55 + d2 * 0.35) + (dens - d1) * 0.6, 0.18, 1.0);   // 태양 쪽이 얇을수록 밝음\n  vec3 shade = uSkyZenith * 1.25 + vec3(0.30, 0.33, 0.40);                             // 그늘진 하부(푸른 회색)\n  vec3 lite = uSunColor * 0.62 + vec3(0.62, 0.62, 0.64);                               // 볕 받는 상부(흰빛)\n  vec3 col = mix(shade, lite, lit);\n  float mu = max(dot(d, uSunDir), 0.0);\n  col += uSunColor * (1.0 - dens) * (0.5 * pow(mu, 6.0) + 0.15);                       // 가장자리 은빛\n  float fade = smoothstep(0.015, 0.16, d.y);\n  col = mix(uSkyHorizon * 1.05, col, smoothstep(0.0, 0.25, d.y) * 0.6 + 0.4);         // 원거리 대기\n  return vec4(col, dens * fade);\n}\nfloat cloudShadow(vec3 wp) {\n  if (uCloudCover <= 0.0) return 1.0;\n  vec2 xz = wp.xz + uSunDir.xz / max(uSunDir.y, 0.15) * (CLOUD_H - wp.y);\n  return 1.0 - 0.72 * cloudDensity(xz, 3);\n}\n\nvec3 aerial(vec3 col, vec3 cam, vec3 wp) {\n  vec3 v = wp - cam;\n  float dist = length(v);\n  vec3 d = v / max(dist, 1e-4);\n  float k = uFogFalloff * v.y;\n  float dens = uFogDensity * exp(-uFogFalloff * max(cam.y, 0.0));\n  float integ = dens * dist * (abs(k) > 1e-4 ? (1.0 - exp(-k)) / k : 1.0);\n  float T = exp(-integ);\n  vec3 fogCol = uSkyHorizon * 0.95 + uSunColor * (0.30 * pow(max(dot(d, uSunDir), 0.0), 6.0) + 0.02);\n  return col * T + fogCol * (1.0 - T);\n}\nvec3 aces(vec3 x) {\n  // ACES fitted (Hill): RRT+ODT 근사\n  const mat3 i = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);\n  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);\n  vec3 v = i * x;\n  vec3 a = v * (v + 0.0245786) - 0.000090537;\n  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;\n  return clamp(o * (a / b), 0.0, 1.0);\n}\nvec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }\n\nuniform float uStudy; uniform float uExposure; uniform vec4 uGrade; uniform vec3 uShadowTint; uniform vec3 uHighTint;\nvec3 gradeOutput(vec3 c){c=toSRGB(aces(max(c*uExposure*(uStudy>3.5?.90:1.),vec3(0.0))));float l=dot(c,vec3(.2126,.7152,.0722));float satNow=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,(uStudy>3.5?1.0:uGrade.x)*(1.0+(uStudy>3.5?0.0:uGrade.z)*(1.0-satNow)));c=(c-.5)*(uStudy>3.5?.97:uGrade.y)+.5+uGrade.w;c+=uShadowTint*pow(1.0-l,2.0)+uHighTint*l*l;return clamp(c,0.0,1.0);}\n\nvarying vec3 dir;\nuniform vec3 uCamPos;\n\n\n\nfloat vh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}\nfloat vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(vh(i),vh(i+vec3(1,0,0)),f.x),mix(vh(i+vec3(0,1,0)),vh(i+vec3(1,1,0)),f.x),f.y),mix(mix(vh(i+vec3(0,0,1)),vh(i+vec3(1,0,1)),f.x),mix(vh(i+vec3(0,1,1)),vh(i+vec3(1,1,1)),f.x),f.y),f.z);}\nfloat cloud3(vec3 p){\n vec2 q=(p.xz+uCloudOffset)*.00072;\n float h=(p.y-850.)/1700.;\n float bank=cfbm(q*.62+vec2(3.,1.),4);\n float top=mix(.33,1.0,smoothstep(.30,.70,bank));\n float profile=smoothstep(0.,.12,h)*(1.-smoothstep(top*.65,top,h));\n float body=vn(vec3(q*2.,h*2.6))*.62+vn(vec3(q*4.1,h*5.7))*.25+vn(vec3(q*9.2,h*11.))*.13;\n return smoothstep(.55,.75,body+(bank-.47)*.64+(uCloudCover-.48)*.40)*profile;\n}\nvec4 cumulus(vec3 ro,vec3 d){\n if(d.y<.018||uCloudCover<.01)return vec4(0.);\n float a=max(0.,(850.-ro.y)/d.y),b=min((2550.-ro.y)/d.y,26000.);if(b<=a)return vec4(0.);\n float ds=(b-a)/56.;float tr=1.;vec3 sum=vec3(0.);\n for(int i=0;i<56;i++){vec3 p=ro+d*(a+(float(i)+.2+.6*vh(floor(d*2400.)))*ds);float den=cloud3(p);if(den>.004){\n float light=exp(-2.8*(cloud3(p+uSunDir*190.)*.65+cloud3(p+uSunDir*480.)*.9));\n vec3 col=mix(vec3(.45,.61,.78),vec3(3.0,2.75,2.15),light);float alpha=1.-exp(-den*ds*.0055);sum+=tr*alpha*col;tr*=1.-alpha;if(tr<.015)break;}}\n float op=1.-tr;vec3 col=sum/max(.0001,op);float fade=smoothstep(.018,.13,d.y);return vec4(mix(uSkyHorizon,col,.55+.45*fade),op*fade);\n}\n\nvoid main() {\n  vec3 d = normalize(dir);\n  vec3 c = skyRadiance(d);\n  float mu = dot(d, uSunDir);\n  c += uSunColor * 60.0 * smoothstep(0.99996, 0.99999, mu);\n  vec3 ro = uCamPos;\n  vec4 cl = cumulus(ro,d);\n  c = mix(c, cl.rgb, cl.a);\ngl_FragColor = vec4(gradeOutput(c), 1.0);\n}\n";

const lightFieldSize = 512;


const common = [
    'world',
    'worldViewProjection',
    'uCamPos',
    'uSunDir',
    'uSunColor',
    'uSkyZenith',
    'uSkyHorizon',
    'uGroundColor',
    'uFogDensity',
    'uFogFalloff',
    'uCloudCover',
    'uCloudOffset',
    'uExposure',
    'uGrade',
    'uShadowTint',
    'uHighTint',
    'uStudy'
];
/** 태양 카메라에만 보이는 레이어(주차 차량 그림자 대역) */
export const SHADOW_ONLY = 0x20000000;
/** 가려졌거나 먼 물체: 플레이어 카메라에서만 빠진다 */
const HIDDEN = 0x40000000;
class OriginalLook {
    scene;
    field;
    textures = new Map();
    materials = [];
    sky;
    lightCamera;
    shadow;
    depthMaterial;
    lightVP;
    contact;
    contactMaterial;
    sun;
    settings;
    renderRecords = [];
    visibilityAt = null;
    performanceTier = 0;
    contactEnabled = true;
    constructor(scene, lighting, meta, bytes, lightField){
        this.scene = scene;
        const b = B();
        if (scene.getEngine().webGLVersion < 2) throw Error('Original Seoul shading requires WebGL2');
        const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
        const maxTexture = Math.min(scene.getEngine().getCaps().maxTextureSize || 4096,mobile?2048:4096);
        let offset = 0;
        for (const [i, p] of meta.patterns.entries()){
            const N = p.size ?? meta.size, stride = N * N * 4;
            const tex = (at)=>{
                const source = new Uint8Array(bytes, at, stride), size = Math.min(N,maxTexture);
                let pixels=source;
                if(size<N){
                    pixels=new Uint8Array(size*size*4);
                    const k=N/size;
                    for(let y=0;y<size;y++)for(let x=0;x<size;x++)for(let c=0;c<4;c++){
                        let sum=0;
                        for(let v=0;v<k;v++)for(let u=0;u<k;u++)sum+=source[((y*k+v)*N+x*k+u)*4+c];
                        pixels[(y*size+x)*4+c]=sum/(k*k);
                    }
                }
                const t = new b.RawTexture(pixels, size, size, b.Engine.TEXTUREFORMAT_RGBA, scene, true, false, b.Texture.TRILINEAR_SAMPLINGMODE, b.Engine.TEXTURETYPE_UNSIGNED_BYTE);
                t.wrapU = t.wrapV = p.name === 'haru-atlas' ? b.Texture.CLAMP_ADDRESSMODE : b.Texture.WRAP_ADDRESSMODE;
                t.anisotropicFilteringLevel = mobile ? 2 : 8;
                t.gammaSpace = false;
                return t;
            };
            this.textures.set(p.name, {
                a: tex(offset),
                n: tex(offset + stride),
                tile: p.tile,
                layer: i
            });
            offset += stride * 2;
        }
        if (bytes.byteLength !== offset) throw Error('Pattern data size mismatch');
        const l = lighting, st = l.style ?? {}, rad = Math.PI / 180, az = l.sunAzimuthDeg * rad, el = l.sunElevationDeg * rad;
        const t0 = Math.max(0, Math.min(1, l.sunElevationDeg / 40)), t = t0 * t0 * (3 - 2 * t0), mix = (a, c, f)=>a * (1 - f) + c * f, vec = (a)=>new b.Vector3(...a), color = [
            mix(1, 1, t),
            mix(.60, .95, t),
            mix(.33, .88, t)
        ].map((x)=>x * mix(1.7, 3.3, t)), zen = st.skyZenith ?? [
            .105,
            .230,
            .520
        ], hor = st.skyHorizon ?? [
            .8,
            .86,
            .95
        ];
        this.sun = vec([
            Math.sin(az) * Math.cos(el),
            Math.sin(el),
            -Math.cos(az) * Math.cos(el)
        ]);
        this.settings = {
            uSunDir: this.sun,
            uSunColor: vec(color),
            uSkyZenith: vec(zen),
            uSkyHorizon: vec(hor),
            uGroundColor: vec(color.map((x, i)=>(x * Math.sin(el) * .55 + hor[i] * .62 + zen[i] * .38) * .2)),
            uFogDensity: (.00018 + .00008 * l.turbidity) * (st.haze ?? 1),
            uFogFalloff: 1 / 600,
            uCloudCover: st.cloudCover ?? 0,
            uCloudOffset: new b.Vector2(...st.cloudOffset ?? [
                0,
                0
            ]),
            uExposure: .78 * Math.pow(2, l.exposureEV ?? 0),
            uGrade: new b.Vector4(st.saturation ?? 1, st.contrast ?? 1, st.vibrance ?? 0, st.lift ?? 0),
            uShadowTint: vec(st.shadowTint ?? [
                0,
                0,
                0
            ]),
            uHighTint: vec(st.highTint ?? [
                0,
                0,
                0
            ])
        };
        const field = new Uint8Array(lightField);
        this.field = new b.RawTexture(field, lightFieldSize, lightFieldSize, b.Engine.TEXTUREFORMAT_RGBA, scene, false, false, b.Texture.NEAREST_SAMPLINGMODE, b.Engine.TEXTURETYPE_UNSIGNED_BYTE);
        this.field.wrapU = this.field.wrapV = b.Texture.CLAMP_ADDRESSMODE;
        this.field.gammaSpace = false;
        this.lightVP = b.Matrix.Identity();
    }
    bind(m) {
        for (const [k, v] of Object.entries(this.settings)){
            if (typeof v === 'number') m.setFloat(k, v);
            else if (k === 'uGrade') m.setVector4(k, v);
            else if (k === 'uCloudOffset') m.setVector2(k, v);
            else m.setVector3(k, v);
        }
        m.setVector3('uCamPos', this.scene.activeCamera.position);
    }
    material(m) {
        const b = B(), p = this.textures.get(m.tex?.pattern ?? 'flat') ?? this.textures.get('flat'), t = m.tex ?? {}, s = new b.ShaderMaterial(m.id, this.scene, {
            vertexSource: worldVertex,
            fragmentSource: worldFragment
        }, {
            attributes: [
                'position',
                'normal',
                'uv',
                'color'
            ],
            uniforms: [
                ...common,
                'M0',
                'M1',
                'M2',
                'M3',
                'M4',
                'uLightVP',
                'uShadowTexel',
                'uShadowMeters',
                'uDynVP',
                'uHasDyn',
                'uDynTexel',
                'uHasShadow',
                'uCameraVP',
                'uHasContact',
                'uGlassMaterial',
                'uStoreMaterial',
                'uStoreAlpha'
            ],
            needAlphaBlending: (m.alpha ?? 1) < .999,
            samplers: [
                'uAlbArr',
                'uNrmArr',
                'uShadow',
                'uShadowDyn',
                'uContactDepth',
                'uLightField'
            ]
        });
        s.backFaceCulling = false;
        s.sideOrientation = b.Material.CounterClockWiseSideOrientation;
        const weather = m.storeMaterial ? 0 : /^(curtain_glass|metal_panel|water_tank|ctx_glass)/.test(m.id) ? .15 : /^(window_glass|glass_store)$/.test(m.id) ? .1 : /^(mountain|ground_far|tree_leaf|plant_green)$/.test(m.id) ? 0 : m.id === 'giwa' ? .45 : /^(car_|tire)/.test(m.id) ? .12 : .75;
        const v4 = (x)=>new b.Vector4(...x), tile = t.tile ?? p.tile, inter = t.interior ?? [
            0,
            0,
            0,
            0
        ];
        s.setVector4('M0', v4([
            ...m.albedo,
            m.rough
        ]));
        s.setVector4('M1', v4([
            m.metal,
            weather,
            p.layer,
            t.normal ?? 1
        ]));
        s.setVector4('M2', v4([
            ...t.secondary ?? m.albedo,
            t.secRough ?? m.rough
        ]));
        s.setVector4('M3', v4([
            tile[0],
            tile[1],
            t.cavity ?? 1,
            t.emissive ?? 0
        ]));
        s.setVector4('M4', v4([
            inter[0],
            inter[1],
            inter[2],
            t.baseBand ? 1 : inter[3]
        ]));
        s.setFloat('uGlassMaterial', /^(curtain_glass|ctx_glass|window_glass|glass_store|car_glass)$/.test(m.id) ? 1 : 0);
        s.setFloat('uStoreMaterial', m.storeMaterial ? 1 : 0);
        s.setFloat('uStoreAlpha', m.alpha ?? 1);
        s.alpha = m.alpha ?? 1;
        s.disableDepthWrite = (m.alpha ?? 1) < .999;
        s.setTexture('uLightField', this.field);
        s.setTexture('uAlbArr', p.a);
        s.setTexture('uNrmArr', p.n);
        s.setTexture('uShadow', p.a);
        s.setTexture('uShadowDyn', p.a);
        s.setFloat('uHasDyn', 0);
        s.setFloat('uDynTexel', 1 / 1024);
        s.setFloat('uShadowMeters', .05);
        s.setMatrix('uDynVP', this.lightVP);
        s.setFloat('uHasShadow', 0);
        s.setFloat('uShadowTexel', 1 / 3072);
        s.setFloat('uHasContact', 0);
        s.setTexture('uContactDepth', p.a);
        s.setMatrix('uLightVP', this.lightVP);
        this.bind(s);
        this.materials.push(s);
        return s;
    }
    createSky() {
        const b = B(), mesh = b.MeshBuilder.CreateSphere('original-sky', {
            diameter: 10000,
            segments: 32,
            sideOrientation: b.Mesh.BACKSIDE
        }, this.scene), s = new b.ShaderMaterial('original-sky', this.scene, {
            vertexSource: skyVertex,
            fragmentSource: skyFragment
        }, {
            attributes: [
                'position'
            ],
            uniforms: common
        });
        s.backFaceCulling = false;
        s.disableDepthWrite = true;
        mesh.material = s;
        mesh.infiniteDistance = true;
        mesh.sortKey = 2e9; // 구름 계산이 비싸다: 건물에 안 가린 픽셀에서만 돌게 맨 나중에
        mesh.isPickable = false;
        mesh.renderingGroupId = 0;
        this.bind(s);
        this.sky = s;
        return mesh;
    }
    enableShadows(camera, mobile = false, additionalCasters = [], visibility = null) {
        this.mobile = mobile;
        this.visibility = visibility;
        const b = B(), scene = this.scene;
        const depthTarget = (name, size, cam) => {
            const t = new b.RenderTargetTexture(name, size, scene, false, true, b.Engine.TEXTURETYPE_UNSIGNED_BYTE, false, b.Texture.NEAREST_SAMPLINGMODE, true);
            t.wrapU = t.wrapV = b.Texture.CLAMP_ADDRESSMODE;
            t.activeCamera = cam;
            t.clearColor = new b.Color4(1, 1, 1, 1);
            t.renderParticles = t.renderSprites = false;
            t.renderList = [];
            return t;
        };
        const depthShader = (name, value) => {
            const m = new b.ShaderMaterial(name, scene, {
                vertexSource: 'precision highp float;attribute vec3 position;\n#include<instancesDeclaration>\nuniform mat4 viewProjection;\nvoid main(){\n#include<instancesVertex>\ngl_Position=viewProjection*finalWorld*vec4(position,1.0);}',
                fragmentSource: `precision highp float;void main(){float d=min(${value},.999999);vec3 e=fract(d*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);gl_FragColor=vec4(e,1.);}`
            }, { attributes: ['position'], uniforms: ['world', 'viewProjection'] });
            m.backFaceCulling = false;
            return m;
        };
        const sunCamera = (name, half, mask) => {
            const c = new b.FreeCamera(name, new b.Vector3(0, 100, 0), scene);
            c.mode = b.Camera.ORTHOGRAPHIC_CAMERA;
            c.minZ = .1; c.maxZ = 400;
            c.orthoLeft = c.orthoBottom = -half;
            c.orthoRight = c.orthoTop = half;
            c.layerMask = mask;
            return c;
        };
        this.depthMaterial = depthShader('original-shadow-depth', 'gl_FragCoord.z');
        this.contactMaterial = depthShader('metric-depth', '1./gl_FragCoord.w/120.');
        // 정적 그림자: 해가 고정이라 도시 그림자는 기준점이 옮겨질 때만 다시 그린다
        this.shadowSize = mobile ? 1024 : 2048;
        this.shadowHalf = 56;
        this.lightCamera = sunCamera('sun-shadow-camera', this.shadowHalf, SHADOW_ONLY | HIDDEN | 0x0fffffff);
        this.shadow = depthTarget('original-sun-depth', this.shadowSize, this.lightCamera);
        this.shadowFrames = 0;
        // 동적 그림자: 가까운 차량·인체만 매 프레임
        this.dynSize = mobile ? 512 : 1024;
        this.dynHalf = 14;
        this.dynCamera = sunCamera('sun-dynamic-camera', this.dynHalf, 0xffffffff);
        this.dynShadow = depthTarget('sun-dynamic-depth', this.dynSize, this.dynCamera);
        this.dynCasters = [];
        this.addDynamicCasters(additionalCasters);
        scene.customRenderTargets.push(this.dynShadow);

        const all = scene.meshes.filter(m=>m.isVisible && m.material && this.materials.includes(m.material));
        const solid = all.filter(m=>(m.material.alpha ?? 1) > .999);
        this.renderRecords = all.map(mesh=>{
            if (!mesh.isWorldMatrixFrozen) mesh.computeWorldMatrix(true);
            const meta = mesh.metadata ?? {};
            return { mesh, detail: !!meta.cityDetail, fixed: !!meta.cityStatic, object: visibility?.index.get(meta.object), backdrop: !!meta.backdrop };
        });
        this.shadowCasters = solid.filter(m=>!m.metadata?.backdrop);
        this.contactCasters = this.shadowCasters;
        for (const m of this.shadowCasters) this.shadow.setMaterialForRendering(m, this.depthMaterial);
        scene.activeCamera = camera;
        this.contact = depthTarget('metric-camera-depth', { ratio: mobile ? .35 : .5 }, camera);
        for (const m of this.contactCasters) this.contact.setMaterialForRendering(m, this.contactMaterial);
        scene.customRenderTargets.push(this.contact);
        for (const m of this.materials){
            m.setTexture('uShadow', this.shadow);
            m.setFloat('uHasShadow', 1);
            m.setFloat('uShadowTexel', 1 / this.shadowSize);
            m.setFloat('uShadowMeters', 2 * this.shadowHalf / this.shadowSize);
            m.setTexture('uShadowDyn', this.dynShadow);
            m.setFloat('uDynTexel', 1 / this.dynSize);
            m.setTexture('uContactDepth', this.contact);
            m.setFloat('uHasContact', 1);
        }
        // 가까운 것부터 그려 무거운 조각 셰이더가 가려진 픽셀에서 돌지 않게 한다
        scene.setRenderingOrder(0, (x, y) => (x.getMesh().sortKey ?? 0) - (y.getMesh().sortKey ?? 0));
        this.setPerformanceTier(mobile ? 1 : 0);
        this.update(camera, true);
    }
    addStaticCasters(meshes) {
        for (const m of meshes) { this.shadow.setMaterialForRendering(m, this.depthMaterial); this.shadowCasters.push(m); }
        this.invalidateShadow();
    }
    addDynamicCasters(meshes) {
        for (const m of meshes) {
            if ((m.material?.alpha ?? 1) < .999) continue;
            this.dynShadow.setMaterialForRendering(m, this.depthMaterial);
            this.dynCasters.push(m);
        }
    }
    invalidateShadow() { this.shadowCenter = null; }
    setPerformanceTier(tier){
        tier=Math.max(0,Math.min(2,tier));
        const enabled=tier===0;
        if(enabled!==this.contactEnabled){
            this.contactEnabled=enabled;
            const targets=this.scene.customRenderTargets;
            const i=targets.indexOf(this.contact);
            if(enabled&&i<0)targets.push(this.contact);else if(!enabled&&i>=0)targets.splice(i,1);
            for(const m of this.materials)m.setFloat('uHasContact',enabled?1:0);
        }
        if(tier!==this.performanceTier){
            this.performanceTier=tier;
            this.visibilityAt=null;
        }
    }
    distanceSquared(mesh,position){
        const bb=mesh.getBoundingInfo().boundingBox, lo=bb.minimumWorld, hi=bb.maximumWorld;
        const dx=Math.max(lo.x-position.x,0,position.x-hi.x);
        const dy=Math.max(lo.y-position.y,0,position.y-hi.y);
        const dz=Math.max(lo.z-position.z,0,position.z-hi.z);
        return dx*dx+dy*dy+dz*dz;
    }
    /** 태양 카메라를 텍셀 격자에 맞춰 놓는다: 옮겨도 그림자 가장자리가 기어 다니지 않는다 */
    placeSun(cam, at, half, size) {
        const b = B(), texel = 2 * half / size;
        const right = b.Vector3.Cross(b.Vector3.Up(), this.sun).normalize(), up = b.Vector3.Cross(this.sun, right);
        const u = b.Vector3.Dot(at, right), v = b.Vector3.Dot(at, up), w = b.Vector3.Dot(at, this.sun);
        const c = right.scale(Math.round(u / texel) * texel).addInPlace(up.scale(Math.round(v / texel) * texel)).addInPlace(this.sun.scale(w));
        cam.position.copyFrom(c).addInPlace(this.sun.scale(160));
        cam.setTarget(c);
        return cam.getViewMatrix(true).multiply(cam.getProjectionMatrix(true));
    }
    update(camera, force=false) {
        if(!camera)return;
        const b=B(), pos=camera.position;
        for (const m of this.materials)m.setVector3('uCamPos', pos);
        if (this.sky) this.sky.setVector3('uCamPos', pos);
        if (!this.lightCamera) return;
        const targets=this.scene.customRenderTargets;
        const moved=force || !this.visibilityAt || b.Vector3.DistanceSquared(pos,this.visibilityAt)>9;
        const cell=this.visibility?.locate(pos);
        if(moved || cell){
            this.visibilityAt=pos.clone();
            const tier=this.performanceTier;
            for(const rec of this.renderRecords){
                if(rec.backdrop)continue;
                const mesh=rec.mesh, distance=this.distanceSquared(mesh,pos);
                mesh.sortKey=distance;
                if(!rec.fixed)continue;
                const max=(rec.detail?[46,34,24][tier]:tier===2?130:this.mobile?160:240)+(mesh.layerMask===HIDDEN?0:5);
                const on=distance<max*max && (!this.visibility || this.visibility.visible(rec.object));
                mesh.layerMask=on?0x0fffffff:HIDDEN;
            }
            this.contact.renderList=this.contactEnabled?this.contactCasters.filter(m=>m.layerMask!==HIDDEN && m.sortKey<28*28):[];
        }
        if(force || !this.shadowCenter || b.Vector3.DistanceSquared(pos,this.shadowCenter)>100){
            this.shadowCenter=pos.clone();
            this.onShadowRedraw?.();
            const detail=this.mobile?0:20;
            // 화면에서 가려진 건물(HIDDEN 레이어)도 그림자는 드리운다
            this.shadow.renderList=this.shadowCasters.filter(m=>{
                if(m.hasThinInstances)return true;
                const d=this.distanceSquared(m,pos);
                return m.metadata?.cityDetail ? d<detail*detail : d<62*62;
            });
            this.lightVP=this.placeSun(this.lightCamera,pos,this.shadowHalf,this.shadowSize);
            for(const m of this.materials)m.setMatrix('uLightVP',this.lightVP);
            this.shadowFrames=2;
            if(!targets.includes(this.shadow))targets.push(this.shadow);
        }else if(this.shadowFrames>0){
            const ready=this.shadow.renderList.every(m=>this.depthMaterial.isReady(m,m.hasThinInstances));
            if(ready && --this.shadowFrames===0)targets.splice(targets.indexOf(this.shadow),1);
        }
        const near=this.dynCasters.filter(m=>m.isEnabled() && m.isVisible && b.Vector3.DistanceSquared(m.getAbsolutePosition(),pos)<20*20);
        this.dynShadow.renderList=near;
        const has=near.length>0, dynVP=has?this.placeSun(this.dynCamera,pos,this.dynHalf,this.dynSize):null;
        const cameraVP=this.contactEnabled?camera.getViewMatrix(true).multiply(camera.getProjectionMatrix(true)):null;
        for (const m of this.materials){
            if(cameraVP)m.setMatrix('uCameraVP', cameraVP);
            m.setFloat('uHasDyn',has?1:0);
            if(has)m.setMatrix('uDynVP',dynVP);
        }
    }
}

const xyz = (v)=>[
        v.x,
        v.y,
        v.z
    ];
const xyzw = (v)=>[
        v.x,
        v.y,
        v.z,
        v.w
    ];
const V = (v)=>new (B()).Vector3(...v);
const Q = (v)=>new (B()).Quaternion(...v);
const surface = (id)=>({
        id,
        friction: /glass|metal|tile|paint/.test(id) ? .45 : /wood/.test(id) ? .65 : .82,
        restitution: .04
    });
class GameWorld {
    scene;
    physics;
    look;
    entities = new Map();
    owners = new Map();
    materials = [];
    batches = new Map();
    solids = new Map();
    queries = new Map();
    kinematics = [];
    articulated = new Map();
    link = null;
    constructor(scene, physics, look, street){
        this.street = street;
        this.scene = scene;
        this.physics = physics;
        this.look = look;
        if (!scene.useRightHandedSystem) throw Error('RH required');
    }
    load(data, bin) {
        const b = B();
        if (data.version !== 2 || data.vertexStride !== 9 || !data.frame.startsWith('RH;')) throw Error('Unsupported world frame');
        if (this.entities.size) throw Error('World already loaded');
        this.materials = data.materials.map((m)=>this.look.material(m));
        for (const r of data.entities){
            if (this.entities.has(r.id)) throw Error('Duplicate ' + r.id);
            if (r.parentId && !this.entities.has(r.parentId)) throw Error('Parent must precede child ' + r.id);
            const node = new b.TransformNode(r.id, this.scene);
            node.position = V(r.worldOrigin);
            node.rotationQuaternion = Q(r.rotation);
            const anchors = r.operable ? [
                {
                    id: r.id + '/handle',
                    entityId: r.id,
                    localPosition: [
                        r.right[0] * (r.width - .12),
                        Math.min(1, r.height * .6),
                        r.right[2] * (r.width - .12)
                    ],
                    localNormal: r.normal,
                    purpose: 'handle'
                }
            ] : r.storeDoor ? [
                {
                    id: r.id + '/handle',
                    entityId: r.id,
                    localPosition: r.doorAnchor ?? r.colliderOffset ?? [
                        0,
                        0,
                        0
                    ],
                    localNormal: r.doorNormal ?? [
                        0,
                        0,
                        1
                    ],
                    purpose: 'handle'
                }
            ] : r.prop === 'platform' ? [
                {
                    id: r.id + '/top',
                    entityId: r.id,
                    localPosition: [
                        0,
                        r.size[1] / 2,
                        0
                    ],
                    localNormal: [
                        0,
                        1,
                        0
                    ],
                    purpose: 'support'
                }
            ] : [];
            const live = {
                record: r,
                entity: {
                    id: r.id,
                    parentId: r.parentId,
                    kind: r.kind,
                    motion: r.motion,
                    local: {
                        position: r.position,
                        rotation: r.rotation
                    },
                    cellId: r.cellId,
                    anchors,
                    state: {
                        operable: !!(r.operable || r.storeDoor),
                        sku: r.sku,
                        stocked: r.stocked,
                        open: false,
                        raised: false,
                        moving: false
                    }
                },
                node,
                bodies: [],
                target: 0,
                progress: 0
            };
            this.entities.set(r.id, live);
            if(r.motion==='kinematic')this.kinematics.push(live);
            for (const g of r.geometry) this.addGeometry(live, g, bin, data.materials[g.material]);
            if (r.operable) {
                const width = r.width, height = r.height, right = r.right, n = r.normal;
                const leaf = new b.PhysicsShapeBox(V([
                    right[0] * width / 2,
                    height / 2,
                    right[2] * width / 2
                ]), Q([
                    0,
                    0,
                    0,
                    1
                ]), V([
                    Math.abs(right[0]) * width + Math.abs(n[0]) * .07,
                    height,
                    Math.abs(right[2]) * width + Math.abs(n[2]) * .07
                ]), this.scene);
                this.body(node, leaf, live, surface(data.materials[r.material].id));
                const handle = b.MeshBuilder.CreateBox(r.id + '/handle-render', {
                    width: .045,
                    height: .22,
                    depth: .045
                }, this.scene);
                handle.parent = node;
                handle.position = V(anchors[0].localPosition).add(V(n).scale(.065));
                const hm = new b.StandardMaterial(r.id + '/handle-mat', this.scene);
                hm.diffuseColor = new b.Color3(.3, .3, .3);
                handle.material = hm;
            }
            if (r.boxCollider || r.storeDoor) {
                const mat = surface(r.surface ?? 'metal');
                this.body(node, new b.PhysicsShapeBox(V(r.colliderOffset ?? [
                    0,
                    0,
                    0
                ]), Q([
                    0,
                    0,
                    0,
                    1
                ]), V(r.size), this.scene), live, mat);
            }
            if (r.prop) this.prop(live);
            if (r.sign) this.sign(live);
            if(r.motion==='static')node.freezeWorldMatrix();
        }
        this.finishStatic(data.materials);
    }
    /** 정적 지오메트리는 물체(건물·가로 조각)와 재질 단위로 모으고, 움직이는 것만 개별 메시로 만든다. */
    addGeometry(live, g, bin, material) {
        const r = live.record;
        if (r.motion !== 'static') return void this.mesh(r, g, bin, live.node);
        const owner = this.owner(live), kind = r.kind;
        const street = kind === 'streetscape' || kind === 'street-detail';
        const verts = new Float32Array(bin, g.vertexOffset, g.vertexCount * 9), index = new Uint32Array(bin, g.indexOffset, g.indexCount);
        // 매장 네 곳은 벽·진열대 상자 충돌이 따로 있다. 나머지 건물은 전부 막힌다.
        const solid = !g.detail && (r.collision || (kind === 'building' && r.typology !== 'convenience_store') || (kind === 'context' && !/^(asphalt|ground_far|mountain)$/.test(material.id)));
        if (solid) {
            const group = /glass|metal|steel|shutter/.test(material.id) ? 'metal' : /wood|changho/.test(material.id) ? 'wood' : 'concrete';
            const key = (owner ?? live).record.id + '/' + group;
            if (!this.solids.has(key)) this.solids.set(key, { live: owner ?? live, material: material.id, items: [] });
            this.solids.get(key).items.push({ verts, index, origin: r.worldOrigin });
        }
        if ((material.alpha ?? 1) < .999) {
            const m = this.mesh(r, g, bin, live.node);
            m.metadata.object = owner?.record.id;
            return;
        }
        const add = (name, idx) => {
            const key = name + '|' + g.material + '|' + !!g.detail;
            if (!this.batches.has(key)) this.batches.set(key, { object: name, material: g.material, detail: !!g.detail, kind, items: [] });
            this.batches.get(key).items.push({ verts, index: idx, origin: r.worldOrigin });
        };
        if (!street) return add(owner?.record.id ?? r.id, index);
        // 가로 시설: 모형 차량을 빼고 32m 조각으로 나눈다
        const skip = new Uint8Array(index.length / 3), ranges = kind === 'street-detail' ? this.street.skip[material.id] ?? [] : [];
        for (let i = 0; i < ranges.length; i += 2) skip.fill(1, ranges[i], ranges[i] + ranges[i + 1]);
        const chunks = new Map();
        for (let t = 0; t < skip.length; t++) {
            if (skip[t]) continue;
            const a = index[t * 3] * 9, c = index[t * 3 + 1] * 9, d = index[t * 3 + 2] * 9;
            const key = 'street/' + Math.floor((verts[a] + verts[c] + verts[d]) / 96) + ':' + Math.floor((verts[a + 2] + verts[c + 2] + verts[d + 2]) / 96);
            let list = chunks.get(key);
            if (!list) chunks.set(key, list = []);
            list.push(index[t * 3], index[t * 3 + 1], index[t * 3 + 2]);
        }
        for (const [name, list] of chunks) add(name, list);
    }
    owner(live) {
        while (live && live.record.kind !== 'building') live = this.entities.get(live.record.parentId);
        return live;
    }
    finishStatic(materials) {
        const b = B(), layered = new Map();
        // 거의 같은 높이에 겹친 바닥판은 깊이 오프셋으로 순서를 고정한다
        const layer = (material, name, offset) => {
            const key = material + name;
            if (!layered.has(key)) {
                const m = this.look.material(materials[material]);
                m.zOffset = offset; m.zOffsetUnits = offset * 4;
                layered.set(key, m);
            }
            return layered.get(key);
        };
        // 조각난 지오메트리는 쓰는 정점만 남긴다
        const compact = (it) => {
            const remap = new Int32Array(it.verts.length / 9).fill(-1), index = new Uint32Array(it.index.length), used = [];
            for (let k = 0; k < index.length; k++) {
                const i = it.index[k];
                if (remap[i] < 0) { remap[i] = used.length; used.push(i); }
                index[k] = remap[i];
            }
            const verts = new Float32Array(used.length * 9);
            used.forEach((i, k) => verts.set(it.verts.subarray(i * 9, i * 9 + 9), k * 9));
            return { verts, index, origin: it.origin };
        };
        const pack = (items, attributes) => {
            items = items.map(it => it.index instanceof Uint32Array ? it : compact(it));
            let count = 0, total = 0;
            for (const it of items) { count += it.verts.length / 9; total += it.index.length; }
            const p = new Float32Array(count * 3), index = count > 65535 ? new Uint32Array(total) : new Uint16Array(total);
            const n = attributes && new Int8Array(count * 4), uv = attributes && new Float32Array(count * 2), age = attributes && new Float32Array(count);
            let j = 0, k = 0;
            for (const { verts: v, index: src, origin: o } of items) {
                const base = j;
                for (let i = 0; i < v.length; i += 9, j++) {
                    p[j * 3] = v[i] + o[0]; p[j * 3 + 1] = v[i + 1] + o[1]; p[j * 3 + 2] = v[i + 2] + o[2];
                    if (!attributes) continue;
                    n[j * 4] = Math.round(v[i + 3] * 127); n[j * 4 + 1] = Math.round(v[i + 4] * 127); n[j * 4 + 2] = Math.round(v[i + 5] * 127);
                    uv[j * 2] = v[i + 6]; uv[j * 2 + 1] = v[i + 7]; age[j] = v[i + 8];
                }
                for (let i = 0; i < src.length; i++) index[k++] = src[i] + base;
            }
            return { p, n, uv, age, index };
        };
        const engine = this.scene.getEngine();
        for (const [key, batch] of this.batches) {
            const { p, n, uv, age, index } = pack(batch.items, true);
            const m = new b.Mesh('cell/' + key, this.scene);
            m.setVerticesData('position', p, false);
            m.setVerticesBuffer(new b.VertexBuffer(engine, n, 'normal', { stride: 4, size: 3, type: b.VertexBuffer.BYTE, normalized: true, useBytes: true }));
            m.setVerticesBuffer(new b.VertexBuffer(engine, uv, 'uv', { size: 2 }));
            m.setVerticesBuffer(new b.VertexBuffer(engine, age, 'color', { size: 1 }));
            m.setIndices(index);
            const backdrop = batch.kind === 'context' || batch.kind === 'terrain';
            m.material = batch.kind === 'context' ? layer(batch.material, '/context', 3) : batch.kind === 'terrain' ? layer(batch.material, '/terrain', 1.5)
                : batch.kind === 'markings' ? layer(batch.material, '/marking', -1.5) : this.materials[batch.material];
            if (materials[batch.material].id === 'ground_far') m.position.y = -.4;
            m.metadata = { cityStatic: !backdrop, cityDetail: batch.detail, object: batch.object, backdrop };
            m.sortKey = backdrop ? 1e9 : 0;
            m.receiveShadows = true;
            m.isPickable = false;
            m.freezeWorldMatrix();
            m.doNotSyncBoundingInfo = true;
        }
        this.batches.clear();
        for (const [key, { live, material, items }] of this.solids) {
            // 사람·차·카메라가 닿지 않는 높이는 충돌에서 뺀다
            const { p: out, index } = pack(items, false), low = [];
            for (let i = 0; i < index.length; i += 3)
                if (Math.min(out[index[i] * 3 + 1], out[index[i + 1] * 3 + 1], out[index[i + 2] * 3 + 1]) < 14) low.push(index[i], index[i + 1], index[i + 2]);
            if (!low.length) continue;
            const m = new b.Mesh(key + '/collision', this.scene), vd = new b.VertexData();
            vd.positions = out; vd.indices = low;
            vd.applyToMesh(m);
            const host = new b.TransformNode(key + '/collision/host', this.scene);
            host.rotationQuaternion = b.Quaternion.Identity();
            this.body(host, new b.PhysicsShapeMesh(m, this.scene), live, surface(material));
            m.dispose();
            host.freezeWorldMatrix();
        }
        this.solids.clear();
        this.streetBodies();
    }
    /** 가로등·나무·볼라드와 도시 바깥 바닥의 충돌 */
    streetBodies() {
        const b = B(), root = this.entities.get('ikseon/street-furnishing'), one = Q([0, 0, 0, 1]);
        const make = (name, boxes, s) => {
            const shape = new b.PhysicsShapeContainer(this.scene);
            for (const [x, y, z, w, h, d] of boxes) {
                const box = new b.PhysicsShapeBox(V([0, 0, 0]), one, V([w, h, d]), this.scene);
                box.material = { friction: s.friction, restitution: s.restitution };
                shape.addChild(box, V([x, y, z]));
            }
            const host = new b.TransformNode(name, this.scene);
            host.rotationQuaternion = one.clone();
            this.body(host, shape, root, s);
        };
        make('ikseon/street-props/collision', this.street.props, surface('concrete'));
        make('ikseon/outer-ground/collision', [[0, -1, 0, 1300, 2, 1300]], surface('asphalt'));
    }
    mesh(r, g, bin, node) {
        const b = B(), m = new b.Mesh(r.id + '/' + g.material + (g.detail ? '/detail' : ''), this.scene), buf = new Float32Array(bin, g.vertexOffset, g.vertexCount * 9), p = new Float32Array(g.vertexCount * 3), n = new Float32Array(g.vertexCount * 3), uv = new Float32Array(g.vertexCount * 2), colors = new Float32Array(g.vertexCount * 4);
        for(let i = 0, j = 0; i < buf.length; i += 9, j++){
            p[j*3]=buf[i]; p[j*3+1]=buf[i+1]; p[j*3+2]=buf[i+2];
            n[j*3]=buf[i+3]; n[j*3+1]=buf[i+4]; n[j*3+2]=buf[i+5];
            uv[j*2]=buf[i+6]; uv[j*2+1]=buf[i+7];
            colors[j * 4] = buf[i + 8];
            colors[j * 4 + 3] = 1;
        }
        const vd = new b.VertexData();
        vd.positions = p;
        vd.normals = n;
        vd.uvs = uv;
        vd.colors = colors;
        vd.indices = new Uint32Array(bin, g.indexOffset, g.indexCount);
        vd.applyToMesh(m);
        m.material = this.materials[g.material];
        m.metadata={cityStatic:r.motion==='static',cityDetail:!!g.detail};
        m.parent = node;
        m.receiveShadows = true;
        m.isPickable = false;
        return m;
    }
    body(node, shape, live, s) {
        const b = B();
        shape.material = {
            friction: s.friction,
            restitution: s.restitution
        };
        const body = new b.PhysicsBody(node, live.entity.motion === 'dynamic' ? b.PhysicsMotionType.DYNAMIC : live.entity.motion === 'kinematic' ? b.PhysicsMotionType.ANIMATED : b.PhysicsMotionType.STATIC, false, this.scene);
        body.shape = shape;
        if(live.entity.motion==='static'){body.disablePreStep=true;body.disableSync=true;}
        if (live.entity.motion === 'dynamic') body.setMassProperties({
            mass: 12
        });
        live.bodies.push(body);
        this.owners.set(body, {
            live,
            surface: s
        });
        live.entity.surface ??= s;
        return body;
    }
    prop(l) {
        const b = B(), r = l.record, s = r.size, mat = surface(r.surface || 'concrete');
        const color = new b.StandardMaterial(r.id + '/mat', this.scene);
        color.diffuseColor = b.Color3.FromHexString(r.surface === 'wood' ? '#a87b51' : r.surface === 'metal' ? '#586971' : '#aaa59b');
        const box = (name, size, local)=>{
            const m = b.MeshBuilder.CreateBox(name, {
                width: size[0],
                height: size[1],
                depth: size[2]
            }, this.scene);
            m.parent = l.node;
            m.position = V(local);
            m.material = color;
            return m;
        };
        if (r.prop === 'stairs') {
            for(let k = 0; k < 4; k++){
                const h = s[1] * (k + 1) / 4, sz = [
                    s[0],
                    h,
                    s[2] / 4
                ], p = [
                    0,
                    h / 2,
                    -s[2] / 2 + s[2] * (k + .5) / 4
                ];
                const mesh = box(r.id + '/' + k, sz, p);
                mesh.computeWorldMatrix(true);
                const c = new b.TransformNode(mesh.name + '/body', this.scene);
                c.position = mesh.getAbsolutePosition().clone();
                c.rotationQuaternion = Q([
                    0,
                    0,
                    0,
                    1
                ]);
                this.body(c, new b.PhysicsShapeBox(V([
                    0,
                    0,
                    0
                ]), Q([
                    0,
                    0,
                    0,
                    1
                ]), V(sz), this.scene), l, mat);
            }
        } else if (r.prop === 'rock') {
            const mesh = b.MeshBuilder.CreatePolyhedron(r.id + '/shape', {
                type: 2,
                size: 1
            }, this.scene);
            mesh.scaling = V(s).scale(.5);
            mesh.bakeCurrentTransformIntoVertices();
            mesh.parent = l.node;
            mesh.material = color;
            const c = mesh.clone(mesh.name + '/body', null, true);
            c.parent = null;
            c.position = l.node.position.clone();
            c.isVisible = false;
            this.body(c, new b.PhysicsShapeConvexHull(c, this.scene), l, mat);
        } else {
            box(r.id + '/shape', s, [
                0,
                0,
                0
            ]);
            this.body(l.node, new b.PhysicsShapeBox(V([
                0,
                0,
                0
            ]), Q([
                0,
                0,
                0,
                1
            ]), V(s), this.scene), l, mat);
        }
    }
    sign(l) {
        const b = B(), r = l.record, m = b.MeshBuilder.CreatePlane(r.id + '/board', {
            width: 2.2,
            height: .65,
            sideOrientation: b.Mesh.DOUBLESIDE
        }, this.scene);
        m.parent = l.node;
        const n = r.normal;
        m.rotation.y = Math.atan2(n[0], n[2]);
        const t = new b.DynamicTexture(r.id + '/text', {
            width: 512,
            height: 150
        }, this.scene, true);
        t.drawText(r.sign, null, 102, 'bold 70px sans-serif', '#f7efe0', '#273e49', true, true);
        const mat = new b.StandardMaterial(r.id + '/textMat', this.scene);
        mat.diffuseTexture = t;
        mat.emissiveTexture = t;
        mat.emissiveColor = new b.Color3(.25, .25, .25);
        m.material = mat;
    }
    entity(id) {
        const l = this.entities.get(id);
        if (!l) return;
        const pose = this.worldTransform(id);
        const p = l.record.parentId ? this.worldTransform(l.record.parentId) : undefined;
        let local = pose;
        if (p) {
            const inv = Q(p.rotation).conjugate();
            local = {
                position: xyz(V(pose.position).subtract(V(p.position)).applyRotationQuaternion(inv)),
                rotation: xyzw(inv.multiply(Q(pose.rotation)))
            };
        }
        return {
            ...l.entity,
            local,
            state: {
                ...l.entity.state
            }
        };
    }
    worldTransform(id) {
        const l = this.entities.get(id);
        if (l) {
            return {
                position: xyz(l.node.position),
                rotation: xyzw(l.node.rotationQuaternion)
            };
        }
    }
    filter(f) {
        return {
            shouldHitTriggers: false,
            ignoreBody: f?.ignoreEntityId ? this.entities.get(f.ignoreEntityId)?.bodies[0] : undefined
        };
    }
    hit(r, distance, fraction) {
        if (!r.hasHit) return null;
        const o = this.owners.get(r.body);
        if (!o) return null;
        return {
            entityId: o.live.entity.id,
            point: xyz(r.hitPointWorld ?? r.hitPoint),
            normal: xyz(r.hitNormalWorld ?? r.hitNormal),
            distance,
            fraction,
            surface: o.surface
        };
    }
    rayCast(from, to, f) {
        const b = B(), r = new b.PhysicsRaycastResult(), dist = V(to).subtract(V(from)).length();
        if (!dist) return null;
        this.physics.raycast(V(from), V(to), r, this.filter(f));
        return this.hit(r, r.hitDistance, r.hitDistance / dist);
    }
    queryShape(s) {
        const b = B(), key = JSON.stringify(s);
        let q = this.queries.get(key);
        if (!q) {
            if (s.kind === 'sphere') q = new b.PhysicsShapeSphere(V([
                0,
                0,
                0
            ]), s.radius, this.scene);
            else if (s.kind === 'box') q = new b.PhysicsShapeBox(V([
                0,
                0,
                0
            ]), Q([
                0,
                0,
                0,
                1
            ]), V(s.size), this.scene);
            else {
                if (s.height < 2 * s.radius) throw Error('Capsule height must include endcaps');
                const h = s.height / 2 - s.radius;
                q = new b.PhysicsShapeCapsule(V([
                    0,
                    -h,
                    0
                ]), V([
                    0,
                    h,
                    0
                ]), s.radius, this.scene);
            }
            this.queries.set(key, q);
        }
        return q;
    }
    shapeCast(s, from, to, f) {
        const b = B(), a = new b.ShapeCastResult(), r = new b.ShapeCastResult();
        this.physics.shapeCast({
            shape: this.queryShape(s),
            rotation: Q(from.rotation),
            startPosition: V(from.position),
            endPosition: V(to),
            ...this.filter(f)
        }, a, r);
        return this.hit(r, V(to).subtract(V(from.position)).length() * r.hitFraction, r.hitFraction);
    }
    overlap(s, pose, f) {
        const b = B(), a = new b.ProximityCastResult(), r = new b.ProximityCastResult();
        this.physics.shapeProximity({
            shape: this.queryShape(s),
            position: V(pose.position),
            rotation: Q(pose.rotation),
            maxDistance: 0,
            ...this.filter(f)
        }, a, r);
        return this.hit(r, r.hitDistance, 0);
    }
    pointVelocity(id, point) {
        const l = this.entities.get(id);
        if (!l) return;
        if (l.entity.motion === 'static' || !l.bodies.length) return [
            0,
            0,
            0
        ];
        const body = l.bodies[0], v = body.getLinearVelocity(), w = body.getAngularVelocity(), offset = V(point).subtract(l.node.position);
        return xyz(v.add(B().Vector3.Cross(w, offset)));
    }
    support(hit) {
        const t = this.worldTransform(hit.entityId);
        if (!t) return;
        return {
            entityId: hit.entityId,
            localPoint: xyz(V(hit.point).subtract(V(t.position)).applyRotationQuaternion(Q(t.rotation).conjugate())),
            worldPoint: hit.point,
            normal: hit.normal,
            pointVelocity: this.pointVelocity(hit.entityId, hit.point)
        };
    }
    contactAnchors(id) {
        return this.entities.get(id)?.entity.anchors.map((a)=>({
                ...a
            })) ?? [];
    }
    interact(req) {
        const l = this.entities.get(req.entityId);
        if (!l) return {
            accepted: false,
            reason: 'unknown entity'
        };
        if ((l.record.operable || l.record.storeDoor) && [
            'open',
            'close',
            'toggle'
        ].includes(req.action)) {
            const art=this.articulated.get(l.record.id);
            if(art && this.link){
                const progress=(this.link.articulatedValue(l.record.id)??0)/art.max;
                l.target=req.action==='open'?1:req.action==='close'?0:((this.link.articulatedTargets.get(l.record.id)?.value??progress*art.max)>art.max*.5?0:1);
                if(!this.link.setArticulatedTarget(l.record.id,l.target*art.max,art.max/1.1))return {accepted:false,reason:'object held'};
            }else l.target = req.action === 'open' ? 1 : req.action === 'close' ? 0 : 1 - l.target;
        } else if (l.record.prop === 'platform' && [
            'raise',
            'lower',
            'toggle'
        ].includes(req.action)) {
            l.target = req.action === 'raise' ? 1 : req.action === 'lower' ? 0 : 1 - l.target;
        } else if (l.entity.motion === 'dynamic' && req.action === 'impulse' && req.impulse) {
            l.bodies[0].applyImpulse(V(req.impulse), l.node.position);
            return {
                accepted: true
            };
        } else return {
            accepted: false,
            reason: 'unsupported action'
        };
        l.entity.state.moving = true;
        return {
            accepted: true,
            state: {
                ...l.entity.state,
                target: l.target
            }
        };
    }
    advance(dt) {
        const b = B();
        for (const l of this.kinematics){
            if(!l.bodies.length)continue;
            const art=this.articulated.get(l.record.id);
            if(art&&this.link){
                const progress=(this.link.articulatedValue(l.record.id)??0)/art.max;
                l.entity.state.moving=Math.abs(l.progress-progress)>1e-5;
                l.progress=progress;
                l.entity.state.open=progress>.999;
                if(!l.entity.state.moving && !this.link.articulatedTargets.has(l.record.id))l.target=progress;
                continue;
            }
            const diff = l.target - l.progress;
            if (Math.abs(diff) < 1e-5) {
                if(l.entity.state.moving || l.stopNext){l.bodies[0].setTargetTransform(l.node.position,l.node.rotationQuaternion);l.stopNext=false;}
                l.entity.state.moving = false;
                continue;
            }
            l.progress += Math.sign(diff) * Math.min(Math.abs(diff), dt / (l.record.operable || l.record.storeDoor ? 1.1 : 3));
            const p = V(l.record.worldOrigin), rot = l.record.operable ? b.Quaternion.RotationAxis(b.Axis.Y, -l.progress * Math.PI / 2) : Q(l.record.rotation);
            if (l.record.storeDoor) {
                p.addInPlace(V(l.record.doorTravel ?? [
                    0,
                    0,
                    0
                ]).scale(l.progress));
                rot.copyFrom(b.Quaternion.RotationAxis(b.Axis.Y, (l.record.doorAngle ?? 0) * l.progress));
            }
            if (l.record.prop === 'platform') p.y += 2 * l.progress;
            l.bodies[0].setTargetTransform(p, rot);
            l.stopNext=true;
            l.entity.state.open = !!(l.record.operable || l.record.storeDoor) && l.progress > .999;
            l.entity.state.raised = l.record.prop === 'platform' && l.progress > .999;
        }
    }
    ids() {
        return [
            ...this.entities.keys()
        ];
    }
}



export { OriginalLook, GameWorld };

