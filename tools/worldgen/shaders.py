"""Adapt the original GLSL, not a hand-authored replacement. Babylon supplies transforms and textures."""
import pathlib,re,json
root=pathlib.Path(__file__).resolve().parents[2]; src=(root/'tools/worldgen/engine/gfx/shaders.h').read_text()
def part(n):return re.search(r'\b'+n+r' = R"\((.*?)\)";',src,re.S).group(1)
atmos=part('kAtmos'); fs=part('kWorldFS'); sky=part('kSkyFS'); comp=part('kCompositeFS')
curve=comp[comp.index('vec3 aces(vec3 x)'):comp.index('float hash(vec2 p)',comp.index('vec3 aces(vec3 x)'))]
curve+='''\nuniform float uExposure; uniform vec4 uGrade; uniform vec3 uShadowTint; uniform vec3 uHighTint;
vec3 gradeOutput(vec3 c){c=toSRGB(aces(max(c*uExposure,vec3(0.0))));float l=dot(c,vec3(.2126,.7152,.0722));float satNow=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(l),c,uGrade.x*(1.0+uGrade.z*(1.0-satNow)));c=(c-.5)*uGrade.y+.5+uGrade.w;c+=uShadowTint*pow(1.0-l,2.0)+uHighTint*l*l;return clamp(c,0.0,1.0);}\n'''
fs=fs.replace('flat in int vMat;','').replace('uniform sampler2D uMatTex;', 'uniform vec4 M0,M1,M2,M3,M4; //').replace('uniform sampler2DArray uAlbArr;', 'uniform sampler2D uAlbArr;').replace('uniform sampler2DArray uNrmArr;', 'uniform sampler2D uNrmArr;').replace('uniform sampler2DShadow uShadow;', 'uniform sampler2D uShadow;\nuniform float uHasShadow;').replace('uniform sampler2D uAO;', '').replace('uniform vec2 uInvRes;', '').replace('uniform float uOutScale;', '').replace('uniform int uDebug;', '').replace('out vec4 oCol;', '')
fs=re.sub(r'^in (vec[234]|float) ',r'varying \1 ',fs,flags=re.M)
fs=re.sub(r'^  vec4 M[0-4] = texelFetch.*?;\n','',fs,flags=re.M)
fs=fs.replace('vec3 tc = vec3(uv, layer);','vec2 tc = uv;').replace('texture(uAlbArr, tc)','texture2D(uAlbArr, tc)').replace('texture(uNrmArr, tc)','texture2D(uNrmArr, tc)')
fs=fs.replace('  vec3 off = n *','  if(uHasShadow < 0.5) return 1.0;\n  vec3 off = n *').replace('texture(uShadow, vec3(s.xy + k[i] * uShadowTexel * 1.6, s.z - bias))','step(s.z-bias, dot(texture2D(uShadow,s.xy+k[i]*uShadowTexel*1.6).rgb,vec3(1.0,1.0/255.0,1.0/65025.0)))')
fs=fs.replace('vec2 aoc = texture(uAO, gl_FragCoord.xy * uInvRes).rg;','vec2 aoc = vec2(1.0); // SSAO and screen contact term not yet ported').replace('  if (uDebug == 1) col = vec3(aoc.r) * 0.5; else if (uDebug == 2) col = vec3(aoc.g) * 3.0;','').replace('oCol = vec4(col * uOutScale, 1.0);','gl_FragColor = vec4(gradeOutput(col), 1.0);')
# Camera-depth hemisphere sampling (metric radii, no tint-as-AO shortcut).
contactGLSL = r"""
uniform sampler2D uContactDepth;
uniform mat4 uCameraVP;
uniform float uHasContact;
float sceneDistance(vec2 uv){return 120.0*dot(texture2D(uContactDepth,uv).rgb,vec3(1.,1./255.,1./65025.));}
float occluded(vec3 origin,vec3 sampleP,float range){
 vec4 clip=uCameraVP*vec4(sampleP,1.); if(clip.w<=.05)return 0.;
 vec2 uv=clip.xy/clip.w*.5+.5; if(any(lessThan(uv,vec2(.002)))||any(greaterThan(uv,vec2(.998))))return 0.;
 float z=sceneDistance(uv); float dz=clip.w-z; float base=(uCameraVP*vec4(origin,1.)).w;
 return smoothstep(.025,.09,dz)*(1.-smoothstep(range*.7,range*1.5,abs(z-base)));
}
vec2 contactTerms(vec3 p,vec3 n,vec3 sun){
 if(uHasContact<.5||length(p-uCamPos)>65.)return vec2(1.);
 vec3 t=normalize(cross(n,abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0))),b=cross(n,t);float o=0.;
 for(int i=0;i<12;i++){float fi=float(i),a=fi*2.399963;float r=mix(.12,.82,(fi+.5)/12.);float z=mix(.25,.85,fract(fi*.618034));vec3 d=(t*cos(a)+b*sin(a))*sqrt(1.-z*z)+n*z; o+=occluded(p,p+n*.025+d*r,r+.16);}
 float c=0.;if(dot(n,sun)>.03)for(int i=1;i<=5;i++){float r=float(i)*.13;c=max(c,occluded(p,p+n*.02+sun*r,r+.20));}
 return vec2(clamp(1.-o*.105,.31,1.),1.-.86*c);
}
"""
fs=fs.replace('float D_GGX',contactGLSL+'\nfloat D_GGX').replace('vec2 aoc = vec2(1.0); // SSAO and screen contact term not yet ported','vec2 aoc = contactTerms(vPos,Ng,L);')
# Sun occlusion offset is proportional to metric local shadow map, not the old 250m map.
fs=fs.replace('0.04 + 0.10 * (1.0 - NdotL)','0.038 + 0.085 * (1.0 - NdotL)').replace('float bias = 0.0006','float bias = 0.00044')
# Separate air color from reflected illumination; preserve sunlight warmth with restrained blue bounce.
fs=fs.replace('vec3 skyB = skyIrradianceAvg(n);','vec3 skyB = skyIrradianceAvg(n); skyB=mix(vec3(dot(skyB,vec3(.2126,.7152,.0722))),skyB,.48); skyB*=.82;').replace('vec3 ambient = diffC * (skyB + groundB + facadeB) * ao','vec3 ambient = diffC * (skyB + groundB*1.25 + facadeB*1.25) * ao')
# A-E controlled shader variants; mode A retains the exact prior shader path.
curve=curve.replace('uniform float uExposure;', 'uniform float uStudy; uniform float uExposure;').replace('c=toSRGB(aces(max(c*uExposure,vec3(0.0))));', 'c=toSRGB(aces(max(c*uExposure*(uStudy>3.5?.90:1.),vec3(0.0))));').replace('uGrade.x*(1.0+uGrade.z*(1.0-satNow))','(uStudy>3.5?1.0:uGrade.x)*(1.0+(uStudy>3.5?0.0:uGrade.z)*(1.0-satNow))').replace('c=(c-.5)*uGrade.y+.5+uGrade.w;','c=(c-.5)*(uStudy>3.5?.97:uGrade.y)+.5+uGrade.w;')
fs=fs.replace('float D_GGX',(root/'tools/worldgen/light-study.glsl').read_text()+'\nfloat D_GGX')
fs=fs.replace('  rough = clamp(rough, 0.06, 1.0);','  rough = clamp(rough, 0.06, 1.0);\n  if(uStudy>3.5){vec3 nx=dFdx(n),ny=dFdy(n);rough=sqrt(clamp(rough*rough+min(.20,.35*(dot(nx,nx)+dot(ny,ny))),.0036,1.));}')
fs=fs.replace('  vec3 diffC = albedo * (1.0 - metal);','  bool glassLike=interior||(metal>.5&&rough<.23);\n  if(uStudy>.5&&glassLike){f0=vec3(.04);metal=0.;}\n  vec3 diffC = albedo * (1.0 - metal);\n  if(uStudy>.5&&glassLike&&!interior)diffC*=.12;')
fs=fs.replace('  // 간접광:', '  if(uStudy>.5){vec3 lr=localRadiance(vPos+Ng*.45,R,rough);envSpec=mix(lr,skyIrradianceAvg(n),rough*rough*.48)*(f0*ab.x+ab.y)*horizon*horizon*mix(.65,1.,specOcc); }\n  // 간접광:')
fs=fs.replace('  diffC = albedo * (1.0 - metal);','  diffC = albedo * (1.0 - metal);\n  if(uStudy>.5&&glassLike&&!interior)diffC*=.12;')
fs=fs.replace('  vec3 col = direct + ambient', '  if(uStudy>1.5){vec3 local=neighborhoodDiffuse(vPos,Ng);vec3 irradiance=mix(skyB+groundB*1.25+facadeB*1.25,local,.70);ambient=diffC*irradiance*mix(.62,1.,ao)+envSpec*mix(.72,1.,sh);}\n  vec3 col = direct + ambient')
fs=fs.replace('float Fg = 0.06 + 0.94 * pow(1.0 - NdV, 5.0);','float Fg = 0.06 + 0.94 * pow(1.0 - NdV, 5.0);\n    if(uStudy>.5)Fg=.04+.96*pow(1.-NdV,5.);')
fs=fs.replace('    float dirt =','    if(uStudy>.5)envG=localRadiance(vPos+Ng*.45,reflect(-V,Ng),mix(.03,.35,frost));\n    float dirt =')
fs=fs.replace('envG * Fg * specOcc','envG * Fg * (uStudy>.5?mix(.75,1.,specOcc):specOcc)')
fs=fs.replace('  col = aerial(col, uCamPos, vPos);','  col = aerial(col, uCamPos, vPos);\n  if(uStudy>2.5){vec3 delta=vPos-uCamPos;float dist=length(delta);vec3 d=delta/max(dist,.001);float k=clamp(delta.y/750.,-3.,3.);float density=.00115*exp(-max(uCamPos.y,0.)/750.);float od=density*max(dist-12.,0.)*(abs(k)>.001?(1.-exp(-k))/k:1.);vec3 air=skyRadiance(normalize(vec3(d.x,max(.025,d.y),d.z)));col=mix(col,air,1.-exp(-od));}')
# F: correct the excessive blue bounce / curtain wall grid in the actual A-E renders.
fs=fs.replace('bool glassLike=interior||(metal>.5&&rough<.23);','uniform_placeholder bool glassLike=interior||(metal>.5&&rough<.23);').replace('uniform_placeholder ','')
fs=fs.replace('uniform sampler2D uLightField;','uniform sampler2D uLightField; uniform float uGlassMaterial;')
fs=fs.replace('if(uStudy>.5&&glassLike){','if(uStudy>4.5)glassLike=interior||uGlassMaterial>.5;\n  if(uStudy>.5&&glassLike){')
fs=fs.replace('if(uStudy>.5&&glassLike&&!interior)diffC*=.12;','if(uStudy>.5&&glassLike&&!interior)diffC*=uStudy>4.5?.28:.12;')
fs=fs.replace('envSpec=mix(lr,skyIrradianceAvg(n),rough*rough*.48)*(f0*ab.x+ab.y)*horizon*horizon*mix(.65,1.,specOcc);','envSpec=mix(lr,skyIrradianceAvg(n),rough*rough*.48)*(f0*ab.x+ab.y)*horizon*horizon*mix(.65,1.,specOcc);if(uStudy>4.5){vec3 oldEnv=envRadiance(R,rough,vPos)*(f0*ab.x+ab.y)*horizon*horizon*specOcc;envSpec=mix(oldEnv,envSpec,glassLike?.82:.32);}')
fs=fs.replace('ambient=diffC*irradiance*mix(.62,1.,ao)+envSpec*mix(.72,1.,sh);','if(uStudy>4.5){float lum=dot(local,vec3(.2126,.7152,.0722));local=mix(vec3(lum)*vec3(1.06,1.,.93),local,.35);irradiance=mix(skyB+groundB*1.25+facadeB*1.25,local,.45);irradiance+=uSunColor*.055*(1.-max(Ng.y,0.));}ambient=diffC*irradiance*mix(.62,1.,ao)+envSpec*mix(.72,1.,sh);')
fs=fs.replace('float density=.00115*','float density=(uStudy>4.5?.00078:.00115)*')
vs='''precision highp float; attribute vec3 position; attribute vec3 normal; attribute vec2 uv; attribute vec4 color; uniform mat4 world; uniform mat4 worldViewProjection; varying vec3 vPos; varying vec3 vNrm; varying vec2 vUV; varying float vAge; void main(){vPos=(world*vec4(position,1.0)).xyz;vNrm=normalize(mat3(world)*normal);vUV=uv;vAge=color.r;gl_Position=worldViewProjection*vec4(position,1.0);}'''
sky=sky.replace('in vec2 vUV;','varying vec3 dir;').replace('uniform mat4 uInvVP;','uniform vec3 uCamPos;').replace('uniform float uOutScale;','').replace('out vec4 oCol;','')
a=sky.index('  vec4 p =');b=sky.index('  vec3 c =',a);sky=sky[:a]+'  vec3 d = normalize(dir);\n'+sky[b:];a=sky.index('  vec3 ro =');b=sky.index('  vec4 cl',a);sky=sky[:a]+'  vec3 ro = uCamPos;\n'+sky[b:];sky=sky.replace('oCol = vec4(c * uOutScale, 1.0);','gl_FragColor = vec4(gradeOutput(c), 1.0);')
# Sky only: thick, three-dimensional cumulus field. Low horizon uses the original distant haze.
volume=r"""
float vh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(vh(i),vh(i+vec3(1,0,0)),f.x),mix(vh(i+vec3(0,1,0)),vh(i+vec3(1,1,0)),f.x),f.y),mix(mix(vh(i+vec3(0,0,1)),vh(i+vec3(1,0,1)),f.x),mix(vh(i+vec3(0,1,1)),vh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cloud3(vec3 p){
 vec2 q=(p.xz+uCloudOffset)*.00072;
 float h=(p.y-850.)/1700.;
 float bank=cfbm(q*.62+vec2(3.,1.),4);
 float top=mix(.33,1.0,smoothstep(.30,.70,bank));
 float profile=smoothstep(0.,.12,h)*(1.-smoothstep(top*.65,top,h));
 float body=vn(vec3(q*2.,h*2.6))*.62+vn(vec3(q*4.1,h*5.7))*.25+vn(vec3(q*9.2,h*11.))*.13;
 return smoothstep(.55,.75,body+(bank-.47)*.64+(uCloudCover-.48)*.40)*profile;
}
vec4 cumulus(vec3 ro,vec3 d){
 if(d.y<.018||uCloudCover<.01)return vec4(0.);
 float a=max(0.,(850.-ro.y)/d.y),b=min((2550.-ro.y)/d.y,26000.);if(b<=a)return vec4(0.);
 float ds=(b-a)/56.;float tr=1.;vec3 sum=vec3(0.);
 for(int i=0;i<56;i++){vec3 p=ro+d*(a+(float(i)+.2+.6*vh(floor(d*2400.)))*ds);float den=cloud3(p);if(den>.004){
 float light=exp(-2.8*(cloud3(p+uSunDir*190.)*.65+cloud3(p+uSunDir*480.)*.9));
 vec3 col=mix(vec3(.45,.61,.78),vec3(3.0,2.75,2.15),light);float alpha=1.-exp(-den*ds*.0055);sum+=tr*alpha*col;tr*=1.-alpha;if(tr<.015)break;}}
 float op=1.-tr;vec3 col=sum/max(.0001,op);float fade=smoothstep(.018,.13,d.y);return vec4(mix(uSkyHorizon,col,.55+.45*fade),op*fade);
}
"""
sky=sky.replace('void main() {',volume+'\nvoid main() {').replace('vec4 cl = cloudLayer(ro, d);','vec4 cl = cumulus(ro,d);')
# Retain distant horizon but lower its contribution where volumetric cloud covers it.
a=sky.index('  // 지평선');b=sky.index('gl_FragColor',a);sky=sky[:a]+sky[b:]
sv='''precision highp float;attribute vec3 position;uniform mat4 worldViewProjection;varying vec3 dir;void main(){dir=position;gl_Position=worldViewProjection*vec4(position,1.0); }'''
prefix='precision highp float;\nprecision highp int;\n'
shaders={'worldVertex':vs,'worldFragment':prefix+atmos+curve+fs,'skyVertex':sv,'skyFragment':prefix+atmos+curve+sky}
(root/'src/world/original-shaders.ts').write_text('// Generated from original SeoulEngine shaders.h. See tools/worldgen/shaders.py.\n'+''.join('export const '+k+' = '+json.dumps(v,ensure_ascii=False)+';\n' for k,v in shaders.items()))
