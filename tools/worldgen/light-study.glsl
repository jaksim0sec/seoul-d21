// Directional neighborhood estimate from an orthographic height/color field.
// The field is not a cubemap or ray-traced GI; thin and overhanging geometry is approximate.
uniform sampler2D uLightField;
vec4 fieldAt(vec2 p){vec2 uv=p/384.+.5; if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec4(0.);return texture2D(uLightField,uv);}
vec3 localRadiance(vec3 p,vec3 d,float rough){
  vec3 sk=skyRadiance(d);
  if(d.y>.025 && rough<.65){vec4 cl=cloudLayer(p,d);sk=mix(sk,cl.rgb,cl.a*(1.-rough*.7));}
  vec3 fallback=mix(uGroundColor*.8,sk,smoothstep(-.23,.10,d.y));
  if(d.y>.88)return fallback;
  bool escaped=fieldAt(p.xz).a*160.<p.y+.45;
  float t=.75, prevH=0.;
  for(int i=0;i<15;i++){
    vec3 q=p+d*t;vec4 v=fieldAt(q.xz);float h=v.a*160.;
    bool occupied=h>max(q.y+.45,.8);
    if(!occupied)escaped=true;
    if(occupied && escaped){
      float sunFacing=max(dot(normalize(vec3(-d.x,.0,-d.z)+vec3(1e-5)),uSunDir),0.);
      vec3 bounce=v.rgb*(skyIrradianceAvg(vec3(0,1,0))*.75+uSunColor*sunFacing*.63);
      return mix(bounce,fallback,smoothstep(45.,125.,t)*.7);
    }
    if(q.y<.1)return uGroundColor*.85;
    prevH=h;t+=max(.75,t*.30);
  }
  return fallback;
}
vec3 neighborhoodDiffuse(vec3 p,vec3 n){
  vec3 t=normalize(cross(n,abs(n.y)>.9?vec3(1,0,0):vec3(0,1,0))),b=cross(n,t);
  vec3 sum=localRadiance(p+n*.8,n,1.)*.28;
  for(int i=0;i<4;i++){float a=(float(i)+.5)*1.5707963;vec3 d=normalize(n*.62+(t*cos(a)+b*sin(a))*.78);sum+=localRadiance(p+n*.65,d,1.)*.18;}
  return sum;
}
