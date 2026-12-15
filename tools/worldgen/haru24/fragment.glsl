#version 300 es
precision highp float;
in vec3 vP,vN;in vec2 vUV;in vec4 vInfo,vShadow;flat in float vAlive;
uniform sampler2D uAtlas,uShadow;
uniform vec3 uEye,uSun;
uniform float uShadowOn,uPower,uGlass;
out vec4 outColor;
vec3 srgb(vec3 c){return pow(c,vec3(2.2));}
float visibility(vec3 n){vec3 p=vShadow.xyz/vShadow.w*.5+.5;if(uShadowOn<.5||p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.)return 1.;float b=.00075+.0018*(1.-max(dot(n,uSun),0.));float s=0.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){float d=texture(uShadow,p.xy+vec2(i,j)/1536.).r;s+=step(p.z-b,d);}return s/9.;}
// Local geometric ambient occlusion approximation: actual fixture footprint, not a dark texture.
float boxDist(vec2 p,vec2 c,vec2 h){vec2 q=abs(p-c)-h;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float floorContact(vec3 p){float d=10.;d=min(d,boxDist(p.xz,vec2(.05,.04),vec2(.44,1.405)));d=min(d,boxDist(p.xz,vec2(.05,1.58),vec2(.44,.145)));d=min(d,boxDist(p.xz,vec2(-3.36,-.45),vec2(.24,1.865)));d=min(d,boxDist(p.xz,vec2(3.36,.57),vec2(.225,.925)));d=min(d,boxDist(p.xz,vec2(1.32,-2.95),vec2(1.74,.325)));d=min(d,boxDist(p.xz,vec2(2.45,2.32),vec2(.98,.38)));d=min(d,boxDist(p.xz,vec2(-2.75,2.72),vec2(.67,.275)));d=min(d,boxDist(p.xz,vec2(-2.71,-2.49),vec2(.78,.15)));d=min(d,boxDist(p.xz,vec2(3.19,-1.35),vec2(.42,.675)));d=min(d,boxDist(p.xz,vec2(-1.72,-.25),vec2(.34,.925)));d=min(d,boxDist(p.xz,vec2(-1.72,.83),vec2(.34,.145)));d=min(d,3.61-abs(p.x));return 1.-.55*exp(-max(d,0.)*9.)*exp(-max(p.y,0.)*13.);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){if(vAlive<.5)discard;vec3 n=normalize(vN);vec3 view=normalize(uEye-vP);vec3 base=srgb(texture(uAtlas,vUV).rgb);float rough=vInfo.x;float indoor=step(abs(vP.x),3.64)*step(-4.4,vP.z)*step(vP.z,3.43)*step(vP.y,3.08);float sunvis=visibility(n);float nd=max(dot(n,uSun),0.);vec3 sky=vec3(.59,.71,.85);vec3 amb=mix(sky*.43+vec3(.19,.16,.12)*max(-n.y,0.),vec3(.115,.126,.135)+vec3(.045,.04,.032)*max(n.y,0.),indoor);float bottom=smoothstep(0.,.3,vP.y);amb*=mix(.75,1.,bottom);amb*=mix(1.,floorContact(vP),indoor);vec3 lighting=amb+vec3(1.7,1.48,1.18)*nd*sunvis*(1.-indoor*.38);float day=exp(-max(0.,3.48-vP.z)*.58);lighting+=indoor*day*vec3(.55,.62,.68)*(.38+.62*max(n.z,0.));vec3 spec=vec3(0.);for(int ix=0;ix<3;ix++)for(int iz=0;iz<3;iz++){vec3 p=vec3(float(ix-1)*2.35,2.94,float(iz)*2.175-2.8);vec3 d=p-vP;float dist=length(d);vec3 l=d/max(dist,.02);if(ix==1&&iz==1)continue;float a=1.75/(.65+dist*dist);float ndl=max(dot(n,l),0.);lighting+=indoor*uPower*vec3(1.,.96,.88)*a*(.08+.92*ndl);vec3 h=normalize(l+view);spec+=indoor*uPower*vec3(1.,.97,.90)*a*pow(max(dot(n,h),0.),mix(80.,8.,rough))*.10*(1.-rough);}
vec3 h=normalize(uSun+view);spec+=vec3(1.0,.9,.72)*pow(max(dot(n,h),0.),mix(100.,10.,rough))*sunvis*.20*(1.-rough);// A small world-scale finish variation is restricted to the floor and wall, not product graphics.
float floorMask=step(abs(vP.y),.025)*step(.9,n.y)*indoor;
float grime=mix(.91,1.045,noise(vP.xz*3.7))*(.97+.06*noise(vP.xz*19.));base*=mix(1.,grime,floorMask);
lighting*=mix(1.,floorContact(vP),indoor*floorMask*.8);
vec3 col=base*lighting+spec+base*vInfo.w*(.10+uPower*2.65);if(vInfo.z<.999){float fr=.04+.65*pow(1.-abs(dot(view,n)),5.);col=mix(vec3(.16,.19,.19),vec3(.66,.76,.79),fr);outColor=vec4(pow(col,vec3(.4545)),vInfo.z*.58+fr*.32);return;}col=col/(vec3(1.)+col*.43);col=pow(clamp(col,0.,1.),vec3(.4545));outColor=vec4(col,1.);}
